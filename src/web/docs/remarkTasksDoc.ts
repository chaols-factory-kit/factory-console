import { displayTitle, headingId, itemLabel, tasksNote } from "./titles.ts";

// 拆單全文的語法樹外掛：編號的勾選項目變成標題，勾選方塊拿掉，最上面的大標題拿掉。
// 只改語法樹，輸入的原文字串不會被改寫，行號因此不變。要排在 remarkSpecDisplay 前面。

interface Point {
  line: number;
  column: number;
  offset?: number;
}

interface Node {
  type: string;
  value?: string;
  depth?: number;
  checked?: boolean | null;
  children?: Node[];
  position?: { start: Point; end: Point };
  data?: { hProperties?: Record<string, unknown> };
  // 這個標題是由拆單項目提出來的
  item?: boolean;
  url?: string;
}

// 項目開頭的編號。`[ ] ` 已經由 GFM 吃掉。
const ITEM = /^(\d+(?:\.\d+)*)\.?[ \t]+/;

const plainText = (n: Node): string => n.value ?? (n.children ?? []).map(plainText).join("");

const at = (start: Point, end: Point): { start: Point; end: Point } => ({ start, end });

// 標題行：id 用整行的顯示字算，裡面有行內程式碼也跟目錄對得到。
function withId(heading: Node): Node {
  const id = headingId(displayTitle(plainText(heading)));
  heading.data = { ...heading.data, hProperties: { ...heading.data?.hProperties, id } };
  return heading;
}

// 段落在第一個換行切開：前面是標題行，後面接在標題下面。
function cutFirstLine(inline: Node[]): [Node[], Node[]] {
  for (let i = 0; i < inline.length; i++) {
    const node = inline[i]!;
    const nl = node.type === "text" ? (node.value ?? "").indexOf("\n") : -1;
    if (nl < 0) continue;
    const value = node.value!;
    return [
      [...inline.slice(0, i), { type: "text", value: value.slice(0, nl) }],
      [{ type: "text", value: value.slice(nl + 1) }, ...inline.slice(i + 1)],
    ];
  }
  return [inline, []];
}

// 編號的勾選項目 → 標題加它底下的內容。不是的回 null。
function liftItem(item: Node): Node[] | null {
  if (item.type !== "listItem" || typeof item.checked !== "boolean") return null;
  const [para, ...rest] = item.children ?? [];
  const first = para?.type === "paragraph" ? para.children?.[0] : undefined;
  if (para === undefined || first?.type !== "text") return null;
  const m = ITEM.exec(first.value ?? "");
  if (m === null) return null;
  const id = m[1]!;
  const [line, tail] = cutFirstLine([
    { type: "text", value: `${itemLabel(id)} ${(first.value ?? "").slice(m[0].length)}` },
    ...para.children!.slice(1),
  ]);
  const pos = para.position;
  const heading = withId({
    type: "heading",
    item: true,
    depth: Math.min(1 + id.split(".").length, 4),
    children: line,
    ...(pos === undefined ? {} : { position: at(pos.start, { ...pos.start }) }),
  });
  const after: Node[] =
    tail.length === 0
      ? []
      : [{ type: "paragraph", children: tail, ...(pos === undefined ? {} : { position: at({ ...pos.start, line: pos.start.line + 1 }, pos.end) }) }];
  return [heading, ...after, ...liftBlocks(rest)];
}

// 清單裡的編號項目提出來當標題，其他項目留在原本的清單裡。
function liftList(list: Node): Node[] {
  const out: Node[] = [];
  let kept: Node[] = [];
  const flush = (): void => {
    if (kept.length === 0) return;
    const start = kept[0]!.position?.start;
    const end = kept[kept.length - 1]!.position?.end;
    out.push({ ...list, children: kept, ...(start === undefined || end === undefined ? {} : { position: at(start, end) }) });
    kept = [];
  };
  for (const item of list.children ?? []) {
    const lifted = liftItem(item);
    if (lifted === null) {
      kept.push(item);
      continue;
    }
    flush();
    out.push(...lifted);
  }
  flush();
  return out;
}

const liftBlocks = (nodes: Node[]): Node[] => nodes.flatMap((n) => (n.type === "list" ? liftList(n) : [n]));

// 沒有勾選方塊；三種標記換成中文。
function tidy(node: Node): void {
  if (node.type === "listItem") node.checked = null;
  if (node.type === "emphasis" && node.children?.every((k) => k.type === "text")) {
    const raw = `_${plainText(node)}_`;
    const shown = tasksNote(raw);
    if (shown !== raw) node.children = [{ type: "text", value: shown }];
  }
  node.children?.forEach(tidy);
}

// 「對應需求」那一行整行換成一個連結。條號抓「數字.數字」，一條都沒有的照一般文字。
// from 是包住它的那一項；不在任何項目裡的用它上面的節。
function linkRequirements(tree: Node, href: string): void {
  let from = "拆單";
  const walk = (node: Node): void => {
    if (node.type === "heading" && (node.item === true || (node.depth ?? 1) <= 2)) from = plainText(node);
    node.children?.forEach((child, i) => {
      const raw = child.type === "emphasis" ? plainText(child) : "";
      const ids = raw.startsWith("Requirements:") ? [...new Set(raw.match(/\d+\.\d+/g) ?? [])] : [];
      if (ids.length === 0) return walk(child);
      const line = child.position?.start.line;
      // 斜體的外框拿掉：原稿的連結是一般字體。
      node.children![i] = {
        type: "link",
        url: href,
        children: [{ type: "text", value: tasksNote(`_${raw}_`) }],
        data: { hProperties: { "data-req-ids": ids.join(","), "data-req-from": from, "data-req-line": String(line ?? 0), draggable: "false" } },
      };
    });
  };
  walk(tree);
}

export function remarkTasksDoc(options: { links?: { href: string } } = {}) {
  return (tree: Node): void => {
    const blocks = tree.children ?? [];
    const body = blocks[0]?.type === "heading" && blocks[0].depth === 1 ? blocks.slice(1) : blocks;
    tree.children = liftBlocks(body.map((n) => (n.type === "heading" ? withId(n) : n)));
    if (options.links !== undefined) linkRequirements(tree, options.links.href);
    tidy(tree);
  };
}
