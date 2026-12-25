import { UnstyledButton } from "@mantine/core";
import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import { Expanded } from "../icons/index.ts";
import { TAG_HELP, type TagHelpKey } from "./tagHelp.ts";

// 右欄標籤：點了在標籤下方開說明視窗。視窗是 position: absolute，掛在 .info-row 上，
// 左右貼齊列的兩邊，不佔版面。開哪一個由呼叫的人管（一次一個），這裡不讀資料、不發請求。

const GAP = 4;

function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const y = window.getComputedStyle(p).overflowY;
    if (y === "auto" || y === "scroll") return p;
  }
  return null;
}

// 下方放不下、而上方放得下就往上；兩邊都放不下選較大的一邊。
function shouldFlip(pop: HTMLElement): boolean {
  const row = pop.parentElement;
  if (!row) return false;
  const need = pop.getBoundingClientRect().height + GAP;
  const rowRect = row.getBoundingClientRect();
  const scroller = scrollParent(row);
  const box = scroller?.getBoundingClientRect();
  const bottom = Math.min(window.innerHeight, box ? box.bottom : window.innerHeight);
  const top = Math.max(0, box ? box.top : 0);
  const below = bottom - rowRect.bottom;
  const above = rowRect.top - top;
  if (need <= below) return false;
  if (need <= above) return true;
  return above > below;
}

export function TagHelp({
  helpKey,
  open,
  onToggle,
  onClose,
  current,
  children,
}: {
  helpKey: TagHelpKey;
  open: boolean;
  onToggle: (key: TagHelpKey) => void;
  onClose: () => void;
  // 現在的值的文字。空的或對不上，一項都不標。
  current: readonly string[];
  children: ReactNode;
}): ReactNode {
  const id = useId();
  const buttonRef = useRef<HTMLButtonElement>(null);
  const popRef = useRef<HTMLDivElement>(null);
  const help = TAG_HELP[helpKey];

  // 開了量一次，不輪詢、不跟著視窗大小重算。
  useLayoutEffect(() => {
    const pop = popRef.current;
    if (!open || !pop) return;
    if (shouldFlip(pop)) pop.setAttribute("data-flip", "up");
    else pop.removeAttribute("data-flip");
  }, [open]);

  // 只在開著時掛監聽，關了與卸載都拆掉。
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== "Escape") return;
      onClose();
      buttonRef.current?.focus();
    };
    const onOutside = (e: Event): void => {
      const t = e.target as Node | null;
      if (t && (buttonRef.current?.contains(t) || popRef.current?.contains(t))) return;
      onClose();
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onOutside);
    document.addEventListener("touchstart", onOutside);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onOutside);
      document.removeEventListener("touchstart", onOutside);
    };
  }, [open, onClose]);

  return (
    <>
      <UnstyledButton
        ref={buttonRef}
        type="button"
        className="tag-trigger"
        aria-expanded={open}
        aria-haspopup="true"
        aria-controls={open ? id : undefined}
        data-help={helpKey}
        onClick={() => onToggle(helpKey)}
      >
        {children}
        <Icon of={Expanded} size={14} />
      </UnstyledButton>
      {open ? (
        <div ref={popRef} id={id} className="tag-help-pop" role="group" aria-label="說明">
          {help.lead.map((s) => (
            <p key={s} className="tag-help-lead">
              {s}
            </p>
          ))}
          {help.v.map((v) => (
            <div key={v.name} className="tag-help-v" data-now={current.includes(v.name) ? "true" : undefined}>
              <div className="tag-help-name">
                {v.name}
                {v.side ? <span className="tag-help-side">{v.side}</span> : null}
              </div>
              <p className="tag-help-means">{v.means}</p>
            </div>
          ))}
        </div>
      ) : null}
    </>
  );
}
