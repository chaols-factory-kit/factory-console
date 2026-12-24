import type { Comment, Task } from "../../shared/model.js";

// 派工停下來問廠主的那則留言，拆成題目、選項、推薦。純函式，不讀網路。
// 規則見 specs/decide-answer/design.md 6.2。

export interface DecisionOption {
  id: string;
  text: string;
  effect: string;
}

export interface ParsedDecision {
  parked: boolean;
  source: (Comment & { from_account?: boolean }) | null;
  question: string | null;
  rest: string;
  options: DecisionOption[];
  recommended: string | null;
}

type CommentWithAccount = Comment & { from_account?: boolean };

const HEADING = /^\s{0,3}(#{1,6})\s+(.*)$/;
const CODE = /^(?:[A-Za-z]|\d{1,2})$/;
// 數字後面接冒號再接數字是時間（18:27:41），不是代號。
const LIST_ITEM = /^\s*(?:[-*+]\s+)?\**([A-Za-z]|\d{1,2})\**(?![：:]\d)\s*[.)）：:、]\s*(.+?)\s*$/;
const FENCE = /^\s{0,3}(`{3,}|~{3,})(.*)$/;

// 程式碼框（``` 與 ~~~）裡面的行換成空行，行數不變。框沒關就一路到尾。
function blankFences(lines: string[]): string[] {
  const out: string[] = [];
  let marker: string | null = null;
  for (const line of lines) {
    const m = FENCE.exec(line);
    if (marker === null) {
      if (m) {
        marker = m[1];
        out.push("");
        continue;
      }
      out.push(line);
    } else {
      if (m && m[1][0] === marker[0] && m[1].length >= marker.length && m[2].trim() === "") marker = null;
      out.push("");
    }
  }
  return out;
}

function plain(s: string): string {
  return s.replace(/\*\*|`/g, "").trim();
}

const DISPATCH_NOTE = /^\s*<!--\s*fac-station:\s*dispatch\s*-->\s*$/;

// 站名註記是 dispatch。註記只用來挑哪一則來顯示，不代表權限。
export function isDispatchComment(body: string): boolean {
  return DISPATCH_NOTE.test(body.split(/\r?\n/, 1)[0] ?? "");
}

// 站名註記是 dispatch，而且第一行之後有「要廠主決定」標題。
function isDispatchQuestion(body: string): boolean {
  if (!isDispatchComment(body)) return false;
  const lines = body.split(/\r?\n/);
  return lines.slice(1).some((l) => {
    const m = HEADING.exec(l);
    return m !== null && m[2].includes("要廠主決定");
  });
}

export type AskedStation = "審查" | "驗證" | "規格";

// 任務停在待裁決、只帶 fac-needs-decision，而且停下來的是審查、驗證、規格其中一站，才回站名。其他回 null。
export function askedStation(task: Task): AskedStation | null {
  if (task.place?.box !== "待裁決") return null;
  const labels = task.status_labels ?? [];
  if (labels.length !== 1 || labels[0] !== "fac-needs-decision") return null;
  const from = task.place.stopped_from;
  return from === "審查" || from === "驗證" || from === "規格" ? from : null;
}

const LAST_OUTPUT_LINE = "最後的輸出";

// 派工留言「下面是它最後的輸出」之後第一個程式碼框裡的原文。沒有那一行或沒有框回 null。框沒關就一路到結尾。
export function lastOutput(body: string): string | null {
  const lines = body.split(/\r?\n/);
  const at = lines.findIndex((l) => l.includes(LAST_OUTPUT_LINE));
  if (at < 0) return null;
  for (let i = at + 1; i < lines.length; i++) {
    const open = FENCE.exec(lines[i]);
    if (!open) continue;
    const marker = open[1];
    const inner: string[] = [];
    for (let j = i + 1; j < lines.length; j++) {
      const close = FENCE.exec(lines[j]);
      if (close && close[1][0] === marker[0] && close[1].length >= marker.length && close[2].trim() === "") break;
      inner.push(lines[j]);
    }
    return inner.join("\n");
  }
  return null;
}

// 挑問題的來源。停下來的是審查、驗證、規格時，只看那一站、時間最晚的派工留言，不要求有標題。
// 否則是所有留言（不分站）裡，時間最晚的派工提問。挑不到回 null。
export function pickSource(task: Task): CommentWithAccount | null {
  const asked = askedStation(task);
  let best: CommentWithAccount | null = null;
  let bestAt = -Infinity;
  for (const s of task.line?.stations ?? []) {
    if (asked !== null && s.station !== asked) continue;
    for (const c of s.comments ?? []) {
      if (asked !== null ? !isDispatchComment(c.body) : !isDispatchQuestion(c.body)) continue;
      const t = Date.parse(c.at);
      const at = Number.isFinite(t) ? t : -Infinity;
      if (best === null || at >= bestAt) {
        best = c as CommentWithAccount;
        bestAt = at;
      }
    }
  }
  return best;
}

function splitQuestion(body: string): { question: string | null; rest: string } {
  const lines = body.split(/\r?\n/);
  const range = questionRange(lines);
  if (range === null) return { question: null, rest: body.trim() };
  const start = range[0] - 1;
  const end = range[1];
  const question = lines.slice(start + 1, end).join("\n").trim();
  const rest = [...lines.slice(0, start), ...lines.slice(end)].join("\n").trim();
  return { question, rest };
}

// 只收第一段連續的選項行，跟畫出來的位置一致。程式碼框裡的不算。
function parseOptions(question: string): DecisionOption[] {
  const out: DecisionOption[] = [];
  const all = blankFences(question.split(/\r?\n/));
  const run = findOptionRun(all);
  if (run === null) return out;
  for (const line of all.slice(run[0], run[1])) {
    const t = line.trim();
    if (t.startsWith("|")) {
      const cells = t.replace(/^\|/, "").replace(/\|$/, "").split("|").map(plain);
      if (cells.every((c) => /^:?-+:?$/.test(c))) continue;
      if (cells.length < 2 || !CODE.test(cells[0])) continue;
      out.push({ id: cells[0].toUpperCase(), text: cells[1], effect: cells.slice(2).join(" ").trim() });
      continue;
    }
    const m = LIST_ITEM.exec(line);
    if (m) out.push({ id: m[1].toUpperCase(), text: plain(m[2]), effect: "" });
  }
  return out;
}

// 去掉開頭空白、清單符號（-、*、>）與粗體記號之後，以「建議」加冒號開頭。
const LEADING_SUGGEST = /^[\s>*+-]*(?:\*\*)?\s*建議\s*(?:\*\*)?\s*[：:]\s*(?:\*\*)?(.*)$/;

function findRecommended(question: string, options: DecisionOption[]): string | null {
  if (options.length === 0) return null;
  const ids = new Set(options.map((o) => o.id));
  const lines = blankFences(question.split(/\r?\n/));
  // 行首「建議：」優先。找到就只看它，不在選項裡就當沒有建議，不退回「推薦」。
  for (const line of lines) {
    if (line.trim().startsWith("|")) continue;
    const head = LEADING_SUGGEST.exec(line);
    if (!head) continue;
    for (const m of head[1].matchAll(/(?<![A-Za-z0-9])([A-Za-z]|\d{1,2})(?![A-Za-z0-9])/g)) {
      const id = m[1].toUpperCase();
      if (ids.has(id)) return id;
    }
    return null;
  }
  for (const line of lines) {
    if (line.trim().startsWith("|")) continue;
    for (const sentence of line.split(/[。！？!?]/)) {
      const at = sentence.indexOf("推薦");
      if (at < 0) continue;
      const tail = sentence.slice(at + 2);
      for (const m of tail.matchAll(/(?<![A-Za-z0-9])([A-Za-z]|\d{1,2})(?![A-Za-z0-9])/g)) {
        const id = m[1].toUpperCase();
        if (ids.has(id)) return id;
      }
    }
  }
  return null;
}

export interface Question {
  title: string;
  body: string;
  options: DecisionOption[];
  recommended: string | null;
  // 選項那一段連續行，[start, end)，行號相對於整份留言。沒有選項是 null。
  // 選填：別處手寫的 Question 不用跟著改，缺值當 null。
  optionLines?: [number, number] | null;
}

const QUESTION_HEADING = /^\s{0,3}(#{1,6})\s+((?:選項|問題|題)\s*\d+.*)$/;

function isOptionRow(line: string): boolean {
  const t = line.trim();
  if (t.startsWith("|")) {
    const cells = t.replace(/^\|/, "").replace(/\|$/, "").split("|").map(plain);
    if (cells.every((c) => /^:?-+:?$/.test(c))) return false;
    return cells.length >= 2 && CODE.test(cells[0]);
  }
  return LIST_ITEM.test(line);
}

// 第一段連續的選項行（表格含表頭與分隔列，或連續清單項）。回傳 [start, end) 相對於 lines。
function findOptionRun(lines: string[]): [number, number] | null {
  let i = 0;
  while (i < lines.length) {
    const kind = lines[i].trim().startsWith("|") ? "table" : LIST_ITEM.test(lines[i]) ? "list" : null;
    if (kind === null) {
      i++;
      continue;
    }
    let j = i;
    let hasOption = false;
    while (j < lines.length) {
      const k = lines[j].trim().startsWith("|") ? "table" : LIST_ITEM.test(lines[j]) ? "list" : null;
      if (k !== kind) break;
      if (isOptionRow(lines[j])) hasOption = true;
      j++;
    }
    if (hasOption) return [i, j];
    i = j;
  }
  return null;
}

function buildQuestion(title: string, bodyLines: string[], offset: number): Question {
  const body = bodyLines.join("\n").trim();
  const options = parseOptions(body);
  const run = options.length > 0 ? findOptionRun(blankFences(bodyLines)) : null;
  const optionLines: [number, number] | null = run ? [run[0] + offset, run[1] + offset] : null;
  return { title, body, options, recommended: findRecommended(body, options), optionLines };
}

// 同 splitQuestion，但回傳題目區在行陣列裡的範圍 [from, to)，不 trim。
function questionRange(raw: string[]): [number, number] | null {
  const lines = blankFences(raw);
  let start = -1;
  let level = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = HEADING.exec(lines[i]);
    if (m && m[2].includes("要廠主決定")) {
      start = i;
      level = m[1].length;
    }
  }
  if (start < 0) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const m = HEADING.exec(lines[i]);
    if (m && m[1].length <= level) {
      end = i;
      break;
    }
  }
  return [start + 1, end];
}

// 提問留言拆成多題。每題內重用 parseOptions 與 findRecommended，代號只在這一題內有意義。
// 規則見 specs/answer-choice-controls/design.md 6.1。
export function parseQuestions(markdown: string): Question[] {
  if (markdown.trim() === "") return [];
  const all = markdown.split(/\r?\n/);
  const range = questionRange(all);
  const base = range ? range[0] : 0;
  const lines = range ? all.slice(range[0], range[1]) : all;
  const bare = blankFences(lines);
  const starts: { at: number; level: number; title: string }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = QUESTION_HEADING.exec(bare[i]);
    if (m) starts.push({ at: i, level: m[1].length, title: m[2].trim() });
  }
  if (starts.length === 0) return [buildQuestion("", lines, base)];
  // 只取第一個題目標題的那一層，更深的標題留在題目內文裡。
  const level = starts[0].level;
  const same = starts.filter((s) => s.level === level);
  return same.map((s, idx) => {
    const from = s.at + 1;
    let to = idx + 1 < same.length ? same[idx + 1].at : lines.length;
    for (let i = from; i < to; i++) {
      const h = HEADING.exec(bare[i]);
      if (h && h[1].length < level) {
        to = i;
        break;
      }
    }
    return buildQuestion(s.title, lines.slice(from, to), base + from);
  });
}

export type CommentKind = "question" | "route";

// 分辨站留言分成提問與路線說明。認不出的當提問：漏判成提問只是多顯示一次。
// 規則見 specs/ask-once-in-article/design.md 6.1。
export function classifyComment(body: string): CommentKind {
  if (parseQuestions(body).some((q) => q.options.length > 0)) return "question";
  if (splitQuestion(body).question !== null) return "question";
  if (/^\s*路線：/m.test(body)) return "route";
  return "question";
}

// 最新一則分類為提問的留言。找不到回 null。
export function latestQuestion<T extends { body: string }>(comments: readonly T[]): T | null {
  for (let i = comments.length - 1; i >= 0; i--) {
    const c = comments[i] as T;
    if (classifyComment(c.body) === "question") return c;
  }
  return null;
}

// 只有選項段找得到位置的題才當成有選項。認不出位置就退回全文加輸入框。
export function inlineQuestions(questions: Question[]): Question[] {
  return questions.map((q) => (q.optionLines != null ? q : q.options.length === 0 ? q : { ...q, options: [] }));
}

// 待裁決整份提問當一題。選項位置取題目文字裡第一段連續選項。
export function decisionQuestions(parsed: ParsedDecision): Question[] {
  if (parsed.question === null || parsed.options.length === 0) return [];
  const run = parseQuestions(parsed.question).find((q) => q.optionLines != null)?.optionLines ?? null;
  if (run === null) return [];
  return [{ title: "", body: parsed.question, options: parsed.options, recommended: parsed.recommended, optionLines: run }];
}

export type Segment =
  | { kind: "text"; markdown: string }
  | { kind: "options"; question: number };

// 把提問切成文字段與選項段。文字段帶著換行，接回去（選項段換回原行）等於原文。
export function articleSegments(markdown: string, questions: Question[]): Segment[] {
  if (markdown === "") return [];
  const lines = markdown.split("\n");
  const runs: { question: number; start: number; end: number }[] = [];
  questions.forEach((q, question) => {
    if (q.optionLines != null) runs.push({ question, start: q.optionLines[0], end: q.optionLines[1] });
  });
  runs.sort((a, b) => a.start - b.start);
  const out: Segment[] = [];
  let cursor = 0;
  const textOf = (from: number, to: number): string =>
    lines.slice(from, to).join("\n") + (to < lines.length ? "\n" : "");
  for (const r of runs) {
    if (r.start < cursor || r.end > lines.length || r.start >= r.end) continue;
    if (r.start > cursor) out.push({ kind: "text", markdown: textOf(cursor, r.start) });
    out.push({ kind: "options", question: r.question });
    cursor = r.end;
  }
  if (cursor < lines.length) out.push({ kind: "text", markdown: textOf(cursor, lines.length) });
  return out;
}

export function parseDecision(task: Task): ParsedDecision {
  const firstLine = (task.body ?? "").split(/\r?\n/, 1)[0].trim();
  const parked = firstLine.startsWith("先放著");
  const source = pickSource(task);
  if (!source) {
    return { parked, source: null, question: null, rest: "", options: [], recommended: null };
  }
  let { question, rest } = splitQuestion(source.body);
  if (question === null && askedStation(task) !== null) {
    const out = lastOutput(source.body);
    if (out !== null) {
      question = out;
      rest = "";
    } else {
      const lines = source.body.split(/\r?\n/).slice(1);
      const first = lines.findIndex((l) => l.trim() !== "");
      if (first >= 0) {
        question = lines[first].trim();
        rest = lines.slice(first + 1).join("\n").trim();
      }
    }
  }
  const options = question === null ? [] : parseOptions(question);
  const recommended = question === null ? null : findRecommended(question, options);
  return { parked, source, question, rest, options, recommended };
}
