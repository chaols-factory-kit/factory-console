import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { positionSegment, type RunAt } from "../../shared/run-position.ts";
import { positionLinkOfHref } from "./taskLink.ts";

// 任務連結抽屜的狀態。stack 是看過的編號，最後一個是現在這一筆；每一格另記停在哪個位置。
// 只在記憶體：不寫網址、不寫 localStorage，重新整理就關掉。

export interface TaskDrawerValue {
  repo: string;
  stack: number[];
  current: number | null;
  // 現在這一格停在哪。沒有位置（一般的任務抽屜）是 null。
  currentAt: RunAt | null;
  canBack: boolean;
  // opener：點的那個連結。關掉時焦點回到它。
  open: (n: number, opener?: HTMLElement | null, at?: RunAt) => void;
  back: () => void;
  close: () => void;
}

interface Entry {
  n: number;
  at: RunAt | null;
}

const samePlace = (a: RunAt | null, b: RunAt): boolean => a !== null && a.key === b.key && positionSegment(a.pos) === positionSegment(b.pos);

// 同一筆：帶了另一個位置就換掉最上面那一格的位置，沒帶位置不變。別筆：疊一格。
function push(entries: Entry[], n: number, at: RunAt | undefined): Entry[] {
  const top = entries[entries.length - 1];
  if (top === undefined || top.n !== n) return [...entries, { n, at: at ?? null }];
  if (at === undefined || samePlace(top.at, at)) return entries;
  return [...entries.slice(0, -1), { n, at }];
}

const TaskDrawerContext = createContext<TaskDrawerValue | null>(null);

export function TaskDrawerProvider({ repo, children }: { repo: string; children: ReactNode }): ReactNode {
  const [entries, setEntries] = useState<Entry[]>([]);
  const opener = useRef<HTMLElement | null>(null);
  const open = useCallback((n: number, from?: HTMLElement | null, at?: RunAt): void => {
    setEntries((s) => {
      if (s.length === 0) opener.current = from ?? null;
      return push(s, n, at);
    });
  }, []);
  const back = useCallback((): void => setEntries((s) => (s.length > 1 ? s.slice(0, -1) : s)), []);
  const close = useCallback((): void => {
    setEntries([]);
    const el = opener.current;
    opener.current = null;
    if (el !== null && el.isConnected) el.focus();
  }, []);
  // 一般的 <a href> 帶位置的連結：開抽屜，底下那一頁不換。掛在文件層級，React 的處理先跑完，
  // 已經處理過的（任務內文、抽屜裡的導覽）放行。修飾鍵、非左鍵、開新分頁、不帶位置的照舊。
  useEffect(() => {
    const onClick = (e: MouseEvent): void => {
      if (e.defaultPrevented || e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      const a = e.target instanceof Element ? e.target.closest<HTMLElement>("a[href]") : null;
      if (a === null || a.getAttribute("target") === "_blank") return;
      const link = positionLinkOfHref(a.getAttribute("href") ?? "");
      if (link === null) return;
      e.preventDefault();
      open(link.number, a, link.at);
    };
    document.addEventListener("click", onClick);
    return () => document.removeEventListener("click", onClick);
  }, [open]);
  const value = useMemo((): TaskDrawerValue => {
    const top = entries[entries.length - 1];
    return {
      repo,
      stack: entries.map((e) => e.n),
      current: top?.n ?? null,
      currentAt: top?.at ?? null,
      canBack: entries.length > 1,
      open,
      back,
      close,
    };
  }, [repo, entries, open, back, close]);
  return <TaskDrawerContext.Provider value={value}>{children}</TaskDrawerContext.Provider>;
}

// 沒有 Provider 時回 null，連結照舊。
export function useTaskDrawer(): TaskDrawerValue | null {
  return useContext(TaskDrawerContext);
}
