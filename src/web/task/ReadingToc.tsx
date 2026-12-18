import { UnstyledButton } from "@mantine/core";
import type { ReactNode } from "react";
import type { ReadingToc as Toc } from "./useReadingToc.ts";

export const MIN_TOC_ITEMS = 3;

// 右欄最上面的目錄。標題少於三個不畫。
export function ReadingToc({ toc }: { toc: Toc }): ReactNode {
  if (toc.items.length < MIN_TOC_ITEMS) return null;
  return (
    <section data-info="toc" aria-label="目錄">
      <div className="reading-toc-title">目錄</div>
      <nav className="reading-toc" aria-label="這一頁的標題">
        {toc.items.map((item) => (
          <UnstyledButton
            key={item.id}
            type="button"
            className="reading-toc-item"
            data-toc-id={item.id}
            data-depth={item.depth}
            aria-current={item.id === toc.activeId ? "location" : undefined}
            style={{ paddingLeft: (item.depth - 1) * 12 }}
            onClick={() => toc.jump(item.id)}
          >
            {item.text}
          </UnstyledButton>
        ))}
      </nav>
    </section>
  );
}
