import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Box } from "../../shared/model.ts";
import { useBackCloses } from "../overlayHistory.ts";
import { useTaskDrawer } from "../taskDrawer/TaskDrawerContext.tsx";
import { useIsMobile } from "../useIsMobile.ts";
import { type DrawerMemo, readDrawer, writeDrawer } from "./drawerHistory.ts";

// 手機版回上一頁關抽屜。抽屜開著才掛，所以 useIsMobile 讀 window 不會碰到伺服端渲染。
// 子元件的 effect 比父元件自己的先跑：先 push 那一筆，下面寫 history.state 的記憶才落在新的那一筆上。
export function BackCloses({ onClose }: { onClose: () => void }): ReactNode {
  useBackCloses(true, onClose, useIsMobile());
  return null;
}

export interface StationDrawerState {
  shown: Box | null;
  toggle: (what: Box) => void;
  close: () => void;
  initialScroll: number;
  onScroll: (top: number) => void;
}

// 抽屜開在哪一框。再點同一框收起來。初始值從這一筆瀏覽紀錄讀（上一頁回來還開著）。
// 首頁與手機產線頁共用。跟任務抽屜一次只開一個。
export function useStationDrawer(): StationDrawerState {
  const mobile = useIsMobile();
  const restore = useRef<DrawerMemo | null>(null);
  const [shown, setShown] = useState<Box | null>(() => {
    restore.current = readDrawer();
    return restore.current?.name ?? null;
  });
  const taskDrawer = useTaskDrawer();
  const taskOpen = (taskDrawer?.current ?? null) !== null;
  const toggle = (what: Box): void => {
    if (taskOpen) taskDrawer?.close();
    setShown((cur) => (cur === what ? null : what));
  };
  const close = (): void => setShown(null);
  // 任務抽屜一打開，站抽屜收起。
  useEffect(() => {
    if (taskOpen) setShown(null);
  }, [taskOpen]);
  const scrollTop = useRef(0);
  const flush = useRef<() => void>(() => {});
  const scrollHook = useRef<((top: number) => void) | undefined>(undefined);

  // 開、換站、收起時寫 history.state。
  useEffect(() => {
    if (shown === null) {
      writeDrawer(null);
      return;
    }
    const keep = restore.current?.name === shown ? restore.current.scroll : 0;
    restore.current = null;
    scrollTop.current = keep;
    writeDrawer({ name: shown, scroll: keep });
  }, [shown]);

  // 抽屜開著才掛：Esc、點外面（只在電腦版，手機抽屜蓋滿）。
  // 捲動寫入停下來約 100 毫秒後一次，點進抽屜裡的連結之前補寫。
  useEffect(() => {
    if (shown === null) return;
    let timer: ReturnType<typeof setTimeout> | null = null;
    const write = (): void => {
      if (timer !== null) clearTimeout(timer);
      timer = null;
      writeDrawer({ name: shown, scroll: scrollTop.current });
    };
    flush.current = () => {
      if (timer !== null) write();
    };
    const queueWrite = (): void => {
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(write, 100);
    };
    scrollHook.current = (top: number) => {
      scrollTop.current = top;
      queueWrite();
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key !== "Escape") return;
      setShown(null);
      document.querySelector<HTMLElement>(`[data-box="${shown}"] .box-head`)?.focus();
    };
    const onClick = (e: MouseEvent): void => {
      const target = e.target instanceof Element ? e.target : null;
      if (target === null) return;
      if (target.closest(".station-drawer") !== null) {
        flush.current();
        return;
      }
      if (mobile || target.closest(".box-head, .more") !== null) return;
      setShown(null);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
      if (timer !== null) clearTimeout(timer);
      scrollHook.current = undefined;
    };
  }, [shown, mobile]);

  return {
    shown,
    toggle,
    close,
    initialScroll: shown !== null && restore.current?.name === shown ? restore.current.scroll : 0,
    onScroll: (top) => scrollHook.current?.(top),
  };
}
