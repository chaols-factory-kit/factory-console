import { join, resolve } from "node:path";
import { readTextCached } from "../local/fs-cache.ts";

// 只讀。把一份 .factory/runs/*.jsonl 讀成動作清單：行號、動作種類、指令、結束碼。
// 輸出內容不留，只留 is_error 與大小。檔案不存在回缺值，不丟錯。

export type ActionKind = "command" | "write" | "commit" | "push" | "end";

export interface RunAction {
  // 檔案裡的第幾行（從 1 算，空行與壞行也算，這樣 sed -n 找得到）。
  line: number;
  kind: ActionKind;
  // command、commit、push 才有。
  command?: string;
  // write 才有。
  file?: string;
  exit_code?: number;
  is_error?: boolean;
  size?: number;
}

// 讀檔、找檔、載入 skill 收成「另外 N 個」。
export interface RunOthers {
  count: number;
  lines: number[];
}

export type RunActionsResult =
  | { status: "ok"; dir: string; path: string; actions: RunAction[]; others: RunOthers }
  | { status: "missing" };

const OTHER_TOOLS = new Set(["Read", "Grep", "Glob", "Skill", "LS", "NotebookRead"]);
const WRITE_TOOLS = new Set(["Write", "Edit", "MultiEdit", "NotebookEdit"]);
const NAME_RE = /^[\w.-]+\.jsonl$/;

type Ev = Record<string, unknown>;

function commandOf(input: unknown): string {
  if (input !== null && typeof input === "object") {
    const c = (input as Ev).command;
    if (typeof c === "string") return c;
  }
  return "";
}

function fileOf(input: unknown): string {
  if (input !== null && typeof input === "object") {
    const f = (input as Ev).file_path ?? (input as Ev).notebook_path;
    if (typeof f === "string") return f;
  }
  return "";
}

const finite = (v: unknown): number | undefined => (typeof v === "number" && Number.isFinite(v) ? v : undefined);

export function parseRunActions(text: string): { actions: RunAction[]; others: RunOthers } {
  const actions: RunAction[] = [];
  const others: RunOthers = { count: 0, lines: [] };
  const byId = new Map<string, RunAction | "other">();
  const rows = text.split("\n");
  rows.forEach((row, i) => {
    const line = i + 1;
    const s = row.trim();
    if (s === "") return;
    let ev: Ev;
    try {
      const v: unknown = JSON.parse(s);
      if (v === null || typeof v !== "object" || Array.isArray(v)) return;
      ev = v as Ev;
    } catch {
      return;
    }
    if (ev.type === "tool_use") {
      const name = typeof ev.name === "string" ? ev.name : "";
      const id = typeof ev.id === "string" ? ev.id : null;
      if (OTHER_TOOLS.has(name)) {
        others.count += 1;
        others.lines.push(line);
        if (id !== null) byId.set(id, "other");
        return;
      }
      let action: RunAction | null = null;
      if (name === "Bash") {
        const command = commandOf(ev.input);
        const kind: ActionKind = /(^|[\s;&|])git\s+push\b/.test(command)
          ? "push"
          : /(^|[\s;&|])git\s+commit\b/.test(command)
            ? "commit"
            : "command";
        action = { line, kind, command };
      } else if (WRITE_TOOLS.has(name)) {
        action = { line, kind: "write", file: fileOf(ev.input) };
      }
      if (action !== null) {
        actions.push(action);
        if (id !== null) byId.set(id, action);
      }
    } else if (ev.type === "tool_result") {
      const target = typeof ev.id === "string" ? byId.get(ev.id) : undefined;
      if (target === undefined || target === "other") return;
      // 只留 is_error、結束碼與大小。內容不進結果。
      if (typeof ev.is_error === "boolean") target.is_error = ev.is_error;
      const size = finite(ev.size);
      if (size !== undefined) target.size = size;
      const code = finite(ev.exit_code) ?? finite(ev.exit);
      if (code !== undefined) target.exit_code = code;
    } else if (ev.type === "result") {
      actions.push({ line, kind: "end", is_error: ev.is_error === true || (typeof ev.subtype === "string" && ev.subtype !== "success") });
    }
  });
  return { actions, others };
}

// file 是 .factory/runs/ 底下的檔名（只認 .jsonl，不准帶路徑）。讀不到就是缺值。
export function readRunActions(runsDir: string, file: string): RunActionsResult {
  if (!NAME_RE.test(file)) return { status: "missing" };
  const dir = resolve(runsDir);
  let text: string;
  try {
    text = readTextCached(join(dir, file));
  } catch {
    return { status: "missing" };
  }
  return { status: "ok", dir, path: join(dir, file), ...parseRunActions(text) };
}
