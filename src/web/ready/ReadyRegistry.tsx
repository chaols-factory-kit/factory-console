import { createContext, useContext, useEffect, useMemo, useReducer, useState, type ReactNode } from "react";

// 標記登記處：頁面登記自己還欠哪幾項，全部完成就放 data-ready。
// 不讀資料、不發請求、不開計時器。狀態只在記憶體。

interface State {
  routeKey: string;
  items: Record<string, boolean>;
}

type Action =
  | { type: "set"; routeKey: string; key: string; done: boolean }
  | { type: "remove"; routeKey: string; key: string };

function reduce(state: State, action: Action): State {
  if (action.type === "set") {
    // routeKey 變了：整份重設。
    const base = action.routeKey === state.routeKey ? state : { routeKey: action.routeKey, items: {} };
    if (base.items[action.key] === action.done) return base;
    return { routeKey: base.routeKey, items: { ...base.items, [action.key]: action.done } };
  }
  // 舊頁卸載時的取消可能晚於換頁：不是這一份的，不理。
  if (action.routeKey !== state.routeKey || !(action.key in state.items)) return state;
  const { [action.key]: _gone, ...rest } = state.items;
  return { routeKey: state.routeKey, items: rest };
}

function allDone(state: State, routeKey: string): boolean {
  if (state.routeKey !== routeKey) return false;
  const values = Object.values(state.items);
  return values.length >= 1 && values.every(Boolean);
}

interface Ctx {
  routeKey: string;
  ready: boolean;
  dispatch: (a: Action) => void;
}

const ReadyContext = createContext<Ctx | null>(null);

export function ReadyRegistry({ routeKey, children }: { routeKey: string; children: ReactNode }): ReactNode {
  const [state, dispatch] = useReducer(reduce, { routeKey, items: {} });
  // 閂鎖記的是哪一頁閂住了。換頁（routeKey 變）它就不再相符，等於清掉。
  // 閂在一批登記處理完之後才判，同一輪裡先登記的項目不會搶先閂住。
  const [latchedKey, setLatchedKey] = useState<string | null>(null);
  // 離開這一頁就清掉，回到同一個 key 也從頭算。
  useEffect(() => () => setLatchedKey(null), [routeKey]);
  const done = allDone(state, routeKey);
  useEffect(() => {
    if (done) setLatchedKey(routeKey);
  }, [done, routeKey]);
  const ready = done || latchedKey === routeKey;
  const value = useMemo(() => ({ routeKey, ready, dispatch }), [routeKey, ready]);
  return <ReadyContext.Provider value={value}>{children}</ReadyContext.Provider>;
}

// 窗格的登記界線。isolate 為真，裡面的 ReadyWhen、useIsReady 只認這一層自己的登記，
// 不影響外面（目前頁）的 ready；為假就沿用外面的。Provider 的型別與位置不變，只換 value，
// 所以同一個窗格從隔壁變成目前、再變回去，裡面的頁面不會重掛、不會重讀。
export function PaneReady({ paneKey, isolate, children }: { paneKey: string; isolate: boolean; children: ReactNode }): ReactNode {
  const parent = useContext(ReadyContext);
  const routeKey = `pane:${paneKey}`;
  const [state, dispatch] = useReducer(reduce, { routeKey, items: {} });
  const own = useMemo(() => ({ routeKey, ready: allDone(state, routeKey), dispatch }), [routeKey, state]);
  return <ReadyContext.Provider value={isolate ? own : parent}>{children}</ReadyContext.Provider>;
}

// 頁面呼叫。掛上時登記 key，done 為真標完成，卸載取消。沒有提供者時什麼都不做。
export function useReadyWhen(key: string, done: boolean): void {
  const ctx = useContext(ReadyContext);
  const routeKey = ctx?.routeKey;
  const dispatch = ctx?.dispatch;
  useEffect(() => {
    if (routeKey === undefined || dispatch === undefined) return;
    return () => dispatch({ type: "remove", routeKey, key });
  }, [routeKey, dispatch, key]);
  useEffect(() => {
    if (routeKey === undefined || dispatch === undefined) return;
    dispatch({ type: "set", routeKey, key, done });
  }, [routeKey, dispatch, key, done]);
}

// 不畫東西的登記：放在頁面旁邊，頁面卸載它跟著卸載。給 App 這一層替各頁登記用。
export function ReadyWhen({ k, done }: { k: string; done: boolean }): ReactNode {
  useReadyWhen(k, done);
  return null;
}

// 不讀資料的頁：登記一項並直接完成。
export function useReadyNow(): void {
  useReadyWhen("now", true);
}

// 外殼用。這一頁登記數 ≥ 1 且全部完成，或已閂鎖。
export function useIsReady(): boolean {
  return useContext(ReadyContext)?.ready ?? false;
}
