import { splitCriterion, splitStory, type Criterion, type CriterionKind, type Range, type Story } from "./criteria.ts";

// 需求文件的畫法：驗收條件畫成左右對照，使用者故事畫成「想要」「為了」兩行。
// 只改畫面用的語法樹，輸入的原文字串不會被改寫。要掛在 remarkSpecDisplay 前面。
// 見 specs/spec-criteria-table/design.md 第 6 節。

interface Node {
  type: string;
  value?: string;
  alt?: string | null;
  ordered?: boolean;
  start?: number | null;
  spread?: boolean;
  position?: unknown;
  children?: Node[];
  data?: { hName?: string; hProperties?: Record<string, unknown> };
}

const WORD: Record<CriterionKind, string> = { when: "當", if: "如果", while: "期間", where: "在", always: "一律" };

// 切不開的行內節點。react-markdown 把原始 HTML 當文字畫，所以它也算。
const ATOMIC = new Set(["inlineCode", "image", "imageReference", "footnoteReference", "html"]);

// 一個節點畫出來的字。flat 為真時，切不開的換成同樣長度的佔位字。
function textOf(n: Node, flat: boolean): string {
  if (n.type === "text") return n.value ?? "";
  if (n.type === "break") return "\n";
  if (ATOMIC.has(n.type)) {
    const shown = n.value ?? n.alt ?? "";
    return flat || shown === "" ? "\uFFFC".repeat(Math.max(shown.length, 1)) : shown;
  }
  return (n.children ?? []).map((c) => textOf(c, flat)).join("");
}
const joined = (nodes: Node[], flat: boolean): string => nodes.map((n) => textOf(n, flat)).join("");

// 照 flat 的位置切行內節點。切點落在粗體或連結裡面，就把那個節點切成兩個。
function slice(nodes: Node[], [from, to]: Range): Node[] {
  const out: Node[] = [];
  let at = 0;
  for (const n of nodes) {
    const start = at;
    at += textOf(n, true).length;
    if (start >= to || at <= from) continue;
    if (start >= from && at <= to) out.push(n);
    else if (n.type === "text") out.push({ type: "text", value: (n.value ?? "").slice(Math.max(from - start, 0), to - start) });
    else if (n.children) out.push({ ...n, children: slice(n.children, [from - start, to - start]) });
    else out.push(n);
  }
  return out;
}

const element = (hName: string, props: Record<string, unknown>, children: Node[]): Node => ({
  type: "criteriaElement",
  data: { hName, hProperties: props },
  children,
});
const text = (value: string): Node => ({ type: "text", value });
const keyword = (kind: CriterionKind): Node => element("span", { "data-criteria-kw": kind }, [text(WORD[kind])]);

function condition(nodes: Node[], flat: string, c: Criterion): Node[] {
  const out: Node[] = [keyword(c.kind)];
  if (c.cond === null) return out;
  let from = c.cond[0];
  for (const inner of c.inner) {
    out.push(...slice(nodes, [from, inner.at[0]]), keyword(inner.kind));
    from = inner.at[1];
    while (/\s/.test(flat[from] ?? "")) from++;
  }
  out.push(...slice(nodes, [from, c.cond[1]]));
  return out;
}

function outcome(nodes: Node[], flat: string, c: Criterion): Node[] {
  const out: Node[] = [{ type: "strong", children: slice(nodes, c.subject) }, text("\u3000")];
  let from = c.result[0];
  if (flat[from] === "不") {
    out.push(element("span", { "data-criteria-not": "" }, slice(nodes, [from, from + 1])));
    from += 1;
  }
  out.push(...slice(nodes, [from, c.result[1]]));
  if (c.source !== null) {
    const [at, end] = c.source.at;
    const nameAt = at + "（原稿：".length;
    const files = joined(nodes, false).slice(nameAt, nameAt + c.source.files.length);
    out.push(element("span", { "data-criteria-source": files }, []), ...slice(nodes, [end, flat.length]));
  }
  return out;
}

function toRows(list: Node, req: string | null): void {
  const start = list.start ?? 1;
  list.data = { ...list.data, hProperties: { ...list.data?.hProperties, "data-criteria-list": "" } };
  // 緊排清單會把段落拆掉。第一段以外的段落要保留自己的區塊（與行號）。
  list.spread = true;
  (list.children ?? []).forEach((item, i) => {
    const number = req === null ? `${start + i}.` : `${req}.${start + i}`;
    // data-req：拆單的「對應需求」靠它找到這一條。
    if (req !== null) item.data = { ...item.data, hProperties: { ...item.data?.hProperties, "data-req": number } };
    let first = item.children?.[0];
    if (first?.type !== "paragraph") {
      first = { type: "paragraph", children: [] };
      item.children = [first, ...(item.children ?? [])];
    }
    const nodes = first.children ?? [];
    const flat = joined(nodes, true);
    const c = splitCriterion(flat);
    const label = element("span", { "data-criteria-no": "" }, [text(number)]);
    first.children =
      c === null
        ? [label, element("span", { "data-criteria-body": "" }, nodes)]
        : [label, element("span", { "data-criteria-cond": "" }, condition(nodes, flat, c)), element("span", { "data-criteria-result": "" }, outcome(nodes, flat, c))];
    first.data = { hName: "div", hProperties: { "data-criteria-row": c === null ? "whole" : "split" } };
  });
}

function toStory(paragraph: Node, story: Story): void {
  const nodes = paragraph.children ?? [];
  const line = (label: string, at: Range): Node => element("div", {}, [element("span", {}, [text(label)]), element("span", {}, slice(nodes, at))]);
  paragraph.children = [line("想要", story.want), line("為了", story.why)];
  paragraph.data = { hName: "div", hProperties: { "data-criteria-story": "" } };
}

// 同一節裡（到下一個標題之前）的第一個編號清單。
function listOfSection(siblings: Node[], heading: number): Node | undefined {
  for (let i = heading + 1; i < siblings.length && siblings[i]!.type !== "heading"; i++) {
    if (siblings[i]!.type === "list" && siblings[i]!.ordered === true) return siblings[i];
  }
  return undefined;
}

const headRow = (position: unknown): Node => ({
  ...element("div", { "data-criteria-head": "" }, ["", "什麼情況", "會怎樣"].map((label) => element("span", {}, [text(label)]))),
  position,
});

function walk(parent: Node, state: { req: string | null }): void {
  const kids = parent.children ?? [];
  const done = new Set<Node>();
  kids.forEach((node, i) => {
    if (done.has(node)) return;
    if (node.type === "heading") {
      // 跟 remarkSpecDisplay 一樣：標題裡全是純文字才認。
      const raw = (node.children ?? []).every((k) => k.type === "text") ? joined(node.children ?? [], false).trim() : "";
      const requirement = /^Requirement (\d+)/.exec(raw);
      if (requirement) state.req = requirement[1]!;
      const list = raw === "Acceptance Criteria" ? listOfSection(kids, i) : undefined;
      if (list === undefined) return;
      toRows(list, state.req);
      done.add(list);
      kids[i] = headRow(node.position);
      return;
    }
    if (node.type === "paragraph") {
      const flat = joined(node.children ?? [], true);
      const story = flat.startsWith("User Story:") ? splitStory(flat) : null;
      if (story !== null) toStory(node, story);
      return;
    }
    if (node.children) walk(node, state);
  });
}

export function remarkSpecCriteria() {
  return (tree: Node): void => walk(tree, { req: null });
}
