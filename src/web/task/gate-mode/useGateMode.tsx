// 任務頁的「決定模式」：那一列的值與點開的視窗。電腦右欄與手機頂端共用。
import { UnstyledButton } from "@mantine/core";
import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import { Icon } from "../../icons/Icon.tsx";
import { Expanded } from "../../icons/index.ts";
import type { RelationsState, RelationView } from "../../relations/useRelations.ts";
import { useGateSettingsContext, useGateSettingsFailed } from "../../settings/GateSettingsContext.tsx";
import { SHOWCASE } from "../../showcase/flag.ts";
import { parentGateOf } from "../parentGate.ts";
import css from "./gateMode.module.css";
import { GateModePanel } from "./GateModePanel.tsx";
import { gateModeSummary } from "./summary.ts";
import { useGateState } from "./useGateState.ts";

// popover：浮在那一列下面（電腦）。inline：在頂端那幾列下面用滿寬度展開（手機）。
export type GateModeLayout = "popover" | "inline";

// 說明視窗是另一層：在它裡面點、按 Esc，不算點到決定模式的外面。改鬆提醒也是。
const HELP_LAYER = ".mantine-Modal-root";
const CONFIRM_LAYER = ".loosen-backdrop";

export function useGateMode({
  task,
  tasks,
  relation,
  relations,
  layout,
}: {
  task: Task;
  tasks: Task[];
  relation: RelationView | undefined;
  relations: RelationsState | undefined;
  layout: GateModeLayout;
}): { value: ReactNode; panel: ReactNode } {
  const settings = useGateSettingsContext();
  const failed = useGateSettingsFailed();
  // 換任務就關掉：記的是開著的那一筆。
  const [openFor, setOpenFor] = useState<number | null>(null);
  const open = openFor === task.number;
  const id = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  // 改鬆提醒開著時，這裡放關掉它的函式。
  const escLayer = useRef<(() => void) | null>(null);
  // 送出之後重讀關卡狀態：加一就重讀。
  const [reread, setReread] = useState(0);
  const reload = useCallback(() => setReread((n) => n + 1), []);

  const labels = task.gate_labels ?? [];
  const parentGate = parentGateOf(task.number, relations, relation, tasks);
  const summary = gateModeSummary(labels, settings, failed, parentGate);

  const unreadable = failed || (settings !== null && settings.status !== "ok");
  // 畫面上看得到、會改變答案的事實。即時資料每 10 秒換一份物件，內容沒變就不重讀。
  const key =
    open && !SHOWCASE && !unreadable
      ? JSON.stringify([
          task.state,
          task.status_labels,
          labels,
          (task.pulls ?? []).map((p) => [p.number, p.state, p.head_sha]),
          task.place?.box,
          task.place?.state,
          parentGate.state === "known" ? (parentGate.parent?.gate_labels ?? null) : null,
          reread,
        ])
      : null;
  const load = useGateState(task.number, key);

  useEffect(() => {
    if (!open) return;
    const inside = (t: EventTarget | null): boolean =>
      t instanceof Element &&
      (triggerRef.current?.contains(t) === true ||
        panelRef.current?.contains(t) === true ||
        t.closest(`${HELP_LAYER}, ${CONFIRM_LAYER}`) !== null);
    // 只聽 mousedown：手機上捲動頁面不算點外面。
    const onDown = (e: MouseEvent): void => {
      if (!inside(e.target)) setOpenFor(null);
    };
    // capture 加 stopPropagation：外面的任務抽屜也收 Esc，這一下只關視窗。
    // 掛在 window：比後來才開的說明視窗先收到，看得到它還開著。掛在 document 的話，真的按鍵時說明先關掉、
    // React 在兩個監聽之間就把它拆了，這裡以為沒有說明，一下關掉兩層。
    const onKey = (e: KeyboardEvent): void => {
      // 沒打開的 Modal 會留一個空外框，要看裡面有沒有 dialog。
      if (e.key !== "Escape" || document.querySelector(`${HELP_LAYER} [role="dialog"]`) !== null) return;
      e.stopPropagation();
      if (escLayer.current !== null) {
        escLayer.current();
        return;
      }
      setOpenFor(null);
      triggerRef.current?.focus();
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey, true);
    };
  }, [open]);

  const name = summary.state === "ok" ? summary.name : summary.state === "loading" ? "讀取中" : "讀不到";
  const value = (
    <>
      <UnstyledButton
        ref={triggerRef}
        type="button"
        className={`tag-trigger ${css.trigger}`}
        data-layout={layout}
        data-part="gate-mode"
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-controls={open ? id : undefined}
        onClick={() => setOpenFor(open ? null : task.number)}
      >
        <span className="chip">{name}</span>
        <Icon of={Expanded} size={14} />
      </UnstyledButton>
      {summary.state === "ok" ? (
        <span className={css.sourceText} data-gate-source>
          {summary.source}
        </span>
      ) : null}
    </>
  );

  const panel = open ? (
    <div
      ref={panelRef}
      id={id}
      role="dialog"
      aria-label="決定模式"
      className={layout === "popover" ? css.popover : css.inline}
      data-part="gate-mode-panel"
      data-layout={layout}
    >
      <GateModePanel
        settings={settings}
        failed={failed}
        showcase={SHOWCASE}
        labels={labels}
        parentGate={parentGate}
        load={load}
        mobile={layout === "inline"}
        escLayer={escLayer}
        onReload={reload}
      />
    </div>
  ) : null;

  return { value, panel };
}
