import { join } from "node:path";
import type { LogLine } from "../../shared/model.ts";
import { RUN_LOG_MAX_BYTES } from "../../shared/run-log.ts";
import type {
  CallError,
  RunAlive,
  RunCall,
  RunRecord,
  RunRecordResult,
  RunSaid,
  RunStep,
  RunTotal,
  StepTokens,
} from "../../shared/run-record.ts";
import { ANSI_RE } from "../docker/docker.ts";
import { maskSecrets } from "../docker/mask.ts";
import { INPUT_MAX_CHARS } from "../local/traces.ts";
import { laterPasses } from "./later-pass.ts";
import { runGaps, type RunGapsResult } from "./run-gaps.ts";
import { defaultReadTail, reasonOf, scanRuns, type ReadTail, type TailRead } from "./run-logs.ts";
import { stripWorktree } from "./worktree-path.ts";

// 只讀。合成一輪的紀錄：.jsonl（動作、token、總額）加 .log（失敗訊息）加呼叫端給的 Docker 結果。
// 這個檔案不碰 Docker、不寫檔、不刪檔。回傳不帶 .jsonl 的原始行。

export const SUMMARY_MAX_CHARS = 4000;
export const ERROR_MAX_CHARS = 2000;
const CUT = "…";

// 讀取上限。現有的三支路由用 RUN_LIMITS；讀指定的一輪用自己那一組（round-at.ts）。
export interface ComposeLimits {
  fileBytes: number;
  inputChars: number;
  summaryChars: number;
}
export const RUN_LIMITS: ComposeLimits = {
  fileBytes: RUN_LOG_MAX_BYTES,
  inputChars: INPUT_MAX_CHARS,
  summaryChars: SUMMARY_MAX_CHARS,
};

export interface Composed {
  result: RunRecordResult;
  // .jsonl 或 .log 讀失敗的原因。另一個檔有內容時 result 照樣是 ok。
  read_error: string | null;
  // .jsonl 超過上限，只讀了尾端。
  cut: boolean;
}

// 讀指定的一輪時，一輪找到了沒有。alive 是呼叫端判的「還在不在跑」。
export type FoundRound =
  | { status: "gone" }
  | { status: "unreadable"; reason: string }
  | { status: "found"; composed: Composed; alive: RunAlive };

// 只用來算比例，不當帳單（design 6.1）。
export const COST_WEIGHTS = { input: 1, output: 5, cache_creation: 1.25, cache_read: 0.1 } as const;

// .log 失敗行的辨認（stream-view.py 的寫法）。行首可能有「時:分:秒」。
// 前綴改了，錯誤訊息全部變 not-saved，不會報錯。
export const LOG_FAIL_RE = /^(?:\d{2}:\d{2}:\d{2}\s+)?\s*(?:失敗|被擋)：(.*)$/;

// 呼叫端給的「還在不在跑」與 Docker 退路。這個檔案不自己問 Docker。
export interface RunStateInput {
  alive: RunAlive;
  // 兩個檔案都空時才會用到。null 或空陣列是 Docker 也沒有東西。
  dockerLines: LogLine[] | null;
}

// 先去 ANSI，再遮憑證，再拿掉 worktree 路徑，最後截斷。遮在截之前：先截會把權杖切半。
export function cleanText(s: string, max: number): string {
  const t = stripWorktree(maskSecrets(s.replace(ANSI_RE, "")));
  return t.length > max ? t.slice(0, max) + CUT : t;
}

function num(v: unknown): number {
  return typeof v === "number" && Number.isFinite(v) ? v : 0;
}

function finiteT(v: unknown): number | null {
  return typeof v === "number" && Number.isFinite(v) ? v : null;
}

function tokensOf(usage: unknown): StepTokens | null {
  if (usage === null || typeof usage !== "object") return null;
  const u = usage as Record<string, unknown>;
  // 接受 stream-view.py 帶來的原名（input_tokens…）與簡短名。缺的是 0。
  return {
    input: num(u.input_tokens ?? u.input),
    output: num(u.output_tokens ?? u.output),
    cache_read: num(u.cache_read_input_tokens ?? u.cache_read),
    cache_creation: num(u.cache_creation_input_tokens ?? u.cache_creation),
  };
}

function weightOf(t: StepTokens): number {
  return (
    t.input * COST_WEIGHTS.input +
    t.output * COST_WEIGHTS.output +
    t.cache_creation * COST_WEIGHTS.cache_creation +
    t.cache_read * COST_WEIGHTS.cache_read
  );
}

export function startedAtOf(stem: string): string | null {
  const m = /^(\d{4})(\d{2})(\d{2})-(\d{2})(\d{2})(\d{2})/.exec(stem);
  if (m === null) return null;
  const [y, mo, d, h, mi, s] = m.slice(1).map(Number) as [number, number, number, number, number, number];
  const t = new Date(y, mo - 1, d, h, mi, s);
  if (t.getFullYear() !== y || t.getMonth() !== mo - 1 || t.getDate() !== d || t.getHours() !== h) return null;
  return Number.isNaN(t.getTime()) ? null : t.toISOString();
}

type Ev = Record<string, unknown>;

// 切行、略過壞行。cutHead：只讀了尾端，第一個不完整的行丟掉。
function parseEvents(bytes: Uint8Array, cutHead: boolean): Ev[] {
  let text = Buffer.from(bytes).toString("utf8");
  if (cutHead) {
    const nl = text.indexOf("\n");
    text = nl === -1 ? "" : text.slice(nl + 1);
  }
  const out: Ev[] = [];
  for (const row of text.split("\n")) {
    const line = row.trim();
    if (line === "") continue;
    try {
      const v: unknown = JSON.parse(line);
      if (v !== null && typeof v === "object" && !Array.isArray(v)) out.push(v as Ev);
    } catch {
      // 寫到一半的最後一行或中間的壞行：略過。
    }
  }
  return out;
}

function failureTexts(bytes: Uint8Array, cutHead: boolean): string[] {
  let text = Buffer.from(bytes).toString("utf8");
  if (cutHead) {
    const nl = text.indexOf("\n");
    text = nl === -1 ? "" : text.slice(nl + 1);
  }
  const out: string[] = [];
  for (const row of text.split("\n")) {
    const m = LOG_FAIL_RE.exec(row.replace(/\r$/, "").replace(ANSI_RE, ""));
    if (m !== null) out.push(m[1]!);
  }
  return out;
}

function inputText(v: unknown): string {
  if (typeof v === "string") return v;
  try {
    return JSON.stringify(v) ?? "";
  } catch {
    return "";
  }
}

interface Built {
  model: string | null;
  outcome: RunRecord["outcome"];
  summary: string | null;
  total: RunTotal | null;
  steps: RunStep[];
  said: RunSaid[];
  gaps: RunGapsResult["gaps"];
  times: RunGapsResult["times"];
  idle: RunGapsResult["idle"];
}

function build(events: Ev[], logFails: string[], alive: RunAlive, limits: ComposeLimits, cut: boolean): Built {
  let model: string | null = null;
  let outcome: RunRecord["outcome"] = null;
  let summary: string | null = null;
  let total: RunTotal | null = null;
  let rawCost: number | null = null;
  const steps: RunStep[] = [];
  let pending: RunCall[] = [];
  const byId = new Map<string, RunCall>();
  const failedCalls: RunCall[] = [];
  const startT = new Map<RunCall, number | null>();
  const ended = new Set<RunCall>();
  // 判後來過了要用的原始 input 與事件位置。照 tool_use 的順序，也就是攤平的順序。原始指令不放進回傳。
  const raw = new Map<RunCall, { input: unknown; use_at: number; result_at: number | null }>();
  // 每一筆 result 一格。沒有文字的記 null，「最後一筆」才算得對。
  const stops: (RunSaid | null)[] = [];
  let callCount = 0;
  // 最後一筆 result 之後還有事件：工人被叫醒繼續做了。
  let resumed = false;

  for (const [at, ev] of events.entries()) {
    if (ev.type === "tool_use" || ev.type === "tool_result" || ev.type === "turn") resumed = true;
    switch (ev.type) {
      case "init":
        if (typeof ev.model === "string") model = cleanText(ev.model, 200);
        break;
      case "tool_use": {
        const call: RunCall = {
          name: cleanText(typeof ev.name === "string" ? ev.name : "?", 100),
          input: cleanText(inputText(ev.input), limits.inputChars),
          status: "pending",
          error: null,
          started_at_ms: finiteT(ev.t) === null ? null : Math.round(finiteT(ev.t)! * 1000),
          duration_ms: null,
        };
        pending.push(call);
        raw.set(call, { input: ev.input, use_at: at, result_at: null });
        callCount += 1;
        if (typeof ev.id === "string") {
          byId.set(ev.id, call);
          startT.set(call, finiteT(ev.t));
        }
        break;
      }
      case "tool_result": {
        const call = typeof ev.id === "string" ? byId.get(ev.id) : undefined;
        if (call === undefined) break;
        if (!ended.has(call)) {
          ended.add(call);
          raw.get(call)!.result_at = at;
          const t0 = startT.get(call) ?? null;
          const t1 = finiteT(ev.t);
          if (t0 !== null && t1 !== null) call.duration_ms = Math.max(0, Math.round((t1 - t0) * 1000));
        }
        if (ev.is_error === true) {
          call.status = ev.denied === true ? "blocked" : "failed";
          failedCalls.push(call);
        } else {
          call.status = "ok";
        }
        break;
      }
      case "turn":
        steps.push({ calls: pending, tokens: tokensOf(ev.usage), cost_usd: null, cost_approx: true });
        pending = [];
        break;
      case "result": {
        const failed = ev.is_error === true || ev.subtype !== "success";
        outcome = failed ? "failure" : "success";
        summary = typeof ev.result === "string" ? cleanText(ev.result, limits.summaryChars) : null;
        rawCost = typeof ev.total_cost_usd === "number" && Number.isFinite(ev.total_cost_usd) ? ev.total_cost_usd : null;
        total = {
          cost_usd: rawCost,
          duration_ms: typeof ev.duration_ms === "number" && Number.isFinite(ev.duration_ms) ? ev.duration_ms : null,
          tokens: tokensOf(ev.usage),
        };
        const t = finiteT(ev.t);
        stops.push(
          summary === null || summary.trim() === ""
            ? null
            : { at_ms: t === null ? null : Math.round(t * 1000), text: summary, after_calls: callCount },
        );
        resumed = false;
        break;
      }
      default:
        break;
    }
  }
  // 最後一批沒有 turn 的指令：一步，tokens 是 null。
  if (pending.length > 0) steps.push({ calls: pending, tokens: null, cost_usd: null, cost_approx: true });

  failedCalls.forEach((call, i) => {
    const text = logFails[i];
    const err: CallError = text === undefined ? { kind: "not-saved" } : { kind: "text", text: cleanText(text, ERROR_MAX_CHARS) };
    call.error = err;
  });

  const inOrder = [...raw];
  const passes = laterPasses(
    inOrder.map(([call, r]) => ({ name: call.name, status: call.status, duration_ms: call.duration_ms, ...r })),
  );
  for (const [from, to] of passes) inOrder[from]![0].passed_by = to;

  if (rawCost !== null) {
    let sum = 0;
    for (const s of steps) if (s.tokens !== null) sum += weightOf(s.tokens);
    if (sum > 0) {
      for (const s of steps) if (s.tokens !== null) s.cost_usd = (rawCost * weightOf(s.tokens)) / sum;
    }
  }

  // 一輪可以停好幾次（design task-run-log-3 第 6 節）。還在跑時不給 outcome 與 summary。
  const running = alive === "running" || (alive === "unknown" && resumed);
  const said = (running ? stops : stops.slice(0, -1)).filter((s): s is RunSaid => s !== null);
  const times = runGaps({ events, stops, said, alive, cut });
  return { model, outcome: running ? null : outcome, summary: running ? null : summary, total, steps, said, ...times };
}

function readOne(readTail: ReadTail, path: string, maxBytes: number): { read: TailRead | null; reason: string | null } {
  try {
    return { read: readTail(path, maxBytes), reason: null };
  } catch (e) {
    return { read: null, reason: reasonOf(e) };
  }
}

// 沒有這一輪回 null（路由回 404）。.jsonl 與 .log 各最多開一次。
export function readRunRecord(
  runsDir: string,
  task: number,
  n: number,
  state: RunStateInput,
  readTail: ReadTail = defaultReadTail,
): RunRecordResult | null {
  let scanned: ReturnType<typeof scanRuns>;
  try {
    scanned = scanRuns(runsDir, task);
  } catch {
    return { status: "unreadable", reason: "讀不到 .factory/runs/" };
  }
  if (!Number.isSafeInteger(n) || n < 1) return null;
  const run = scanned.runs[n - 1];
  if (run === undefined) return null;
  return composeRun(runsDir, run, scanned.logs.has(run.stem), state, readTail).result;
}

// 已經知道是哪一輪（檔名與有沒有 .log）時的合成。seed 版本也走這裡，輪的順序由呼叫端決定。
export function composeRun(
  runsDir: string,
  run: { stem: string; station: RunRecord["station"] },
  hasLog: boolean,
  state: RunStateInput,
  readTail: ReadTail = defaultReadTail,
  limits: ComposeLimits = RUN_LIMITS,
): Composed {
  const j = readOne(readTail, join(runsDir, `${run.stem}.jsonl`), limits.fileBytes);
  const l = hasLog ? readOne(readTail, join(runsDir, `${run.stem}.log`), limits.fileBytes) : { read: null, reason: null };
  const read_error = j.reason ?? l.reason;
  const cut = j.read !== null && j.read.size > j.read.bytes.length;
  const composed = (result: RunRecordResult): Composed => ({ result, read_error, cut });

  const events = j.read === null ? [] : parseEvents(j.read.bytes, cut);
  const logFails = l.read === null ? [] : failureTexts(l.read.bytes, l.read.size > l.read.bytes.length);
  const logHasContent = l.read !== null && l.read.bytes.some((b) => b > 0x20);

  if (events.length === 0 && !logHasContent) {
    const docker = state.dockerLines;
    if (docker !== null && docker.length > 0) {
      return composed({
        status: "ok",
        record: {
          station: run.station,
          started_at: startedAtOf(run.stem),
          model: null,
          outcome: null,
          summary: null,
          total: null,
          alive: state.alive,
          source: "docker",
          steps: [],
          docker_lines: docker.map((x) => ({ at: x.at, text: cleanText(x.text, 20000) })),
          said: [],
        },
      });
    }
    return composed({
      status: "no-record",
      reason: read_error === null ? "兩個檔案都沒有內容，Docker 也沒有 log" : `${read_error}，Docker 也沒有 log`,
    });
  }

  const b = build(events, logFails, state.alive, limits, cut);
  return composed({
    status: "ok",
    record: {
      station: run.station,
      started_at: startedAtOf(run.stem),
      model: b.model,
      outcome: b.outcome,
      summary: b.summary,
      total: b.total,
      alive: state.alive,
      source: "files",
      steps: b.steps,
      docker_lines: null,
      said: b.said,
      gaps: b.gaps,
      times: b.times,
      idle: b.idle,
    },
  });
}
