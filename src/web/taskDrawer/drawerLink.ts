import type { MouseEvent } from "react";
import { useTaskDrawer, type LogView } from "./TaskDrawerContext.tsx";

// 清單上的連結照舊是真的 <a href>：按住 Ctrl、Cmd 或用中鍵點，瀏覽器自己開新分頁。
// 只有一般的左鍵點才攔下來開抽屜。

export function isPlainClick(e: { button: number; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; altKey: boolean; defaultPrevented: boolean }): boolean {
  return e.button === 0 && !e.ctrlKey && !e.metaKey && !e.shiftKey && !e.altKey && !e.defaultPrevented;
}

type OnClick = (e: MouseEvent<HTMLElement>) => void;

export function useDrawerLinks(): { task: (n: number) => OnClick; log: (n: number, view: LogView) => OnClick } {
  const drawer = useTaskDrawer();
  // 沒有抽屜就什麼都不做，連結照舊換頁。
  const onPlain = (go: (opener: HTMLElement) => void): OnClick => (e) => {
    if (drawer === null || !isPlainClick(e)) return;
    e.preventDefault();
    go(e.currentTarget);
  };
  return {
    task: (n) => onPlain((from) => drawer?.open(n, from)),
    log: (n, view) => onPlain((from) => drawer?.openLog(n, view, from)),
  };
}
