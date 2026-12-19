// 渲染用語法樹的外掛：純文字裡的 #123 變成 #/task/123 的連結。
// 程式碼區塊、行內程式碼與既有連結裡的不碰。它改的是語法樹，原文字串不會被改寫。

interface Node {
  type: string;
  value?: string;
  url?: string;
  children?: Node[];
}

const SKIP = new Set(["code", "inlineCode", "link", "linkReference", "definition", "html", "image", "imageReference"]);
const REF = /(^|[^\w&/#])#([1-9]\d{0,8})(?!\w)/g;

function split(value: string): Node[] | null {
  const out: Node[] = [];
  let last = 0;
  REF.lastIndex = 0;
  for (let m = REF.exec(value); m !== null; m = REF.exec(value)) {
    const start = m.index + (m[1] ?? "").length;
    if (start > last) out.push({ type: "text", value: value.slice(last, start) });
    out.push({ type: "link", url: `#/task/${m[2]}`, children: [{ type: "text", value: `#${m[2]}` }] });
    last = start + 1 + (m[2] ?? "").length;
  }
  if (out.length === 0) return null;
  if (last < value.length) out.push({ type: "text", value: value.slice(last) });
  return out;
}

function walk(parent: Node): void {
  const kids = parent.children;
  if (kids === undefined) return;
  const next: Node[] = [];
  for (const node of kids) {
    if (SKIP.has(node.type)) {
      next.push(node);
      continue;
    }
    if (node.type === "text" && node.value !== undefined) {
      next.push(...(split(node.value) ?? [node]));
      continue;
    }
    walk(node);
    next.push(node);
  }
  parent.children = next;
}

export function remarkTaskLinks(): (tree: Node) => void {
  return (tree) => walk(tree);
}
