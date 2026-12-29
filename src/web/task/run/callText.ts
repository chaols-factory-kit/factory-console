import type { RunCall, RunRecord } from "../../../shared/run-record.ts";
import { formatCost, formatTokens, tokenTotal } from "../../../shared/run-text.ts";

// 一個動作的動詞與目標，以及總覽那一行的字。純函式，不讀任何東西。

export interface CallText {
  verb: string;
  target: string;
}

// server 把 input 截短過。截斷的 JSON 解析不了，回 null，呼叫端改用字串本身。
function parseInput(input: string): Record<string, unknown> | null {
  try {
    const v: unknown = JSON.parse(input);
    if (v !== null && typeof v === "object" && !Array.isArray(v)) {
      return v as Record<string, unknown>;
    }
  } catch {
    // 被截斷，走退路
  }
  return null;
}

function str(obj: Record<string, unknown> | null, key: string): string | null {
  const v = obj?.[key];
  return typeof v === "string" ? v : null;
}

// input 被截短、JSON 解析不了時，用規則式撈 "file_path":"…" 的第一個字串。撈不到回 null。
function salvageFilePath(input: string): string | null {
  const m = /"file_path"\s*:\s*("(?:[^"\\]|\\.)*")/.exec(input);
  if (m?.[1] === undefined) return null;
  try {
    const v: unknown = JSON.parse(m[1]);
    return typeof v === "string" ? v : null;
  } catch {
    return null;
  }
}

function filePath(obj: Record<string, unknown> | null, raw: string): string {
  return str(obj, "file_path") ?? (obj === null ? salvageFilePath(raw) : null) ?? raw;
}

function afterWord(command: string, word: string): string {
  return command.trim().slice(word.length).trim();
}

function testScope(command: string): string {
  const m = /(?:vitest|npm\s+test)\b(.*)$/s.exec(command);
  const rest = (m?.[1] ?? "").trim().split(/\s+/).filter(Boolean);
  const scope = rest.filter((w) => w !== "run" && w !== "--" && !w.startsWith("-"));
  return scope.length > 0 ? scope.join(" ") : "全部";
}

function describeBash(command: string): CallText {
  const head = command.trim().split(/\s+/)[0] ?? "";
  if (/\bvitest\b/.test(command) || /\bnpm\s+test\b/.test(command)) {
    return { verb: "測試", target: testScope(command) };
  }
  if (head === "gh") return { verb: "GitHub", target: afterWord(command, "gh") };
  if (head === "git") return { verb: "git", target: afterWord(command, "git") };
  if (head === "grep") return { verb: "搜尋", target: afterWord(command, "grep") };
  return { verb: "指令", target: command.trim() };
}

export function describeCall(call: RunCall): CallText {
  const obj = parseInput(call.input);
  const raw = call.input;
  switch (call.name) {
    case "Skill":
      return { verb: "載入", target: str(obj, "skill") ?? raw };
    case "Read":
      return { verb: "讀", target: filePath(obj, raw) };
    case "Edit":
      return { verb: "改", target: filePath(obj, raw) };
    case "Write":
      return { verb: "寫", target: filePath(obj, raw) };
    case "Glob":
      return { verb: "找檔案", target: str(obj, "pattern") ?? raw };
    case "Grep": {
      const pattern = str(obj, "pattern");
      if (pattern === null) return { verb: "搜尋", target: raw };
      const path = str(obj, "path");
      return { verb: "搜尋", target: path ? `${pattern} ${path}` : pattern };
    }
    case "Bash": {
      const command = str(obj, "command");
      // 被截斷時 command 取不到：用字串本身，但仍照字頭分動詞。
      return command !== null ? describeBash(command) : { verb: "指令", target: raw };
    }
    default:
      return { verb: call.name, target: raw };
  }
}

// 定位畫面那一列的字：Bash 整條指令，Read、Edit、Write 路徑，Glob、Grep 樣式，其他輸入原文。
// 不改動詞、不去掉字頭。
export function rawTarget(call: RunCall): string {
  const obj = parseInput(call.input);
  const raw = call.input;
  switch (call.name) {
    case "Bash":
      return str(obj, "command") ?? raw;
    case "Read":
    case "Edit":
    case "Write":
      return filePath(obj, raw);
    case "Glob":
    case "Grep":
      return str(obj, "pattern") ?? raw;
    default:
      return raw;
  }
}

// 100 萬以上寫「110 萬」，萬以下照 formatTokens。
export function formatTokensShort(n: number | null): string {
  if (n !== null && Number.isFinite(n) && n >= 1_000_000) {
    return `${Math.round(n / 10_000)} 萬`;
  }
  return formatTokens(n);
}

// 讀不到的段不放進陣列。呼叫端用「 · 」接。
// failedCount 只算到最後都沒過的；laterCount 是沒過、後來過了的。
export function summaryLine(record: RunRecord, callCount: number, failedCount: number, laterCount = 0): string[] {
  const parts = [`${callCount} 個動作`];
  if (failedCount > 0) parts.push(`${failedCount} 個失敗`);
  if (laterCount > 0) parts.push(`${laterCount} 個後來過了`);
  if (record.model !== null) parts.push(record.model);
  if (record.alive === "running") {
    parts.push("token 還在算");
    return parts;
  }
  const tokens = record.total?.tokens ?? null;
  if (tokens !== null) parts.push(`token ${formatTokensShort(tokenTotal(tokens))}`);
  const cost = record.total?.cost_usd ?? null;
  if (cost !== null && Number.isFinite(cost)) parts.push(formatCost(cost));
  return parts;
}
