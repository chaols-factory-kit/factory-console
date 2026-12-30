// 送得出去的 GitHub 事件，全部在這裡，一共二十個。表外的不送。
// 二十個是加了 createUpgradeRequest、createSkipRequest、confirmUpgrade（scaffold-diff 子任務 2）。
// 十七個是加了 createOuterTask 與 addOuterLabel（outer-loop-page 子任務 4）。
// 十五個是加了 addRerunLabel（rerun-all-stations 第 1 塊，取代 removeStatusLabel）。
// 十四個是加了 setTaskBody（triage-middle-states 第 2 塊，「開始」改內文）。stripParkedLine 只處理字串，不送事件。
// 原本七個，加 commitFactoryJson（控制台第一次寫預設分支），
// 再加 setGateLabels 與 markReviewed（factory-settings 第 3 塊；task-decide-mode 子任務 4 改成一次寫多張），
// 再加 closeTask（wont-do-box 第 1 塊），
// 再加 commitFeedback（plan-annotate 第 3 塊，一個 commit 放標註用的圖），
// 再加 commitEvidenceMarks（media-annotate 第 2 塊，證據標示圖放進 feedback/<任務編號> 分支）。
// 沒有一個一次作用在兩筆任務或兩個 PR 上。簽名裡沒有 repo，repo 綁在 EventContext 裡。
import type { EventResult } from "../../shared/model.ts";
import { OUTER_ACTION_LABEL, OUTER_LABEL } from "../../shared/outer-loop.ts";
import { UPGRADE_CONFIRM_LABEL, UPGRADE_LABEL, UPGRADE_SKIP_LABEL } from "../../shared/scaffold-diff.ts";
import { matchPulls, toPullRequest } from "../line/pull.ts";
import type { EventContext } from "./context.ts";
import { locateSpecBranch } from "../source/spec-branch.ts";
import { gateSettingLabels, parseGateLabel, planWrite } from "../../shared/gate-labels.ts";
import { isValue, parseGatesFile } from "../settings/gates.ts";
import { readSettings } from "../settings/read.ts";
import { failure, IN_QUEUE, KIND_LABELS, STALE, STATUS_LABELS, swapLabel, type SwapArgs } from "./labels.ts";
import { patch, type MachineSlots } from "./factoryJson.ts";

type Data = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

const urlOf = (data: unknown, path: (d: Data) => unknown): EventResult => {
  const u = path((data ?? {}) as Data);
  return typeof u === "string" ? { ok: true, url: u } : { ok: true };
};

// 模式標籤與看過了的標籤名稱只從預設分支的 gates.json 讀，這裡不寫死。
// 讀不到模式就回失敗，不猜。
async function gateLabels(ctx: EventContext): Promise<{ ok: true; presets: string[]; reviewed: string } | { ok: false; error: string }> {
  const s = await readSettings(ctx.reader);
  if (s.presets.length === 0 || s.reviewed_label === "") {
    return { ok: false, error: `讀不到 gates.json，不送。${s.error ?? ""}`.trim() };
  }
  return { ok: true, presets: s.presets.map((p) => p.label), reviewed: s.reviewed_label };
}

async function issueNow(ctx: EventContext, issue: number): Promise<{ state: string; labels: string[] }> {
  const data = (await ctx.request("GET /repos/{owner}/{repo}/issues/{issue_number}", { issue_number: issue })).data as {
    state?: string;
    labels?: (string | { name?: string })[];
  };
  return {
    state: data.state ?? "open",
    labels: (data.labels ?? []).map((l) => (typeof l === "string" ? l : String(l.name))),
  };
}

// 1. 開任務：建 issue。不給 labels 就不帶任何標籤；給了只收模式標籤，而且最多一個。
export async function createTask(
  ctx: EventContext,
  a: { title: string; body: string; labels?: string[] },
): Promise<EventResult> {
  try {
    const labels = a.labels ?? [];
    if (labels.length > 0) {
      const known = await gateLabels(ctx);
      if (!known.ok) return known;
      const bad = labels.find((l) => !known.presets.includes(l));
      if (bad !== undefined) return { ok: false, error: `不認得的標籤：${bad}。開任務只收模式標籤` };
      if (new Set(labels).size > 1) return { ok: false, error: "開任務最多帶一個模式標籤" };
    }
    const { data } = await ctx.request("POST /repos/{owner}/{repo}/issues", {
      title: a.title,
      body: a.body,
      ...(labels.length > 0 ? { labels: [...new Set(labels)] } : {}),
    });
    return urlOf(data, (d) => d.html_url);
  } catch (e) {
    return failure(e);
  }
}

const CHANGED_BY_OTHERS = "別人先改了";
const HALF_WRITTEN = "只改了一半";

// 8. 換單一任務的關卡設定標籤（模式或逐關）。add 是寫完該帶的那幾張，空的是「照預設」。
// 要貼的一次貼上，舊的照 planWrite 的順序一張一張撕：途中沒有一格比改之前與改之後兩者都鬆。
// seen 是畫面看到的關卡設定標籤，跟 GitHub 現在的不同就不送。已關掉的任務拒絕。
export async function setGateLabels(ctx: EventContext, a: { issue: number; seen: string[]; add: string[] }): Promise<EventResult> {
  try {
    const s = await readSettings(ctx.reader);
    if (s.presets.length === 0) return { ok: false, error: `讀不到 gates.json，不送。${s.error ?? ""}`.trim() };
    const isSetting = (l: string): boolean => gateSettingLabels([l], s).length > 0;
    const badAdd = a.add.find((l) => !isSetting(l) || parseGateLabel(l, s) === "bad");
    const stray = badAdd ?? a.seen.find((l) => !isSetting(l));
    if (stray !== undefined) return { ok: false, error: `不認得的標籤：${stray}` };

    const now = await issueNow(ctx, a.issue);
    if (now.state !== "open") return { ok: false, error: `任務 #${a.issue} 已經關掉，不改模式` };
    const onNow = gateSettingLabels(now.labels, s);
    if ([...onNow].sort().join("\n") !== [...a.seen].sort().join("\n")) return { ok: false, error: CHANGED_BY_OTHERS };

    const plan = planWrite(onNow, a.add, s);
    if (plan.add.length > 0) {
      await ctx.request("POST /repos/{owner}/{repo}/issues/{issue_number}/labels", { issue_number: a.issue, labels: plan.add });
    }
    for (const [i, name] of plan.remove.entries()) {
      try {
        await ctx.request("DELETE /repos/{owner}/{repo}/issues/{issue_number}/labels/{name}", { issue_number: a.issue, name });
      } catch (e) {
        const f = failure(e) as Extract<EventResult, { ok: false }>;
        // 什麼都還沒改到的是一般失敗。
        return plan.add.length === 0 && i === 0 ? f : { ...f, error: `${HALF_WRITTEN}。${f.error}` };
      }
    }
    return { ok: true };
  } catch (e) {
    return failure(e);
  }
}

// 9. 看過了：只貼 gates.json 的 reviewed_label，不動別的標籤。已經帶了就回成功，不重貼。
export async function markReviewed(ctx: EventContext, a: { issue: number }): Promise<EventResult> {
  try {
    const known = await gateLabels(ctx);
    if (!known.ok) return known;
    const now = await issueNow(ctx, a.issue);
    if (now.labels.includes(known.reviewed)) return { ok: true };
    await ctx.request("POST /repos/{owner}/{repo}/issues/{issue_number}/labels", { issue_number: a.issue, labels: [known.reviewed] });
    return { ok: true };
  } catch (e) {
    return failure(e);
  }
}

// 10. 關掉單一任務：state_reason 固定 not_planned，不動標籤。已經關掉就回失敗，不重送。
export async function closeTask(ctx: EventContext, a: { issue: number }): Promise<EventResult> {
  try {
    const now = await issueNow(ctx, a.issue);
    if (now.state !== "open") return { ok: false, error: `任務 #${a.issue} 已經關掉` };
    await ctx.request("PATCH /repos/{owner}/{repo}/issues/{issue_number}", {
      issue_number: a.issue,
      state: "closed",
      state_reason: "not_planned",
    });
    return { ok: true };
  } catch (e) {
    return failure(e);
  }
}

// 「開始」用：內文第一行是「先放著」開頭才處理。拿掉第一行與後面一個空行，其他內文一個字不動。
// 第一行不是就回 null；只剩那一行就回空字串。
export function stripParkedLine(body: string): string | null {
  const m = /^([^\r\n]*)(\r?\n|$)/.exec(body);
  if (!m || !(m[1] as string).startsWith("先放著")) return null;
  const rest = body.slice(m[0].length);
  return rest.replace(/^\r?\n/, "");
}

// 11. 改單一任務的內文。只送 body。
export async function setTaskBody(ctx: EventContext, a: { issue: number; body: string }): Promise<EventResult> {
  try {
    await ctx.request("PATCH /repos/{owner}/{repo}/issues/{issue_number}", { issue_number: a.issue, body: a.body });
    return { ok: true };
  } catch (e) {
    return failure(e);
  }
}

// 14. 啟動外迴圈：開一筆帶 fac-outer 的任務，接下來由派工推。標題只帶日期，內文與標籤寫死。不建標籤。
export async function createOuterTask(ctx: EventContext, a: { date: string }): Promise<EventResult> {
  try {
    const { data } = await ctx.request("POST /repos/{owner}/{repo}/issues", {
      title: `外迴圈 ${a.date}`,
      body: "控制台啟動外迴圈。",
      labels: [OUTER_LABEL],
    });
    return urlOf(data, (d) => d.html_url);
  } catch (e) {
    return failure(e);
  }
}

// 15. 貼一個外迴圈的決定或選擇標籤。只收這兩種名稱。標籤由派工建，這裡不建。
export async function addOuterLabel(ctx: EventContext, a: { issue: number; label: string }): Promise<EventResult> {
  if (!OUTER_ACTION_LABEL.test(a.label)) return { ok: false, error: `不認得的標籤：${a.label}` };
  try {
    await ctx.request("POST /repos/{owner}/{repo}/issues/{issue_number}/labels", { issue_number: a.issue, labels: [a.label] });
    return { ok: true };
  } catch (e) {
    return failure(e);
  }
}

// 16 到 18：腳手架的升級、略過、確認（specs/scaffold-diff/design.md 6.2）。標籤名寫死。
// 版本前面一定要有半形空格：派工用字邊界找版本，中文字緊貼著就認不出。
const SCAFFOLD_COMMIT = /^[0-9a-f]{7,40}$/;

async function createScaffoldRequest(
  ctx: EventContext,
  a: { verb: "升級" | "略過"; commit: string; body: string; label: string },
): Promise<EventResult> {
  if (!SCAFFOLD_COMMIT.test(a.commit)) return { ok: false, error: `版本不合法：${a.commit}，不送` };
  try {
    const { data } = await ctx.request("POST /repos/{owner}/{repo}/issues", {
      title: `${a.verb}腳手架 ${a.commit}`,
      body: a.body,
      labels: [a.label],
    });
    return urlOf(data, (d) => d.html_url);
  } catch (e) {
    return failure(e);
  }
}

// 16. 升級：開一筆帶 fac-upgrade 的任務，派工接手。
export function createUpgradeRequest(ctx: EventContext, a: { commit: string }): Promise<EventResult> {
  return createScaffoldRequest(ctx, { verb: "升級", commit: a.commit, body: "控制台按了升級。", label: UPGRADE_LABEL });
}

// 17. 略過：開一筆帶 fac-upgrade-skip 的任務。內文每一項改動一行，之後靠它認出沒有新的改動。
export function createSkipRequest(ctx: EventContext, a: { commit: string; titles: string[] }): Promise<EventResult> {
  const body = a.titles.map((t) => `- ${t.replace(/\s*[\r\n]+\s*/g, " ")}`).join("\n");
  return createScaffoldRequest(ctx, { verb: "略過", commit: a.commit, body, label: UPGRADE_SKIP_LABEL });
}

// 18. 確認：在停下來的那一筆貼 fac-upgrade-confirm，只貼標籤。
export async function confirmUpgrade(ctx: EventContext, a: { issue: number }): Promise<EventResult> {
  try {
    await ctx.request("POST /repos/{owner}/{repo}/issues/{issue_number}/labels", {
      issue_number: a.issue,
      labels: [UPGRADE_CONFIRM_LABEL],
    });
    return { ok: true };
  } catch (e) {
    return failure(e);
  }
}

// 2. 換狀態標籤
export function swapStatusLabel(ctx: EventContext, a: SwapArgs & { remove: string }): Promise<EventResult> {
  return swapLabel(ctx, STATUS_LABELS, a);
}

// 2a. 重新派工：只貼 gates.json 的 rerun_label，不撕任何標籤，不動內文（rerun-all-stations 第 1 塊）。
// 名稱只從預設分支的 gates.json 讀，讀不到、不是非空字串就失敗，不猜。一次只讀一次檔、一次任務。
// 送出前重讀：已關掉、狀態標籤跟 seen 不同、已經帶著 rerun 標籤，都不貼。
export async function addRerunLabel(ctx: EventContext, a: { issue: number; seen: string[] }): Promise<EventResult> {
  if (!ctx.reader.readDefaultBranchFile) return { ok: false, error: "這個讀取來源讀不了 gates.json，不送" };
  let label: unknown;
  try {
    const g = await ctx.reader.readDefaultBranchFile(GATES_JSON);
    label = (JSON.parse(g.content) as { rerun_label?: unknown } | null)?.rerun_label;
  } catch (e) {
    return { ok: false, error: `讀不到或讀不懂 gates.json，不送：${e instanceof Error ? e.message : String(e)}` };
  }
  if (typeof label !== "string" || label === "") return { ok: false, error: "gates.json 沒有 rerun_label，不送" };
  try {
    const now = await issueNow(ctx, a.issue);
    if (now.state !== "open") return { ok: false, error: `任務 #${a.issue} 已經關掉，不重新派工` };
    const status = now.labels.filter((l) => STATUS_LABELS.includes(l));
    if ([...status].sort().join("\n") !== [...a.seen].sort().join("\n")) return { ok: false, error: STALE };
    if (now.labels.includes(label)) return { ok: false, error: "已經按過，等派工再派" };
    await ctx.request("POST /repos/{owner}/{repo}/issues/{issue_number}/labels", { issue_number: a.issue, labels: [label] });
    return { ok: true };
  } catch (e) {
    return failure(e);
  }
}

// 3. 換類型標籤
export function swapKindLabel(ctx: EventContext, a: SwapArgs): Promise<EventResult> {
  return swapLabel(ctx, KIND_LABELS, a);
}

// 4. 留言
export async function postComment(ctx: EventContext, a: { issue: number; body: string }): Promise<EventResult> {
  try {
    const { data } = await ctx.request("POST /repos/{owner}/{repo}/issues/{issue_number}/comments", {
      issue_number: a.issue,
      body: a.body,
    });
    return urlOf(data, (d) => d.html_url);
  } catch (e) {
    return failure(e);
  }
}

// 只收 specs/<feature>/ 底下四種檔。<feature> 的規則同 .factory/push-spec.sh。
const SPEC_PATH = /^specs\/[A-Za-z0-9][A-Za-z0-9._-]*\/(spec\.json|requirements\.md|design\.md|tasks\.md)$/;

// 5. commit 一個檔案：路徑受限、落在 spec/<issue>、帶 sha。送出前重讀分支上的檔，sha 變了就不送。
// 寫的落點永遠是 spec/<issue>，沒有任何一條路徑把 branch 設成預設分支。
// ref 只是呼叫端讀到的那一版在哪條分支，不參與落點的判斷；不一致時第 6 步的 sha 比對會擋下。
export async function commitFile(
  ctx: EventContext,
  a: { path: string; content: string; sha: string; message: string; issue: number; ref?: string },
): Promise<EventResult> {
  if (!SPEC_PATH.test(a.path)) {
    return { ok: false, error: `不允許的路徑：${a.path}。只收 specs/<feature>/ 底下的 spec.json、requirements.md、design.md、tasks.md` };
  }
  if (typeof a.issue !== "number" || !Number.isInteger(a.issue) || a.issue <= 0) {
    return { ok: false, error: "找不到來源任務編號，不送" };
  }
  try {
    const state = await locateSpecBranch(ctx.request, a.issue);
    if (state.kind === "merged") return { ok: false, error: "規格已合併進預設分支，不從這裡改" };
    const specBranch = `spec/${a.issue}`;
    if (state.kind === "absent") {
      await ctx.request("POST /repos/{owner}/{repo}/git/refs", { ref: `refs/heads/${specBranch}`, sha: state.defaultSha });
    }
    const now = (await ctx.request("GET /repos/{owner}/{repo}/contents/{path}", { path: a.path, ref: specBranch })).data as Data;
    if (now.sha !== a.sha) return { ok: false, error: STALE };
    const { data } = await ctx.request("PUT /repos/{owner}/{repo}/contents/{path}", {
      path: a.path,
      message: a.message,
      content: Buffer.from(a.content, "utf8").toString("base64"),
      sha: a.sha,
      branch: specBranch,
    });
    return urlOf(data, (d) => d.commit?.html_url);
  } catch (e) {
    return failure(e);
  }
}

// 12. commit 一批標註用的圖：一個 commit 放多個檔，落在 spec/<issue>（plan-annotate B3）。
// 路徑只收 specs/<feature>/feedback/<yyyymmdd-hhmmss>/<檔名>.(png|jpg|jpeg|gif|webp)，不放 ui/。
// 用 Git Data API：blob、tree（base 是分支現在的 tree）、commit、ref。ref 不 force，更新失敗不重試。
const FEEDBACK_DIR = /^\d{8}-\d{6}$/;
const FEEDBACK_NAME = /^[A-Za-z0-9._-]+\.(png|jpe?g|gif|webp)$/;
const FEATURE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

export async function commitFeedback(
  ctx: EventContext,
  a: { issue: number; feature: string; dir: string; files: { path: string; content: Buffer }[]; message: string },
): Promise<EventResult> {
  if (typeof a.issue !== "number" || !Number.isInteger(a.issue) || a.issue <= 0) {
    return { ok: false, error: "找不到來源任務編號，不送" };
  }
  if (!FEATURE_NAME.test(a.feature)) return { ok: false, error: `功能名稱不合法：${a.feature}，不送` };
  if (!FEEDBACK_DIR.test(a.dir)) return { ok: false, error: `不合法的路徑：時間資料夾 ${a.dir}，不送` };
  if (a.files.length === 0) return { ok: false, error: "沒有要 commit 的檔案，不送" };
  const prefix = `specs/${a.feature}/feedback/${a.dir}/`;
  for (const f of a.files) {
    if (!f.path.startsWith(prefix) || !FEEDBACK_NAME.test(f.path.slice(prefix.length))) {
      return { ok: false, error: `不允許的路徑：${f.path}。只收 ${prefix}<檔名>.(png|jpg|jpeg|gif|webp)` };
    }
  }
  try {
    const state = await locateSpecBranch(ctx.request, a.issue);
    if (state.kind === "merged") return { ok: false, error: "規格已合併進預設分支，不從這裡改" };
    const specBranch = `spec/${a.issue}`;
    let parent: string;
    if (state.kind === "absent") {
      await ctx.request("POST /repos/{owner}/{repo}/git/refs", { ref: `refs/heads/${specBranch}`, sha: state.defaultSha });
      parent = state.defaultSha;
    } else {
      parent = state.sha;
    }
    const base = (await ctx.request("GET /repos/{owner}/{repo}/git/commits/{commit_sha}", { commit_sha: parent })).data as Data;
    const baseTree = base.tree?.sha;
    if (typeof baseTree !== "string" || baseTree === "") return { ok: false, error: `讀不到 ${specBranch} 的 tree，不送` };

    const entries: { path: string; mode: "100644"; type: "blob"; sha: string }[] = [];
    for (const f of a.files) {
      const blob = (
        await ctx.request("POST /repos/{owner}/{repo}/git/blobs", { content: f.content.toString("base64"), encoding: "base64" })
      ).data as Data;
      entries.push({ path: f.path, mode: "100644", type: "blob", sha: String(blob.sha) });
    }
    const tree = (await ctx.request("POST /repos/{owner}/{repo}/git/trees", { base_tree: baseTree, tree: entries })).data as Data;
    const commit = (
      await ctx.request("POST /repos/{owner}/{repo}/git/commits", { message: a.message, tree: String(tree.sha), parents: [parent] })
    ).data as Data;
    await ctx.request("PATCH /repos/{owner}/{repo}/git/refs/{ref}", {
      ref: `heads/${specBranch}`,
      sha: String(commit.sha),
      force: false,
    });
    return urlOf(commit, (d) => d.html_url);
  } catch (e) {
    return failure(e);
  }
}

// 13. commit 一批證據標示圖：一個 commit 放多個檔，落在 feedback/<issue>（media-annotate B6.5）。
// 分支名與路徑都由這裡用 issue 組，呼叫端只給檔名與時間資料夾。分支不存在就從預設分支開。
// 檔名只收 annot-<N>.png 與 annot-<N>-end.png。永遠不是預設分支、不是 PR 的分支，ref 不 force。
const EVIDENCE_NAME = /^annot-\d{1,4}(-end)?\.png$/;

export async function commitEvidenceMarks(
  ctx: EventContext,
  a: { issue: number; dir: string; files: { name: string; content: Buffer }[]; message: string },
): Promise<EventResult> {
  if (typeof a.issue !== "number" || !Number.isInteger(a.issue) || a.issue <= 0) {
    return { ok: false, error: "找不到來源任務編號，不送" };
  }
  if (!FEEDBACK_DIR.test(a.dir)) return { ok: false, error: `不合法的路徑：時間資料夾 ${a.dir}，不送` };
  if (a.files.length === 0) return { ok: false, error: "沒有要 commit 的檔案，不送" };
  const seen = new Set<string>();
  for (const f of a.files) {
    if (!EVIDENCE_NAME.test(f.name)) {
      return { ok: false, error: `不允許的檔名：${f.name}。只收 annot-<N>.png 與 annot-<N>-end.png` };
    }
    if (seen.has(f.name)) return { ok: false, error: `檔名重複：${f.name}，不送` };
    seen.add(f.name);
  }
  const branch = `feedback/${a.issue}`;
  const prefix = `${branch}/${a.dir}/`;
  try {
    const repo = (await ctx.request("GET /repos/{owner}/{repo}", {})).data as Data;
    const defaultBranch = String(repo.default_branch ?? "");
    if (!defaultBranch) return { ok: false, error: "讀不到這個 repo 的預設分支，不送" };
    const def = (await ctx.request(`GET /repos/{owner}/{repo}/branches/${defaultBranch}`, {})).data as Data;
    const defaultSha = String(def.commit?.sha ?? "");
    if (!defaultSha) return { ok: false, error: `讀不到預設分支 ${defaultBranch} 的 head，不送` };

    // 404 只在 feedback 分支這一步算不存在，其餘錯誤一律丟出去。
    let existing: string | null = null;
    try {
      const b = (await ctx.request(`GET /repos/{owner}/{repo}/branches/${branch}`, {})).data as Data;
      existing = String(b.commit?.sha ?? "");
      if (!existing) return { ok: false, error: `讀不到分支 ${branch} 的 head，不送` };
    } catch (e) {
      if ((e as { status?: number } | null)?.status !== 404) throw e;
    }
    let parent: string;
    if (existing === null) {
      await ctx.request("POST /repos/{owner}/{repo}/git/refs", { ref: `refs/heads/${branch}`, sha: defaultSha });
      parent = defaultSha;
    } else {
      parent = existing;
    }
    const base = (await ctx.request("GET /repos/{owner}/{repo}/git/commits/{commit_sha}", { commit_sha: parent })).data as Data;
    const baseTree = base.tree?.sha;
    if (typeof baseTree !== "string" || baseTree === "") return { ok: false, error: `讀不到 ${branch} 的 tree，不送` };

    const entries: { path: string; mode: "100644"; type: "blob"; sha: string }[] = [];
    for (const f of a.files) {
      const blob = (
        await ctx.request("POST /repos/{owner}/{repo}/git/blobs", { content: f.content.toString("base64"), encoding: "base64" })
      ).data as Data;
      entries.push({ path: prefix + f.name, mode: "100644", type: "blob", sha: String(blob.sha) });
    }
    const tree = (await ctx.request("POST /repos/{owner}/{repo}/git/trees", { base_tree: baseTree, tree: entries })).data as Data;
    const commit = (
      await ctx.request("POST /repos/{owner}/{repo}/git/commits", { message: a.message, tree: String(tree.sha), parents: [parent] })
    ).data as Data;
    await ctx.request("PATCH /repos/{owner}/{repo}/git/refs/{ref}", {
      ref: `heads/${branch}`,
      sha: String(commit.sha),
      force: false,
    });
    return urlOf(commit, (d) => d.html_url);
  } catch (e) {
    return failure(e);
  }
}

// 6. 送 PR review：event 固定是 COMMENT。
export async function submitReview(ctx: EventContext, a: { pull: number; body: string }): Promise<EventResult> {
  try {
    const { data } = await ctx.request("POST /repos/{owner}/{repo}/pulls/{pull_number}/reviews", {
      pull_number: a.pull,
      body: a.body,
      event: "COMMENT",
    });
    return urlOf(data, (d) => d.html_url);
  } catch (e) {
    return failure(e);
  }
}

const REVIEWED: readonly string[] = ["fac-review-clean", "fac-review-flagged", "fac-evidence"];
const NO_CI = "沒有 CI";

const ENQUEUE_MUTATION =
  "mutation($pullRequestId:ID!){enqueuePullRequest(input:{pullRequestId:$pullRequestId}){mergeQueueEntry{position}}}";

const gqlErrors = (data: Data): string | undefined => {
  const errs = data.errors;
  if (!Array.isArray(errs) || errs.length === 0) return undefined;
  return errs.map((e: Data) => String(e?.message ?? "")).join("；");
};

// 送進合併佇列：REST 讀一次 node id、GraphQL 送一次 enqueuePullRequest。GitHub 拒絕的原文逐字回。
async function enqueue(ctx: EventContext, pull: number): Promise<EventResult> {
  const info = ((await ctx.request("GET /repos/{owner}/{repo}/pulls/{pull_number}", { pull_number: pull })).data ?? {}) as Data;
  const id = info.node_id;
  if (typeof id !== "string" || id === "") return { ok: false, error: `找不到 PR #${pull} 的 node id，不送` };
  const res = ((await ctx.request("POST /graphql", { query: ENQUEUE_MUTATION, variables: { pullRequestId: id } })).data ?? {}) as Data;
  const err = gqlErrors(res);
  if (err !== undefined) return { ok: false, error: err };
  const position = res.data?.enqueuePullRequest?.mergeQueueEntry?.position;
  return typeof position === "number" ? { ok: true, queued: true, position } : { ok: true, queued: true };
}

// 7. 合併 PR：重讀、重算證據、查審查與 CI、帶 head sha。
export async function mergePull(ctx: EventContext, a: { pull: number; headSha: string }): Promise<EventResult> {
  try {
    const pull = await ctx.reader.getPull(a.pull);
    if (!pull) return { ok: false, error: `找不到 PR #${a.pull}` };
    // 畫面可能是舊的：先看佇列，已經在裡面就不送。讀不到的話留到下面照舊擋。
    const queue = await ctx.reader.getMergeQueue();
    if (queue.status === "ok" && queue.entries.some((e) => e.pull === a.pull)) return IN_QUEUE;
    if (pull.head_sha !== a.headSha) return { ok: false, error: STALE };
    // 證據算不算數用 B3 的規則，不重寫一份。
    if (!toPullRequest(pull, ctx.account).evidence_valid) return { ok: false, error: "這個 PR 現在沒有算數的證據" };
    // 審查做過了：對應任務的狀態標籤。fac-evidence 是審查之後的狀態，也算。
    const tasks = (await ctx.reader.listTasks()).filter((t) => matchPulls(t.number, [pull]).length > 0);
    if (tasks.length !== 1) return { ok: false, error: `找不到這個 PR 對應的任務（對到 ${tasks.length} 筆）` };
    const status = (tasks[0] as { labels: string[] }).labels.filter((l) => STATUS_LABELS.includes(l));
    if (!status.some((l) => REVIEWED.includes(l))) {
      return { ok: false, error: "這個 PR 的任務還沒有審查（狀態標籤要是 fac-review-clean 或 fac-review-flagged）" };
    }
    if (pull.ci === "failure") return { ok: false, error: "這個 PR 的 CI 是紅的" };
    // 佇列開著送進佇列，沒開維持直接合併，讀不到兩條都不走。
    if (queue.status === "unreadable") return { ok: false, error: `讀不到合併佇列，不送：${queue.reason}` };
    if (queue.status === "ok") {
      const sent = await enqueue(ctx, a.pull);
      return pull.ci === "none" && sent.ok ? { ...sent, note: NO_CI } : sent;
    }
    const { data } = await ctx.request("PUT /repos/{owner}/{repo}/pulls/{pull_number}/merge", {
      pull_number: a.pull,
      sha: a.headSha,
    });
    const done = urlOf(data, () => undefined);
    return pull.ci === "none" && done.ok ? { ...done, note: NO_CI } : done;
  } catch (e) {
    return failure(e);
  }
}

// 8. commit factory.json 到預設分支：只改 dispatch.gates、dispatch.parallel 與某一台輔機的 slots。
// 路徑與分支寫死。呼叫端帶什麼路徑或分支都不看。不開 PR。
const FACTORY_JSON = ".factory/factory.json";
const GATES_JSON = ".factory/gates.json";
export const FACTORY_STALE = "別人先改了 factory.json，請重新整理後再存";

export async function commitFactoryJson(
  ctx: EventContext,
  a: { cells?: Record<string, string>; parallel?: number; machine?: MachineSlots; sha: string },
): Promise<EventResult> {
  if (a.cells === undefined && a.parallel === undefined && a.machine === undefined) return { ok: false, error: "缺少五格或工人數，不送" };
  // 1. 驗值。只驗有送的欄位。格名只認 gates.json 的 id，不信前端。
  if (a.cells !== undefined) {
    if (!ctx.reader.readDefaultBranchFile) return { ok: false, error: "這個讀取來源讀不了 gates.json，不送" };
    let ids: string[];
    try {
      const g = await ctx.reader.readDefaultBranchFile(GATES_JSON);
      ids = parseGatesFile(g.content).gates.map((x) => x.id);
    } catch (e) {
      return { ok: false, error: `讀不到或讀不懂 gates.json，不送：${e instanceof Error ? e.message : String(e)}` };
    }
    const cells = a.cells as unknown;
    if (typeof cells !== "object" || cells === null || Array.isArray(cells)) return { ok: false, error: "五格要是一個物件，不送" };
    const keys = Object.keys(cells);
    if (keys.length !== ids.length || !ids.every((id) => keys.includes(id))) {
      return { ok: false, error: `五格的名字要恰好等於 gates.json 的 ${ids.join("、")}，不送` };
    }
    if (!ids.every((id) => isValue(id, (cells as Record<string, unknown>)[id]))) {
      return { ok: false, error: "每一格的值只能是 stop 或 auto（需求那一格還可以是 stop-if-ui），不送" };
    }
  }
  if (a.parallel !== undefined && (typeof a.parallel !== "number" || !Number.isInteger(a.parallel) || a.parallel < 1 || a.parallel > 32)) {
    return { ok: false, error: "工人數要是 1 到 32 的整數，不送" };
  }
  let machine: MachineSlots | undefined;
  if (a.machine !== undefined) {
    const { index, slots } = (a.machine ?? {}) as { index?: unknown; slots?: unknown };
    if (typeof index !== "number" || !Number.isInteger(index) || index < 0) return { ok: false, error: "沒有這一台輔機，不送" };
    if (typeof slots !== "number" || !Number.isInteger(slots) || slots < 1 || slots > 32) {
      return { ok: false, error: "工人數要是 1 到 32 的整數，不送" };
    }
    machine = { index, slots };
  }
  if (typeof a.sha !== "string" || a.sha === "") return { ok: false, error: "缺少打開時 factory.json 的 sha，不送" };

  try {
    // 2. 重讀預設分支上的檔，sha 變了就不送。
    const repo = (await ctx.request("GET /repos/{owner}/{repo}")).data as Data;
    const branch = repo.default_branch;
    if (typeof branch !== "string" || branch === "") return { ok: false, error: "讀不到預設分支，不送" };
    const now = (await ctx.request("GET /repos/{owner}/{repo}/contents/{path}", { path: FACTORY_JSON, ref: branch })).data as Data;
    if (now.type !== "file" || typeof now.content !== "string" || typeof now.sha !== "string") {
      return { ok: false, error: `${FACTORY_JSON} 不是一個檔案，不送` };
    }
    if (now.sha !== a.sha) return { ok: false, error: FACTORY_STALE };
    // 3. 只換要改的欄位。
    const patched = patch(Buffer.from(now.content, "base64").toString("utf8"), a.cells, a.parallel, machine);
    if (!patched.ok) return { ok: false, error: patched.error };
    // 4. 寫預設分支，帶舊 sha。commit 訊息只寫欄位名，不寫機器名稱。
    const changed = [
      a.cells !== undefined ? "dispatch.gates" : null,
      a.parallel !== undefined ? "dispatch.parallel" : null,
      machine !== undefined ? "dispatch.machines 的 slots" : null,
    ].filter((x) => x !== null);
    const { data } = await ctx.request("PUT /repos/{owner}/{repo}/contents/{path}", {
      path: FACTORY_JSON,
      message: `chore(factory): 控制台更新 ${changed.join(" 與 ")}`,
      content: Buffer.from(patched.text, "utf8").toString("base64"),
      sha: now.sha,
      branch,
    });
    return urlOf(data, (d) => d.commit?.html_url);
  } catch (e) {
    return failure(e);
  }
}
