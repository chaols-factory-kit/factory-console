// B6 的規格三條與 B7 的 POST：新任務、分辨、審查、驗證、退回上一個標籤。
// 每一個只作用在一筆任務、一個 PR 或一份規格，一律走 events/writer.ts 或 specs.ts，不另開寫入路徑。
// 跑派工（B8）不在這裡。
import type { Context, Hono } from "hono";
import { MAX_BODY_BYTES } from "../../shared/annotate.ts";
import type { EventResult, GateCell, Task } from "../../shared/model.ts";
import { judge } from "../../shared/gate-change.ts";
import { gateSettingLabels, targetLabels } from "../../shared/gate-labels.ts";
import type { Source } from "../config.ts";
import { loadGateState } from "../gate-state/load.ts";
import type { Screenshotter } from "../annotate/screenshot.ts";
import { checkImage, submitAnnotations } from "../annotate/submit.ts";
import { RETRIAGE_LABELS } from "../../shared/triage-labels.ts";
import { decisionTarget } from "../../shared/decision-target.ts";
import { OUTER_LABEL } from "../../shared/outer-loop.ts";
import { isQueued } from "../../shared/queue.ts";
import { returnTarget } from "../../shared/return-target.ts";
import { UPGRADE_LABEL, UPGRADE_SKIP_LABEL, type ScaffoldView } from "../../shared/scaffold-diff.ts";
import { stoppedKind } from "../../shared/stoppedKind.ts";
import { firstLine } from "../line/comments.ts";
import type { EventContext } from "../events/context.ts";
import { IN_QUEUE, KIND_LABELS, STALE } from "../events/labels.ts";
import * as writer from "../events/writer.ts";
import { approveGate, editSpecFile, returnGate } from "../specs/specs.ts";
import type { ReadSource } from "../source/types.ts";
import { hasOpenRequest } from "../scaffold/view.ts";
import { loadTask, type LineContext } from "./read.ts";
import type { ScaffoldSnapshot, ScaffoldState } from "./scaffold-diff.ts";

export const NO_CREDENTIAL = "沒有憑證，按鈕不會送出";

// RETRIAGE_LABELS 搬到 src/shared/，前端共用同一份。這裡照舊匯出。
export { RETRIAGE_LABELS };
// fac-needs-decision 的任務只給這兩個。照 fac-triage 第 4 節的狀態轉換表。
export const DECISION_LABELS: readonly string[] = ["fac-triage", "fac-wont-do"];

export const ACTION_ROUTES = [
  "/api/specs/:feature/files/:file",
  "/api/specs/:feature/approve",
  "/api/specs/:feature/return",
  "/api/specs/:feature/annotate",
  "/api/tasks",
  "/api/tasks/:number/answer",
  "/api/tasks/:number/start",
  "/api/tasks/:number/status",
  "/api/tasks/:number/kind",
  "/api/tasks/:number/gate",
  "/api/tasks/:number/reviewed",
  "/api/tasks/:number/step-back",
  "/api/tasks/:number/close",
  "/api/tasks/:number/retriage",
  "/api/tasks/:number/rerun",
  "/api/pulls/:number/review",
  "/api/pulls/:number/merge",
  "/api/settings",
  "/api/scaffold-diff/upgrade",
  "/api/scaffold-diff/skip",
  "/api/scaffold-diff/confirm",
];

export interface ActionDeps {
  events: EventContext | undefined;
  reader: ReadSource | undefined;
  line: LineContext | undefined;
  hasCredential: () => boolean;
  noCredential: string;
  source: Source;
  // 派工在跑清單的路徑。沒給就當成讀不到工人在不在跑，/gate 不收改鬆。
  runningFile?: string | undefined;
  // 腳手架差異的讀取，三支送出路由送之前用它重讀。
  scaffold: ScaffoldState;
  // 標註送出要的截圖器與方案 port。沒給就沒有 /annotate。
  annotate?: { screenshotter: Screenshotter; port: number } | undefined;
}

const fail = (error: string): EventResult => ({ ok: false, error });

export const LOOK_AGAIN = "狀況變了，請再看一次";
export const NOTHING_TO_SAVE = "沒有改動，不送";

export const SCAFFOLD_STALE = "內容變了，請重新看一次";
export const SCAFFOLD_SKIP_PENDING = "剛剛按了略過，等它處理完再升級";

// released 的一項變成一個比對用的字串。分不出的是名稱；放鬆的連放掉的格一起比，格的先後不算。看不懂回 null。
function releasedKey(x: unknown): string | null {
  if (typeof x === "string") return JSON.stringify(x);
  if (typeof x !== "object" || x === null) return null;
  const { title, gates } = x as Record<string, unknown>;
  const list = strList(gates);
  return typeof title === "string" && list ? JSON.stringify([title, [...list].sort()]) : null;
}

const str = (x: unknown): string | null => (typeof x === "string" ? x : null);
const strList = (x: unknown): string[] | null =>
  Array.isArray(x) && x.every((v) => typeof v === "string") ? (x as string[]) : null;
const sameSet = (a: readonly string[], b: readonly string[]): boolean => [...a].sort().join("\n") === [...b].sort().join("\n");
const isNumber = (s: string): boolean => /^\d+$/.test(s);

const TOO_BIG = `請求超過 ${MAX_BODY_BYTES / 1024 / 1024} MB 的上限，不收`;

function parseBody(text: string): Record<string, unknown> | null {
  try {
    const b: unknown = JSON.parse(text);
    return typeof b === "object" && b !== null && !Array.isArray(b) ? (b as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

async function readBody(c: Context): Promise<Record<string, unknown> | null> {
  try {
    const b: unknown = await c.req.json();
    return typeof b === "object" && b !== null && !Array.isArray(b) ? (b as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

// step-back 帶標示圖：張數與檔名規則。每張的檔頭與大小沿用 annotate/submit.ts 的 checkImage（只收 PNG、5 MB）。
export const MAX_EVIDENCE_IMAGES = 40;
const EVIDENCE_IMAGE_NAME = /^annot-\d{1,4}(-end)?\.png$/;
const EVIDENCE_DIR = /^\d{8}-\d{6}$/;

// 全部驗過才回；任何一張不合就整個回錯誤字串，呼叫端什麼都不寫。
function checkEvidenceImages(raw: unknown): { name: string; content: Buffer }[] | string {
  if (!Array.isArray(raw)) return "images 要是清單";
  if (raw.length > MAX_EVIDENCE_IMAGES) return `標示圖最多 ${MAX_EVIDENCE_IMAGES} 張`;
  const out: { name: string; content: Buffer }[] = [];
  const names = new Set<string>();
  for (const [i, v] of raw.entries()) {
    const label = `第 ${i + 1} 張標示圖`;
    if (typeof v !== "object" || v === null || Array.isArray(v)) return `${label}：圖片資料不對`;
    const { name, data } = v as Record<string, unknown>;
    if (typeof name !== "string" || !EVIDENCE_IMAGE_NAME.test(name)) {
      return `${label}：檔名不合，只收 annot-<N>.png 與 annot-<N>-end.png`;
    }
    if (names.has(name)) return `${label}：檔名 ${name} 重複`;
    names.add(name);
    // mime 由 server 定死是 PNG，不信請求。
    const c = checkImage({ name, mime: "image/png", data }, label);
    if (typeof c === "string") return c;
    out.push({ name, content: c.bytes });
  }
  return out;
}

export const SEED_ACTION_FAIL = "預覽模擬的送出失敗";
export const SEED_ACTION_SLOW_MS = 3000;

// 預覽（seed 模式）造動作結果：網址的 seed-action=ok｜fail｜slow｜queued｜enqueued。
// 只在 seed 模式掛上；GitHub 模式不呼叫它，連網址都不看。五個值都不送任何事件。
// 沒帶或認不得就放行，照現在的路。
export function seedActionGate(source: "github" | "seed") {
  return async (c: Context, next: () => Promise<void>): Promise<Response | void> => {
    if (source !== "seed" || c.req.method !== "POST") return next();
    const want = new URL(c.req.url).searchParams.get("seed-action");
    if (want === "ok") return c.json({ ok: true } satisfies EventResult);
    if (want === "fail") return c.json(fail(SEED_ACTION_FAIL));
    if (want === "queued") return c.json(IN_QUEUE);
    if (want === "enqueued") return c.json({ ok: true, queued: true, position: 1 } satisfies EventResult);
    if (want === "slow") {
      await new Promise((r) => setTimeout(r, SEED_ACTION_SLOW_MS));
      return c.json({ ok: true } satisfies EventResult);
    }
    return next();
  };
}

// 一條會送事件的 POST。外迴圈的三條（outer-actions.ts）也走這一支，授權才是同一套。
// emptyBody：沒有內容的請求當成空物件。
export function postAction(
  app: Hono,
  deps: Pick<ActionDeps, "events" | "hasCredential" | "noCredential">,
  path: string,
  run: (c: Context, body: Record<string, unknown>, events: EventContext) => Promise<EventResult>,
  opts: { emptyBody?: boolean } = {},
): void {
  // 先檢查憑證，再讀請求。沒有憑證時一律不碰 GitHub。
  app.post(path, async (c) => {
    if (!deps.hasCredential()) return c.json(fail(deps.noCredential));
    if (!deps.events) return c.json(fail("這個模式沒有事件送出層"), 501);
    // 請求大小上限跟 annotate 同一個。step-back 帶標示圖時會用到；其他路由遠遠碰不到。
    const declared = Number(c.req.header("content-length") ?? "0");
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return c.json(fail(TOO_BIG), 413);
    const text = await c.req.text();
    if (Buffer.byteLength(text) > MAX_BODY_BYTES) return c.json(fail(TOO_BIG), 413);
    const body = opts.emptyBody && text === "" ? {} : parseBody(text);
    if (!body) return c.json(fail("請求內容不是 JSON 物件"), 400);
    try {
      return c.json(await run(c, body, deps.events));
    } catch (e) {
      return c.json(fail(`送出失敗：${e instanceof Error ? e.message : String(e)}`), 502);
    }
  });
}

export const OUTER_TASK = "這是外迴圈任務，請到「工廠外迴圈」頁處理";

export function registerActionRoutes(app: Hono, deps: ActionDeps): void {
  const route = (path: string, run: (c: Context, body: Record<string, unknown>, events: EventContext) => Promise<EventResult>) =>
    postAction(app, deps, path, run);

  // 重讀任務並取出路徑上的編號。畫面的狀態標籤（seen）跟現在的不同就不送。
  // 外迴圈任務（fac-outer）一律拒絕；只有改類型與看過了放行。
  async function freshTask(c: Context, seenStatus: string[] | null, allowOuter = false): Promise<Task | EventResult> {
    const raw = c.req.param("number") ?? "";
    if (!isNumber(raw)) return fail("任務編號不合法");
    if (!deps.reader || !deps.line) return fail("讀不到任務");
    const task = await loadTask(deps.reader, deps.line, Number(raw));
    if (!task) return fail(`找不到任務 #${raw}`);
    if (task.state !== "open") return fail(`任務 #${raw} 已經關掉`);
    if (!allowOuter) {
      const issue = (await deps.reader.listTasks()).find((i) => i.number === task.number);
      if (issue?.labels.includes(OUTER_LABEL)) return fail(OUTER_TASK);
    }
    if (seenStatus !== null && !sameSet(seenStatus, task.status_labels)) return fail(STALE);
    return task;
  }
  const isTask = (x: Task | EventResult): x is Task => "number" in x;

  // 1. 新任務：標題與內文。可以帶一個模式標籤，其他標籤 writer 一律拒絕；不帶就不貼任何 fac- 標籤。沒有入口站：沒有狀態標籤的任務落在分辨。
  route("/api/tasks", async (_c, body, events) => {
    const title = str(body.title)?.trim();
    const text = str(body.body);
    if (!title) return fail("標題不能空白");
    const labels = body.labels === undefined ? undefined : strList(body.labels);
    if (labels === null) return fail("labels 要是字串清單");
    return writer.createTask(events, { title, body: text ?? "", ...(labels ? { labels } : {}) });
  });

  // 2. 回答分辨站的提問：一則留言加一次 fac-needs-info 換 fac-triage。
  route("/api/tasks/:number/answer", async (c, body, events) => {
    const answer = str(body.body)?.trim();
    const seen = strList(body.seen);
    if (!answer) return fail("回答不能空白");
    if (!seen) return fail("缺少畫面上的狀態標籤");
    const task = await freshTask(c, seen);
    if (!isTask(task)) return task;
    let current: string;
    let add: string;
    if (sameSet(task.status_labels, ["fac-needs-info"])) {
      current = "fac-needs-info";
      add = "fac-triage";
    } else if (sameSet(task.status_labels, ["fac-needs-decision"])) {
      // 待開工的任務（內文第一行「先放著」）還沒有題目，不能回答。
      if (firstLine(task.body).trim().startsWith("先放著")) return fail("這筆任務還在待開工，不能回答");
      current = "fac-needs-decision";
      // 換成哪個標籤由伺服器依 previous_state 定，請求帶什麼都不看。
      add = decisionTarget(task.line.previous_state);
    } else {
      return fail("這筆任務現在不是 fac-needs-info 或 fac-needs-decision，不能回答");
    }
    // 先留言。留言失敗就不換標籤。
    const commented = await writer.postComment(events, { issue: task.number, body: answer });
    if (!commented.ok) return commented;
    return writer.swapStatusLabel(events, { issue: task.number, seen: [current], add, remove: current });
  });

  // 2a. 開始：待開工（fac-needs-decision，內文第一行「先放著」）換成 fac-triage。
  // 順序：先拿掉那一行寫回內文，再換標籤。內文失敗就不換標籤。
  route("/api/tasks/:number/start", async (c, body, events) => {
    const seen = strList(body.seen);
    if (!seen) return fail("缺少畫面上的狀態標籤");
    const task = await freshTask(c, seen);
    if (!isTask(task)) return task;
    if (!sameSet(task.status_labels, ["fac-needs-decision"])) {
      return fail("這筆任務現在的狀態標籤不是剛好一個 fac-needs-decision，不能開始");
    }
    const stripped = writer.stripParkedLine(task.body);
    if (stripped === null) return fail("這筆任務的內文第一行不是「先放著」，不能開始");
    const edited = await writer.setTaskBody(events, { issue: task.number, body: stripped });
    if (!edited.ok) return edited;
    return writer.swapStatusLabel(events, {
      issue: task.number,
      seen: ["fac-needs-decision"],
      add: "fac-triage",
      remove: "fac-needs-decision",
    });
  });

  // 3. 改判狀態，或對 fac-needs-decision 做決定。
  route("/api/tasks/:number/status", async (c, body, events) => {
    const to = str(body.to);
    const seen = strList(body.seen);
    if (!to) return fail("缺少要改成的標籤");
    if (!seen) return fail("缺少畫面上的狀態標籤");
    const task = await freshTask(c, seen);
    if (!isTask(task)) return task;
    if (task.status_labels.length !== 1) return fail("這筆任務沒有剛好一個狀態標籤，不能改判");
    const current = task.status_labels[0] as string;
    // 待補充也能「送回分辨」：不寫回答，只把標籤換回 fac-triage（triage-middle-states R7.3）。
    const allowed =
      current === "fac-needs-decision" ? DECISION_LABELS : current === "fac-needs-info" ? [...RETRIAGE_LABELS, "fac-triage"] : RETRIAGE_LABELS;
    if (!allowed.includes(to)) return fail(`不能把 ${current} 改成 ${to}`);
    if (to === current) return fail("跟現在的狀態標籤一樣");
    return writer.swapStatusLabel(events, { issue: task.number, seen: [current], add: to, remove: current });
  });

  // 4. 改判類型。
  route("/api/tasks/:number/kind", async (c, body, events) => {
    const to = str(body.to);
    const seenKinds = strList(body.seen);
    if (!to) return fail("缺少要改成的標籤");
    if (!seenKinds) return fail("缺少畫面上的類型標籤");
    if (!KIND_LABELS.includes(to)) return fail(`不認得的類型標籤：${to}`);
    const task = await freshTask(c, null, true);
    if (!isTask(task)) return task;
    if (!sameSet(seenKinds, task.kind_labels)) return fail(STALE);
    if (task.kind_labels.length > 1) return fail("這筆任務帶兩個以上的類型標籤，不能改判");
    const current = task.kind_labels[0] ?? null;
    if (to === current) return fail("跟現在的類型標籤一樣");
    return writer.swapKindLabel(events, { issue: task.number, seen: task.kind_labels, add: to, remove: current });
  });

  // 4a. 換這一筆的關卡設定。cells 是畫面上的五格，null 是「照預設」。重讀後跑跟畫面同一支 judge，不信畫面。
  // 已關掉的任務 freshTask 與 writer 都拒絕。
  route("/api/tasks/:number/gate", async (c, body, events) => {
    const seen = strList(body.seen);
    const cells = body.cells;
    if (!seen) return fail("缺少畫面上的關卡標籤");
    // 沒帶 cells 不能當成 null：那會把標籤全撕掉。
    if (cells !== null && (typeof cells !== "object" || Array.isArray(cells))) return fail("五格要是一個物件或 null");
    const task = await freshTask(c, null);
    if (!isTask(task)) return task;
    // freshTask 通過就表示 reader 與 line 都在。
    const state = await loadGateState(
      { reader: deps.reader!, line: deps.line!, runningFile: deps.runningFile },
      task.number,
      { variant: deps.source === "seed" ? c.req.query("seed-factory") : undefined, fresh: true },
    );
    if (!state.ok) return fail(state.reason);
    // writer 保證 GitHub 上的關卡標籤就是 seen 才寫，所以判法也照 seen：清單的舊標籤不能讓改鬆躲過提醒。
    const draft = cells as Record<string, GateCell> | null;
    const verdict = judge({ ...state, task: { ...state.task, gate_labels: seen } }, draft);
    if (!verdict.canSave) return fail(verdict.tip ?? NOTHING_TO_SAVE);
    if (verdict.confirm && body.ack !== verdict.confirm.ack) return fail(LOOK_AGAIN);
    // canSave 表示設定讀得到、五格寫得出標籤。
    return writer.setGateLabels(events, {
      issue: task.number,
      seen: gateSettingLabels(seen, state.settings),
      add: targetLabels(draft, state.settings)!,
    });
  });

  // 4b. 看過了。只作用在路徑上這一筆。
  // seen 是選填：手機帶，桌面不帶。帶了就比對，不同回 STALE。
  route("/api/tasks/:number/reviewed", async (c, body, events) => {
    const task = await freshTask(c, strList(body.seen), true);
    if (!isTask(task)) return task;
    return writer.markReviewed(events, { issue: task.number });
  });

  // 5. 退回上一個標籤。上一個狀態由 server 重算，跟請求帶的不同就不送。
  route("/api/tasks/:number/step-back", async (c, body, events) => {
    const from = str(body.from);
    const to = str(body.to);
    if (!from || !to) return fail("缺少從哪個標籤退回哪個標籤");
    // body 選填。沒帶就照舊；帶了不是字串回失敗；去頭尾空白後有字才先留言。
    if (body.body !== undefined && typeof body.body !== "string") return fail("body 要是字串");
    const text = (body.body as string | undefined)?.trim() ?? "";
    const task = await freshTask(c, null);
    if (!isTask(task)) return task;
    // 畫面可能是舊的：PR 已經在合併佇列裡就什麼都不寫（圖、留言、標籤）。
    if (isQueued(task)) return IN_QUEUE;
    if (task.line.anomaly) return fail("這筆任務異常，不能退回");
    // 合併過、還沒關的（place.ship）：畫面上沒有退回的鈕，直接打這個路由的也不收。
    if (task.place?.ship !== undefined) return fail("這筆任務的 PR 已經合併，不能退回");
    if (task.status_labels.length !== 1) return fail("這筆任務沒有剛好一個狀態標籤，不能退回");
    const current = task.status_labels[0] as string;
    const previous = task.line.previous_state;
    const target = returnTarget(current, previous);
    if (target === null) return fail("這筆任務沒有上一個狀態標籤");
    // 新的退回帶算出的去向；右欄「其他動作」的舊請求帶 previous，也收。
    if (from !== current || (to !== target && to !== previous)) return fail(STALE);
    // 標示圖（選填，空清單視為沒帶）。全部驗過才動手；任何一張不合整個拒絕，什麼都不寫。
    // 順序：驗證、commit 圖、留言、換標籤。分支與路徑由 task.number 組，請求帶的不看。
    let files: { name: string; content: Buffer }[] = [];
    let dir = "";
    if (body.images !== undefined && !(Array.isArray(body.images) && body.images.length === 0)) {
      const checked = checkEvidenceImages(body.images);
      if (typeof checked === "string") return fail(checked);
      if (text === "") return fail("有標示圖就要有一則文字去講它");
      if (typeof body.images_dir !== "string" || !EVIDENCE_DIR.test(body.images_dir)) {
        return fail("缺少合法的時間資料夾 images_dir（yyyymmdd-hhmmss）");
      }
      files = checked;
      dir = body.images_dir;
    }
    if (files.length > 0) {
      const committed = await writer.commitEvidenceMarks(events, {
        issue: task.number,
        dir,
        files,
        message: `#${task.number} 控制台：驗證退回的標示圖`,
      });
      if (!committed.ok) return committed;
    }
    // 先留言。留言失敗就直接回那個失敗，不換標籤。有圖的話要說圖已經 commit 了。
    if (text !== "") {
      const commented = await writer.postComment(events, { issue: task.number, body: text });
      if (!commented.ok) {
        return files.length > 0 ? { ...commented, error: `圖已 commit，留言沒成。${commented.error}` } : commented;
      }
    }
    return writer.swapStatusLabel(events, { issue: task.number, seen: [current], add: target, remove: current });
  });

  // 5a. 不處理的任務：現在的狀態標籤要剛好是 fac-wont-do。只作用在路徑上這一筆。
  async function wontDoTask(c: Context, body: Record<string, unknown>): Promise<Task | EventResult> {
    const seen = strList(body.seen);
    if (!seen) return fail("缺少畫面上的狀態標籤");
    const task = await freshTask(c, seen);
    if (!isTask(task)) return task;
    if (!sameSet(task.status_labels, ["fac-wont-do"])) {
      return fail(`這筆任務現在的狀態標籤是 ${task.status_labels.join("、") || "（沒有）"}，不是 fac-wont-do`);
    }
    return task;
  }

  // 關掉。fac-wont-do 留在關掉的任務上。
  route("/api/tasks/:number/close", async (c, body, events) => {
    const task = await wontDoTask(c, body);
    if (!isTask(task)) return task;
    return writer.closeTask(events, { issue: task.number });
  });

  // 送回分辨。reason 去掉空白後有字才先留言，留言失敗就不換標籤。
  route("/api/tasks/:number/retriage", async (c, body, events) => {
    if (body.reason !== undefined && typeof body.reason !== "string") return fail("reason 要是字串");
    const reason = (body.reason as string | undefined)?.trim() ?? "";
    const task = await wontDoTask(c, body);
    if (!isTask(task)) return task;
    if (reason !== "") {
      const commented = await writer.postComment(events, { issue: task.number, body: reason });
      if (!commented.ok) return commented;
    }
    return writer.swapStatusLabel(events, {
      issue: task.number,
      seen: ["fac-wont-do"],
      add: "fac-triage",
      remove: "fac-wont-do",
    });
  });

  // 5b. 重新派工：停下來的四種情況（stoppedKind），或分辨站單一 fac-triage 加 worker-failed。
  // 只貼 gates.json 的 rerun_label，不撕任何標籤，不碰派工與它的狀態檔。第二次按會被事件擋下。
  route("/api/tasks/:number/rerun", async (c, body, events) => {
    const seen = strList(body.seen);
    if (!seen) return fail("缺少畫面上的狀態標籤");
    const task = await freshTask(c, seen);
    if (!isTask(task)) return task;
    const triageFailed = sameSet(task.status_labels, ["fac-triage"]) && task.waiting_note?.code === "worker-failed";
    if (stoppedKind(task) === null && !triageFailed) {
      const code = task.waiting_note?.code;
      return fail(
        `這筆任務現在的狀態標籤是 ${task.status_labels.join("、") || "（沒有）"}，等待理由是 ${code ?? "（沒有）"}，不是停下來的四種情況，不能重新派工`,
      );
    }
    if (deps.line?.runningTasks?.().has(task.number)) return fail("這筆任務現在有工人在跑，不能重新派工");
    return writer.addRerunLabel(events, { issue: task.number, seen: task.status_labels });
  });

  // 6. 送 PR review。只送評論，event 是 writer 固定的，請求帶什麼都不看。
  route("/api/pulls/:number/review", async (c, body, events) => {
    const raw = c.req.param("number") ?? "";
    const text = str(body.body)?.trim();
    if (!isNumber(raw)) return fail("PR 編號不合法");
    if (!text) return fail("review 內容不能空白");
    return writer.submitReview(events, { pull: Number(raw), body: text });
  });

  // 7. 合併。證據與 head sha 由 writer 重算。
  route("/api/pulls/:number/merge", async (c, body, events) => {
    const raw = c.req.param("number") ?? "";
    const headSha = str(body.headSha);
    if (!isNumber(raw)) return fail("PR 編號不合法");
    if (!headSha) return fail("缺少畫面上的 head sha");
    return writer.mergePull(events, { pull: Number(raw), headSha });
  });

  // 8. 存設定：只改 factory.json 的工人數、關卡與輔機的位子數，commit 到預設分支。路徑與分支由 writer 寫死。
  route("/api/settings", async (_c, body, events) => {
    const cells = body.cells;
    const hasCells = cells !== undefined && cells !== null;
    const hasParallel = body.parallel !== undefined && body.parallel !== null;
    const hasMachine = body.machine !== undefined && body.machine !== null;
    if (!hasCells && !hasParallel && !hasMachine) return fail("缺少五格或工人數");
    if (hasCells && (typeof cells !== "object" || Array.isArray(cells))) return fail("五格要是一個物件");
    if (hasParallel && typeof body.parallel !== "number") return fail("工人數要是數字");
    const machine = (hasMachine ? body.machine : {}) as { index?: unknown; slots?: unknown };
    if (hasMachine && (typeof machine.index !== "number" || typeof machine.slots !== "number")) return fail("輔機的工人數要是數字");
    const sha = str(body.sha);
    if (!sha) return fail("缺少打開時 factory.json 的 sha");
    return writer.commitFactoryJson(events, {
      ...(hasCells ? { cells: cells as Record<string, string> } : {}),
      ...(hasParallel ? { parallel: body.parallel as number } : {}),
      // 只挑 index 與 slots 往下傳，請求裡的其他欄位不看。
      ...(hasMachine ? { machine: { index: machine.index as number, slots: machine.slots as number } } : {}),
      sha,
    });
  });

  // 9. 腳手架的升級、略過、確認（specs/scaffold-diff/design.md 6.2）。
  // 送之前重讀、重算狀態，畫面上的那一版過期就不送。一次只處理一個：
  // 不然連按兩下兩邊都看到還沒送過，同一版兩筆開著的升級任務會讓派工輪流重跑。
  type OpenView = Extract<ScaffoldView, { changes: unknown }>;
  let scaffoldTail: Promise<unknown> = Promise.resolve();
  const scaffoldRoute = (
    path: string,
    // 條件不成立回 null。
    send: (view: OpenView, requests: ScaffoldSnapshot["requests"], body: Record<string, unknown>, events: EventContext) =>
      Promise<EventResult> | null,
  ) =>
    route(path, (c, body, events) => {
      const job = scaffoldTail.then(async () => {
        deps.scaffold.forget();
        const { view, requests } = await deps.scaffold.read(c.req.query("seed-scaffold"));
        if (!view.ok || view.state === "latest" || body.target !== view.latest.commit) return fail(SCAFFOLD_STALE);
        const sent = send(view, requests, body, events);
        if (!sent) return fail(SCAFFOLD_STALE);
        const result = await sent;
        if (result.ok) deps.scaffold.forget();
        return result;
      });
      scaffoldTail = job.catch(() => undefined);
      return job;
    });

  // 同版的略過任務還開著時，「升級」鈕（upgrade 與 confirm）不送：派工由新到舊處理，
  // 舊的略過最後才做，會把剛開或剛確認的升級收掉。
  const skipPending = (requests: ScaffoldSnapshot["requests"], commit: string): Promise<EventResult> | null =>
    hasOpenRequest(requests, UPGRADE_SKIP_LABEL, commit) ? Promise.resolve(fail(SCAFFOLD_SKIP_PENDING)) : null;

  scaffoldRoute("/api/scaffold-diff/upgrade", (view, requests, _body, events) => {
    const commit = view.latest.commit;
    const pending = skipPending(requests, commit);
    if (pending) return pending;
    const allowed =
      (view.state === "available" || view.state === "skipped") &&
      view.checks.untouched.ok &&
      view.checks.manual.ok &&
      // 有值就是停下來的那一版：要在原本那一筆確認，不開新的。
      view.confirmIssue === null &&
      !hasOpenRequest(requests, UPGRADE_LABEL, commit);
    return allowed ? writer.createUpgradeRequest(events, { commit }) : null;
  });

  scaffoldRoute("/api/scaffold-diff/skip", (view, requests, _body, events) => {
    const commit = view.latest.commit;
    const allowed =
      (view.state === "available" || view.state === "waiting-owner" || view.state === "stopped") &&
      !hasOpenRequest(requests, UPGRADE_SKIP_LABEL, commit);
    return allowed ? writer.createSkipRequest(events, { commit, titles: view.changes.map((x) => x.title) }) : null;
  });

  // 確認只對畫面上那一版有效：同一筆、同一版、放掉的東西一項不多一格不差。
  scaffoldRoute("/api/scaffold-diff/confirm", (view, requests, body, events) => {
    const pending = skipPending(requests, view.latest.commit);
    if (pending) return pending;
    const issue = view.confirmIssue;
    if (issue === null || body.issue !== issue || !Array.isArray(body.released)) return null;
    const seen = body.released.map(releasedKey);
    if (!seen.every((k): k is string => k !== null)) return null;
    const { looser, unknown } = view.checks.gates;
    const now = [...looser, ...unknown].map((x) => releasedKey(x) as string);
    return sameSet(seen, now) ? writer.confirmUpgrade(events, { issue }) : null;
  });

  // 規格的三條（B6）。每一條的路徑上只有一個目標；請求內容不收 repo。
  const bad = (c: Context, error: string) => c.json({ ok: false, error }, 400);
  const guarded = (handle: (c: Context, body: Record<string, unknown>, events: EventContext) => Promise<Response>) => async (c: Context) => {
    if (!deps.hasCredential()) return c.json({ ok: false, error: deps.noCredential });
    if (!deps.events) return c.json(fail("這個模式沒有事件送出層"), 501);
    const body = await readBody(c);
    if (!body) return bad(c, "請求內容要是一個 JSON 物件");
    try {
      return await handle(c, body, deps.events);
    } catch (e) {
      return c.json({ ok: false, error: `送出失敗：${e instanceof Error ? e.message : String(e)}` });
    }
  };

  app.post(
    "/api/specs/:feature/files/:file",
    guarded(async (c, b, events) => {
      if (typeof b.content !== "string" || typeof b.sha !== "string") return bad(c, "要有字串的 content 與 sha");
      return c.json(await editSpecFile(events, c.req.param("feature") ?? "", c.req.param("file") ?? "", { content: b.content, sha: b.sha }));
    }),
  );

  app.post(
    "/api/specs/:feature/approve",
    guarded(async (c, b, events) => {
      if (typeof b.gate !== "string" || typeof b.sha !== "string" || typeof b.doc_sha !== "string") {
        return bad(c, "要有字串的 gate、sha 與 doc_sha");
      }
      return c.json(await approveGate(events, c.req.param("feature") ?? "", { gate: b.gate, sha: b.sha, doc_sha: b.doc_sha }));
    }),
  );

  app.post(
    "/api/specs/:feature/return",
    guarded(async (c, b, events) => {
      if (
        typeof b.gate !== "string" ||
        typeof b.sha !== "string" ||
        typeof b.doc_sha !== "string" ||
        typeof b.reason !== "string"
      ) {
        return bad(c, "要有字串的 gate、sha、doc_sha 與 reason");
      }
      return c.json(
        await returnGate(events, c.req.param("feature") ?? "", { gate: b.gate, sha: b.sha, doc_sha: b.doc_sha, reason: b.reason }),
      );
    }),
  );

  // 標註畫面方案：截圖、一個 commit 放圖、退回 requirements。body 最大 MAX_BODY_BYTES，超過 413。
  app.post("/api/specs/:feature/annotate", async (c) => {
    if (!deps.hasCredential()) return c.json({ ok: false, error: deps.noCredential });
    if (!deps.events) return c.json(fail("這個模式沒有事件送出層"), 501);
    if (!deps.annotate) return c.json(fail("這個模式沒有標註送出"), 501);
    const tooBig = () => c.json(fail(`請求超過 ${MAX_BODY_BYTES / 1024 / 1024} MB 的上限，不收`), 413);
    const declared = Number(c.req.header("content-length") ?? "0");
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) return tooBig();
    const text = await c.req.text();
    if (Buffer.byteLength(text) > MAX_BODY_BYTES) return tooBig();
    let raw: unknown;
    try {
      raw = JSON.parse(text);
    } catch {
      return bad(c, "請求內容要是一個 JSON 物件");
    }
    try {
      const out = await submitAnnotations(
        {
          ctx: deps.events,
          screenshotter: deps.annotate.screenshotter,
          planOrigin: `http://127.0.0.1:${deps.annotate.port}`,
        },
        c.req.param("feature") ?? "",
        raw,
      );
      return c.json(out.result, out.status);
    } catch (e) {
      return c.json({ ok: false, error: `送出失敗：${e instanceof Error ? e.message : String(e)}` });
    }
  });
}
