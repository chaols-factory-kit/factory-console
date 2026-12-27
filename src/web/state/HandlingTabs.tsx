import { UnstyledButton } from "@mantine/core";
import { useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { Handling } from "../../shared/handling.ts";
import type { Task } from "../../shared/model.ts";
import { SECTIONS } from "./AutoMark.tsx";

// 三段一條 tab 列，一次只畫選中那一段。選中是元件內 state，不進網址、不存檔。
// 三段合計 0 筆時由呼叫端寫「沒有」，不畫這個元件。
// 由左到右第一個有任務的那一段。全空回 owner。
export function firstFilled(groups: Record<Handling, Task[]>): Handling {
  return SECTIONS.find((s) => groups[s.handling].length > 0)?.handling ?? "owner";
}

// initial 只在掛上時用一次，之後筆數變了不跳。不給就停在親自決定。
export function HandlingTabs({
  groups,
  label,
  render,
  initial = "owner",
  muted,
}: {
  // 畫得出來，但不算進筆數（灰卡、合併佇列還沒定的）。
  muted?: (t: Task) => boolean;
  groups: Record<Handling, Task[]>;
  label: string;
  render: (t: Task, handling: Handling) => ReactNode;
  initial?: Handling;
}): ReactNode {
  const [selected, setSelected] = useState<Handling>(initial);
  const refs = useRef<Partial<Record<Handling, HTMLButtonElement | null>>>({});
  const pick = (i: number): void => {
    const h = SECTIONS[i]!.handling;
    setSelected(h);
    refs.current[h]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent, i: number): void => {
    const n = SECTIONS.length;
    if (e.key === "ArrowRight") pick((i + 1) % n);
    else if (e.key === "ArrowLeft") pick((i + n - 1) % n);
    else if (e.key === "Home") pick(0);
    else if (e.key === "End") pick(n - 1);
    else return;
    e.preventDefault();
  };
  const list = groups[selected];
  return (
    <div className="handling-tabs" data-handling-group={selected}>
      <div className="handling-tablist" role="tablist" aria-label={label}>
        {SECTIONS.map(({ handling, title }, i) => (
          <UnstyledButton
            key={handling}
            ref={(el) => {
              refs.current[handling] = el;
            }}
            type="button"
            role="tab"
            id={`handling-tab-${label}-${handling}`}
            aria-selected={handling === selected}
            aria-controls={`handling-panel-${label}`}
            tabIndex={handling === selected ? 0 : -1}
            className={`handling-tab handling-tab-${handling}`}
            onClick={() => setSelected(handling)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            {title} <span className="handling-tab-count num-tabular">{muted === undefined ? groups[handling].length : groups[handling].filter((t) => !muted(t)).length}</span>
          </UnstyledButton>
        ))}
      </div>
      <div
        role="tabpanel"
        id={`handling-panel-${label}`}
        aria-labelledby={`handling-tab-${label}-${selected}`}
        className="handling-tabpanel"
      >
        {list.length === 0 ? "沒有任務" : list.map((t) => render(t, selected))}
      </div>
    </div>
  );
}
