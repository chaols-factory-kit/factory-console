import { execFile } from "node:child_process";
import { CONTAINER_LOG_LINES } from "../../shared/container-rules.ts";
import type { ContainerLog, ContainersResult, ContainerView, LogLine, Station } from "../../shared/model.ts";
import { STATION_SKILL } from "../line/table.ts";
import { maskSecrets } from "./mask.ts";

// 只讀。這個檔案裡唯一會下的 docker 子指令是 ps、inspect、logs，寫死在三個函式裡，
// 沒有任何函式接受「子指令」當參數。

export interface DockerResult {
  stdout: string;
  stderr: string;
  code: number;
}

export interface DockerRunOpts {
  timeoutMs: number;
  maxBytes: number;
}

// 逾時、輸出超限、指令不存在都用這個丟出來。非 0 的結束碼不丟，放在 code。
export class DockerRunError extends Error {
  constructor(public readonly kind: "enoent" | "timeout" | "too-large") {
    super(kind);
  }
}

export type DockerRun = (args: readonly string[], opts: DockerRunOpts) => Promise<DockerResult>;

const TIMEOUT_MS = 5000;
const MAX_BYTES = 8 * 1024 * 1024;
const COUNT_MAX_BYTES = 32 * 1024 * 1024;
const MAX_LINE = 20000;
const TRUNCATED = "…（已截斷）";
export const ID_RE =/^[0-9a-f]{64}$/;

// 預設：execFile，不經 shell。
export const defaultDockerRun: DockerRun = (args, opts) =>
  new Promise((resolve, reject) => {
    execFile(
      "docker",
      [...args],
      { timeout: opts.timeoutMs, maxBuffer: opts.maxBytes, encoding: "utf8" },
      (err, stdout, stderr) => {
        if (!err) return resolve({ stdout, stderr, code: 0 });
        const e = err as NodeJS.ErrnoException & { killed?: boolean };
        if (e.code === "ENOENT") return reject(new DockerRunError("enoent"));
        if (e.code === "ERR_CHILD_PROCESS_STDIO_MAXBUFFER") return reject(new DockerRunError("too-large"));
        if (e.killed) return reject(new DockerRunError("timeout"));
        resolve({ stdout, stderr, code: typeof e.code === "number" ? e.code : 1 });
      },
    );
  });

// 先遮再取第一行再截 200 字元。
function firstLine(s: string): string {
  return (maskSecrets(s).split("\n").find((l) => l.trim() !== "") ?? "").trim().slice(0, 200);
}

export function runErrorReason(e: unknown): string {
  if (e instanceof DockerRunError) {
    if (e.kind === "enoent") return "找不到 docker 指令";
    if (e.kind === "timeout") return "Docker 沒有及時回應";
    return "Docker 的輸出太大";
  }
  return "看不懂 Docker 的回應";
}

export function failedReason(r: DockerResult): string {
  const line = firstLine(r.stderr);
  if (/Cannot connect/i.test(r.stderr)) return `連不上 Docker：${line}`;
  return line ? `Docker 回報錯誤：${line}` : "Docker 回報錯誤";
}

// 狀態對照。Docker 的原始狀態只在這裡用，不進回應。null 表示不列。
interface InspectState {
  Status?: unknown;
  ExitCode?: unknown;
  OOMKilled?: unknown;
  Health?: { Status?: unknown };
  StartedAt?: unknown;
}

export function mapState(s: InspectState | undefined): "running" | "failed" | null {
  if (!s || typeof s.Status !== "string") return null;
  const exit = typeof s.ExitCode === "number" ? s.ExitCode : 0;
  switch (s.Status) {
    case "running":
      return s.Health?.Status === "unhealthy" ? "failed" : "running";
    case "restarting":
      return "failed";
    case "created":
    case "paused":
      return "running";
    case "exited":
    case "dead":
      return exit !== 0 || s.OOMKilled === true ? "failed" : null;
    default:
      return null;
  }
}

// ---- log ----

export const ANSI_RE =/\u001b(?:\[[0-?]*[ -/]*[@-~]|\][^\u0007\u001b]*(?:\u0007|\u001b\\)|[@-Z\\-_])/g;
const TS_RE = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})(?:\.(\d+))?Z (.*)$/s;

interface Parsed {
  key: string; // 合併排序用
  at: string | null;
  text: string;
}

function clean(text: string): string {
  // 先遮再截斷：先截斷可能把權杖切成兩半，後半沒有前綴就遮不到。
  const t = maskSecrets(text.replace(ANSI_RE, ""));
  return t.length > MAX_LINE ? t.slice(0, MAX_LINE) + TRUNCATED : t;
}

function parseStream(raw: string): Parsed[] {
  if (raw === "") return [];
  const rows = raw.split("\n");
  if (rows[rows.length - 1] === "") rows.pop();
  const out: Parsed[] = [];
  let lastKey = "";
  for (const row of rows) {
    const line = row.endsWith("\r") ? row.slice(0, -1) : row;
    const m = TS_RE.exec(line);
    if (m) {
      const ms = Date.parse(`${m[1]}.${(m[2] ?? "").slice(0, 3).padEnd(3, "0")}Z`);
      lastKey = `${m[1]}.${(m[2] ?? "").padEnd(9, "0")}`;
      out.push({ key: lastKey, at: Number.isNaN(ms) ? null : new Date(ms).toISOString(), text: clean(m[3]!) });
    } else {
      out.push({ key: lastKey, at: null, text: clean(line) });
    }
  }
  return out;
}

// 時間相同 stdout 在前。穩定排序，結果每次一樣。
function merge(stdout: Parsed[], stderr: Parsed[]): Parsed[] {
  const tagged = [
    ...stdout.map((p, i) => ({ p, src: 0, i })),
    ...stderr.map((p, i) => ({ p, src: 1, i })),
  ];
  tagged.sort((a, b) => (a.p.key < b.p.key ? -1 : a.p.key > b.p.key ? 1 : a.src - b.src || a.i - b.i));
  return tagged.map((t) => t.p);
}

function countNewlines(s: string): number {
  let n = 0;
  for (let i = s.indexOf("\n"); i !== -1; i = s.indexOf("\n", i + 1)) n++;
  return n;
}

export async function readLog(id: string, run: DockerRun): Promise<ContainerLog> {
  if (!ID_RE.test(id)) return { status: "unreadable", reason: "看不懂 Docker 的回應" };
  let res: DockerResult;
  try {
    res = await run(["logs", "--timestamps", "--tail", String(CONTAINER_LOG_LINES), id], {
      timeoutMs: TIMEOUT_MS,
      maxBytes: MAX_BYTES,
    });
  } catch (e) {
    return { status: "unreadable", reason: runErrorReason(e) };
  }
  if (res.code !== 0) return { status: "unreadable", reason: failedReason(res) };

  const merged = merge(parseStream(res.stdout), parseStream(res.stderr));
  const kept = merged.slice(-CONTAINER_LOG_LINES);
  const lines: LogLine[] = kept.map((p) => ({ at: p.at, text: p.text }));
  if (merged.length < CONTAINER_LOG_LINES) {
    return { status: "ok", lines, total: lines.length, total_exceeds: false };
  }

  // 滿了：再數一次全部有幾行。只數換行，不存內容。
  try {
    const all = await run(["logs", id], { timeoutMs: TIMEOUT_MS, maxBytes: COUNT_MAX_BYTES });
    if (all.code !== 0) return { status: "ok", lines, total: lines.length, total_exceeds: true };
    const total = Math.max(countNewlines(all.stdout) + countNewlines(all.stderr), lines.length);
    return { status: "ok", lines, total, total_exceeds: false };
  } catch {
    return { status: "ok", lines, total: lines.length, total_exceeds: true };
  }
}

// ---- 列容器 ----

const SKILL_TO_STATION = new Map<string, Station>(
  (Object.entries(STATION_SKILL) as [Station, string][]).map(([station, skill]) => [skill, station]),
);

interface InspectRow {
  Id?: unknown;
  Name?: unknown;
  Config?: { Labels?: Record<string, unknown> | null } | null;
  State?: InspectState;
}

export async function listTaskContainers(
  task: number,
  run: DockerRun,
  now: () => Date = () => new Date(),
): Promise<ContainersResult> {
  const want = String(task);

  let ps: DockerResult;
  try {
    ps = await run(["ps", "-a", "--no-trunc", "--filter", `label=fac.task=${want}`, "--format", "{{.ID}}"], {
      timeoutMs: TIMEOUT_MS,
      maxBytes: MAX_BYTES,
    });
  } catch (e) {
    return { status: "unreadable", reason: runErrorReason(e) };
  }
  if (ps.code !== 0) return { status: "unreadable", reason: failedReason(ps) };

  // id 只用 Docker 回的值，而且要合格式。
  const ids = [...new Set(ps.stdout.split("\n").map((l) => l.trim()).filter((l) => ID_RE.test(l)))];
  if (ids.length === 0) return { status: "ok", containers: [] };

  let ins: DockerResult;
  try {
    ins = await run(["inspect", ...ids], { timeoutMs: TIMEOUT_MS, maxBytes: MAX_BYTES });
  } catch (e) {
    return { status: "unreadable", reason: runErrorReason(e) };
  }
  let rows: unknown;
  try {
    rows = JSON.parse(ins.stdout);
  } catch {
    rows = undefined;
  }
  if (!Array.isArray(rows)) {
    if (ins.code !== 0 && ins.stdout.trim() === "") return { status: "unreadable", reason: failedReason(ins) };
    return { status: "unreadable", reason: "看不懂 Docker 的回應" };
  }

  const wanted = new Set(ids);
  const picked: { id: string; row: InspectRow; state: "running" | "failed" }[] = [];
  for (const r of rows as InspectRow[]) {
    if (typeof r !== "object" || r === null) continue;
    if (typeof r.Id !== "string" || !wanted.has(r.Id)) continue;
    if (r.Config?.Labels?.["fac.task"] !== want) continue;
    const state = mapState(r.State);
    if (state === null) continue;
    picked.push({ id: r.Id, row: r, state });
  }

  const nowMs = now().getTime();
  const containers: ContainerView[] = await Promise.all(
    picked.map(async ({ id, row, state }) => {
      const skillRaw = row.Config?.Labels?.["fac.skill"];
      const skill = typeof skillRaw === "string" ? skillRaw : null;
      const startedRaw = row.State?.StartedAt;
      const startedMs = typeof startedRaw === "string" && !startedRaw.startsWith("0001") ? Date.parse(startedRaw) : NaN;
      const started_at = Number.isNaN(startedMs) ? null : (startedRaw as string);
      return {
        name: typeof row.Name === "string" ? row.Name.replace(/^\//, "") : "",
        skill,
        station: skill ? (SKILL_TO_STATION.get(skill) ?? null) : null,
        state,
        started_at,
        elapsed_s: started_at === null ? null : Math.max(0, Math.floor((nowMs - startedMs) / 1000)),
        log: await readLog(id, run),
      };
    }),
  );

  containers.sort((a, b) => {
    if (a.started_at !== b.started_at) {
      if (a.started_at === null) return 1;
      if (b.started_at === null) return -1;
      const d = Date.parse(a.started_at) - Date.parse(b.started_at);
      if (d !== 0) return d;
    }
    return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
  });

  return { status: "ok", containers };
}
