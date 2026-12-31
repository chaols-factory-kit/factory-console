import { UnstyledButton } from "@mantine/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import { TocIcon } from "../icons/index.ts";
import type { StepKey } from "./steps.ts";
import type { ReadingToc as Toc } from "./useReadingToc.ts";

export const MIN_TOC_ITEMS = 3;

// 長文那幾站才掛目錄。電腦與手機共用。
export const TOC_STEPS: ReadonlySet<StepKey> = new Set<StepKey>(["body", "spec-requirements", "spec-design", "spec-tasks", "implement", "review", "verify"]);

// 中欄右上角的浮動按鈕與選單。標題少於三個不畫。畫面不寫字，名字放在 aria-label 與 title。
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
        <Icon of={TocIcon} size={18} />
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
