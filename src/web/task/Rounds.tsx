import { Text as MText } from "@mantine/core";
import type { ReactNode } from "react";

export interface RoundItem {
  key: string;
  // 一段的標題，例如「commit abc1234」。
  title: string;
  body: ReactNode;
}

// 一輪一段，新的在上。items 已經新到舊；最新的一段展開，舊的收合。
// 不放作者與時間。
export function Rounds({ items, empty = "沒有紀錄" }: { items: RoundItem[]; empty?: string }): ReactNode {
  if (items.length === 0) return <MText data-part="rounds-empty">{empty}</MText>;
  return (
    <div className="rounds" data-part="rounds">
      {items.map((it, i) => (
        <details key={it.key} className="round" data-round={i === 0 ? "latest" : "older"} open={i === 0}>
          <summary>{it.title}</summary>
          {it.body}
        </details>
      ))}
    </div>
  );
}
