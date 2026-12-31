import { Octokit } from "octokit";
import type { QueueEvent, QueueState, QueueTrail } from "../../shared/queue.ts";
import { classifyPullError, isRoundNote, pullFileAnchor, type PullDetailResult } from "../../shared/pull-detail.ts";
import type { RateInfo } from "../../shared/rate.ts";
import { getCredential } from "../credential.ts";
import { createLocalEvidence } from "../local/evidence-files.ts";
import { matchPulls } from "../line/pull.ts";
import { isDesignPath } from "../../shared/design-paths.ts";
import { type DesignDirEntry, SPEC_VERSION_MAX, type SpecVersion } from "../../shared/model.ts";
import { isUpgradeRequest, UPGRADE_LABEL, UPGRADE_SKIP_LABEL } from "../../shared/scaffold-diff.ts";
import { isSpecBranchName } from "./spec-branch.ts";
import type {
  CiJob,
  CiRun,
  CiState,
  PullCommit,
  DefaultBranchFile,
  DesignDirResult,
  DesignFileResult,
  EvidenceBlob,
  EvidenceFile,
  GetTaskResult,
  IssueRef,
  MergedStore,
  MergeGroupRun,
  OnProgress,
  PullInfo,
  PullMemo,
  RawRelations,
  ReadSource,
  SettingsPath,
  SpecFile,
  TimelineEvent,
  UpgradeRequest,
} from "./types.ts";

// 設計稿的上限。GitHub 的 contents 介面超過 1 MB 不回內容。
const MAX_DESIGN_BYTES = 1024 * 1024;

// 只用 request()。真的 Octokit 與測試的假物件都滿足它。
export interface OctokitLike {
  request(
    route: string,
    params?: Record<string, unknown>,
  ): Promise<{ data: unknown; headers?: Record<string, unknown> }>;
}

// 只認這兩個標頭。缺任一個、或不是整數，就當沒有。
function parseRate(headers: unknown): RateInfo | undefined {
  if (typeof headers !== "object" || headers === null) return undefined;
  const h = headers as Record<string, unknown>;
  const remaining = String(h["x-ratelimit-remaining"] ?? "");
  const reset = String(h["x-ratelimit-reset"] ?? "");
  if (!/^\d+$/.test(remaining) || !/^\d+$/.test(reset)) return undefined;
  const at = new Date(Number(reset) * 1000);
  if (Number.isNaN(at.getTime())) return undefined;
  return { remaining: Number(remaining), reset: at.toISOString() };
}

export interface GithubSourceOptions {
  octokit: OctokitLike;
  owner: string;
  repo: string;
  // 本機的專案資料夾。證據檔從它底下讀。沒給就當沒有證據檔。
  localPath?: string | undefined;
  // 已合併的分支 head 存哪。沒給就只記在記憶體。
  mergedStore?: MergedStore | undefined;
}

const PER_PAGE = 100;
const MAX_PAGES = 50;
// 不知道總頁數時一次同時讀幾頁。
const PAGE_BATCH = 16;
// getRelations 同時在飛的請求上限。寫死。
const MAX_RELATION_INFLIGHT = 50;

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const QUEUE_LIST_QUERY =
  "query($owner:String!,$repo:String!){repository(owner:$owner,name:$repo){defaultBranchRef{name} mergeQueue{entries(first:100){nodes{position state enqueuedAt pullRequest{number}}}}}}";
const QUEUE_TRAIL_QUERY =
  "query($owner:String!,$repo:String!,$n:Int!){repository(owner:$owner,name:$repo){pullRequest(number:$n){mergedAt timelineItems(first:100,itemTypes:[ADDED_TO_MERGE_QUEUE_EVENT,REMOVED_FROM_MERGE_QUEUE_EVENT]){nodes{__typename ... on AddedToMergeQueueEvent{createdAt} ... on RemovedFromMergeQueueEvent{createdAt reason}}}}}}";
// 只要 spec/ 底下的分支，同一次回應帶預設分支的 head。回來的 name 不含 refPrefix。
const SPEC_REFS_QUERY =
  'query($owner:String!,$repo:String!,$cursor:String){repository(owner:$owner,name:$repo){defaultBranchRef{target{oid}} refs(refPrefix:"refs/heads/spec/",first:100,after:$cursor){nodes{name target{oid}} pageInfo{hasNextPage endCursor}}}}';

function isNotFound(e: unknown): boolean {
  return typeof e === "object" && e !== null && (e as { status?: number }).status === 404;
}

// 用憑證做一個真的 Octokit。憑證只在這裡被拿出來，沒有憑證就不做。
export function createOctokitFromCredential(): OctokitLike | undefined {
  const token = getCredential();
  return token ? new Octokit({ auth: token }) : undefined;
}

// 這個檔案沒有模組層級的快取。每一次呼叫都重打 GitHub。
// 唯一的例外：compare 的結果記在 createGithubSource 的閉包裡。已合併的只用分支 head 記（給了 mergedStore 就跨重啟），
// 未合併的以（分支 head sha、預設分支 head sha）為鍵。
export function createGithubSource({ octokit, owner, repo, localPath, mergedStore }: GithubSourceOptions): ReadSource {
  const base = { owner, repo };
  const localEvidence = localPath ? createLocalEvidence({ localPath }) : undefined;

  // 最後一次回應給的額度，失敗的回應也算。只在這個閉包裡，不寫檔。
  let lastRate: RateInfo | undefined;

  // 讀回應標頭用。同樣更新 lastRate。
  async function getWithHeaders(
    route: string,
    params: Record<string, unknown> = {},
  ): Promise<{ data: unknown; headers?: Record<string, unknown> }> {
    try {
      const res = await octokit.request(route, { ...base, ...params });
      lastRate = parseRate(res.headers) ?? lastRate;
      return res;
    } catch (e) {
      lastRate = parseRate((e as { response?: { headers?: unknown } } | null)?.response?.headers) ?? lastRate;
      throw e;
    }
  }

  async function get(route: string, params: Record<string, unknown> = {}): Promise<unknown> {
    return (await getWithHeaders(route, params)).data;
  }

  // 限流器：同時發的那幾種請求共用。失敗也釋放名額（finally）。
  let inflight = 0;
  const waiting: (() => void)[] = [];

  async function limited(route: string, params: Record<string, unknown> = {}): Promise<unknown> {
    if (inflight >= MAX_RELATION_INFLIGHT) {
      await new Promise<void>((resolve) => waiting.push(resolve));
    } else {
      inflight++;
    }
    try {
      return await get(route, params);
    } finally {
      // 名額直接交給下一個排隊的，inflight 不變；沒人排隊才減
      const next = waiting.shift();
      if (next) next();
      else inflight--;
    }
  }

  // 從 Link 標頭的 rel="last" 取總頁數。沒有或不是正整數就是 undefined。
  function lastPage(headers: Record<string, unknown> | undefined): number | undefined {
    const link = headers?.link ?? headers?.Link;
    if (typeof link !== "string") return undefined;
    for (const part of link.split(",")) {
      if (!/rel="last"/.test(part)) continue;
      const m = /[?&]page=(\d+)/.exec(part);
      const n = m ? Number(m[1]) : NaN;
      return Number.isInteger(n) && n >= 1 ? n : undefined;
    }
    return undefined;
  }

  function hasNextPage(headers: Record<string, unknown> | undefined): boolean {
    const link = headers?.link ?? headers?.Link;
    return typeof link === "string" && link.includes('rel="next"');
  }

  // 有下一頁、但不知道總共幾頁：第 2 頁起一批一批照頁碼同時讀，接到第一個不滿的頁為止。
  // 超過那一頁的是多問的，它的內容與失敗都不看。
  async function getRestInBatches(route: string, params: Record<string, unknown>, first: Json[]): Promise<Json[]> {
    const all = [...first];
    reading: for (let from = 2; from <= MAX_PAGES; from += PAGE_BATCH) {
      const batch = await Promise.allSettled(
        Array.from({ length: Math.min(PAGE_BATCH, MAX_PAGES - from + 1) }, (_, i) =>
          get(route, { ...params, per_page: PER_PAGE, page: from + i }),
        ),
      );
      for (const page of batch) {
        if (page.status === "rejected") throw page.reason;
        const data = page.value as Json[];
        all.push(...data);
        if (data.length < PER_PAGE) break reading;
      }
    }
    // 讀的途中有人開了新的一筆，後面的頁會往後推一格，同一筆讀到兩次。照編號只留一份。
    return [...new Map(all.map((x) => [x.number, x])).values()];
  }

  // 第一頁讀完，有總頁數就把其餘頁同時發，依頁碼順序接起來；只給下一頁就一批一批讀；兩個都沒有就一頁一頁讀。
  async function getPagedConcurrent(route: string, params: Record<string, unknown> = {}): Promise<Json[]> {
    const first = await getWithHeaders(route, { ...params, per_page: PER_PAGE, page: 1 });
    const all: Json[] = [...(first.data as Json[])];
    const last = lastPage(first.headers);
    if (last !== undefined) {
      const total = Math.min(last, MAX_PAGES);
      const rest = await Promise.all(
        Array.from({ length: Math.max(0, total - 1) }, (_, i) =>
          get(route, { ...params, per_page: PER_PAGE, page: i + 2 }),
        ),
      );
      for (const data of rest) all.push(...(data as Json[]));
      return all;
    }
    if ((first.data as Json[]).length < PER_PAGE) return all;
    if (hasNextPage(first.headers)) return getRestInBatches(route, params, all);
    for (let page = 2; page <= MAX_PAGES; page++) {
      const data = (await get(route, { ...params, per_page: PER_PAGE, page })) as Json[];
      all.push(...data);
      if (data.length < PER_PAGE) break;
    }
    return all;
  }

  async function getPaged(
    route: string,
    params: Record<string, unknown> = {},
    fetcher: (route: string, params: Record<string, unknown>) => Promise<unknown> = get,
  ): Promise<Json[]> {
    const all: Json[] = [];
    for (let page = 1; page <= MAX_PAGES; page++) {
      const data = (await fetcher(route, { ...params, per_page: PER_PAGE, page })) as Json[];
      all.push(...data);
      if (data.length < PER_PAGE) break;
    }
    return all;
  }

  async function defaultBranch(): Promise<string> {
    const r = (await get("GET /repos/{owner}/{repo}")) as Json;
    return String(r.default_branch);
  }

  // GraphQL。回應裡有 errors 一律丟例外。不帶 owner/repo 的路徑參數，變數自己給。
  async function graphql(query: string, variables: Record<string, unknown>): Promise<Json> {
    let res: { data: unknown; headers?: Record<string, unknown> };
    try {
      res = await octokit.request("POST /graphql", { query, variables });
    } catch (e) {
      lastRate = parseRate((e as { response?: { headers?: unknown } } | null)?.response?.headers) ?? lastRate;
      throw e;
    }
    lastRate = parseRate(res.headers) ?? lastRate;
    const body = res.data as Json;
    // 多帶的屬性給日誌分類用（monitor-log/read-failure.ts），錯誤原文不變。
    if (Array.isArray(body?.errors) && body.errors.length > 0) {
      throw Object.assign(new Error(String(body.errors[0]?.message ?? "GraphQL 回了錯誤")), { response: { headers: res.headers } });
    }
    if (!body?.data) throw Object.assign(new Error("GraphQL 沒有回 data"), { incomplete: true });
    return body.data as Json;
  }

  const errText = (e: unknown): string => (e instanceof Error ? e.message : String(e));

  // 派工只把這三種當紅的（dispatch.py 的 CI_RED）。取消、要人按的在 ci 裡也是 failure，但派工不接手。
  const CI_RED = ["failure", "timed_out", "startup_failure"];

  async function ciState(sha: string): Promise<Pick<PullInfo, "ci" | "ci_followup">> {
    const runs = ((await get("GET /repos/{owner}/{repo}/commits/{ref}/check-runs", { ref: sha })) as Json)
      .check_runs as Json[];
    const status = (await get("GET /repos/{owner}/{repo}/commits/{ref}/status", { ref: sha })) as Json;
    const states: CiState[] = runs.map((r) =>
      r.status !== "completed"
        ? "pending"
        : ["success", "neutral", "skipped"].includes(r.conclusion)
          ? "success"
          : "failure",
    );
    for (const s of (status.statuses ?? []) as Json[]) {
      states.push(s.state === "success" ? "success" : s.state === "pending" ? "pending" : "failure");
    }
    if (states.length === 0) return { ci: "none" };
    if (states.includes("failure")) {
      const followup = runs.some((r) => r.status === "completed" && CI_RED.includes(r.conclusion)) || states.includes("pending");
      return { ci: "failure", ...(followup ? { ci_followup: true as const } : {}) };
    }
    if (states.includes("pending")) return { ci: "pending" };
    return { ci: "success" };
  }

  async function toPull(p: Json): Promise<PullInfo> {
    const number = p.number as number;
    const sha = String(p.head.sha);
    const [reviews, comments, ci] = await Promise.all([
      getPaged("GET /repos/{owner}/{repo}/pulls/{pull_number}/reviews", { pull_number: number }),
      getPaged("GET /repos/{owner}/{repo}/issues/{issue_number}/comments", { issue_number: number }),
      ciState(sha),
    ]);
    return {
      number,
      title: String(p.title ?? ""),
      body: p.body ?? "",
      branch: String(p.head.ref),
      state: p.merged_at ? "merged" : p.state === "open" ? "open" : "closed",
      head_sha: sha,
      ...ci,
      // 清單裡沒有 mergeable_state，單筆才有。unknown 與沒有都當作不落後。
      behind: p.mergeable_state === "behind",
      reviews: reviews.map((r) => ({
        state: String(r.state),
        body: r.body ?? "",
        at: String(r.submitted_at ?? ""),
        actor: String(r.user?.login ?? ""),
      })),
      comments: comments.map((c) => ({
        body: c.body ?? "",
        at: String(c.created_at),
        actor: String(c.user?.login ?? ""),
      })),
      ...(p.updated_at ? { updated_at: String(p.updated_at) } : {}),
      ...(p.merged_at ? { merged_at: String(p.merged_at) } : {}),
    };
  }

  // 從 parent_issue_url 取同一個 repo 的父任務編號。toIssueRef 與 getRelations 共用。
  function parentOf(issue: Json): number | undefined {
    const parentUrl = issue.parent_issue_url;
    if (typeof parentUrl !== "string" || !sameRepo(parentUrl.replace(/\/issues\/\d+$/, ""))) return undefined;
    const n = Number(/\/issues\/(\d+)$/.exec(parentUrl)?.[1]);
    return Number.isInteger(n) ? n : undefined;
  }

  function toIssueRef(i: Json): IssueRef {
    const parent = parentOf(i);
    return {
      number: i.number as number,
      title: String(i.title ?? ""),
      body: i.body ?? "",
      state: i.state === "open" ? "open" : "closed",
      labels: ((i.labels ?? []) as (string | Json)[]).map((l) => (typeof l === "string" ? l : String(l.name))),
      created_at: String(i.created_at),
      ...(i.closed_at ? { closed_at: String(i.closed_at) } : {}),
      ...(i.state_reason ? { state_reason: String(i.state_reason) } : {}),
      ...(parent !== undefined ? { parent } : {}),
      ...(i.updated_at ? { updated_at: String(i.updated_at) } : {}),
    };
  }

  // 任務清單：排掉 PR，也排掉升級與略過的請求（它們沒有狀態標籤，不排會被畫成待分辨的任務）。
  const toTasks = (issues: Json[]): IssueRef[] =>
    issues
      .filter((i) => i.pull_request === undefined)
      .map(toIssueRef)
      .filter((t) => !isUpgradeRequest(t.labels));

  function pullsViaMemo(pulls: Json[], memo: PullMemo): Promise<PullInfo[]> {
    return Promise.all(
      pulls.map((p) =>
        memo.pull(
          p.number as number,
          p.updated_at ? String(p.updated_at) : undefined,
          p.merged_at ? "merged" : p.state === "open" ? "open" : "closed",
          () => toPull(p),
        ),
      ),
    );
  }

  async function getPullRaw(number: number): Promise<Json | undefined> {
    try {
      return (await get("GET /repos/{owner}/{repo}/pulls/{pull_number}", { pull_number: number })) as Json;
    } catch (e) {
      if (isNotFound(e)) return undefined;
      throw e;
    }
  }

  async function listDir(path: string, ref: string): Promise<Json[] | undefined> {
    try {
      const data = await get("GET /repos/{owner}/{repo}/contents/{path}", { path, ref });
      return Array.isArray(data) ? (data as Json[]) : undefined;
    } catch (e) {
      if (isNotFound(e)) return undefined;
      throw e;
    }
  }

  // 先列出全部檔案，才知道總數；再一個一個讀內容。
  async function listSpecTree(dir: string, ref: string, out: Json[]): Promise<void> {
    const entries = (await listDir(dir, ref)) ?? [];
    for (const e of entries) {
      if (e.type === "dir") await listSpecTree(String(e.path), ref, out);
      else if (e.type === "file") out.push(e);
    }
  }

  // 控制台只看一個 repo。別的 repo 的關係丟掉。
  function sameRepo(url: unknown): boolean {
    return typeof url === "string" && url.endsWith(`/repos/${owner}/${repo}`);
  }

  const sortedUnique = (nums: number[]): number[] => [...new Set(nums)].sort((a, b) => a - b);

  async function readBlob(sha: string, known: ReadonlyMap<string, string>): Promise<string> {
    const hit = known.get(sha);
    if (hit !== undefined) return hit;
    const blob = (await limited("GET /repos/{owner}/{repo}/git/blobs/{file_sha}", { file_sha: sha })) as Json;
    return Buffer.from(String(blob.content ?? ""), "base64").toString("utf8");
  }

  // 同時發、依序收：同一個 sha 同一輪只發一個請求。任何一個失敗整個 reject。
  // onDone 每個項目完成就叫一次（完成順序不保證，計數單調）。
  async function readAllBySha<T>(
    items: T[],
    shaOf: (item: T) => string,
    read: (item: T) => Promise<string>,
    onDone?: () => void,
  ): Promise<string[]> {
    const pending = new Map<string, Promise<string>>();
    return Promise.all(
      items.map((item) => {
        const sha = shaOf(item);
        let p = pending.get(sha);
        if (!p) {
          p = read(item);
          pending.set(sha, p);
        }
        return p.then((content) => {
          onDone?.();
          return content;
        });
      }),
    );
  }

  // 已合併的分支 head。併進預設分支就不會變回沒併，所以不看預設分支 head。
  const mergedHeads = new Set<string>();
  // 未合併的，鍵是（分支 head sha、預設分支 head sha）：預設分支一動就要重問。只在記憶體。
  const unmergedKeys = new Set<string>();
  // 建立 source 時就開始讀，只讀一次。讀失敗當成空的。
  const loaded: Promise<void> = mergedStore
    ? Promise.resolve()
        .then(() => mergedStore.load())
        .then((heads) => heads.forEach((h) => mergedHeads.add(h)))
        .catch(() => {})
    : Promise.resolve();

  // save 排成一條鏈，不同時寫。失敗吞掉，記下還沒寫成，下一次讀取再寫。
  let unsaved = false;
  let saving: Promise<void> = Promise.resolve();
  function saveMerged(store: MergedStore): Promise<void> {
    saving = saving
      .then(() => store.save([...mergedHeads]))
      .then(
        () => {
          unsaved = false;
        },
        () => {
          unsaved = true;
        },
      );
    return saving;
  }

  type SpecBranch = { name: string; n: number; sha: string };

  // spec/<n> 分支清單與預設分支 head。預設分支 head 用第一頁的。
  async function listSpecBranches(): Promise<{ defaultSha: string; branches: SpecBranch[] }> {
    let defaultSha = "";
    const branches: SpecBranch[] = [];
    let cursor: string | null = null;
    for (let page = 1; page <= MAX_PAGES; page++) {
      const data: Json = await graphql(SPEC_REFS_QUERY, { owner, repo, cursor });
      const refs = data.repository?.refs;
      if (!Array.isArray(refs?.nodes)) throw new Error("讀不到 spec 分支清單");
      if (page === 1) defaultSha = String(data.repository.defaultBranchRef?.target?.oid ?? "");
      for (const node of refs.nodes as Json[]) {
        const name = `spec/${String(node.name)}`;
        const n = isSpecBranchName(name);
        if (n === null) continue;
        const sha = String(node.target?.oid ?? "");
        if (!sha) throw new Error(`讀不到分支 ${name} 的 head`);
        branches.push({ name, n, sha });
      }
      if (!refs.pageInfo?.hasNextPage) break;
      cursor = String(refs.pageInfo.endCursor);
    }
    return { defaultSha, branches };
  }

  // 問還沒確認過的分支是不是已合併（ahead_by 是 0）。同一個 head 只問一次，同時發、走限流。
  // compare 用 sha 不用分支名：清單讀完之後分支可能又動了，結果不可以記到舊的 head 上。
  // 成功的全部記下並寫出去之後，才丟出第一個錯誤：問成功的不因為別條失敗而重問。
  async function confirmMerged(defaultName: string, defaultSha: string, branches: SpecBranch[]): Promise<void> {
    const ask = [...new Set(branches.map((b) => b.sha))].filter(
      (sha) => !mergedHeads.has(sha) && !unmergedKeys.has(`${sha}:${defaultSha}`),
    );
    let found = false;
    const results = await Promise.allSettled(
      ask.map(async (sha) => {
        const basehead = `${defaultName}...${sha}`;
        const cmp = (await limited("GET /repos/{owner}/{repo}/compare/{basehead}", { basehead })) as Json;
        if (typeof cmp.ahead_by !== "number") throw new Error(`讀不到 ${basehead} 的 ahead_by`);
        if (cmp.ahead_by === 0) {
          mergedHeads.add(sha);
          found = true;
        } else {
          unmergedKeys.add(`${sha}:${defaultSha}`);
        }
      }),
    );
    if (mergedStore && (found || unsaved)) await saveMerged(mergedStore);
    const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
    if (failed) throw failed.reason;
  }

  // 把未合併的 spec/<n> 分支疊在預設分支那一版上。判法同 spec-branch.ts：ahead_by 是 0 才算已合併。
  // 為了請求預算，預設分支 head 跟分支清單同一次讀，不逐條呼叫 locateSpecBranch。
  async function overlaySpecBranches(
    base: SpecFile[],
    defaultName: string,
    known: ReadonlyMap<string, string>,
  ): Promise<SpecFile[]> {
    await loaded;
    const { defaultSha, branches: specBranches } = await listSpecBranches();
    if (specBranches.length > 0 && !defaultSha) throw new Error(`讀不到預設分支 ${defaultName} 的 head`);
    await confirmMerged(defaultName, defaultSha, specBranches);

    const baseShas = new Map(base.map((f) => [f.path, f.sha]));
    // feature -> 宣稱它的分支
    const claims = new Map<string, { ref: string; entries: Json[] }[]>();
    for (const b of specBranches) {
      if (mergedHeads.has(b.sha)) continue;
      const tree = (await get("GET /repos/{owner}/{repo}/git/trees/{tree_sha}", {
        tree_sha: b.sha,
        recursive: "1",
      })) as Json;
      if (tree.truncated) throw new Error(`分支 ${b.name} 的檔案樹太大，讀不完`);
      const all = ((tree.tree ?? []) as Json[]).filter(
        (e) => e.type === "blob" && /^specs\/[^/]+\/.+/.test(String(e.path)),
      );
      // 跟預設分支同路徑同 blob 的是繼承來的，不算這條分支寫的
      const written = new Set(
        all.filter((e) => baseShas.get(String(e.path)) !== String(e.sha)).map((e) => String(e.path).split("/")[1]),
      );
      for (const feature of written as Set<string>) {
        const spec = all.find((e) => e.path === `specs/${feature}/spec.json`);
        if (!spec || baseShas.get(String(spec.path)) === String(spec.sha)) continue;
        let issue: unknown;
        try {
          issue = (JSON.parse(await readBlob(String(spec.sha), known)) as Json).issue;
        } catch {
          continue;
        }
        if (issue !== b.n) continue;
        const list = claims.get(feature) ?? [];
        list.push({ ref: b.name, entries: all.filter((e) => String(e.path).startsWith(`specs/${feature}/`)) });
        claims.set(feature, list);
      }
    }
    if (claims.size === 0) return base;

    const replaced = new Set(claims.keys());
    // docs/update-log/ 底下的檔不屬於任何功能：只有 specs/<名稱>/ 底下的才依功能換掉。
    const out = base.filter((f) => !f.path.startsWith("specs/") || !replaced.has(f.path.split("/")[1] as string));
    for (const [feature, list] of claims) {
      if (list.length > 1) {
        out.push({ path: `specs/${feature}/spec.json`, content: "", sha: `conflict:${feature}` });
        continue;
      }
      const only = list[0] as { ref: string; entries: Json[] };
      const contents = await readAllBySha(
        only.entries,
        (e) => String(e.sha),
        (e) => readBlob(String(e.sha), known),
      );
      only.entries.forEach((e, i) => {
        out.push({ path: String(e.path), content: contents[i] as string, sha: String(e.sha), ref: only.ref });
      });
    }
    return out;
  }

  // 合併組的執行清單，一頁。讀不到回空清單，不丟例外。
  async function readMergeGroupRuns(): Promise<MergeGroupRun[]> {
    try {
      const r = (await get("GET /repos/{owner}/{repo}/actions/runs", {
        event: "merge_group",
        per_page: PER_PAGE,
      })) as Json;
      const runs = (r.workflow_runs ?? []) as Json[];
      return runs.map((x) => ({
        branch: String(x.head_branch ?? ""),
        at: String(x.created_at ?? ""),
        url: String(x.html_url ?? ""),
      }));
    } catch {
      return [];
    }
  }

  const source: ReadSource = {
    rateLimit: () => lastRate,
    getMergeGroupRuns: readMergeGroupRuns,

    // head_branch 相同的 run 是一次檢查：全部 success 才算，用時是最早開始到最晚更新。參數同 readMergeGroupRuns。
    async getMergeCheckDurations(): Promise<number[]> {
      const r = (await get("GET /repos/{owner}/{repo}/actions/runs", {
        event: "merge_group",
        per_page: PER_PAGE,
      })) as Json;
      const checks = new Map<string, { start: number; end: number; passed: boolean }>();
      for (const x of (r.workflow_runs ?? []) as Json[]) {
        const branch = String(x.head_branch ?? "");
        const check = checks.get(branch) ?? { start: Infinity, end: -Infinity, passed: true };
        check.start = Math.min(check.start, Date.parse(String(x.run_started_at)));
        check.end = Math.max(check.end, Date.parse(String(x.updated_at)));
        if (x.conclusion !== "success") check.passed = false;
        checks.set(branch, check);
      }
      // 時間讀不懂的那一次 end - start 是 NaN，不算。
      return [...checks.values()]
        .filter((c) => c.passed && Number.isFinite(c.end - c.start))
        .sort((a, b) => b.start - a.start)
        .map((c) => c.end - c.start);
    },

    // 預設分支那一版的一個檔。請求層的條件式請求讓檔沒變時不耗額度（304）。
    async readDefaultBranchFile(path: SettingsPath): Promise<DefaultBranchFile> {
      const ref = await defaultBranch();
      const f = (await get("GET /repos/{owner}/{repo}/contents/{path}", { path, ref })) as Json;
      if (Array.isArray(f) || f.type !== "file" || typeof f.content !== "string" || typeof f.sha !== "string") {
        throw new Error(`${path} 不是一個檔案`);
      }
      return { content: Buffer.from(f.content, "base64").toString("utf8"), sha: f.sha };
    },

    // 設計稿：預設分支 docs/design/ 底下的一個檔。只有 404 與資料夾是 missing，其他錯誤丟例外。
    async readDesignFile(path: string): Promise<DesignFileResult> {
      if (!isDesignPath(path)) throw new Error("路徑不在設計稿資料夾");
      const ref = await defaultBranch();
      let f: Json;
      try {
        f = (await get("GET /repos/{owner}/{repo}/contents/{path}", { path, ref })) as Json;
      } catch (e) {
        if ((e as { status?: number } | null)?.status === 404) return { kind: "missing" };
        throw e;
      }
      if (Array.isArray(f) || f.type !== "file") return { kind: "missing" };
      if ((typeof f.size === "number" && f.size > MAX_DESIGN_BYTES) || typeof f.content !== "string") throw new Error("檔案太大");
      const data = new Uint8Array(Buffer.from(f.content, "base64"));
      if (data.length > MAX_DESIGN_BYTES) throw new Error("檔案太大");
      if (data.length === 0 && typeof f.size === "number" && f.size > 0) throw new Error("檔案太大");
      return { kind: "found", data };
    },

    // 設計稿資料夾的一層。只有 404、回檔案、沒有項目是 missing；其他錯誤丟例外。資料夾在前，同類照檔名排。
    async listDesignDir(path: string): Promise<DesignDirResult> {
      if (!isDesignPath(path) || !path.endsWith("/")) throw new Error("路徑不是設計稿資料夾");
      const ref = await defaultBranch();
      let f: Json;
      try {
        f = (await get("GET /repos/{owner}/{repo}/contents/{path}", { path: path.slice(0, -1), ref })) as Json;
      } catch (e) {
        if ((e as { status?: number } | null)?.status === 404) return { kind: "missing" };
        throw e;
      }
      if (!Array.isArray(f)) return { kind: "missing" };
      const entries: DesignDirEntry[] = [];
      for (const x of f as Json[]) {
        if (typeof x.name !== "string") continue;
        if (x.type === "file") entries.push({ name: x.name, type: "file" });
        else if (x.type === "dir") entries.push({ name: x.name, type: "dir" });
      }
      if (entries.length === 0) return { kind: "missing" };
      entries.sort((a, b) => (a.type === b.type ? (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) : a.type === "dir" ? -1 : 1));
      return { kind: "found", entries };
    },

    // 規格檔案的歷史版本：列動過這個路徑的 commit（最近 SPEC_VERSION_MAX 筆），
    // 每筆讀那一個 commit 裡這個檔案的 blob sha，再讀 blob。同一個 blob sha 只讀一次。只有 GET。
    async readSpecVersions(path: string, ref?: string): Promise<SpecVersion[]> {
      const branch = ref ?? (await defaultBranch());
      const commits = (await get("GET /repos/{owner}/{repo}/commits", {
        sha: branch,
        path,
        per_page: SPEC_VERSION_MAX,
      })) as Json[];
      const blobs = new Map<string, Promise<string>>();
      const versions = await Promise.all(
        commits.slice(0, SPEC_VERSION_MAX).map(async (c): Promise<SpecVersion | undefined> => {
          const detail = (await get("GET /repos/{owner}/{repo}/commits/{ref}", { ref: String(c.sha) })) as Json;
          const entry = ((detail.files ?? []) as Json[]).find((f) => f.filename === path);
          if (!entry || entry.status === "removed" || typeof entry.sha !== "string") return undefined;
          const blobSha = entry.sha;
          let content = blobs.get(blobSha);
          if (!content) {
            content = get("GET /repos/{owner}/{repo}/git/blobs/{file_sha}", { file_sha: blobSha }).then((b) =>
              Buffer.from(String((b as Json).content ?? ""), "base64").toString("utf8"),
            );
            blobs.set(blobSha, content);
          }
          return { at: String(c.commit?.committer?.date ?? ""), sha: blobSha, content: await content };
        }),
      );
      return versions.filter((v): v is SpecVersion => v !== undefined).reverse();
    },

    async listTasks(): Promise<IssueRef[]> {
      return toTasks(await getPagedConcurrent("GET /repos/{owner}/{repo}/issues", { state: "all" }));
    },

    // labels 是「全部都要有」，所以兩個標籤各讀一次。開的關的都要。
    async listUpgradeRequests(): Promise<UpgradeRequest[]> {
      const lists = await Promise.all(
        [UPGRADE_LABEL, UPGRADE_SKIP_LABEL].map((labels) =>
          getPagedConcurrent("GET /repos/{owner}/{repo}/issues", { state: "all", labels }),
        ),
      );
      const byNumber = new Map<number, UpgradeRequest>();
      for (const i of lists.flat()) {
        if (i.pull_request !== undefined) continue;
        const { number, state, labels, title, body } = toIssueRef(i);
        byNumber.set(number, { number, state, labels, title, body });
      }
      return [...byNumber.values()].sort((a, b) => a.number - b.number);
    },

    // 輪詢用：只讀 state=open，排掉 PR。
    async listOpenTasks(): Promise<IssueRef[]> {
      return toTasks(await getPagedConcurrent("GET /repos/{owner}/{repo}/issues", { state: "open" }));
    },

    // 增量清單用：只讀 state=closed 且 since 之後有變動的，排掉 PR。
    async listTasksSince(since: string): Promise<IssueRef[]> {
      return toTasks(await getPagedConcurrent("GET /repos/{owner}/{repo}/issues", { state: "closed", since }));
    },

    // 輪詢用：讀單筆。404 或 410 是 deleted；轉址（含轉到別的 repo）是 moved；編號其實是 PR 也是 deleted。其他錯誤丟例外。
    async getTask(number: number): Promise<GetTaskResult> {
      let data: Json;
      try {
        data = (await get("GET /repos/{owner}/{repo}/issues/{issue_number}", { issue_number: number })) as Json;
      } catch (e) {
        const status = (e as { status?: number } | null)?.status;
        if (status === 404 || status === 410) return { kind: "deleted" };
        if (status === 301 || status === 302 || status === 307 || status === 308) return { kind: "moved" };
        throw e;
      }
      if (typeof data.repository_url === "string" && !sameRepo(data.repository_url)) return { kind: "moved" };
      if (data.number !== undefined && data.number !== number) return { kind: "moved" };
      if (data.pull_request !== undefined) return { kind: "deleted" };
      const found = toIssueRef(data);
      // 升級與略過的請求不是任務。
      if (isUpgradeRequest(found.labels)) return { kind: "deleted" };
      return { kind: "found", issue: found };
    },

    // 四組讀取，同時發，全是 GET。任何一組失敗就整筆丟例外。只取 GitHub 的欄位，不看內文。
    // 每一個請求都過限流器，同時在飛不超過 MAX_RELATION_INFLIGHT。
    async getRelations(number: number): Promise<RawRelations> {
      const [issue, subs, blockers, timeline] = await Promise.all([
        limited("GET /repos/{owner}/{repo}/issues/{issue_number}", { issue_number: number }) as Promise<Json>,
        getPaged(
          "GET /repos/{owner}/{repo}/issues/{issue_number}/sub_issues",
          { issue_number: number },
          limited,
        ),
        getPaged(
          "GET /repos/{owner}/{repo}/issues/{issue_number}/dependencies/blocked_by",
          { issue_number: number },
          limited,
        ),
        getPaged(
          "GET /repos/{owner}/{repo}/issues/{issue_number}/timeline",
          { issue_number: number },
          limited,
        ),
      ]);

      const parent = parentOf(issue);

      const mentioned: number[] = [];
      for (const e of timeline) {
        if (e.event !== "cross-referenced") continue;
        const src = e.source?.issue;
        if (!src || src.pull_request !== undefined || !sameRepo(src.repository_url)) continue;
        if (src.number === number) continue;
        mentioned.push(src.number as number);
      }

      return {
        ...(parent !== undefined ? { parent } : {}),
        sub_issues: sortedUnique(subs.filter((s) => sameRepo(s.repository_url)).map((s) => s.number as number)),
        blocked_by: sortedUnique(blockers.filter((b) => sameRepo(b.repository_url)).map((b) => b.number as number)),
        mentioned_by: sortedUnique(mentioned),
      };
    },

    async getTimeline(number: number): Promise<TimelineEvent[]> {
      const events = await getPaged("GET /repos/{owner}/{repo}/issues/{issue_number}/timeline", {
        issue_number: number,
      });
      const out: TimelineEvent[] = [];
      for (const e of events) {
        const at = String(e.created_at);
        switch (e.event) {
          case "labeled":
          case "unlabeled":
            out.push({
              type: e.event,
              label: String(e.label?.name),
              at,
              actor: String(e.actor?.login ?? ""),
              ...(typeof e.id === "number" ? { id: e.id } : {}),
            });
            break;
          case "commented":
            out.push({
              type: "commented",
              body: e.body ?? "",
              at,
              actor: String(e.user?.login ?? e.actor?.login ?? ""),
              ...(typeof e.id === "number" ? { id: e.id } : {}),
            });
            break;
          case "cross-referenced":
            if (e.source?.issue?.pull_request !== undefined) {
              out.push({ type: "cross-referenced", pull_number: e.source.issue.number as number, at });
            }
            break;
          case "closed":
          case "reopened":
            out.push({ type: e.event, at, actor: String(e.actor?.login ?? "") });
            break;
        }
      }
      return out;
    },

    // 預設分支的佇列：一次 GraphQL 讀清單，一次 ruleset 判有沒有開。任何一步讀不到都是 unreadable，不是 off。
    async getMergeQueue(): Promise<QueueState> {
      try {
        const data = await graphql(QUEUE_LIST_QUERY, { owner, repo });
        const ref = data.repository?.defaultBranchRef;
        const branch = String(ref?.name ?? "");
        if (!branch) return { status: "unreadable", reason: "讀不到預設分支" };
        const rules = (await get("GET /repos/{owner}/{repo}/rules/branches/{branch}", { branch })) as Json[];
        if (!Array.isArray(rules)) return { status: "unreadable", reason: "讀不到分支規則" };
        if (!rules.some((r) => r?.type === "merge_queue")) return { status: "off" };
        const nodes = (data.repository?.mergeQueue?.entries?.nodes ?? []) as Json[];
        return {
          status: "ok",
          entries: nodes
            .filter((n) => typeof n?.pullRequest?.number === "number")
            .map((n) => ({
              pull: n.pullRequest.number as number,
              position: Number(n.position),
              state: String(n.state ?? ""),
              ...(typeof n.enqueuedAt === "string" ? { enqueued_at: n.enqueuedAt } : {}),
            })),
        };
      } catch (e) {
        return { status: "unreadable", reason: errText(e) };
      }
    },

    // 一個 PR 的經過：時間線事件一次、merge group 的 run 清單一次。run 讀不到只是不連 CI。
    async getQueueTrail(pull: number, sharedRuns?: Promise<MergeGroupRun[]>): Promise<QueueTrail> {
      try {
        const [data, runs] = await Promise.all([
          graphql(QUEUE_TRAIL_QUERY, { owner, repo, n: pull }),
          (sharedRuns ?? readMergeGroupRuns()).catch(() => [] as MergeGroupRun[]),
        ]);
        const nodes = (data.repository?.pullRequest?.timelineItems?.nodes ?? []) as Json[];
        const mergedAt: unknown = data.repository?.pullRequest?.mergedAt;
        const mark = `/pr-${pull}-`;
        const mine = runs
          .filter((r) => r.branch.includes(mark))
          .map((r) => ({ at: r.at, url: r.url }))
          .filter((r) => r.url !== "")
          .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
        const events: QueueEvent[] = nodes
          .map((n): QueueEvent => {
            const at = String(n.createdAt);
            const removed = n.__typename === "RemovedFromMergeQueueEvent";
            const reason = removed && n.reason != null ? String(n.reason) : null;
            const failed = reason !== null && reason.toLowerCase() === "failed_checks";
            const run = failed ? mine.find((r) => Date.parse(r.at) >= Date.parse(at)) : undefined;
            return { at, kind: removed ? "removed" : "enqueued", reason, ci_url: run?.url ?? null };
          })
          .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
        return {
          status: "ok",
          events,
          enqueued: events.filter((e) => e.kind === "enqueued").length,
          removed: events.filter((e) => e.kind === "removed").length,
          ...(typeof mergedAt === "string" ? { merged_at: mergedAt } : {}),
        };
      } catch (e) {
        return { status: "unreadable", reason: errText(e) };
      }
    },

    // 一個 PR 的細節：說明、檔案清單（分頁）、review 清單（分頁）。三讀只讀不寫，有一個失敗整個回 unreadable。
    async getPullDetail(pull: number): Promise<PullDetailResult> {
      try {
        const [p, files, reviews, comments] = await Promise.all([
          get("GET /repos/{owner}/{repo}/pulls/{pull_number}", { pull_number: pull }) as Promise<Json>,
          getPaged("GET /repos/{owner}/{repo}/pulls/{pull_number}/files", { pull_number: pull }),
          getPaged("GET /repos/{owner}/{repo}/pulls/{pull_number}/reviews", { pull_number: pull }),
          getPaged("GET /repos/{owner}/{repo}/issues/{issue_number}/comments", { issue_number: pull }),
        ]);
        const round_notes = comments
          .filter((c) => typeof c.body === "string" && isRoundNote(c.body))
          .map((c) => ({ body: String(c.body), at: String(c.created_at ?? "") }))
          .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
        let latest: { body: string; at: string } | null = null;
        for (const r of reviews) {
          if (r.state !== "CHANGES_REQUESTED") continue;
          const at = String(r.submitted_at ?? "");
          if (latest === null || Date.parse(at) >= Date.parse(latest.at)) latest = { body: r.body ?? "", at };
        }
        return {
          number: pull,
          status: "ok",
          body: typeof p.body === "string" ? p.body : "",
          files: files.map((f) => ({
            path: String(f.filename),
            additions: Number(f.additions ?? 0),
            deletions: Number(f.deletions ?? 0),
            anchor: pullFileAnchor(String(f.filename)),
          })),
          change_request: latest,
          round_notes,
        };
      } catch (e) {
        return { number: pull, status: "unreadable", kind: classifyPullError(e), reason: errText(e) };
      }
    },

    async listPulls(onProgress?: OnProgress): Promise<PullInfo[]> {
      const pulls = await getPaged("GET /repos/{owner}/{repo}/pulls", { state: "all" });
      onProgress?.(0, pulls.length);
      let done = 0;
      return Promise.all(
        pulls.map(async (p) => {
          const pull = await toPull(p);
          onProgress?.(++done, pulls.length);
          return pull;
        }),
      );
    },

    // 輪詢用：清單照打，細節問 memo。開著的 PR 的細節 memo 不存（CI 狀態不會動 updated_at）。
    async listPullsLight(memo: PullMemo): Promise<PullInfo[]> {
      return pullsViaMemo(await getPagedConcurrent("GET /repos/{owner}/{repo}/pulls", { state: "all" }), memo);
    },

    // 增量讀：最近更新由新到舊。給 stopBefore 時，每一頁讀完看最後一筆的 updated_at，
    // 嚴格比 stopBefore 舊就不再讀下一頁（這一頁照留）。沒給就從頭讀完，其餘頁同時發。
    async listPullsUpdated(memo: PullMemo, stopBefore?: string): Promise<PullInfo[]> {
      const route = "GET /repos/{owner}/{repo}/pulls";
      const params = { state: "all", sort: "updated", direction: "desc" };
      if (stopBefore === undefined) return pullsViaMemo(await getPagedConcurrent(route, params), memo);
      const all: Json[] = [];
      for (let page = 1; page <= MAX_PAGES; page++) {
        const data = (await get(route, { ...params, per_page: PER_PAGE, page })) as Json[];
        all.push(...data);
        if (data.length < PER_PAGE) break;
        const lastAt = data[data.length - 1]?.updated_at;
        if (typeof lastAt === "string" && Date.parse(lastAt) < Date.parse(stopBefore)) break;
      }
      return pullsViaMemo(all, memo);
    },

    // 輪詢用：同 listPullsLight，只讀 state=open。
    async listOpenPullsLight(memo: PullMemo): Promise<PullInfo[]> {
      return pullsViaMemo(await getPaged("GET /repos/{owner}/{repo}/pulls", { state: "open" }), memo);
    },

    async getPull(number: number): Promise<PullInfo | undefined> {
      const p = await getPullRaw(number);
      return p ? toPull(p) : undefined;
    },

    // 單筆讀取：分支 task/<n> 的 PR 一次請求；沒有才靠時間軸的交叉引用找內文寫了關掉這一筆的。
    // 兩邊都交給 matchPulls，結果與「讀全部 PR 再 matchPulls」相同。
    async listPullsForTask(number: number): Promise<PullInfo[]> {
      const byBranch = (await getPaged("GET /repos/{owner}/{repo}/pulls", {
        state: "all",
        head: `${owner}:task/${number}`,
      })) as Json[];
      if (byBranch.length > 0) {
        return matchPulls(number, await Promise.all(byBranch.map((p) => toPull(p))));
      }
      const timeline = await source.getTimeline(number);
      const refs = [...new Set(timeline.flatMap((e) => (e.type === "cross-referenced" ? [e.pull_number] : [])))];
      const found = await Promise.all(refs.map((n) => getPullRaw(n)));
      const pulls = await Promise.all(found.filter((p): p is Json => p !== undefined).map((p) => toPull(p)));
      return matchPulls(number, pulls);
    },

    // CI：只有 GET。一個分支一次請求。
    async listCiRuns(branch: string): Promise<CiRun[]> {
      const r = (await get("GET /repos/{owner}/{repo}/actions/runs", { branch, per_page: PER_PAGE })) as Json;
      return ((r.workflow_runs ?? []) as Json[]).map((x) => ({
        id: Number(x.id),
        workflow: String(x.name ?? ""),
        status: x.status === "completed" ? "completed" : x.status === "in_progress" ? "in_progress" : "queued",
        conclusion: typeof x.conclusion === "string" ? x.conclusion : null,
        at: String(x.created_at ?? ""),
        url: String(x.html_url ?? ""),
        head_sha: String(x.head_sha ?? ""),
      }));
    },

    async listCiJobs(runId: number): Promise<CiJob[]> {
      const r = (await get("GET /repos/{owner}/{repo}/actions/runs/{run_id}/jobs", { run_id: runId, per_page: PER_PAGE })) as Json;
      return ((r.jobs ?? []) as Json[]).map((j) => {
        const failed = ((j.steps ?? []) as Json[]).find((s) => s.conclusion === "failure");
        return {
          id: Number(j.id),
          name: String(j.name ?? ""),
          status: String(j.status ?? ""),
          conclusion: typeof j.conclusion === "string" ? j.conclusion : null,
          ...(typeof j.started_at === "string" ? { started_at: j.started_at } : {}),
          ...(typeof j.completed_at === "string" ? { completed_at: j.completed_at } : {}),
          url: String(j.html_url ?? ""),
          ...(failed ? { failed_step: String(failed.name ?? "") } : {}),
        };
      });
    },

    async listPullCommits(pull: number): Promise<PullCommit[]> {
      const rows = (await get("GET /repos/{owner}/{repo}/pulls/{pull_number}/commits", { pull_number: pull, per_page: PER_PAGE })) as Json[];
      return rows.map((c) => ({
        sha: String(c.sha ?? ""),
        message: String(c.commit?.message ?? ""),
        at: String(c.commit?.committer?.date ?? c.commit?.author?.date ?? ""),
        url: String(c.html_url ?? ""),
      }));
    },

    async getJobLog(jobId: number): Promise<string> {
      const text = await get("GET /repos/{owner}/{repo}/actions/jobs/{job_id}/logs", { job_id: jobId });
      return typeof text === "string" ? text : "";
    },

    async getBlocking(number: number): Promise<number[]> {
      const rows = await getPaged("GET /repos/{owner}/{repo}/issues/{issue_number}/dependencies/blocking", {
        issue_number: number,
      });
      return sortedUnique(rows.filter((b) => sameRepo(b.repository_url)).map((b) => b.number as number));
    },

    async getDiff(number: number): Promise<string | undefined> {
      try {
        const data = await get("GET /repos/{owner}/{repo}/pulls/{pull_number}", {
          pull_number: number,
          headers: { accept: "application/vnd.github.diff" },
        });
        return String(data);
      } catch (e) {
        if (isNotFound(e)) return undefined;
        throw e;
      }
    },

    async listSpecFiles(onProgress?: OnProgress): Promise<SpecFile[]> {
      const ref = await defaultBranch();
      const entries: Json[] = [];
      await listSpecTree("specs", ref, entries);
      await listSpecTree("docs/update-log", ref, entries);
      onProgress?.(0, entries.length);
      let done = 0;
      const contents = await readAllBySha(
        entries,
        (e) => String(e.sha),
        async (e) => {
          const f = (await limited("GET /repos/{owner}/{repo}/contents/{path}", { path: e.path, ref })) as Json;
          return Buffer.from(String(f.content ?? ""), "base64").toString("utf8");
        },
        () => onProgress?.(++done, entries.length),
      );
      const out: SpecFile[] = entries.map((e, i) => ({
        path: String(e.path),
        content: contents[i] as string,
        sha: String(e.sha),
      }));
      return overlaySpecBranches(out, ref, new Map());
    },

    // 輪詢用：預設分支一次、git/trees 遞迴一次。sha 在 known 裡的不再讀內容，其餘各讀一次。
    async listSpecFilesLight(known: ReadonlyMap<string, string>): Promise<SpecFile[]> {
      const ref = await defaultBranch();
      const tree = (await get("GET /repos/{owner}/{repo}/git/trees/{tree_sha}", {
        tree_sha: ref,
        recursive: "1",
      })) as Json;
      if (tree.truncated) return source.listSpecFiles();
      const entries = ((tree.tree ?? []) as Json[]).filter(
        (e) => e.type === "blob" && (String(e.path).startsWith("specs/") || String(e.path).startsWith("docs/update-log/")),
      );
      const contents = await readAllBySha(
        entries,
        (e) => String(e.sha),
        (e) => readBlob(String(e.sha), known),
      );
      const out: SpecFile[] = entries.map((e, i) => ({
        path: String(e.path),
        content: contents[i] as string,
        sha: String(e.sha),
      }));
      return overlaySpecBranches(out, ref, known);
    },

    // 證據檔從本機讀，找不到就是沒有，不回頭問 GitHub。
    async listEvidence(number: number, commit?: string): Promise<EvidenceFile[]> {
      return localEvidence ? localEvidence.list(number, commit) : [];
    },

    async readEvidence(number: number, path: string): Promise<EvidenceBlob | undefined> {
      return localEvidence?.read(number, path);
    },
  };
  return source;
}
