import { UnstyledButton } from "@mantine/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { ReadingToc as Toc } from "./useReadingToc.ts";

export const MIN_TOC_ITEMS = 3;

// 中欄左上角的浮動按鈕與選單。標題少於三個不畫。畫面不寫字，名字放在 aria-label 與 title。
export function ReadingToc({ toc }: { toc: Toc }): ReactNode {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") setOpen(false);
    };
    const onDown = (e: Event): void => {
      if (box.current !== null && e.target instanceof Node && !box.current.contains(e.target)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, [open]);

  if (toc.items.length < MIN_TOC_ITEMS) return null;
  return (
    <div className="reading-toc-float" data-info="toc" data-open={open ? "true" : "false"} ref={box}>
      <UnstyledButton
        type="button"
        className="reading-toc-button"
        data-toc-button=""
        aria-label="目錄"
        title="目錄"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
      >
        <svg width="18" height="18" viewBox="0 0 18 18" aria-hidden="true" focusable="false">
          <circle cx="3" cy="4" r="1.4" fill="currentColor" />
          <circle cx="3" cy="9" r="1.4" fill="currentColor" />
          <circle cx="3" cy="14" r="1.4" fill="currentColor" />
          <path d="M7 4h9M7 9h9M7 14h9" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      </UnstyledButton>
      {open ? (
        <nav className="reading-toc" aria-label="這一頁的標題">
          {toc.items.map((item) => (
            <UnstyledButton
              key={item.id}
              type="button"
              className="reading-toc-item"
              data-toc-id={item.id}
              data-depth={item.depth}
              aria-current={item.id === toc.activeId ? "location" : undefined}
              style={{ paddingLeft: 8 + (item.depth - 1) * 12 }}
              onClick={() => {
                toc.jump(item.id);
                setOpen(false);
              }}
            >
              {item.text}
            </UnstyledButton>
          ))}
        </nav>
      ) : null}
    </div>
  );
}
