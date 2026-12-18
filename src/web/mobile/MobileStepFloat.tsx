import { UnstyledButton } from "@mantine/core";
import { useEffect, useRef, useState, type MouseEvent, type ReactNode, type RefObject } from "react";
import { Icon } from "../icons/Icon.tsx";
import { MARK, stepLabel } from "../task/StepRail.tsx";
import type { Step, StepKey } from "../task/steps.ts";
import { MobileStepper } from "./MobileStepper.tsx";

// 浮著的按鈕與底部面板（specs/mobile-task-step-tabs 第 2 塊）。只讀：沒有任何會送出的東西。
// 主 stepper 離開畫面才出現按鈕。用 IntersectionObserver，不聽 scroll、不開計時器。

export interface MobileStepFloatProps {
  // 主 stepper 的外層。
  targetRef: RefObject<HTMLElement | null>;
  steps: Step[];
  selected: StepKey;
  onSelect: (key: StepKey) => void;
  // 內容區塊：切站後捲到它的開頭。
  contentRef: RefObject<HTMLElement | null>;
}

export function MobileStepFloat({ targetRef, steps, selected, onSelect, contentRef }: MobileStepFloatProps): ReactNode {
  // stepper 在畫面外。環境沒有 IntersectionObserver 就一直是 false，不畫按鈕。
  const [away, setAway] = useState(false);
  const [open, setOpen] = useState(false);
  const fabRef = useRef<HTMLButtonElement | null>(null);
  const closeRef = useRef<HTMLButtonElement | null>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    const el = targetRef.current;
    if (el === null || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver((entries) => {
      const last = entries[entries.length - 1];
      if (last !== undefined) setAway(!last.isIntersecting);
    });
    io.observe(el);
    return () => io.disconnect();
  }, [targetRef]);

  useEffect(() => {
    if (open) {
      closeRef.current?.focus();
      const onKey = (e: KeyboardEvent): void => {
        if (e.key === "Escape") setOpen(false);
      };
      document.addEventListener("keydown", onKey);
      wasOpen.current = true;
      return () => document.removeEventListener("keydown", onKey);
    }
    // 關面板之後焦點還給按鈕；按鈕不在就不管。
    if (wasOpen.current) {
      wasOpen.current = false;
      fabRef.current?.focus();
    }
    return undefined;
  }, [open]);

  const scrollToContent = (): void => {
    const el = contentRef.current;
    if (el !== null && typeof el.scrollIntoView === "function") el.scrollIntoView({ block: "start" });
  };
  const choose = (key: StepKey): void => {
    if (key !== selected) onSelect(key);
    setOpen(false);
    scrollToContent();
  };
  // 已選著的站，stepper 本身不回報。廠主按了就是要看它：關面板、捲過去。
  const onSheetClick = (e: MouseEvent<HTMLDivElement>): void => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>("button[aria-current='true']");
    if (btn !== null && btn.getAttribute("aria-disabled") !== "true") choose(selected);
  };

  const cur = steps.find((s) => s.key === selected);
  return (
    <>
      {away && cur !== undefined ? (
        <UnstyledButton ref={fabRef} type="button" className="m-float" aria-haspopup="dialog" onClick={() => setOpen(true)}>
          <span className="m-float-dot" data-status={cur.status} aria-hidden="true">
            <Icon of={MARK[cur.status]} size={14} />
          </span>
          <span className="m-float-text">
            <span className="m-float-k">正在看 · 點這裡切換站</span>
            <span className="m-float-v">{stepLabel(cur.key)}</span>
          </span>
        </UnstyledButton>
      ) : null}
      {open ? (
        <>
          <div className="m-scrim" data-part="scrim" onClick={() => setOpen(false)} />
          <div className="m-sheet" role="dialog" aria-modal="true" aria-label="切換站">
            <div className="m-sheet-head">
              <span>切換站</span>
              <UnstyledButton ref={closeRef} type="button" className="m-sheet-close" onClick={() => setOpen(false)}>
                關閉
              </UnstyledButton>
            </div>
            <div onClick={onSheetClick}>
              <MobileStepper steps={steps} selected={selected} onSelect={choose} idPrefix="sheet-" />
            </div>
          </div>
        </>
      ) : null}
    </>
  );
}
