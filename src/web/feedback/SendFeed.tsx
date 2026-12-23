import { createContext, useCallback, useContext, useEffect, useMemo, useReducer, useRef, type ReactNode } from "react";

// 送出紀錄：只活在這個分頁的記憶體裡，不存、不送出去。

export type SendStatus = "sent" | "ok" | "fail";

export interface SendEntry {
  id: number;
  task: number | null;
  actionKey: string;
  label: string;
  doneLabel?: string;
  status: SendStatus;
  reason?: string;
  at: number;
}

export interface SendMeta {
  task: number | null;
  actionKey: string;
  label: string;
  doneLabel?: string;
}

export const OK_MS = 5000;

type Act =
  | { type: "begin"; entry: SendEntry }
  | { type: "settle"; id: number; ok: boolean; reason?: string }
  | { type: "remove"; id: number }
  | { type: "clear" };

export function reduceFeed(state: SendEntry[], a: Act): SendEntry[] {
  switch (a.type) {
    case "begin":
      // 同一個 actionKey 再送出，舊的失敗列被取代。
      return [...state.filter((e) => !(e.actionKey === a.entry.actionKey && e.status === "fail")), a.entry];
    case "settle":
      return state.map((e) =>
        e.id !== a.id ? e : a.ok ? { ...e, status: "ok" as const } : { ...e, status: "fail" as const, reason: a.reason ?? "" },
      );
    case "remove":
      return state.filter((e) => e.id !== a.id);
    case "clear":
      return state.filter((e) => e.status === "sent");
  }
}

// 給卡用：sent 不進卡；fail 在最上面，其餘新的在上。
export function orderRows(state: SendEntry[]): SendEntry[] {
  const rows = state.filter((e) => e.status !== "sent");
  const byNew = (a: SendEntry, b: SendEntry): number => b.id - a.id;
  return [...rows.filter((e) => e.status === "fail").sort(byNew), ...rows.filter((e) => e.status === "ok").sort(byNew)];
}

export interface SendFeedApi {
  entries: SendEntry[];
  begin: (meta: SendMeta) => number;
  settle: (id: number, result: { ok: true } | { ok: false; error: string }) => void;
  dismiss: (id: number) => void;
  dismissAll: () => void;
  rows: () => SendEntry[];
}

const NOOP: SendFeedApi = {
  entries: [],
  begin: () => 0,
  settle: () => {},
  dismiss: () => {},
  dismissAll: () => {},
  rows: () => [],
};

const Ctx = createContext<SendFeedApi>(NOOP);

export function SendFeedProvider({ children }: { children: ReactNode }): ReactNode {
  const [entries, dispatch] = useReducer(reduceFeed, []);
  const nextId = useRef(1);
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>());
  useEffect(() => {
    const set = timers.current;
    return () => {
      for (const t of set) clearTimeout(t);
      set.clear();
    };
  }, []);
  const begin = useCallback((meta: SendMeta): number => {
    const id = nextId.current++;
    dispatch({ type: "begin", entry: { ...meta, id, status: "sent", at: performance.now() } });
    return id;
  }, []);
  const settle = useCallback((id: number, result: { ok: true } | { ok: false; error: string }): void => {
    if (result.ok) {
      dispatch({ type: "settle", id, ok: true });
      // 計時放在這裡，卡沒掛上也照樣移除。
      const t = setTimeout(() => {
        timers.current.delete(t);
        dispatch({ type: "remove", id });
      }, OK_MS);
      timers.current.add(t);
    } else dispatch({ type: "settle", id, ok: false, reason: result.error });
  }, []);
  const dismiss = useCallback((id: number): void => dispatch({ type: "remove", id }), []);
  const dismissAll = useCallback((): void => dispatch({ type: "clear" }), []);
  const api = useMemo<SendFeedApi>(
    () => ({ entries, begin, settle, dismiss, dismissAll, rows: () => orderRows(entries) }),
    [entries, begin, settle, dismiss, dismissAll],
  );
  return <Ctx.Provider value={api}>{children}</Ctx.Provider>;
}

export function useSendFeed(): SendFeedApi {
  return useContext(Ctx);
}
