import { extname, resolve, sep } from "node:path";
import type { Hono } from "hono";
import { designKind, isDesignPath } from "../../shared/design-paths.ts";
import type { DesignDirResponse, DesignOriginResponse, DispatchRecord, EvidenceIndexResponse, RelationsResponse, Station, Task, WaitingItem, WaitingNote } from "../../shared/model.ts";
import { OUTER_LABEL, outerWaiting, parseOuterState } from "../../shared/outer-loop.ts";
import { readOuterState } from "../outer/state.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { SHIP_TEXT } from "../../shared/ship.ts";
import { readGlossary } from "../glossary/glossary.ts";
import { deriveLine, deriveTaskDecisions, stateChain, taskLabelEvents } from "../line/derive.ts";
import { markReadFailure } from "../monitor-log/read-failure.ts";
import { findDispatchStopped } from "../line/stopped.ts";
import { derivePlace } from "../line/place.ts";
import { shipOf } from "../line/ship.ts";
import type { DispatchOutcome } from "../local/dispatch-outcome.ts";
import type { WaitingRecord } from "../local/dispatch-waiting.ts";
import type { TraceIndex } from "../local/traces.ts";
import { nothingToSee } from "../line/no-screen.ts";
import { matchPulls, toPullRequest } from "../line/pull.ts";
import { kickedItem, readQueueInput, withMerged, type QueueInput } from "../line/queue.ts";
import { isQueued } from "../../shared/queue.ts";
import type { DispatchTable } from "../line/table.ts";
import { anomalyWaitingItems, computeWaitingItems } from "../line/waiting.ts";
import type { Source } from "../config.ts";
import { relate, type RawResult } from "../relations/relate.ts";
import { readSettings } from "../settings/read.ts";
import type { QueueTrail } from "../../shared/queue.ts";
import { classifyPullError, type PullDetailResponse, type PullDetailResult } from "../../shared/pull-detail.ts";
import { failSeedPullDetail, failSeedQueue } from "../source/seed.ts";
import type { EvidenceFile, IssueRef, OnProgress, PullInfo, ReadSource, SpecFile } from "../source/types.ts";
import type { PlansResponse } from "../../shared/annotate.ts";
import { listPlans } from "../annotate/plans.ts";
import { isValidFeature, listSpecs, readSpec } from "../specs/specs.ts";
import { isVersionFile, loadSpecVersions } from "../specs/versions.ts";
import type { SpecVersionsResponse } from "../../shared/model.ts";
import type { UpdateLogItem, UpdateLogResponse } from "../../shared/update-log.ts";
import { isRecording, isSkipped, latestRound, posterFor, roundOf } from "../evidence/layout.ts";
import { parseRange } from "../evidence/range.ts";
import { composeUpdateLog, evidencePullNumbers } from "../update-log/update-log.ts";
import { createSeedRefreshing } from "../update-log/seed-refreshing.ts";
import { createUpdateLogSnapshot, type UpdateLogStore } from "../update-log/snapshot.ts";
import { SIM_FAIL, seedFailsQueue, simulatedReader } from "./poll.ts";

// B3 要的兩樣東西：派工表（啟動時讀好）與派工紀錄（每一次請求重讀）。
export interface LineContext {
  table: DispatchTable;
  dispatchRecords: () => Record<number, DispatchRecord>;
  // 工廠的工人留言用的帳號。只有這個帳號寫的證據與風險說明算數。
  account: string | null;
  // 動作紀錄索引。每一次呼叫重掃目錄，不快取；一次請求只呼叫一次。
  traces: () => TraceIndex;
  // 派工結果。每一次呼叫重讀；沒給就是沒有結果。
  dispatchOutcomes?: () => Record<number, DispatchOutcome>;
  // 派工記的「風險說明看過了」的 head。每一次呼叫重讀；沒給就是沒有看過。
  reviewPassed?: () => Record<number, string>;
  // dispatch-running.json 裡正在跑的任務編號。每一次呼叫重讀；沒給就是沒有人在跑。
  runningTasks?: () => Set<number>;
  // 同一份檔案裡每一筆跑的是哪一站。沒給就不知道。
  runningStations?: () => Map<number, Station>;
  // dispatch-waiting.json 的內容。每一次呼叫重讀（過 fs-cache）；沒給就是沒有理由。
  waitingRecords?: () => Record<number, WaitingRecord>;
  // owner/repo。留言連結用。沒給就不產連結。
  repo?: string;
  // 外迴圈狀態檔的目錄。createApp 從自己的 outerDir 補上；沒給就當還沒跑過。
  outerDir?: string;
}

// 外迴圈任務要不要廠主做事。每一次重讀狀態檔：任務沒變、狀態檔也可能變了。
function outerOf(issue: IssueRef, dir: string | undefined): NonNullable<Task["outer"]> {
  const none = { waiting: null, count: 0 };
  if (issue.state !== "open" || dir === undefined) return none;
  const file = readOuterState(dir, issue.number);
  if (file === null) return none;
  const state = file.ok ? parseOuterState(issue.number, file.raw) : null;
  if (state !== null) return outerWaiting(state, issue.labels);
  // 讀不懂就算不出要做什麼。任務停在等廠主的話照樣出卡，不然那一筆整個看不到。
  return issue.labels.includes("fac-needs-decision") ? { waiting: "unreadable", count: 0 } : none;
}

// 預覽情境 ?seed-cache=<編號> 用的固定過去時間。只有 seed 模式才讀那個參數。
export const SEED_CACHE_AT = "2026-12-04T11:30:00.000Z";

export function seedCacheNumber(source: Source | undefined, raw: string | undefined): number | undefined {
  return source === "seed" && raw !== undefined && /^\d+$/.test(raw) ? Number(raw) : undefined;
}

// 預覽情境 seed-update-log-slow=<毫秒>：更新日誌的讀取先等這麼久。整數，夾在 0 到上限；不是整數就當沒有。
// 見 specs/list-loading/design.md 6.1。
export const SEED_UPDATE_LOG_SLOW_MAX = 60_000;

export function seedUpdateLogSlowMs(raw: string | undefined): number {
  if (raw === undefined || !/^\d+$/.test(raw)) return 0;
  return Math.min(Number(raw), SEED_UPDATE_LOG_SLOW_MAX);
}

// 預覽 ?seed-fail=account：預覽的帳號是固定值，造不出「問不到」。
// 只有 seed 模式才讀那個參數，github 模式連看都不看。
export function lineFor(line: LineContext, source: Source | undefined, raw: string | undefined): LineContext;
export function lineFor(line: LineContext | undefined, source: Source | undefined, raw: string | undefined): LineContext | undefined;
export function lineFor(line: LineContext | undefined, source: Source | undefined, raw: string | undefined): LineContext | undefined {
  if (line === undefined || source !== "seed" || !(raw ?? "").split(",").includes("account")) return line;
  return { ...line, account: null };
}

const WAITING_REASON_MAX = 300;

// design 6.1 規則 1–5。關掉的、沒有那一筆、標籤對不上都不填。reason 只當字串。
function toWaitingNote(
  issue: IssueRef,
  statusLabels: string[],
  line: LineContext,
): WaitingNote | undefined {
  if (issue.state !== "open") return undefined;
  const rec = line.waitingRecords?.()[issue.number];
  if (rec === undefined) return undefined;
  const current = statusLabels.length === 0 ? null : statusLabels.length === 1 ? statusLabels[0] : undefined;
  if (current === undefined || rec.label !== current) return undefined;
  if (typeof rec.code !== "string" || typeof rec.human !== "boolean") return undefined;
  const first = (typeof rec.reason === "string" ? rec.reason : "").split(/\r?\n/)[0]?.trim() ?? "";
  const chars = Array.from(first);
  const reason = chars.length > WAITING_REASON_MAX ? `${chars.slice(0, WAITING_REASON_MAX).join("")}…` : first;
  return {
    code: rec.code,
    human: rec.human,
    reason,
    ...(typeof rec.cause === "string" && rec.cause !== "" ? { cause: rec.cause } : {}),
    ...(typeof rec.at === "string" ? { at: rec.at } : {}),
  };
}

// 等廠主的那一刻起算：最後一次貼 fac-needs-decision。重寫中派工暫時撕掉它，時間照最後那一次。
function outerPlace(outer: NonNullable<Task["outer"]>, timeline: Timeline): Task["place"] {
  if (outer.waiting === null) return null;
  const asked = timeline.filter((e) => e.type === "labeled" && e.label === "fac-needs-decision").at(-1);
  return {
    box: "外迴圈",
    state: "waiting",
    since: asked?.type === "labeled" ? asked.at : null,
    blocker_station: false,
    stopped_from: null,
    awaiting_children: false,
    spec_blocks: null,
    spec_stage: null,
  };
}

export function toTask(
  issue: IssueRef,
  timeline: Awaited<ReturnType<ReadSource["getTimeline"]>>,
  pulls: PullInfo[],
  specs: SpecFile[],
  line: LineContext,
  traces: TraceIndex,
  queue?: QueueInput,
): Task {
  const matched = withMerged(matchPulls(issue.number, pulls), queue);
  const statusLabels = issue.labels.filter((l) => line.table.statusLabels.has(l));
  const dispatch = line.dispatchRecords()[issue.number];
  const pullViews = matched.map((p) => toPullRequest(p, line.account, queue?.state));
  // 排在佇列裡不算待決定：不加等廠主的項目。待決定卡、待決定頁、分頁標題、通知都吃這一份。
  // 被移出超過一輪沒人接手：加一條 hold 的項目，算親自決定。
  const queued = isQueued({ pulls: pullViews });
  const kicked = queued || issue.state !== "open" ? undefined : kickedItem(matched, queue);
  const running = line.runningTasks?.().has(issue.number) ?? false;
  const runningStation = line.runningStations?.().get(issue.number);
  const waitingNote = toWaitingNote(issue, statusLabels, line);
  // 合併過、還沒關的任務：廠主沒有東西要合併，原本的項目整份換掉。只有上線沒成功要廠主動手。
  const ship = shipOf({ state: issue.state, statusLabels, pulls: matched, running, runningStation, note: waitingNote });
  const waitingItems: WaitingItem[] = ship
    ? ship.state === "failed"
      ? [{ kind: "other", text: SHIP_TEXT.failed, hold: true }]
      : []
    : queued
      ? []
      : [...computeWaitingItems(issue, statusLabels, specs), ...(kicked ? [kicked] : [])];
  const derived = deriveLine({
    task: issue,
    timeline,
    pulls: matched,
    table: line.table,
    dispatch,
    waiting: waitingItems.map((i) => i.text),
    waiting_items: waitingItems,
    account: line.account,
    traces,
    ...(line.repo !== undefined ? { repo: line.repo } : {}),
  });
  // 外迴圈任務不走產品產線：停在哪一框只看狀態檔要不要廠主做事，不看狀態標籤。
  const outer = issue.labels.includes(OUTER_LABEL) ? outerOf(issue, line.outerDir) : undefined;
  const place = outer
    ? outerPlace(outer, timeline)
    : derivePlace({
        task: issue,
        statusLabels,
        line: derived,
        timeline,
        specs,
        table: line.table,
        running,
        runningStation,
        queued,
        ...(ship ? { ship } : {}),
      });
  // design 6.2：異常框、而且沒有要廠主做的標籤（waiting 是空的），才補異常原因。waiting 與 waiting_items 同長同序。
  let finalLine = derived;
  if (place?.box === "異常" && derived.waiting.length === 0) {
    const pullCount = matched.filter((p) => p.state === "open" || p.state === "merged").length;
    const items = anomalyWaitingItems(statusLabels, pullCount, derived.unknown_labels);
    finalLine = { ...derived, waiting: items.map((i) => i.text), waiting_items: items };
  }
  const stopped =issue.state === "closed" ? null : findDispatchStopped(timeline, stateChain(timeline, line.table), line.account, matched);
  // 佇列還沒讀到或讀失敗：停在驗證關卡、有開著的 PR 的那幾筆不能當成一定沒在排隊。
  const state = queue?.state;
  const queueCheck =
    (state?.status === "pending" || state?.status === "unreadable") && place?.box === "驗證關卡" && matched.some((p) => p.state === "open")
      ? state
      : undefined;
  // 只算停在驗證關卡的那幾筆：任務開著、狀態標籤只有 fac-evidence。
  const nothing =
    issue.state === "open" && statusLabels.length === 1 && statusLabels[0] === "fac-evidence" && nothingToSee(matched, line.account, issue.body);
  // 不做只看已關的任務。duplicate 不算。
  const wontDo = issue.state === "closed" && (issue.labels.includes("fac-wont-do") || issue.state_reason === "not_planned");
  return {
    number: issue.number,
    title: issue.title,
    body: issue.body,
    state: issue.state,
    status_labels: statusLabels,
    kind_labels: issue.labels.filter((l) => l.startsWith("fac-kind-")),
    gate_labels: issue.labels.filter((l) => l.startsWith("fac-gate-")),
    severity: deriveSeverity(issue.labels),
    line: finalLine,
    label_events: taskLabelEvents(timeline, line.table),
    place,
    pulls: pullViews,
    ...(outer ? { outer } : {}),
    ...(queueCheck ? { queue_check: queueCheck } : {}),
    ...(nothing ? { nothing_to_see: true as const } : {}),
    decisions: deriveTaskDecisions(timeline, matched, line.table),
    ...(stopped ? { dispatch_stopped: stopped } : {}),
    ...(waitingNote ? { waiting_note: waitingNote } : {}),
    ...(line.account === null ? { account_unknown: true as const } : {}),
    ...(issue.closed_at ? { closed_at: issue.closed_at } : {}),
    ...(wontDo ? { wont_do: true as const } : {}),
  };
}

// 預覽 ?seed-fail=queue：只有 seed 模式才讀，github 模式連看都不看。
export function queueReader(reader: ReadSource, source: Source | undefined, raw: string | undefined): ReadSource {
  return source === "seed" && seedFailsQueue(raw) ? failSeedQueue(reader) : reader;
}

type Timeline = Awaited<ReturnType<ReadSource["getTimeline"]>>;

// 每一筆任務的時間線。先回報 (0, 總數)，每讀完一筆再回報一次。
export async function readTimelines(
  reader: ReadSource,
  issues: IssueRef[],
  onProgress?: OnProgress,
): Promise<Timeline[]> {
  onProgress?.(0, issues.length);
  let done = 0;
  return Promise.all(
    issues.map(async (i) => {
      const timeline = await reader.getTimeline(i.number);
      onProgress?.(++done, issues.length);
      return timeline;
    }),
  );
}

// 組 /api/tasks 的 Task[]。資料都讀好了，這裡不碰 reader。timelines 與 issues 一一對應。
export function assembleTasks(
  issues: IssueRef[],
  timelines: Timeline[],
  pulls: PullInfo[],
  specs: SpecFile[],
  line: LineContext,
  traces: TraceIndex,
  // 給了就由它決定每一筆怎麼算（輪詢用它暫存已關掉的任務）。build 是現算。
  wrap?: (issue: IssueRef, matched: PullInfo[], build: () => Task) => Task,
  queue?: QueueInput,
): Task[] {
  return issues.map((i, k) => {
    const build = () => toTask(i, timelines[k] ?? [], pulls, specs, line, traces, queue);
    return wrap ? wrap(i, matchPulls(i.number, pulls), build) : build();
  });
}

// /api/relations 的回應。每一筆各自成敗：一筆失敗只標那一筆，不丟例外。
export async function readRelations(
  reader: ReadSource,
  issues: IssueRef[],
  onProgress?: OnProgress,
  opts?: { partial?: boolean; fresh?: boolean },
): Promise<RelationsResponse> {
  const results: Record<number, RawResult> = {};
  onProgress?.(0, issues.length);
  let done = 0;
  await Promise.all(
    issues.map(async (i) => {
      try {
        results[i.number] = { ok: true, raw: await reader.getRelations(i.number, opts?.fresh ? { fresh: true } : undefined) };
      } catch (e) {
        results[i.number] = { ok: false, reason: e instanceof Error ? e.message : String(e) };
      }
      onProgress?.(++done, issues.length);
    }),
  );
  return { status: "ok", relations: relate(issues, results, opts) };
}

// 重讀一筆任務現在的樣子。送出動作前 server 用它重算，不信畫面。
export async function loadTask(reader: ReadSource, line: LineContext, number: number): Promise<Task | undefined> {
  const [issues, pulls, specs] = await Promise.all([reader.listTasks(), reader.listPulls(), reader.listSpecFiles()]);
  const issue = issues.find((i) => i.number === number);
  if (!issue) return undefined;
  const queue = await readQueueInput(reader, [issue], pulls);
  return toTask(issue, await reader.getTimeline(number), pulls, specs, line, line.traces(), queue);
}

// 證據型別：只認 png、jpeg、webm、mp4、md、txt，其他一律當純文字送。
const EVIDENCE_MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webm": "video/webm",
  ".mp4": "video/mp4",
  ".md": "text/markdown; charset=utf-8",
  ".txt": "text/plain; charset=utf-8",
};

const DESIGN_IMAGE_MIME: Record<string, string> = {
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
};

const EVIDENCE_KIND: Record<string, "image" | "video"> = {
  ".png": "image",
  ".jpg": "image",
  ".jpeg": "image",
  ".webm": "video",
  ".mp4": "video",
};

// 證據區要畫的檔案：用放法規則取最新一輪，留 shots/、run1/ 底下的圖片與錄影，以及方案圖（plan-*.png）。
// run1/ 子資料夾裡的圖只留 -diff.png。-diff.png 排最前，其餘照名稱。
// 給了 commit 就只取那一輪（對不上是空），其餘規則相同。
export function toEvidenceIndex(files: EvidenceFile[], commit?: string): EvidenceIndexResponse {
  const out: EvidenceIndexResponse["files"] = [];
  const round = (commit === undefined ? latestRound(files) : roundOf(files, commit)).files;
  for (const { file, rel } of round) {
    if (isSkipped(rel)) continue;
    const base = rel[rel.length - 1] ?? "";
    const kind = EVIDENCE_KIND[extname(base).toLowerCase()];
    if (!kind) continue;
    const top = rel[0]?.toLowerCase();
    const lower = base.toLowerCase();
    let keep = false;
    if (rel.length === 1) {
      keep = kind === "image" && lower.startsWith("plan-");
    } else if (top === "shots") {
      keep = true;
    } else if (top === "run1") {
      if (rel.length === 2) keep = true;
      else keep = kind === "video" ? isRecording(rel) : lower.endsWith("-diff.png");
    }
    if (!keep) continue;
    const poster = kind === "video" ? posterFor(rel, round) : null;
    out.push({ name: file.name, kind, ...(poster !== null ? { poster } : {}) });
  }
  const diff = (n: string): number => (n.endsWith("-diff.png") ? 0 : 1);
  out.sort((a, b) => diff(a.name) - diff(b.name) || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  return { files: out };
}

// 證據路徑：有 ..、反斜線、空位元組、或解析後跑出基底，一律不合法。
export function isSafeEvidencePath(raw: string): boolean {
  let decoded: string;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    return false;
  }
  if (decoded === "" || decoded.includes("\0") || decoded.includes("\\")) return false;
  if (decoded.split("/").some((seg) => seg === ".." || seg === "")) return false;
  const base = resolve("/evidence-base");
  const full = resolve(base, decoded);
  return full.startsWith(base + sep);
}

function videoResponse(data: Uint8Array, type: string, header: string | undefined): Response {
  const size = data.byteLength;
  const range = parseRange(header, size);
  const headers: Record<string, string> = { "Accept-Ranges": "bytes" };
  if (range === "unsatisfiable") {
    return new Response(null, { status: 416, headers: { ...headers, "Content-Range": `bytes */${size}` } });
  }
  const part = range === "whole" ? data : data.subarray(range.start, range.end + 1);
  headers["Content-Type"] = type;
  headers["Content-Length"] = String(part.byteLength);
  if (range !== "whole") headers["Content-Range"] = `bytes ${range.start}-${range.end}/${size}`;
  return new Response(part as BodyInit, { status: range === "whole" ? 200 : 206, headers });
}

// /api/relations?numbers= 一次最多收幾個編號。
const MAX_NUMBERS = 200;

// 全部 GET 的 API。B2 的兩條加 B3 的兩條。
export function registerReadRoutes(
  app: Hono,
  reader: ReadSource | undefined,
  line?: LineContext,
  glossaryDir?: string,
  source?: Source,
  seedDir?: string,
  annotatePort?: number,
  updateLogStore?: UpdateLogStore,
): void {
  // 名詞定義：每一次請求重讀，不快取。檔名固定，不收請求帶來的路徑。
  app.get("/api/glossary", async (c) => {
    if (!glossaryDir) return c.text("找不到", 404);
    const body = await readGlossary(glossaryDir);
    // seed 模式才看 ?seed-tip-order=fixed；github 模式連看都不看。
    if (body.status === "ok" && source === "seed" && c.req.query("seed-tip-order") === "fixed") {
      return c.json({ ...body, tip_order: "fixed" });
    }
    return c.json(body);
  });

  // 設定：現在實際的關卡與工人數。每一次請求問來源，不在這裡快取。
  // 讀失敗不丟 502：失敗的原因在 GateSettings 裡，畫面要寫出來。
  // seed 模式才看 ?seed-factory=，選哪一種 factory.json；github 模式不看。
  app.get("/api/settings", async (c) => {
    const variant = source === "seed" ? c.req.query("seed-factory") : undefined;
    return c.json(await readSettings(reader, variant));
  });

  // 每一次請求從來源重讀，不快取。
  app.get("/api/tasks",async (c) => {
    if (!reader || !line) return c.text("找不到", 404);
    try {
      const [issues, pulls, specs] = await Promise.all([reader.listTasks(), reader.listPulls(), reader.listSpecFiles()]);
      const traces = line.traces();
      const timelines = await readTimelines(reader, issues);
      const queue = await readQueueInput(queueReader(reader, source, c.req.query("seed-fail")), issues, pulls);
      const tasks = assembleTasks(issues, timelines, pulls, specs, lineFor(line, source, c.req.query("seed-fail")), traces, undefined, queue);
      const seeded = seedCacheNumber(source, c.req.query("seed-cache"));
      return c.json({ tasks: tasks.map((t) => (t.number === seeded ? { ...t, cached_at: SEED_CACHE_AT } : t)) });
    } catch (e) {
      markReadFailure(c, e);
      return c.text(`讀取失敗：${e instanceof Error ? e.message : String(e)}`, 502);
    }
  });

  // 每一次請求重讀。每一筆各自成敗：一筆失敗只標那一筆。
  app.get("/api/relations", async (c) => {
    // 沒有 reader 就沒有任務可以列。最上層 status 讓畫面說「沒有憑證」，不會看起來像「沒有關係」。
    if (!reader) return c.json({ status: "no-credential", relations: {} });
    // 預覽情境 seed-fail=relations：只有 seed 模式才讀，github 模式連看都不看。
    // seed-fail=relations-no-credential：每一次重讀都是最上層 no-credential，與 /api/load 的那一種一致。
    if (source === "seed" && (c.req.query("seed-fail") ?? "").split(",").includes("relations-no-credential")) {
      return c.json({ status: "no-credential", relations: {} });
    }
    if (source === "seed" && c.req.query("seed-fail") === "relations") return c.text("讀取失敗：預覽模擬的讀取失敗", 502);
    // 預覽情境 seed-relations-slow=<毫秒>：只有 seed 模式才讀。整數夾在 0 到 5000，不是整數當沒有。
    if (source === "seed") {
      const slow = c.req.query("seed-relations-slow");
      if (slow !== undefined && /^\d+$/.test(slow)) {
        const ms = Math.min(5000, Number(slow));
        if (ms > 0) await new Promise((r) => setTimeout(r, ms));
      }
    }
    // ?numbers=：只讀指定的幾筆，不讀清單。去重、安全正整數、最多 200 個。
    const rawNumbers = c.req.query("numbers");
    if (rawNumbers !== undefined) {
      // 預覽情境 seed-closed-relations=fail：只讓帶編號的補讀失敗，輪詢那一條不改。只有 seed 模式才讀。
      if (source === "seed" && c.req.query("seed-closed-relations") === "fail") return c.text(`讀取失敗：${SIM_FAIL}`, 502);
      const numbers = [
        ...new Set(rawNumbers.split(",").filter((s) => /^\d+$/.test(s)).map(Number).filter((n) => Number.isSafeInteger(n) && n > 0)),
      ].slice(0, MAX_NUMBERS);
      if (numbers.length === 0) return c.json({ status: "ok", relations: {} });
      // fresh=1 只收一個編號：避免有人用它一次重讀很多筆。
      const fresh = c.req.query("fresh") === "1";
      if (fresh && numbers.length > 1) return c.text("fresh 只收一個編號", 400);
      return c.json(
        await readRelations(reader, numbers.map((number) => ({ number })) as IssueRef[], undefined, { partial: true, ...(fresh ? { fresh } : {}) }),
      );
    }
    let issues: IssueRef[];
    try {
      issues = await reader.listOpenTasks();
    } catch (e) {
      markReadFailure(c, e);
      return c.text(`讀取失敗：${e instanceof Error ? e.message : String(e)}`, 502);
    }
    // 輪詢只讀開著的：清單外（已關）的參照照樣算「有」，畫面端合併手上已關的那幾筆。
    return c.json(await readRelations(reader, issues, undefined, { partial: true }));
  });

  app.get("/api/tasks/:number", async (c) => {
    if (!/^\d+$/.test(c.req.param("number"))) return c.text("任務編號不合法", 400);
    if (!reader || !line) return c.text("找不到", 404);
    const number = Number(c.req.param("number"));
    try {
      const [found, pulls, specs] = await Promise.all([reader.getTask(number), reader.listPulls(), reader.listSpecFiles()]);
      if (found.kind !== "found") return c.text("找不到", 404);
      const issue = found.issue;
      const queue = await readQueueInput(queueReader(reader, source, c.req.query("seed-fail")), [issue], pulls);
      const task = toTask(issue, await reader.getTimeline(number), pulls, specs, lineFor(line, source, c.req.query("seed-fail")), line.traces(), queue);
      return c.json(number === seedCacheNumber(source, c.req.query("seed-cache")) ? { ...task, cached_at: SEED_CACHE_AT } : task);
    } catch (e) {
      markReadFailure(c, e);
      return c.text(`讀取失敗：${e instanceof Error ? e.message : String(e)}`, 502);
    }
  });

  // 合併佇列的經過。只在開詳細頁時打一次，不放進輪詢。讀不到回 unreadable 與原因，不回空陣列。
  app.get("/api/tasks/:number/queue", async (c) => {
    if (!/^\d+$/.test(c.req.param("number"))) return c.text("任務編號不合法", 400);
    if (!reader) return c.text("找不到", 404);
    const number = Number(c.req.param("number"));
    c.header("Cache-Control", "no-store");
    const queueReader =
      source === "seed" && (c.req.query("seed-fail") ?? "").split(",").includes("queue") ? failSeedQueue(reader) : reader;
    try {
      const [issues, pulls] = await Promise.all([reader.listTasks(), reader.listPulls()]);
      if (!issues.some((i) => i.number === number)) return c.text("找不到", 404);
      const matched = matchPulls(number, pulls);
      // 開著的優先；都關了就取編號最大的那一個。
      const pull = matched.filter((p) => p.state === "open").at(-1) ?? [...matched].sort((a, b) => a.number - b.number).at(-1);
      if (!pull) return c.json({ status: "ok", events: [], enqueued: 0, removed: 0 } satisfies QueueTrail);
      return c.json(await queueReader.getQueueTrail(pull.number));
    } catch (e) {
      return c.json({ status: "unreadable", reason: e instanceof Error ? e.message : String(e) } satisfies QueueTrail);
    }
  });

  // 實作站的 PR 細節。只在點開實作站時打，不進輪詢。每個配得上的 PR 各讀一次、各自成敗。
  // 日誌不記說明與檔名：這裡不呼叫任何 log。
  app.get("/api/tasks/:number/pull-detail", async (c) => {
    if (!/^\d+$/.test(c.req.param("number"))) return c.text("任務編號不合法", 400);
    if (!reader) return c.text("找不到", 404);
    const number = Number(c.req.param("number"));
    c.header("Cache-Control", "no-store");
    const detailReader =
      source === "seed" && (c.req.query("seed-fail") ?? "").split(",").includes("pull-detail") ? failSeedPullDetail(reader) : reader;
    try {
      const [issues, pulls] = await Promise.all([reader.listTasks(), reader.listPulls()]);
      if (!issues.some((i) => i.number === number)) return c.text("找不到", 404);
      const numbers = matchPulls(number, pulls).map((p) => p.number).sort((a, b) => b - a);
      const results = await Promise.all(
        numbers.map(async (n): Promise<PullDetailResult> => {
          try {
            return await detailReader.getPullDetail(n);
          } catch (e) {
            return { number: n, status: "unreadable", kind: classifyPullError(e), reason: e instanceof Error ? e.message : String(e) };
          }
        }),
      );
      return c.json({ pulls: results } satisfies PullDetailResponse);
    } catch (e) {
      markReadFailure(c, e);
      return c.text(`讀取失敗：${e instanceof Error ? e.message : String(e)}`, 502);
    }
  });

  app.get("/api/specs", async (c) => {
    if (!reader) return c.text("找不到", 404);
    const sim = simulatedReader(reader, source ?? "github", seedDir, (n) => c.req.query(n));
    if (sim.fail) return c.text(SIM_FAIL, 502);
    try {
      return c.json({ specs: await listSpecs(sim.reader) });
    } catch (e) {
      markReadFailure(c, e);
      return c.text(`讀取失敗：${e instanceof Error ? e.message : String(e)}`, 502);
    }
  });

  // 更新日誌：合成已上線的清單。只讀三份既有來源（任務、PR、規格檔案），唯讀。
  // 任一份讀失敗回 502 與原因，不回部分資料。
  // 有 snapshot 馬上回，背景再算一次；沒有 snapshot 才同步算（design 6.1）。
  const buildUpdateLog = async (r: ReadSource): Promise<UpdateLogItem[]> => {
    const [issues, pulls, files] = await Promise.all([r.listTasks(), r.listPulls(), r.listSpecFiles()]);
    const evidence = new Map<number, EvidenceFile[]>();
    for (const n of evidencePullNumbers(issues, pulls)) evidence.set(n, await r.listEvidence(n));
    return composeUpdateLog(issues, pulls, files, evidence);
  };
  const updateLogSnapshot = reader
    ? createUpdateLogSnapshot({ build: () => buildUpdateLog(reader), ...(updateLogStore ? { store: updateLogStore } : {}) })
    : undefined;
  const seedRefreshing = createSeedRefreshing(() => Date.now());
  app.get("/api/update-log", async (c) => {
    if (!reader || !updateLogSnapshot) return c.text("找不到", 404);
    // 預覽造「讀取中」與「讀不到」：只有 seed 模式讀。兩個一起帶時先慢再失敗。
    if (source === "seed") {
      const ms = seedUpdateLogSlowMs(c.req.query("seed-update-log-slow"));
      if (ms > 0) await new Promise((r) => setTimeout(r, ms));
      if (c.req.query("seed-update-log") === "fail") return c.text(SIM_FAIL, 502);
    }
    const sim = simulatedReader(reader, source ?? "github", seedDir, (n) => c.req.query(n));
    if (sim.fail) return c.text(SIM_FAIL, 502);
    try {
      // 預覽造情境換了讀取來源時不走 snapshot：情境的資料不能蓋掉真的那一份。
      if (sim.reader !== reader) {
        const items = await buildUpdateLog(sim.reader);
        return c.json({ items, built_at: new Date().toISOString(), refreshing: false, refresh_error: null } satisfies UpdateLogResponse);
      }
      const snap = (await updateLogSnapshot.get()) satisfies UpdateLogResponse;
      // 預覽造「更新中」：只有 seed 模式讀，github 模式連看都不看。
      if (source === "seed" && c.req.query("seed-update-log") === "refreshing") {
        return c.json({ ...snap, refreshing: seedRefreshing() } satisfies UpdateLogResponse);
      }
      return c.json(snap);
    } catch (e) {
      markReadFailure(c, e);
      return c.text(`讀取失敗：${e instanceof Error ? e.message : String(e)}`, 502);
    }
  });

  app.get("/api/specs/:feature", async (c) => {
    if (!isValidFeature(c.req.param("feature"))) return c.text("功能名稱不合法", 400);
    if (!reader) return c.text("找不到", 404);
    const sim = simulatedReader(reader, source ?? "github", seedDir, (n) => c.req.query(n));
    if (sim.fail) return c.text(SIM_FAIL, 502);
    try {
      const feature = await readSpec(sim.reader, c.req.param("feature"));
      return feature ? c.json(feature) : c.text("找不到", 404);
    } catch (e) {
      markReadFailure(c, e);
      return c.text(`讀取失敗：${e instanceof Error ? e.message : String(e)}`, 502);
    }
  });

  // 標註畫面的方案清單：每個方案是否讀得到，加上方案 port 的 origin。讀一次 listSpecFiles。
  app.get("/api/specs/:feature/plans", async (c) => {
    const feature = c.req.param("feature");
    if (!isValidFeature(feature)) return c.text("功能名稱不合法", 400);
    if (!reader || annotatePort === undefined) return c.text("找不到", 404);
    const sim = simulatedReader(reader, source ?? "github", seedDir, (n) => c.req.query(n));
    if (sim.fail) return c.text(SIM_FAIL, 502);
    try {
      const plans = (await listPlans(sim.reader, feature)).map((p) =>
        p.content === "" ? { name: p.name, ok: false, error: "這個方案檔是空的" } : { name: p.name, ok: true },
      );
      return c.json({ plans, origin: `http://127.0.0.1:${annotatePort}` } satisfies PlansResponse);
    } catch (e) {
      markReadFailure(c, e);
      return c.text(`讀取失敗：${e instanceof Error ? e.message : String(e)}`, 502);
    }
  });

  // 一份規格檔案的歷史版本，由舊到新。只讀。讀不到回 200 與空清單加原因，不是錯誤。
  app.get("/api/specs/:feature/versions/:file", async (c) => {
    const feature = c.req.param("feature");
    if (!isValidFeature(feature)) return c.text("功能名稱不合法", 400);
    if (!reader || !isVersionFile(c.req.param("file"))) return c.text("找不到", 404);
    const sim = simulatedReader(reader, source ?? "github", seedDir, (n) => c.req.query(n));
    if (sim.fail) return c.text(SIM_FAIL, 502);
    return c.json((await loadSpecVersions(sim.reader, feature, c.req.param("file"))) satisfies SpecVersionsResponse);
  });

  // 設計稿的圖片與 .md。.html 不走這裡，走方案 port 的 /design/。
  app.get("/api/design-file", async (c) => {
    const path = c.req.query("path") ?? "";
    if (!isDesignPath(path)) return c.text("路徑不在設計稿資料夾", 400);
    const kind = designKind(path);
    if (kind !== "image" && kind !== "md") return c.text("不支援預覽", 400);
    if (!reader?.readDesignFile) return c.text("找不到", 404);
    try {
      const r = await reader.readDesignFile(path);
      if (r.kind === "missing") return c.text("尚未合併，看不到", 404, { "Cache-Control": "no-store" });
      return new Response(r.data as BodyInit, {
        headers: {
          "Content-Type": kind === "md" ? "text/plain; charset=utf-8" : (DESIGN_IMAGE_MIME[extname(path).toLowerCase()] ?? "application/octet-stream"),
          "Cache-Control": "no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    } catch (e) {
      // 不帶原始錯誤：它可能含本機路徑。
      markReadFailure(c, e);
      return c.text("讀取失敗", 502, { "Cache-Control": "no-store" });
    }
  });

  // 設計稿資料夾的一層。只讀預設分支，不快取。
  app.get("/api/design-dir", async (c) => {
    const path = c.req.query("path") ?? "";
    if (!isDesignPath(path)) return c.text("路徑不在設計稿資料夾", 400);
    if (designKind(path) !== "folder") return c.text("不支援預覽", 400);
    if (!reader?.listDesignDir) return c.text("找不到", 404);
    try {
      const r = await reader.listDesignDir(path);
      if (r.kind === "missing") return c.text("尚未合併，看不到", 404, { "Cache-Control": "no-store" });
      const entries = r.entries.filter((e) => !/[/\\%\0]|\.\./.test(e.name));
      return c.json({ entries } satisfies DesignDirResponse, 200, { "Cache-Control": "no-store" });
    } catch (e) {
      // 不帶原始錯誤：它可能含本機路徑。
      markReadFailure(c, e);
      return c.text("讀取失敗", 502, { "Cache-Control": "no-store" });
    }
  });

  // 方案 port 的 origin。沒有方案 port 就 404。
  app.get("/api/design-origin", (c) => {
    if (annotatePort === undefined) return c.text("找不到", 404);
    return c.json({ origin: `http://127.0.0.1:${annotatePort}` } satisfies DesignOriginResponse);
  });

  app.get("/api/pulls/:number/diff", async (c) => {
    if (!/^\d+$/.test(c.req.param("number"))) return c.text("PR 編號不合法", 400);
    if (!reader) return c.text("找不到", 404);
    try {
      const diff = await reader.getDiff(Number(c.req.param("number")));
      if (diff === undefined) return c.text("找不到", 404);
      return c.text(diff);
    } catch (e) {
      markReadFailure(c, e);
      return c.text(`讀取失敗：${e instanceof Error ? e.message : String(e)}`, 502);
    }
  });

  app.get("/api/pulls/:number/evidence-index", async (c) => {
    if (!/^\d+$/.test(c.req.param("number"))) return c.text("PR 編號不合法", 400);
    if (!reader) return c.json({ files: [] } satisfies EvidenceIndexResponse);
    const commit = c.req.query("commit");
    if (commit !== undefined && !/^[0-9a-f]{7,40}$/i.test(commit)) return c.text("commit 不合法", 400);
    try {
      const n = Number(c.req.param("number"));
      return c.json(toEvidenceIndex(await reader.listEvidence(n, commit), commit));
    } catch (e) {
      // 訊息不帶原始錯誤：它可能含本機路徑（Requirement 2.4）。
      markReadFailure(c, e);
      return c.text("讀取失敗：證據檔列表讀不到", 502);
    }
  });

  app.get("/api/pulls/:number/evidence/*", async (c) => {
    const prefix = `/api/pulls/${c.req.param("number")}/evidence/`;
    const rest = c.req.path.startsWith(prefix) ? c.req.path.slice(prefix.length) : "";
    if (!/^\d+$/.test(c.req.param("number")) || !isSafeEvidencePath(rest)) {
      return c.text("證據路徑不合法", 400);
    }
    if (!reader) return c.text("找不到", 404);
    try {
      const blob = await reader.readEvidence(Number(c.req.param("number")), decodeURIComponent(rest));
      if (!blob) return c.text("找不到", 404);
      const type = EVIDENCE_MIME[extname(blob.name).toLowerCase()] ?? "text/plain; charset=utf-8";
      // 只有錄影收分段：播放器要拖到任何時間。圖片與文字照舊整份。
      if (type.startsWith("video/")) return videoResponse(blob.data, type, c.req.header("Range"));
      return new Response(blob.data as BodyInit, { headers: { "Content-Type": type } });
    } catch (e) {
      markReadFailure(c, e);
      return c.text(`讀取失敗：${e instanceof Error ? e.message : String(e)}`, 502);
    }
  });
}
