import { UnstyledButton } from "@mantine/core";
import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { STATION_META, type StationKey, type StationState } from "../../shared/task-stations.ts";
import { Icon } from "../icons/Icon.tsx";
import { Blocked, Collapsed, Done, type IconComponent, LoadWait, StateRunning, StateWaiting } from "../icons/index.ts";

// 能點的站：走過、現在、等你決定。還沒走到與不用走的不能點。
// 例外：規格站跳過了也能點，裡面唯讀地寫規格或「這筆任務沒有規格」（task-spec-always）。
export function clickable(s: StationState): boolean {
  return s.status === "walked" || s.status === "current" || s.status === "waiting" || (s.key === "spec" && s.status === "skipped");
}

const MARK: Record<StationState["status"], IconComponent> = {
  walked: Done,
  current: StateRunning,
  waiting: StateWaiting,
  skipped: Blocked,
  ahead: LoadWait,
};

const MARK_NAME: Record<StationState["status"], string> = {
  walked: "走過",
  current: "現在",
  waiting: "等你決定",
  skipped: "不用走",
  ahead: "還沒走到",
};

// 任務頁的分頁列：一站一格。選中靠 aria-selected，畫面上另有前綴符號與底線，不只靠顏色。
// 左右鍵只在能點的站之間移動。不能點的 aria-disabled，原因寫在格子裡。
export function LineTabs({
  stations,
  selected,
  onSelect,
  panelId,
}: {
  stations: StationState[];
  selected: StationKey;
  onSelect: (key: StationKey) => void;
  panelId: string;
}): ReactNode {
  const refs = useRef<Partial<Record<StationKey, HTMLButtonElement | null>>>({});
  const enabled = stations.filter(clickable);
  const pick = (key: StationKey): void => {
    onSelect(key);
    refs.current[key]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent, key: StationKey): void => {
    const i = enabled.findIndex((s) => s.key === key);
    const n = enabled.length;
    if (i < 0 || n === 0) return;
    if (e.key === "ArrowRight") pick(enabled[(i + 1) % n]!.key);
    else if (e.key === "ArrowLeft") pick(enabled[(i + n - 1) % n]!.key);
    else if (e.key === "Home") pick(enabled[0]!.key);
    else if (e.key === "End") pick(enabled[n - 1]!.key);
    else return;
    e.preventDefault();
  };
  return (
    <div className="handling-tablist line-tablist" role="tablist" aria-label="任務的站">
      {stations.map((s) => {
        const on = clickable(s);
        const isSel = s.key === selected;
        const label = STATION_META[s.key].label;
        return (
          <UnstyledButton
            key={s.key}
            ref={(el) => {
              refs.current[s.key] = el;
            }}
            type="button"
            role="tab"
            id={`line-tab-${s.key}`}
            aria-selected={isSel}
            aria-controls={panelId}
            aria-disabled={on ? undefined : true}
            tabIndex={isSel ? 0 : -1}
            title={on ? undefined : (s.reason ?? MARK_NAME[s.status])}
            className={`handling-tab line-tab line-tab-${s.status}${isSel ? " line-tab-selected" : ""}`}
            data-station={s.key}
            data-status={s.status}
            onClick={on ? () => onSelect(s.key) : undefined}
            onKeyDown={(e) => onKeyDown(e, s.key)}
          >
            <span className="line-tab-mark" aria-hidden="true">
              <Icon of={isSel ? Collapsed : MARK[s.status]} size={14} />
            </span>
            <span className="line-tab-label">{label}</span>
            {s.count > 1 ? <span className="line-tab-count">{`×${s.count}`}</span> : null}
            {s.redo ? <span className="line-tab-redo">要重走</span> : null}
            {s.status === "waiting" ? <span className="line-tab-state">等你決定</span> : null}
            {on ? null : <span className="line-tab-why">{s.reason ?? MARK_NAME[s.status]}</span>}
          </UnstyledButton>
        );
      })}
    </div>
  );
}
