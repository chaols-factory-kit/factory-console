// 證據文章分章。見 specs/evidence-article-layout/design.md 6.3。
// 只看文章最上層的標題，引用裡的同名標題不算。找不到標題就完全不改樹。
// 「待確認」整章包成 div（加框）；「驗證紀錄」整章包成原生的 details（預設收合），標題放進 summary。
// 包起來的那一層沒有 position，所以沒有 data-src；原本的元素行號不變。內容留在 DOM 裡。

import css from "./chapters.module.css";

interface Node {
  type: string;
  tagName?: string;
  value?: string;
  properties?: Record<string, unknown>;
  children?: Node[];
}

const plain = (n: Node): string => (typeof n.value === "string" ? n.value : (n.children ?? []).map(plain).join(""));

// 標題的層級；不是標題回 null。
function levelOf(n: Node): number | null {
  const m = n.type === "element" ? /^h([1-6])$/.exec(n.tagName ?? "") : null;
  return m ? Number(m[1]) : null;
}

// 註腳區是 remark-rehype 接在文章最後面的，不屬於任何一章。
const isFootnotes = (n: Node): boolean => n.tagName === "section" && n.properties?.dataFootnotes !== undefined;

const element = (tagName: string, properties: Record<string, unknown>, children: Node[]): Node => ({
  type: "element",
  tagName,
  properties,
  children,
});

const WRAP: Record<string, (chapter: Node[]) => Node> = {
  待確認: (chapter) => element("div", { className: [css.ask], dataChapter: "ask" }, chapter),
  驗證紀錄: ([title, ...rest]) =>
    element("details", { className: [css.record], dataChapter: "record" }, [element("summary", {}, [title as Node]), ...rest]),
};

export function rehypeEvidenceChapters() {
  return (tree: Node): void => {
    const kids = tree.children ?? [];
    const out: Node[] = [];
    for (let i = 0; i < kids.length; ) {
      const node = kids[i] as Node;
      const level = levelOf(node);
      const wrap = level === null ? undefined : WRAP[plain(node).trim()];
      if (level === null || wrap === undefined) {
        out.push(node);
        i++;
        continue;
      }
      // 一章：從標題到下一個同級或更高級的標題為止
      let end = i + 1;
      while (end < kids.length) {
        const next = kids[end] as Node;
        const l = levelOf(next);
        if ((l !== null && l <= level) || isFootnotes(next)) break;
        end++;
      }
      out.push(wrap(kids.slice(i, end)));
      i = end;
    }
    tree.children = out;
  };
}
