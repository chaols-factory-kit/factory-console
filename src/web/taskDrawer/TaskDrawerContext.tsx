import { createContext, type ReactNode, useCallback, useContext, useMemo, useRef, useState } from "react";

// 任務連結抽屜的狀態。stack 是看過的編號，最後一個是現在這一筆。只在記憶體：
// 不寫網址、不寫 localStorage，重新整理就關掉。

export interface TaskDrawerValue {
  repo: string;
  stack: number[];
  current: number | null;
  canBack: boolean;
  // opener：點的那個連結。關掉時焦點回到它。
  open: (n: number, opener?: HTMLElement | null) => void;
  back: () => void;
  close: () => void;
}

const TaskDrawerContext = createContext<TaskDrawerValue | null>(null);

export function TaskDrawerProvider({ repo, children }: { repo: string; children: ReactNode }): ReactNode {
  const [stack, setStack] = useState<number[]>([]);
  const opener = useRef<HTMLElement | null>(null);
  const open = useCallback((n: number, from?: HTMLElement | null): void => {
    setStack((s) => {
      if (s.length === 0) {
        opener.current = from ?? null;
        return [n];
      }
      return s[s.length - 1] === n ? s : [...s, n];
    });
  }, []);
  const back = useCallback((): void => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s)), []);
  const close = useCallback((): void => {
    setStack([]);
    const el = opener.current;
    opener.current = null;
    if (el !== null && el.isConnected) el.focus();
  }, []);
  const value = useMemo(
    (): TaskDrawerValue => ({
      repo,
      stack,
      current: stack.length === 0 ? null : (stack[stack.length - 1] as number),
      canBack: stack.length > 1,
      open,
      back,
      close,
    }),
    [repo, stack, open, back, close],
  );
  return <TaskDrawerContext.Provider value={value}>{children}</TaskDrawerContext.Provider>;
}

// 沒有 Provider 時回 null，連結照舊。
export function useTaskDrawer(): TaskDrawerValue | null {
  return useContext(TaskDrawerContext);
}
