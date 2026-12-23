import { useState, type ReactNode } from "react";

// 一串結果（新到舊）：第一個打開，其餘用 <details> 收合。只有一個時直接打開，不畫收合框。
// （specs/task-middle-column/design.md 6.1）

export interface ResultItem {
  key: string;
  // 收合時的標題。
  summary: ReactNode;
  body: ReactNode;
  // 標了：第一次展開才掛上 body，掛上之後不再卸掉。
  lazy?: boolean;
}

function FoldItem({ item, open }: { item: ResultItem; open: boolean }): ReactNode {
  const [seen, setSeen] = useState(open);
  return (
    <details open={open} onToggle={(e) => { if (e.currentTarget.open) setSeen(true); }}>
      <summary>{item.summary}</summary>
      {item.lazy === true && !seen ? null : item.body}
    </details>
  );
}

export function ResultFold({ items }: { items: ResultItem[] }): ReactNode {
  const [first, ...rest] = items;
  if (first === undefined) return null;
  if (rest.length === 0) return <div data-block="result-fold">{first.body}</div>;
  return (
    <div data-block="result-fold">
      {items.map((it, i) => (
        <FoldItem key={it.key} item={it} open={i === 0} />
      ))}
    </div>
  );
}
