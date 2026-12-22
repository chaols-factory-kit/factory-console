// 認出「廠主說的話」的引用：最後一個段落的最後一行以「—— 廠主，」開頭、後面有出處。
// 命中時刪掉記號行，在引用上記 data-owner（出處）；blockquote 元件看到它就畫名牌列。
// 不命中就完全不改樹。純函式，不讀檔、不打請求。

interface Node {
  type: string;
  value?: string;
  children?: Node[];
  data?: { hProperties?: Record<string, unknown> };
}

const MARK = "—— 廠主，";

const plain = (n: Node): string => (typeof n.value === "string" ? n.value : (n.children ?? []).map(plain).join(""));

// 回傳命中的結果：段落刪掉記號行之後剩下的子節點，與出處。不命中回 null。
function match(para: Node): { rest: Node[]; owner: string } | null {
  const kids = para.children ?? [];
  let head: Node[] = [];
  let line: Node[] = kids;
  for (let i = kids.length - 1; i >= 0; i--) {
    const k = kids[i];
    if (k.type === "break") {
      head = kids.slice(0, i);
      line = kids.slice(i + 1);
      break;
    }
    if (k.type === "text" && k.value?.includes("\n")) {
      const v = k.value;
      const cut = v.lastIndexOf("\n");
      head = [...kids.slice(0, i), { ...k, value: v.slice(0, cut).trimEnd() }];
      line = [{ ...k, value: v.slice(cut + 1) }, ...kids.slice(i + 1)];
      break;
    }
  }
  const first = line[0];
  if (first === undefined || first.type !== "text") return null;
  const text = line.map(plain).join("").trimStart();
  if (!text.startsWith(MARK)) return null;
  const owner = text.slice(MARK.length).trim();
  if (owner === "") return null;
  return { rest: head.filter((n) => !(n.type === "text" && n.value === "")), owner };
}

function visit(node: Node): void {
  const kids = node.children;
  if (kids === undefined) return;
  for (const k of kids) visit(k);
  if (node.type !== "blockquote") return;
  const last = kids[kids.length - 1];
  if (last === undefined || last.type !== "paragraph") return;
  const hit = match(last);
  if (hit === null) return;
  const remaining = hit.rest.length > 0 ? [...kids.slice(0, -1), { ...last, children: hit.rest }] : kids.slice(0, -1);
  // 刪掉記號行之後沒有原話：不動，照舊一條線
  if (remaining.length === 0) return;
  node.children = remaining;
  node.data = { ...node.data, hProperties: { ...node.data?.hProperties, "data-owner": hit.owner } };
}

export function remarkOwnerQuote() {
  return (tree: Node): void => visit(tree);
}
