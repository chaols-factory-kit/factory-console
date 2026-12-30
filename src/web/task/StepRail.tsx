import { UnstyledButton } from "@mantine/core";
import { useRef, type KeyboardEvent, type ReactNode } from "react";
import { STATION_META } from "../../shared/task-stations.ts";
import { Icon } from "../icons/Icon.tsx";
import { BoxIcon, Blocked, Done, GoBack, Failed, type IconComponent, LoadWait, StateQueued, StateRunning, StateWaiting } from "../icons/index.ts";
import { stationOfStep } from "./stepHref.ts";
import type { Step, StepKey, StepStatus } from "./steps.ts";

export const MARK:Record<StepStatus, IconComponent> = {
  walked: Done,
  running: StateRunning,
  queued: StateQueued,
  waiting: StateWaiting,
  failed: Failed,
  skipped: Blocked,
  ahead: LoadWait,
};

export const STATUS_NAME: Record<StepStatus, string> = {
  walked: "完成",
  running: "正在跑",
  queued: "待派工",
  waiting: "待決定",
  failed: "工人失敗",
  skipped: "跳過",
  ahead: "還沒走到",
};

const DOC_LABEL: Record<string, string> = {
  "spec-requirements": "需求",
  "spec-ui": "畫面",
  "spec-design": "設計",
  "spec-tasks": "任務",
};

export function stepLabel(key: StepKey): string {
  if (key === "body") return "內文";
  if (key === "subtasks") return "子任務";
  const doc = DOC_LABEL[key];
  if (doc !== undefined) return doc;
  return STATION_META[key as keyof typeof STATION_META].label;
}

// 左欄：垂直步驟。選中靠 aria-selected、粗體與左側線，不只靠顏色。
// 上下鍵只在能選的步驟之間移動。不能選的 aria-disabled，原因寫在格子裡。
// selected 是 null（看歷史）：沒有一格選中，第一個能選的仍可用鍵盤聚焦。
export function StepRail({
  steps,
  selected,
  onSelect,
  panelId,
}: {
  steps: Step[];
  selected: StepKey | null;
  onSelect: (key: StepKey) => void;
  panelId: string;
}): ReactNode {
  const refs = useRef<Partial<Record<StepKey, HTMLButtonElement | null>>>({});
  const enabled = steps.filter((s) => s.selectable);
  // 整排只有一格進得了 Tab 順序。
  const tabbable = selected ?? enabled[0]?.key;
  const pick = (key: StepKey): void => {
    onSelect(key);
    refs.current[key]?.focus();
  };
  const onKeyDown = (e: KeyboardEvent, key: StepKey): void => {
    const i = enabled.findIndex((s) => s.key === key);
    const n = enabled.length;
    if (i < 0 || n === 0) return;
    if (e.key === "ArrowDown") pick(enabled[(i + 1) % n]!.key);
    else if (e.key === "ArrowUp") pick(enabled[(i + n - 1) % n]!.key);
    else if (e.key === "Home") pick(enabled[0]!.key);
    else if (e.key === "End") pick(enabled[n - 1]!.key);
    else return;
    e.preventDefault();
  };
  return (
    <div className="step-rail line-tablist" role="tablist" aria-orientation="vertical" aria-label="任務的站">
      {steps.map((s, idx) => {
        const isLast = idx === steps.length - 1;
        const isSel = s.key === selected;
        const station = stationOfStep(s.key);
        const isDoc = s.key.startsWith("spec-");
        const prev = idx > 0 ? steps[idx - 1] : undefined;
        const redo = s.redo && s.status === "walked" && !isDoc;
        const boxIcon = station !== null && !isDoc ? BoxIcon[STATION_META[station].station as keyof typeof BoxIcon] : undefined;
        const why = s.note !== "" ? s.note : STATUS_NAME[s.status];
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
            aria-disabled={s.selectable ? undefined : true}
            tabIndex={s.key === tabbable ? 0 : -1}
            title={s.selectable ? undefined : why}
            aria-label={s.status === "ahead" && !isDoc ? `${stepLabel(s.key)}，${why}` : undefined}
            className={`line-tab step-tab line-tab-${s.status}${isSel ? " line-tab-selected" : ""}${isDoc ? " step-tab-doc" : ""}`}
            data-step={s.key}
            data-station={station !== null && !isDoc ? station : undefined}
            data-status={s.status}
            data-last={isLast ? "true" : undefined}
            data-first={idx === 0 ? "true" : undefined}
            data-redo={redo ? "true" : undefined}
            data-link={prev !== undefined && prev.status === "walked" && !prev.redo ? "done" : undefined}
            data-out={s.status === "walked" && !s.redo ? "done" : undefined}
            onClick={s.selectable ? () => onSelect(s.key) : undefined}
            onKeyDown={(e) => onKeyDown(e, s.key)}
          >
            <span className="step-dot" aria-hidden="true">
              <span className="line-tab-mark">
                <Icon of={redo ? GoBack : MARK[s.status]} size={isDoc ? 10 : 14} />
              </span>
            </span>
            <span className="step-text">
              <span className="line-tab-label">
                {boxIcon !== undefined ? <Icon of={boxIcon} size={14} /> : null}
                <span>{stepLabel(s.key)}</span>
              </span>
              {s.key === "body" ? null : s.status === "ahead" && !isDoc ? null : <span className="line-tab-why">{why}</span>}
            </span>
          </UnstyledButton>
        );
      })}
    </div>
  );
}
