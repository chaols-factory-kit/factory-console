import type { ReactNode } from "react";

// 一串結果（新到舊）：第一個打開，其餘用 <details> 收合。只有一個時直接打開，不畫收合框。
// （specs/task-middle-column/design.md 6.1）

export interface ResultItem {
  key: string;
  // 收合時的標題。
  summary: ReactNode;
  body: ReactNode;
}

export function ResultFold({ items }: { items: ResultItem[] }): ReactNode {
  const [first, ...rest] = items;
  if (first === undefined) return null;
  if (rest.length === 0) return <div data-block="result-fold">{first.body}</div>;
  return (
    <div data-block="result-fold">
      {items.map((it, i) => (
        <details key={it.key} open={i === 0}>
          <summary>{it.summary}</summary>
          {it.body}
        </details>
      ))}
    </div>
  );
}
