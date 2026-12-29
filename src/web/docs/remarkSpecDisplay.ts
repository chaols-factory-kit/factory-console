import { displayNote, displayTitle } from "./titles.ts";

// 渲染用語法樹的外掛。只碰標題的字與驗收條件清單前面的編號，不碰句子。
// 它改的是語法樹，輸入的原文字串不會被改寫。

interface Node {
  type: string;
  value?: string;
  depth?: number;
  ordered?: boolean;
  start?: number | null;
  children?: Node[];
  data?: { hProperties?: Record<string, unknown> };
}

const textOf = (n: Node): string | null => {
  const kids = n.children ?? [];
  if (kids.length === 0 || !kids.every((k) => k.type === "text")) return null;
  return kids.map((k) => k.value ?? "").join("");
};

function walk(parent: Node, state: { req: string | null }): void {
  const kids = parent.children ?? [];
  let inCriteria = false;
  let done = false;
  for (const node of kids) {
    if (node.type === "heading") {
      const raw = textOf(node);
      inCriteria = raw?.trim() === "Acceptance Criteria";
      done = false;
      if (raw !== null) {
        const m = /^Requirement (\d+)/.exec(raw.trim());
        if (m) state.req = m[1];
        const shown = displayTitle(raw);
        if (shown !== raw) node.children = [{ type: "text", value: shown }];
      }
      continue;
    }
    if (inCriteria && !done && node.type === "list" && node.ordered === true) {
      done = true;
      if (state.req !== null) numberItems(node, state.req);
      continue;
    }
    if (node.type === "emphasis") {
      const raw = textOf(node);
      if (raw !== null) {
        const shown = displayNote(`_${raw}_`);
        if (shown !== `_${raw}_`) node.children = [{ type: "text", value: shown }];
      }
      continue;
    }
    if (node.children) walk(node, state);
  }
}

function numberItems(list: Node, req: string): void {
  const start = list.start ?? 1;
  list.data = { ...list.data, hProperties: { ...list.data?.hProperties, style: "list-style:none;padding-left:0" } };
  (list.children ?? []).forEach((item, i) => {
    const first = item.children?.[0];
    // data-req：拆單的「對應需求」靠它找到這一條。
    item.data = { ...item.data, hProperties: { ...item.data?.hProperties, "data-req": `${req}.${start + i}` } };
    const label = { type: "text", value: `${req}.${start + i} ` };
    if (first && first.type === "paragraph") first.children = [label, ...(first.children ?? [])];
    else item.children = [{ type: "paragraph", children: [label] }, ...(item.children ?? [])];
  });
}

export function remarkSpecDisplay() {
  return (tree: Node): void => walk(tree, { req: null });
}
