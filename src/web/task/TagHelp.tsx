import { UnstyledButton } from "@mantine/core";
import { useEffect, useId, useLayoutEffect, useRef, type ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import { Expanded } from "../icons/index.ts";
import { SEVERITY, SEVERITY_LEVELS } from "../../shared/severity.ts";
import { KindTag } from "./tags/KindTag.tsx";
import { SeverityTag } from "./tags/SeverityTag.tsx";
import { kindTag } from "./tags/tagTable.ts";
import { TAG_HELP, type TagHelpKey } from "./tagHelp.ts";
import css from "./tagHelp.module.css";

// 右欄標籤：點了在標籤下方開說明視窗。視窗是 position: absolute，掛在 .info-row 上，
// 左右貼齊列的兩邊，不佔版面。開哪一個由呼叫的人管（一次一個），這裡不讀資料、不發請求。

// 要跟 tagHelp.module.css 的 top / bottom 一致。
const GAP = 6;

function scrollParent(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const y = window.getComputedStyle(p).overflowY;
    if (y === "auto" || y === "scroll") return p;
  }
  return null;
}

// 值名稱畫成標籤：等級與類型用右欄那一列同一個元件，其他用同一個 .chip。
function NameTag({ helpKey, name }: { helpKey: TagHelpKey; name: string }): ReactNode {
  if (helpKey === "sev") {
    const level = SEVERITY_LEVELS.find((l) => SEVERITY[l].name === name);
    if (level) return <SeverityTag severity={{ level, labels: [], conflict: false }} bare />;
  }
  if (helpKey === "kind") {
    const tag = kindTag(name);
    if (tag) return <KindTag tag={tag} />;
  }
  return <span className="chip">{name}</span>;
}

// 下方放不下、而上方放得下就往上；兩邊都放不下選較大的一邊。room 是選定那一邊剩下的高度，
// 視窗比它高就在裡面捲動，不被切掉。
function place(pop: HTMLElement): { flip: boolean; room: number } {
  const row = pop.parentElement;
  if (!row) return { flip: false, room: Infinity };
  const need = pop.getBoundingClientRect().height + GAP;
  const rowRect = row.getBoundingClientRect();
  const scroller = scrollParent(row);
  const box = scroller?.getBoundingClientRect();
  const bottom = Math.min(window.innerHeight, box ? box.bottom : window.innerHeight);
  const top = Math.max(0, box ? box.top : 0);
  const below = bottom - rowRect.bottom;
  const above = rowRect.top - top;
  if (need <= below) return { flip: false, room: below - GAP };
  if (need <= above) return { flip: true, room: above - GAP };
  return above > below ? { flip: true, room: above - GAP } : { flip: false, room: below - GAP };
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
    const { flip, room } = place(pop);
    if (flip) pop.setAttribute("data-flip", "up");
    else pop.removeAttribute("data-flip");
    pop.style.maxHeight = Number.isFinite(room) && room > 0 ? `${Math.floor(room)}px` : "";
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
        // tag-help-* 只給測試與預覽腳本認元素，樣式全在 tagHelp.module.css。
        <div ref={popRef} id={id} className={`tag-help-pop ${css.pop}`} role="group" aria-label="說明">
          <p className={css.lead}>{help.lead.join("")}</p>
          <div className={css.opts}>
            {help.v.map((v) => (
              <div key={v.name} className={css.opt} data-now={current.includes(v.name) ? "true" : undefined}>
                <div className={`tag-help-name ${css.name}`}>
                  <NameTag helpKey={helpKey} name={v.name} />
                </div>
                <p className={`tag-help-means ${css.means}`}>
                  {v.means}
                  {v.side ? <small className={css.side}>{v.side}</small> : null}
                </p>
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </>
  );
}
