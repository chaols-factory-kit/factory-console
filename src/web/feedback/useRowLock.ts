import { createContext, createElement, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

// 同一個 group 底下，任何一個按鈕送出中，其他按鈕 disabled。
interface RowLockApi {
  busy: Record<string, number>;
  set: (group: string, delta: 1 | -1) => void;
}

const Ctx = createContext<RowLockApi | null>(null);

export function RowLockProvider({ children }: { children: ReactNode }): ReactNode {
  const [busy, setBusy] = useState<Record<string, number>>({});
  const set = useCallback((group: string, delta: 1 | -1): void => {
    setBusy((b) => ({ ...b, [group]: Math.max(0, (b[group] ?? 0) + delta) }));
  }, []);
  const value = useMemo(() => ({ busy, set }), [busy, set]);
  return createElement(Ctx.Provider, { value }, children);
}

export function useRowLock(group: string | undefined): {
  // 這一排有任何一個在送出中。
  locked: boolean;
  hold: () => void;
  release: () => void;
} {
  const api = useContext(Ctx);
  const hold = useCallback((): void => {
    if (api && group) api.set(group, 1);
  }, [api, group]);
  const release = useCallback((): void => {
    if (api && group) api.set(group, -1);
  }, [api, group]);
  return { locked: api !== null && group !== undefined && (api.busy[group] ?? 0) > 0, hold, release };
}
