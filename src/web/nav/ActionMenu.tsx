import { UnstyledButton } from "@mantine/core";
import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import type { DispatchState } from "../dispatch/DispatchButton.tsx";
import { Action, ActionDispatch, ActionNewTask, ActionOuterPage, ActionOuterStart, type IconComponent } from "../icons/index.ts";
import { Icon } from "../icons/Icon.tsx";
import { useOuterStart } from "../outer/useOuterStart.ts";
import { SHOWCASE } from "../showcase/flag.ts";
import { DispatchDialog } from "./DispatchDialog.tsx";
import { NewTaskDialog } from "./NewTaskDialog.tsx";

type Dialog = "dispatch" | "new-task";

interface Item {
  label: string;
  icon: IconComponent;
  // 名稱下面的小字。
  note?: string;
  // 不能按的照樣走得到，小字才讀得到。
  disabled?: boolean;
  select: () => void;
}

// 頂端的動作按鈕：一顆有 icon 與字的膠囊。選單的「跑派工」「新任務」各開一個置中視窗，
// 「啟動外迴圈」直接送出，「工廠外迴圈」只打開那一頁。
// 哪個視窗開著由這裡管。按鈕的字永遠是「動作」，派工進行中也一樣。
export function ActionMenu({ dispatch }: { dispatch: DispatchState }): ReactNode {
  const [opened, setOpened] = useState(false);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const hadDialog = useRef(false);
  const outer = useOuterStart(opened, "#/outer-loop");

  const menuItems = (): HTMLElement[] => [...(list.current?.querySelectorAll<HTMLElement>('[role="menuitem"]') ?? [])];

  // 選單開了，焦點落在第一項。
  useEffect(() => {
    if (opened) menuItems()[0]?.focus();
  }, [opened]);

  // 點外面收起（焦點不強拉回：廠主已經點去別的地方）。
  useEffect(() => {
    if (!opened) return;
    const onDown = (e: MouseEvent | TouchEvent): void => {
      if (root.current !== null && !root.current.contains(e.target as Node)) setOpened(false);
    };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("touchstart", onDown);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("touchstart", onDown);
    };
  }, [opened]);

  // 視窗關掉的那一刻，焦點明確還給動作按鈕（選單項目已卸載，Modal 的 returnFocus 會落空）。
  useEffect(() => {
    if (dialog !== null) hadDialog.current = true;
    else if (hadDialog.current) {
      hadDialog.current = false;
      button.current?.focus();
    }
  }, [dialog]);

  const choose = (d: Dialog): void => {
    setOpened(false);
    // 進行中只打開視窗，不再送第二次。
    if (d === "dispatch" && !(dispatch.run?.running ?? false)) dispatch.onRun();
    setDialog(d);
  };

  // 沒有視窗的兩項：收起選單，焦點回按鈕。
  const dismiss = (): void => {
    setOpened(false);
    button.current?.focus();
  };

  const items: Item[] = [
    { label: "跑派工", icon: ActionDispatch, select: () => choose("dispatch") },
    { label: "新任務", icon: ActionNewTask, select: () => choose("new-task") },
    {
      label: "啟動外迴圈",
      icon: ActionOuterStart,
      note: outer.note,
      disabled: outer.disabled,
      select: () => {
        if (outer.disabled) return;
        dismiss();
        outer.start();
      },
    },
    {
      label: "工廠外迴圈",
      icon: ActionOuterPage,
      select: () => {
        dismiss();
        window.location.hash = "#/outer-loop";
      },
    },
  ];

  const onButtonKey = (e: KeyboardEvent<HTMLButtonElement>): void => {
    // Enter／Space 自己處理並擋掉預設，瀏覽器就不會再補一次 click。
    if (e.key === "ArrowDown" || e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      setOpened(true);
    }
  };

  const onListKey = (e: KeyboardEvent<HTMLDivElement>): void => {
    const els = menuItems();
    const at = els.indexOf(document.activeElement as HTMLElement);
    const go = (i: number): void => {
      e.preventDefault();
      els[(i + els.length) % els.length]?.focus();
    };
    if (e.key === "ArrowDown") go(at + 1);
    else if (e.key === "ArrowUp") go(at - 1);
    else if (e.key === "Home") go(0);
    else if (e.key === "End") go(els.length - 1);
    else if ((e.key === "Enter" || e.key === " ") && at >= 0) {
      e.preventDefault();
      items[at]!.select();
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpened(false);
      button.current?.focus();
    } else if (e.key === "Tab") setOpened(false);
  };

  const close = (): void => setDialog(null);

  if (SHOWCASE) return null;
  return (
    <div className="action-menu" ref={root}>
      <UnstyledButton
        ref={button}
        type="button"
        className="action-button"
        aria-haspopup="menu"
        aria-expanded={opened}
        onClick={() => setOpened((o) => !o)}
        onKeyDown={onButtonKey}
      >
        <Icon of={Action} size={16} />
        <span>動作</span>
      </UnstyledButton>
      {opened ? (
        <div className="action-menu-list" role="menu" aria-label="動作" ref={list} onKeyDown={onListKey}>
          {items.map((it) => (
            <UnstyledButton
              key={it.label}
              type="button"
              className="action-menu-item"
              role="menuitem"
              tabIndex={-1}
              aria-disabled={it.disabled ? true : undefined}
              onClick={it.select}
            >
              <Icon of={it.icon} size={16} />
              <span className="action-menu-text">
                <span data-name>{it.label}</span>
                {it.note === undefined ? null : <small>{it.note}</small>}
              </span>
            </UnstyledButton>
          ))}
        </div>
      ) : null}
      <DispatchDialog opened={dialog === "dispatch"} onClose={close} dispatch={dispatch} />
      <NewTaskDialog opened={dialog === "new-task"} onClose={close} />
    </div>
  );
}
