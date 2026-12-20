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
const LIST_ITEM = /^\s*(?:[-*+]\s+)?\**([A-Za-z]|\d{1,2})\**\s*[.)）：:、]\s*(.+?)\s*$/;

function plain(s: string): string {
  return s.replace(/\*\*|`/g, "").trim();
}

function pickSource(task: Task): CommentWithAccount | null {
  const all: CommentWithAccount[] = [];
  for (const s of task.line?.stations ?? []) {
    for (const c of s.comments ?? []) all.push(c as CommentWithAccount);
  }
  for (let i = all.length - 1; i >= 0; i--) {
    if (all[i].from_account === true) return all[i];
  }
  return all.length > 0 ? all[all.length - 1] : null;
}

function splitQuestion(body: string): { question: string | null; rest: string } {
  const lines = body.split(/\r?\n/);
  let start = -1;
  let level = 0;
  for (let i = 0; i < lines.length; i++) {
    const m = HEADING.exec(lines[i]);
    if (m && m[2].includes("要廠主決定")) {
      start = i;
      level = m[1].length;
    }
  }
  if (start < 0) return { question: null, rest: body.trim() };
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i++) {
    const m = HEADING.exec(lines[i]);
    if (m && m[1].length <= level) {
      end = i;
      break;
    }
  }
  const question = lines.slice(start + 1, end).join("\n").trim();
  const rest = [...lines.slice(0, start), ...lines.slice(end)].join("\n").trim();
  return { question, rest };
}

function parseOptions(question: string): DecisionOption[] {
  const out: DecisionOption[] = [];
  for (const line of question.split(/\r?\n/)) {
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

function findRecommended(question: string, options: DecisionOption[]): string | null {
  if (options.length === 0) return null;
  const ids = new Set(options.map((o) => o.id));
  for (const line of question.split(/\r?\n/)) {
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
}

const QUESTION_HEADING = /^\s{0,3}(#{1,6})\s+((?:選項|題)\s*\d+.*)$/;

function buildQuestion(title: string, body: string): Question {
  const options = parseOptions(body);
  return { title, body, options, recommended: findRecommended(body, options) };
}

// 提問留言拆成多題。每題內重用 parseOptions 與 findRecommended，代號只在這一題內有意義。
// 規則見 specs/answer-choice-controls/design.md 6.1。
export function parseQuestions(markdown: string): Question[] {
  if (markdown.trim() === "") return [];
  const { question } = splitQuestion(markdown);
  const scope = question ?? markdown.trim();
  const lines = scope.split(/\r?\n/);
  const starts: { at: number; level: number; title: string }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const m = QUESTION_HEADING.exec(lines[i]);
    if (m) starts.push({ at: i, level: m[1].length, title: m[2].trim() });
  }
  if (starts.length === 0) return [buildQuestion("", scope)];
  // 只取第一個題目標題的那一層，更深的標題留在題目內文裡。
  const level = starts[0].level;
  const same = starts.filter((s) => s.level === level);
  return same.map((s, idx) => {
    const from = s.at + 1;
    let to = idx + 1 < same.length ? same[idx + 1].at : lines.length;
    for (let i = from; i < to; i++) {
      const h = HEADING.exec(lines[i]);
      if (h && h[1].length < level) {
        to = i;
        break;
      }
    }
    return buildQuestion(s.title, lines.slice(from, to).join("\n").trim());
  });
}

export function parseDecision(task: Task): ParsedDecision {
  const firstLine = (task.body ?? "").split(/\r?\n/, 1)[0].trim();
  const parked = firstLine.startsWith("先放著");
  const source = pickSource(task);
  if (!source) {
    return { parked, source: null, question: null, rest: "", options: [], recommended: null };
  }
  const { question, rest } = splitQuestion(source.body);
  const options = question === null ? [] : parseOptions(question);
  const recommended = question === null ? null : findRecommended(question, options);
  return { parked, source, question, rest, options, recommended };
}
