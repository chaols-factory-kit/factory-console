import { createHash } from "node:crypto";
import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { matchPulls } from "../line/pull.ts";
import { listDirCached, readBytesCached, readJsonCached, readTextCached } from "../local/fs-cache.ts";
import { isDesignPath } from "../../shared/design-paths.ts";
import type { DesignDirEntry, SpecVersion } from "../../shared/model.ts";
import { pullFileAnchor } from "../../shared/pull-detail.ts";
import type { QueueEntry, QueueEvent } from "../../shared/queue.ts";
import { isUpgradeRequest } from "../../shared/scaffold-diff.ts";
import { readSeedScaffold } from "./seed-scaffold.ts";
import { readSeedIssue, readSeedIssues, readSeedPullDetail, readSeedPulls, type SeedIssue, type SeedPull } from "./seed-data.ts";
import { seedPng } from "./seed-png.ts";
import type { CiJob, CiRun, PullCommit, DefaultBranchFile, DesignDirResult, DesignFileResult, EvidenceBlob, EvidenceFile, IssueRef, PullInfo, RawRelations, ReadSource, SpecFile, TimelineEvent } from "./types.ts";

export type { SeedIssue, SeedPull, SeedPullDetailEntry } from "./seed-data.ts";

interface SeedQueueFile {
  entries?: QueueEntry[];
  // 鍵是 PR 編號。沒有的 PR 從沒進過佇列。
  trails?: Record<string, QueueEvent[]>;
  // PR 編號 → 合併時間。模擬「清單還寫開著、讀經過時已經合併」。
  merged?: Record<string, string>;
}

interface SeedCiFile {
  // 鍵是分支名。
  runs?: Record<string, (CiRun & { jobs?: CiJob[] })[]>;
  // 鍵是 PR 編號。
  commits?: Record<string, PullCommit[]>;
  // 鍵是 job 編號。
  logs?: Record<string, string>;
}

// 預覽 ?seed-fail=queue：佇列清單與經過都讀不到。只放在 seed 這一側，github.ts 叫不到它。
// 訊息寫死，不含路徑與憑證。
export function failSeedQueue(reader: ReadSource): ReadSource {
  const reason = "預覽模擬的佇列讀取失敗";
  return {
    ...reader,
    async getMergeQueue() {
      return { status: "unreadable", reason };
    },
    async getQueueTrail() {
      return { status: "unreadable", reason };
    },
    async getMergeGroupRuns() {
      return [];
    },
  };
}

// 預覽 ?seed-fail=pull-detail：這一個 PR 的細節讀不到，別的 PR 不受影響。
export const SEED_FAIL_PULL_DETAIL = 207;

// 只放在 seed 這一側，github.ts 叫不到它。訊息寫死，不含路徑與憑證。
export function failSeedPullDetail(reader: ReadSource): ReadSource {
  return {
    ...reader,
    async getPullDetail(pull) {
      if (pull !== SEED_FAIL_PULL_DETAIL) return reader.getPullDetail(pull);
      return { number: pull, status: "unreadable", kind: "network", reason: "預覽模擬的 PR 細節讀取失敗" };
    },
  };
}

// 回快取的原物件。回傳值不可改：要交給呼叫端的，在交出去的地方用 copyOut 複製那一筆。
function readJson<T>(path: string): T {
  return readJsonCached<T>(path) as T;
}

// 交給呼叫端的資料只複製要回傳的那一筆，呼叫端改它不會動到快取。
function copyOut<T>(value: T): T {
  return structuredClone(value);
}

function sha1(text: string): string {
  return createHash("sha1").update(text).digest("hex");
}

function walk(dir: string, rel = ""): string[] {
  if (!existsSync(dir)) return [];
  const out: string[] = [];
  for (const name of listDirCached(dir).names) {
    const r = rel ? `${rel}/${name}` : name;
    if (statSync(join(dir, name)).isDirectory()) out.push(...walk(join(dir, name), r));
    else out.push(r);
  }
  return out;
}

// 預覽變化檔的 close_spec_gates：把 spec.json 裡 generated 的那幾道改成已核准。
// 只放在 seed 這一側，github.ts 與真實資料的路徑叫不到它。
// 不是 spec.json、壞掉、issue 不在名單裡的原樣回。
function closeGates(files: SpecFile[], numbers: ReadonlySet<number>): SpecFile[] {
  if (numbers.size === 0) return files;
  return files.map((f) => {
    if (!/^specs\/[^/]+\/spec\.json$/.test(f.path)) return f;
    try {
      const json = JSON.parse(f.content) as { issue?: unknown; approvals?: Record<string, { generated?: unknown; approved?: unknown } | undefined> };
      if (typeof json.issue !== "number" || !numbers.has(json.issue) || typeof json.approvals !== "object" || json.approvals === null) return f;
      for (const a of Object.values(json.approvals)) if (a?.generated === true) a.approved = true;
      const content = JSON.stringify(json, null, 2);
      return { ...f, content, sha: sha1(content) };
    } catch {
      return f;
    }
  });
}

export function closeSpecGates(reader: ReadSource, numbers: ReadonlySet<number>): ReadSource {
  if (numbers.size === 0) return reader;
  const light = reader.listSpecFilesLight?.bind(reader);
  return {
    ...reader,
    async listSpecFiles(onProgress) {
      return closeGates(await reader.listSpecFiles(onProgress), numbers);
    },
    ...(light ? { listSpecFilesLight: async (known: ReadonlyMap<string, string>) => closeGates(await light(known), numbers) } : {}),
  };
}

// 尺寸檔：證據資料夾裡的 <圖名>.size.json，內容是 { width, height }。
// 圖檔不在而尺寸檔在，預覽就照尺寸產一張 PNG 當成那張圖。
const SIZE_SUFFIX = ".size.json";

function sizedPng(sizeFile: string): Uint8Array {
  const { width, height } = readJson<{ width: number; height: number }>(sizeFile);
  return seedPng(width, height);
}

// 這份 spec.json 寫的任務編號。沒有檔、壞掉、沒寫編號回 undefined。
function specIssue(path: string): number | undefined {
  if (!existsSync(path)) return undefined;
  try {
    const json = JSON.parse(readTextCached(path)) as { issue?: unknown } | null;
    return typeof json?.issue === "number" ? json.issue : undefined;
  } catch {
    return undefined;
  }
}

// 讀 seed/ 的來源。回的形狀跟 github.ts 一樣。每一次呼叫重讀。
// delayMs：預覽用。每讀一筆（PR、規格檔案、時間線、關係）等那麼多毫秒，讀取畫面才錄得到。
// only：預覽用。只看得到這幾筆任務，其他任務、PR、規格、更新日誌當作不存在，不讀內容、不等 delayMs。
export function createSeedSource(seedDir: string, opts: { delayMs?: number; only?: ReadonlySet<number> } = {}): ReadSource {
  const delayMs = opts.delayMs ?? 0;
  const only = opts.only;
  const pause = (): Promise<void> => (delayMs > 0 ? new Promise((r) => setTimeout(r, delayMs)) : Promise.resolve());
  const shown = (number: number): boolean => only === undefined || only.has(number);
  const issue = (number: number) => (shown(number) ? readSeedIssue(seedDir, number) : undefined);
  const issues = (): SeedIssue[] =>
    only === undefined ? readSeedIssues(seedDir) : [...only].sort((a, b) => a - b).flatMap((n) => issue(n) ?? []);
  // 算得上任務的：還沒出現的不算，升級與略過的請求不算（跟 github.ts 一樣）。
  const isTask = (i: SeedIssue): boolean => i.hidden_until === undefined && !isUpgradeRequest(i.labels);
  const tasks = (): SeedIssue[] => issues().filter(isTask);
  // 配得上看得到的任務的 PR。
  const pulls = (): SeedPull[] => {
    const all = readSeedPulls(seedDir);
    if (only === undefined) return all;
    const matched = new Set([...only].flatMap((n) => matchPulls(n, all).map((p) => p.number)));
    return all.filter((p) => matched.has(p.number));
  };
  const shownPull = (number: number): boolean => only === undefined || pulls().some((p) => p.number === number);
  const shownSpec = (feature: string): boolean => {
    if (only === undefined) return true;
    const number = specIssue(join(seedDir, "specs", feature, "spec.json"));
    return number !== undefined && only.has(number);
  };
  const shownUpdateLog = (rel: string): boolean => {
    if (only === undefined) return true;
    const m = /^(\d+)\.json$/.exec(rel);
    return m !== null && only.has(Number(m[1]));
  };
  const evidenceDir = (number: number) => join(seedDir, "evidence", `pr-${number}`);
  const evidenceNames = (number: number): string[] => (shownPull(number) ? walk(evidenceDir(number)) : []);
  const toRef = ({ timeline: _t, relations, relations_fail: _f, hidden_until: _h, ...issue }: SeedIssue): IssueRef =>
    copyOut({
      ...issue,
      ...(typeof relations?.parent === "number" ? { parent: relations.parent } : {}),
      updated_at: issue.updated_at ?? issue.created_at,
    });
  const queueFile = (): SeedQueueFile | undefined => {
    const path = join(seedDir, "merge-queue.json");
    return existsSync(path) ? readJson<SeedQueueFile>(path) : undefined;
  };
  const ciFile = (): SeedCiFile | undefined => {
    const path = join(seedDir, "ci.json");
    return existsSync(path) ? readJson<SeedCiFile>(path) : undefined;
  };
  const strip = ({ diff: _diff, ...pull }: SeedPull): PullInfo => copyOut(pull);

  const source: ReadSource = {
    // 預覽：seed/factory/gates.json 與 seed/factory/factory-<variant>.json。variant 只認小寫字母、數字與連字號。
    async readDefaultBranchFile(path, variant = "legacy"): Promise<DefaultBranchFile> {
      let file: string;
      if (path === ".factory/gates.json") file = "gates.json";
      else if (/^[a-z0-9-]+$/.test(variant)) file = `factory-${variant}.json`;
      else throw new Error(`預覽沒有這一種 factory.json：${variant}`);
      const full = join(seedDir, "factory", file);
      if (!existsSync(full)) throw new Error(`預覽沒有這一種 factory.json：${variant}`);
      const content = readTextCached(full);
      return { content, sha: sha1(content) };
    },
    // 預覽：docs/design/<x> 對到 seed/design/<x>。檔不在是 missing；路徑含 seed-fail/ 模擬讀取失敗。
    async readDesignFile(path): Promise<DesignFileResult> {
      if (!isDesignPath(path)) throw new Error("路徑不在設計稿資料夾");
      const rel = path.slice("docs/design/".length);
      // 訊息寫死，不含路徑與憑證。
      if (rel.split("/").includes("seed-fail")) throw new Error("預覽模擬的設計稿讀取失敗");
      const root = join(seedDir, "design");
      if (!walk(root).includes(rel)) return { kind: "missing" };
      return { kind: "found", data: new Uint8Array(readBytesCached(join(root, rel))) };
    },
    // 預覽：docs/design/<x>/ 對到 seed/design/<x>/ 的一層。沒有項目是 missing；路徑含 seed-fail/ 模擬讀取失敗。
    async listDesignDir(path): Promise<DesignDirResult> {
      if (!isDesignPath(path) || !path.endsWith("/")) throw new Error("路徑不是設計稿資料夾");
      const rel = path.slice("docs/design/".length);
      // 訊息寫死，不含路徑與憑證。
      if (rel.split("/").includes("seed-fail")) throw new Error("預覽模擬的設計稿讀取失敗");
      const files = walk(join(seedDir, "design")).filter((f) => f.startsWith(rel));
      const seen = new Map<string, "file" | "dir">();
      for (const f of files) {
        const parts = f.slice(rel.length).split("/");
        const name = parts[0] as string;
        seen.set(name, parts.length > 1 ? "dir" : "file");
      }
      const entries: DesignDirEntry[] = [...seen].map(([name, type]) => ({ name, type }));
      if (entries.length === 0) return { kind: "missing" };
      entries.sort((a, b) => (a.type === b.type ? (a.name < b.name ? -1 : a.name > b.name ? 1 : 0) : a.type === "dir" ? -1 : 1));
      return { kind: "found", entries };
    },
    // 預覽：specs/<功能>/<檔> 的歷史版本寫死在 seed/spec-versions/<功能>/<檔>.json（由舊到新）。沒有那個檔就讀不到。
    async readSpecVersions(path): Promise<SpecVersion[]> {
      const m = /^specs\/([A-Za-z0-9][A-Za-z0-9._-]*)\/([A-Za-z0-9.]+)$/.exec(path);
      const full = m ? join(seedDir, "spec-versions", m[1] as string, `${m[2] as string}.json`) : "";
      // 訊息寫死，不含路徑。
      if (!m || !shownSpec(m[1] as string) || !existsSync(full)) throw new Error("預覽沒有這一份的歷史版本");
      return copyOut(readJson<SpecVersion[]>(full));
    },
    async listTasks() {
      return tasks().map(toRef);
    },
    async listOpenTasks() {
      return tasks().filter((i) => i.state === "open").map(toRef);
    },
    async getTask(number) {
      const found = issue(number);
      return found && isTask(found) ? { kind: "found", issue: toRef(found) } : { kind: "deleted" };
    },
    // 預覽的升級任務跟著情境檔走，這裡回沒帶 ?seed-scaffold= 的那一份。
    async listUpgradeRequests() {
      return readSeedScaffold(seedDir, "available")?.requests ?? [];
    },
    async listHiddenTasks() {
      return issues().filter((i) => i.hidden_until !== undefined).map(toRef);
    },
    async getRelations(number): Promise<RawRelations> {
      if (!shown(number)) return { sub_issues: [], blocked_by: [], mentioned_by: [] };
      await pause();
      const found = issue(number);
      // 訊息寫死，不含路徑與憑證。
      if (found?.relations_fail === true) throw new Error("預覽模擬的關係讀取失敗");
      const r = found?.relations;
      const nums = (v: unknown): number[] => (Array.isArray(v) ? v.filter((n): n is number => typeof n === "number") : []);
      return {
        ...(typeof r?.parent === "number" ? { parent: r.parent } : {}),
        sub_issues: nums(r?.sub_issues),
        blocked_by: nums(r?.blocked_by),
        mentioned_by: nums(r?.mentioned_by),
      };
    },
    async getTimeline(number) {
      if (!shown(number)) return [];
      await pause();
      const found = issue(number);
      if (!found) return [];
      // 時間線很長的任務放在 seed/timeline/<編號>.json，任務資料裡的 timeline 留空。
      const file = join(seedDir, "timeline", `${number}.json`);
      if (found.timeline.length === 0 && existsSync(file)) return copyOut(readJson<TimelineEvent[]>(file));
      return copyOut(found.timeline);
    },
    async listPulls(onProgress) {
      const all = pulls().map(strip);
      onProgress?.(0, all.length);
      for (let i = 0; i < all.length; i++) {
        await pause();
        onProgress?.(i + 1, all.length);
      }
      return all;
    },
    async getPull(number) {
      const p = pulls().find((x) => x.number === number);
      return p ? strip(p) : undefined;
    },
    async listPullsForTask(number) {
      return shown(number) ? matchPulls(number, pulls().map(strip)) : [];
    },
    // 照整包算，只回編號，跟 getRelations 回清單外的編號一致。
    async getBlocking(number) {
      await pause();
      const out = readSeedIssues(seedDir)
        .filter((i) => Array.isArray(i.relations?.blocked_by) && (i.relations.blocked_by as unknown[]).includes(number))
        .map((i) => i.number);
      return [...new Set(out)].sort((a, b) => a - b);
    },
    async getDiff(number) {
      return pulls().find((x) => x.number === number)?.diff;
    },
    // 預覽的佇列資料在 seed/merge-queue.json。檔不在就當預覽沒開佇列、沒有經過。
    async getMergeQueue() {
      const f = queueFile();
      return f ? { status: "ok", entries: copyOut((f.entries ?? []).filter((e) => shownPull(e.pull))) } : { status: "off" };
    },
    async getMergeGroupRuns() {
      return [];
    },
    // 預覽的佇列檢查用時在 seed/merge-checks.json，新的在前。檔不在回空清單。
    async getMergeCheckDurations() {
      const path = join(seedDir, "merge-checks.json");
      return existsSync(path) ? copyOut(readJson<{ durations_ms?: number[] }>(path).durations_ms ?? []) : [];
    },
    // 預覽的 CI 與 commit 在 seed/ci.json。檔不在就當沒有。
    async listCiRuns(branch) {
      if (only !== undefined && !pulls().some((p) => p.branch === branch)) return [];
      return copyOut((ciFile()?.runs?.[branch] ?? []).map(({ jobs: _jobs, ...run }) => run));
    },
    async listCiJobs(runId) {
      const all = Object.values(ciFile()?.runs ?? {}).flat();
      return copyOut(all.find((r) => r.id === runId)?.jobs ?? []);
    },
    async listPullCommits(pull) {
      if (!shownPull(pull)) return [];
      return copyOut(ciFile()?.commits?.[String(pull)] ?? []);
    },
    async getJobLog(jobId) {
      return ciFile()?.logs?.[String(jobId)] ?? "";
    },
    async getQueueTrail(pull) {
      const file = shownPull(pull) ? queueFile() : undefined;
      const events = copyOut(file?.trails?.[String(pull)] ?? []);
      const mergedAt = file?.merged?.[String(pull)];
      return {
        status: "ok",
        events,
        enqueued: events.filter((e) => e.kind === "enqueued").length,
        removed: events.filter((e) => e.kind === "removed").length,
        ...(mergedAt !== undefined ? { merged_at: mergedAt } : {}),
      };
    },
    // 預覽的 PR 細節由 seed-data 模組讀。沒有那一筆的 PR 當作說明空、沒改檔案、沒被要求修改。
    async getPullDetail(pull) {
      const entry = shownPull(pull) ? readSeedPullDetail(seedDir, pull) : undefined;
      const gen = entry?.files_generated;
      const raw = gen
        ? Array.from({ length: gen.count }, (_, i) => ({ path: `${gen.dir}File${String(i + 1).padStart(3, "0")}${gen.ext}`, additions: i + 1, deletions: i % 7 }))
        : (entry?.files ?? []);
      return {
        number: pull,
        status: "ok",
        body: entry?.body ?? "",
        files: raw.map((f) => ({ ...f, anchor: pullFileAnchor(f.path) })),
        change_request: entry?.change_request ? copyOut(entry.change_request) : null,
        round_notes: copyOut(entry?.round_notes ?? []),
      };
    },
    async listSpecFiles(onProgress): Promise<SpecFile[]> {
      // specs/ 與 docs/update-log/ 兩處。後者在 seed/update-log/。
      const roots = [
        { dir: join(seedDir, "specs"), prefix: "specs" },
        { dir: join(seedDir, "update-log"), prefix: "docs/update-log" },
      ];
      // 有 only 時先濾檔名再讀：讀取進度的筆數是挑過的數。資料夾看不看得到只問一次。
      const specs = new Map<string, boolean>();
      const keep = (prefix: string, rel: string): boolean => {
        if (only === undefined) return true;
        if (prefix !== "specs") return shownUpdateLog(rel);
        const [feature, ...rest] = rel.split("/");
        if (rest.length === 0) return false;
        const known = specs.get(feature as string) ?? shownSpec(feature as string);
        specs.set(feature as string, known);
        return known;
      };
      const found = roots.flatMap((r) => walk(r.dir).filter((rel) => keep(r.prefix, rel)).map((rel) => ({ ...r, rel })));
      onProgress?.(0, found.length);
      const out: SpecFile[] = [];
      for (const f of found) {
        await pause();
        const content = readTextCached(join(f.dir, f.rel));
        out.push({ path: `${f.prefix}/${f.rel}`, content, sha: sha1(content) });
        onProgress?.(out.length, found.length);
      }
      return out;
    },
    // 輪詢用。讀檔，不暫存，所以不看 known。
    async listSpecFilesLight(): Promise<SpecFile[]> {
      return source.listSpecFiles();
    },
    // 第二個參數（commit）接受並忽略。
    async listEvidence(number, _commit?): Promise<EvidenceFile[]> {
      const dir = evidenceDir(number);
      const names = evidenceNames(number);
      return names.flatMap((name) => {
        if (!name.endsWith(SIZE_SUFFIX)) return [{ name, size: statSync(join(dir, name)).size }];
        const image = name.slice(0, -SIZE_SUFFIX.length);
        // 實際的圖檔在就只列它。
        return names.includes(image) ? [] : [{ name: image, size: sizedPng(join(dir, name)).length }];
      });
    },
    async readEvidence(number, path): Promise<EvidenceBlob | undefined> {
      const segments = path.split("/");
      if (segments.some((s) => s === "" || s === "." || s === ".." || s.includes("\\"))) return undefined;
      const dir = evidenceDir(number);
      const names = evidenceNames(number);
      const name = segments[segments.length - 1] as string;
      if (names.includes(path)) return { name, data: new Uint8Array(readBytesCached(join(dir, path))) };
      if (!names.includes(`${path}${SIZE_SUFFIX}`)) return undefined;
      return { name, data: sizedPng(join(dir, `${path}${SIZE_SUFFIX}`)) };
    },
  };
  return source;
}
