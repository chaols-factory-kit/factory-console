import type { Task } from "../../../shared/model.ts";
import type { RunRecord } from "../../../shared/run-record.ts";
import { classifyComment, parseDecision } from "../../actions/decision.ts";

// 分辨站中欄的九種情境。純函式，不碰網路。（specs/triage-middle-states/design.md 6.3）
export type Scene = "abnormal" | "parked" | "asking" | "deciding" | "running" | "failed" | "waiting" | "result";

export interface SceneComment {
  body: string;
}

export interface SceneResult {
  scene: Scene;
  // abnormal 的時候，照下面的順序再判一次的結果（abnormal 只多最上面一句）。其他情境與 scene 相同。
  under: Exclude<Scene, "abnormal">;
  // 全部的路線說明，新的在前。畫面上這一站不是等回答的那一站時，先放著、待補充、待裁決改畫成有結果，用它。
  routes: SceneComment[];
  // 這一輪的路線說明。result 是最新一則；其他情境沒有。
  latest: SceneComment | null;
  // 以前的路線說明，新的在前。第二輪以上的情境靠它把上一輪收合在下面。
  previous: SceneComment[];
}

// 派工等待檔的代號對短句。抄自 .factory/dispatch.py 的 WAIT_CODES 說明，名稱換成畫面上的；不認得的代號不寫原因。
// triageScene.test.ts 會讀那個檔案比對，派工加了新代號這邊沒跟上就紅。
// 說明裡有「等廠主」的兩個（wont-do、held）不抄：畫面用字禁止那三個字（wording.test.ts），它們也不會落在分辨站待派工，不寫原因就好。
export const WAIT_REASONS: Record<string, string> = {
  dispatched: "這一次派了工人",
  running: "工人在跑",
  "dispatched-before": "派過了，在等工人的結果或下一個標籤",
  "advanced-stuck": "工人記成往前了，標籤卻還是派它時那一個",
  "slots-full": "並行的位子滿了",
  "main-checkout-busy": "上一個跑在主 checkout 的工人還沒結束",
  "limit-cooldown": "撞到用量上限，冷卻中",
  "blocked-by": "在等 blocked-by 的任務合併",
  children: "在等子任務",
  "fetch-pending": "子任務的合併還沒 fetch 到",
  "spec-not-merged": "規格還沒進預設分支",
  "worktree-failed": "worktree 開不起來或裝依賴失敗，下一次重排再試",
  "follow-shared": "派工在替它跟上預設分支",
  "label-restored": "補回了斷在一半的狀態標籤",
  "just-opened": "剛開出來，等開的那一方貼上標籤",
  "gh-unreadable": "讀不到 GitHub，下一次重排再看",
  reworked: "派工退回實作站了",
  "verify-rerun": "兩次比對不一致，派工重派驗證站再跑一次",
  merged: "PR 合併了，交給上線站",
  "ci-running": "PR 的 CI 還在跑",
  "mergeable-pending": "GitHub 還在算能不能合併",
  "merge-queue": "在 merge queue 裡",
  "behind-base": "head 落後 base，派工在跟上",
  "pr-pending": "PR 還有事在跑，下一次重排再看",
  "needs-info": "待補充",
  "needs-decision": "待裁決",
  evidence: "看證據，然後合併或退回",
  "spec-approval": "規格待核准",
  "review-approval": "看程式檢查結果",
  "pr-missing": "fac-evidence 卻找不到 PR，或 PR 關了沒合併",
  "worker-failed": "工人失敗了，派工不會再派同一個簽名",
  "worker-stopped": "工人停下來了",
  "station-full": "同一站起到上限了",
  declarations: "宣告沒填完",
  "main-diverged": "主 checkout 跟 GitHub 分岔了",
};

// 畫面上的字。WAIT_REASONS 跟派工逐字比對要留原字，這兩句開頭的「在等」在畫面上寫「等待」。
const SHOWN_AS: Record<string, string> = {
  "blocked-by": "等待 blocked-by 的任務合併",
  children: "等待子任務",
};

export function waitReason(task: Task): string | null {
  const code = task.waiting_note?.code;
  if (code === undefined) return null;
  if (Object.hasOwn(SHOWN_AS, code)) return SHOWN_AS[code] as string;
  return Object.hasOwn(WAIT_REASONS, code) ? (WAIT_REASONS[code] as string) : null;
}

// 最新一輪的 token：每一步四種加總。null 的步驟跳過；全部都是 null（或沒有步驟）回 null。
export function sumTokens(record: Pick<RunRecord, "steps">): number | null {
  let sum: number | null = null;
  for (const s of record.steps) {
    if (s.tokens === null) continue;
    sum = (sum ?? 0) + s.tokens.input + s.tokens.output + s.tokens.cache_read + s.tokens.cache_creation;
  }
  return sum;
}

function under(task: Task, outcome: RunRecord["outcome"] | null): Exclude<Scene, "abnormal"> {
  const labels = task.status_labels;
  const here = task.place?.box === "分辨";
  if (labels.includes("fac-needs-decision") && parseDecision(task).parked) return "parked";
  if (labels.includes("fac-needs-info")) return "asking";
  if (labels.includes("fac-needs-decision")) return "deciding";
  if (here && task.place?.state === "running") return "running";
  if (here && (task.waiting_note?.code === "worker-failed" || outcome === "failure")) return "failed";
  if (here) return "waiting";
  return "result";
}

// 待裁決任務頁用不用新排版（specs/task-decide-page/design.md 6.4）：
// 標籤只有 fac-needs-decision、不是先放著、而且挑得到派工那一則提問。其他一律照舊。
// 分辨站停下來問的那一種不套用（#2653 的留言），由呼叫的一側用「等你決定的站」排除。
export function decideLayout(task: Task): boolean {
  if (task.status_labels.length !== 1 || task.status_labels[0] !== "fac-needs-decision") return false;
  const parsed = parseDecision(task);
  return !parsed.parked && parsed.source !== null;
}

// record：最新一輪的紀錄，只用 outcome。沒讀過就給 null。
export function triageScene(task: Task, record: Pick<RunRecord, "outcome"> | null): SceneResult {
  const station = task.line?.stations.find((s) => s.station === "分辨");
  const routes = (station?.comments ?? []).filter((c) => !c.impersonated && classifyComment(c.body) === "route");
  const newestFirst = [...routes].reverse().map((c) => ({ body: c.body }));
  const inner = under(task, record?.outcome ?? null);
  const scene: Scene = task.status_labels.length !== 1 ? "abnormal" : inner;
  const isResult = inner === "result";
  return {
    scene,
    under: inner,
    routes: newestFirst,
    latest: isResult ? (newestFirst[0] ?? null) : null,
    previous: isResult ? newestFirst.slice(1) : newestFirst,
  };
}
