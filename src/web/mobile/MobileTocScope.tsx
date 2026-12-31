import { useRef, type ReactNode } from "react";
import { ReadingToc } from "../task/ReadingToc.tsx";
import { useReadingToc } from "../task/useReadingToc.ts";

// 手機決定頁的目錄範圍：右上角的目錄按鈕只列裡面文章的標題（specs/toc-more-articles 的 B2）。
// 做成元件：目錄在掛上時才找得到範圍。回答頁與規格頁一開始還在讀取，直接在頁面元件裡呼叫會找不到。
export function MobileTocScope({ tocKey, children }: { tocKey: string; children: ReactNode }): ReactNode {
  const ref = useRef<HTMLDivElement | null>(null);
  const toc = useReadingToc(ref, tocKey, { articlesOnly: true });
  return (
    <div className="m-toc-scope" ref={ref}>
      <ReadingToc toc={toc} />
      {children}
    </div>
  );
}
