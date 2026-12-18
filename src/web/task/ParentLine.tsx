import type { ReactNode } from "react";
import { useSubtask } from "../relations/SubtaskContext.tsx";

// 任務頁頂端大標題上面的一小行：`主任務 #M 主任務標題`，整行連到主任務。
// 不是子任務、關係還沒讀回來或讀不到、主任務不在清單，都不畫。標題一律當文字節點放。
export function ParentLine({ number, title }: { number: number; title: string }): ReactNode {
  const view = useSubtask({ number, title });
  if (view.of === null) return null;
  const text = view.of.title === null ? `主任務 #${view.of.number}` : `主任務 #${view.of.number} ${view.of.title}`;
  return (
    <a className="parent-line" href={`#/task/${view.of.number}`} title={view.of.title ?? undefined}>
      {text}
    </a>
  );
}
