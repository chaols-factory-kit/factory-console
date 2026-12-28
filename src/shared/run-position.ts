import type { Station } from "./model.ts";
import type { RunRecord } from "./run-record.ts";

// 帶位置的網址：哪一輪、哪一個位置。純函式，server 與前端共用。
// 一輪用檔名認（時間加 skill），不用第幾輪：舊檔刪掉，第幾輪會往前移。

export type Position =
  | { kind: "action"; index: number } // 那一輪第幾個 tool_use，從 1 起
  | { kind: "said"; id: string } // 那一行的雜湊，8 個十六進位字
  | { kind: "total" };

export interface RunAt {
  key: string;
  pos: Position;
}

export type RoundAtResult = { station: Station; started_at: string | null } & (
  | {
      status: "ok";
      record: RunRecord;
      // 檔案超過讀取上限，只讀了尾端：動作序號對不上了。
      cut: boolean;
      duration_ms: number | null;
      typical: { duration_ms: number | null; tokens: number | null };
    }
  | { status: "gone" }
  | { status: "unreadable"; reason: string }
);

export const RUN_KEY_RE = /^\d{8}-\d{6}-fac-[a-z0-9-]+$/;

// 檔名（<key>-<任務>）拿掉任務編號。不是這一筆任務的、寫法不對的回 null。
export function runKeyOf(stem: string, task: number): string | null {
  const tail = `-${task}`;
  if (!stem.endsWith(tail)) return null;
  const key = stem.slice(0, -tail.length);
  return RUN_KEY_RE.test(key) ? key : null;
}

export function positionSegment(pos: Position): string {
  if (pos.kind === "action") return `a${pos.index}`;
  if (pos.kind === "said") return `s-${pos.id}`;
  return "total";
}

export function parsePosition(seg: string): Position | null {
  if (seg === "total") return { kind: "total" };
  const action = /^a([1-9]\d*)$/.exec(seg);
  if (action !== null) {
    const index = Number(action[1]);
    return Number.isSafeInteger(index) ? { kind: "action", index } : null;
  }
  const said = /^s-([0-9a-f]{8})$/.exec(seg);
  return said === null ? null : { kind: "said", id: said[1]! };
}

export function positionHref(task: number, at: RunAt, mobile = false): string {
  return `#${mobile ? "/m" : ""}/task/${task}/at/${at.key}/${positionSegment(at.pos)}`;
}

// 清單記號後面要有空白才算：「-5 度」「1.5 倍」不是清單。
const LIST_MARK_RE = /^(?:[-*+]|\d{1,9}[.)])\s+/;

// 一行字的識別：去掉清單記號與前後空白後，對 UTF-8 位元組做 32 位元 FNV-1a。
export function sentenceIdOf(line: string): string {
  const text = line.trim().replace(LIST_MARK_RE, "");
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(text)) hash = Math.imul(hash ^ byte, 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, "0");
}
