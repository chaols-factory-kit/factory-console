import { UnstyledButton } from "@mantine/core";
import { useRef, type KeyboardEvent, type ReactNode } from "react";
import type { TabId } from "./defaultTab.ts";

export const TABS: { id: TabId; title: string }[] = [
  { id: "decide", title: "決定" },
  { id: "trace", title: "經過" },
  { id: "task", title: "任務" },
];

// 任務頁的分頁列。樣式與鍵盤沿用 HandlingTabs（#974）。
// 一次只畫選中那一個分頁的內容（children），沒開的不掛載。選中是呼叫端的 state，不進網址。
export function TaskTabs({
  selected,
  onSelect,
  children,
}: {
  selected: TabId;
  onSelect: (id: TabId) => void;
  children: ReactNode;
}): ReactNode {
  const refs = useRef<Partial<Record<TabId, HTMLButtonElement | null>>>({});
  const pick = (i: number): void => {
    const id = TABS[i]!.id;
    onSelect(id);
    refs.current[id]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent, i: number): void => {
    const n = TABS.length;
    if (e.key === "ArrowRight") pick((i + 1) % n);
    else if (e.key === "ArrowLeft") pick((i + n - 1) % n);
    else if (e.key === "Home") pick(0);
    else if (e.key === "End") pick(n - 1);
    else return;
    e.preventDefault();
  };
  return (
    <div className="handling-tabs task-tabs" data-task-tab={selected}>
      <div className="handling-tablist" role="tablist" aria-label="任務頁分頁">
        {TABS.map(({ id, title }, i) => (
          <UnstyledButton
            key={id}
            ref={(el) => {
              refs.current[id] = el;
            }}
            type="button"
            role="tab"
            id={`task-tab-${id}`}
            aria-selected={id === selected}
            aria-controls="task-tabpanel"
            tabIndex={id === selected ? 0 : -1}
            className={`handling-tab task-tab task-tab-${id}`}
            onClick={() => onSelect(id)}
            onKeyDown={(e) => onKeyDown(e, i)}
          >
            {title}
          </UnstyledButton>
        ))}
      </div>
      <div role="tabpanel" id="task-tabpanel" aria-labelledby={`task-tab-${selected}`} className="handling-tabpanel">
        {children}
      </div>
    </div>
  );
}
