// 一則留言收合時的那一句（specs/task-history-readable/design.md 第 6 節 B1）。純函式。
import { screenName, STATION_NOTE } from "../../shared/check-note.ts";
import { replaceCodes } from "./names.ts";

const LINE_MAX = 80;

export function flat(s: string): string {
  return s.replace(/\s+/g, " ").trim();
}

export function oneLine(s: string, max: number = LINE_MAX): string {
  const line = flat(s);
  const chars = [...line];
  return chars.length > max ? `${chars.slice(0, max).join("")}…` : line;
}

// 開頭的圍籬。``` 那一種的說明字不能再有 `，不然是行內程式碼。
const FENCE_OPEN = /^\s*(`{3,}(?=[^`]*$)|~{3,})/;
const COMMENT_ONLY = /^\s*(<!--(?:(?!-->).)*-->\s*)+$/;
const RULE = /^\s{0,3}([-*_])(\s*\1){2,}\s*$/;
const TABLE_RULE = /^\s*\|?(\s*:?-+:?\s*\|)+(\s*:?-+:?\s*)?$/;
// 行首的引用、清單、勾選框、標題。後面沒有空白的 #123 不算。
const LEADING = [/^\s*>\s?/, /^\s*(?:[-*+]|\d{1,9}[.)])(?:\s+|$)/, /^\s*\[[ xX]\](?:\s+|$)/, /^\s*#{1,6}(?:\s+|$)/];
const CODE_SPAN = /(`+)((?:(?!\1).)+)\1/g;
const LINK = /!?\[([^\]]*)\]\((?:[^()]|\([^()]*\))*\)/g;
// 路徑裡的 **（src/**/*.ts）與兩邊都空白的乘號（2 ** 8）不算。
const BOLD = /(?<![/*])(?<!\s(?=\*\*\s))\*\*(?![/*])/g;
const EMPHASIS = /(?<![*\w/.])\*(?=[^\s*/.])([^*]+?)(?<=[^\s*/])\*(?![*\w/.])/g;

function plain(line: string): string {
  let rest = line;
  for (let before = ""; before !== rest; ) {
    before = rest;
    for (const mark of LEADING) rest = rest.replace(mark, "");
  }
  // 反引號裡的字先收起來，後面的規則碰不到它。
  const spans: string[] = [];
  rest = rest.replace(CODE_SPAN, (_, _tick: string, code: string) => `\u0000${spans.push(code) - 1}\u0000`);
  rest = rest.replace(LINK, "$1").replace(BOLD, "").replace(/~~/g, "").replace(EMPHASIS, "$1").replace(/`/g, "");
  if (rest.trimStart().startsWith("|")) rest = rest.split(/(?<!\\)\|/).join(" ");
  return flat(rest.replace(/\u0000(\d+)\u0000/g, (_, i: string) => spans[Number(i)]!));
}

// 第一個有字的行，拿掉排版記號。全部都沒有回「留言」。
export function leadLine(body: string): string {
  let fence: string | null = null;
  for (const line of body.split(/\r?\n/)) {
    if (fence !== null) {
      const t = line.trim();
      if (t.startsWith(fence) && t === t[0]!.repeat(t.length)) fence = null;
      else if (t !== "") return flat(t);
      continue;
    }
    const open = FENCE_OPEN.exec(line);
    if (open !== null) {
      fence = open[1]!;
      continue;
    }
    if (STATION_NOTE.test(line) || COMMENT_ONLY.test(line) || RULE.test(line) || TABLE_RULE.test(line)) continue;
    const text = plain(line);
    if (text !== "") return text;
  }
  return "留言";
}

const ROUTE = /^類型：\s*([^。]+?)\s*。\s*(?:等級|格)：\s*(好撤銷|難撤銷)\s*×\s*(小範圍|大範圍)/;
const KINDS: Record<string, string> = {
  "fac-kind-bug": "錯誤修正",
  "fac-kind-feature": "功能",
  "fac-kind-copy": "文字",
  "fac-kind-chore": "雜務",
  錯誤修正: "錯誤修正",
  功能: "功能",
  新功能: "功能",
  文字: "文字",
  雜務: "雜務",
  bug: "錯誤修正",
  feature: "功能",
  copy: "文字",
  chore: "雜務",
};

// 派工的固定句子。改了字就認不得，落到「照原句換代號」，不猜。比對前先換成現在的名稱，派工的新舊兩種寫法都認。
const FIXED: [RegExp, string][] = [
  [/^派工：審查站寫好程式檢查結果了（fac-review-flagged，/, "審查寫好了，有標出要看的地方"],
  [/^派工：審查站寫好程式檢查結果了（fac-review-clean，/, "審查寫好了，沒有要特別看的地方"],
  [/^派工：驗證站對 .+ 兩次比對不一致。先重派一次驗證站/, "兩次畫面比對不一樣，驗證重跑一次"],
  [/^(?:派工|autopilot )退回實作：PR #\d+ 跟 .+ 衝突/, "跟別的改動衝突，退回實作"],
];

export function commentSentence(body: string): string {
  const station = STATION_NOTE.exec(body.split(/\r?\n/, 1)[0] ?? "")?.[1];
  const line = leadLine(body);
  if (station === undefined || station === "fac-triage") {
    const [, kind = "", undo, scope] = ROUTE.exec(line) ?? [];
    const name = KINDS[kind.replace(/（[^）]*）$/, "").trim()];
    if (name !== undefined) return `分辨好了：${name}，${undo} × ${scope}`;
  }
  const program =
    station === "dispatch" || station === "approve-spec" || (station === undefined && /^(?:派工|autopilot 退回實作)/.test(line));
  if (!program) return oneLine(line);
  return FIXED.find(([re]) => re.test(screenName(line)))?.[1] ?? oneLine(replaceCodes(line));
}
