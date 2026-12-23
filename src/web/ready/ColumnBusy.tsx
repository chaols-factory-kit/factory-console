import { createContext, useContext, useEffect, useId, useLayoutEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { useReadyWhen } from "./ReadyRegistry.tsx";

// 一欄的「還在讀」登記。欄裡的元件用 useBusy(loading)：同一個 loading 旗標一邊決定畫不畫骨架，
// 一邊讓這一欄報未完成。不另寫第二份判斷。
// 不讀資料、不發請求、不開計時器。沒有包在 ColumnBusyScope 裡就什麼都不做。

class Store {
  private busy = new Set<string>();
  private listeners = new Set<() => void>();
  private size = 0;
  set(id: string, on: boolean): void {
    if (on === this.busy.has(id)) return;
    if (on) this.busy.add(id);
    else this.busy.delete(id);
    this.size = this.busy.size;
    for (const l of this.listeners) l();
  }
  subscribe = (l: () => void): (() => void) => {
    this.listeners.add(l);
    return () => this.listeners.delete(l);
  };
  count = (): number => this.size;
}

const Ctx = createContext<Store | null>(null);

// 掛上之前（子元件的 layout effect 還沒登記完）一律當作未完成，免得第一次繪製就報完成。
export function ColumnBusyScope({ name, children }: { name: string; children: ReactNode }): ReactNode {
  const store = useRef<Store | null>(null);
  store.current ??= new Store();
  const [mounted, setMounted] = useState(false);
  useLayoutEffect(() => setMounted(true), []);
  const busy = useSyncExternalStore(store.current.subscribe, store.current.count, store.current.count);
  useReadyWhen(name, mounted && busy === 0);
  return <Ctx.Provider value={store.current}>{children}</Ctx.Provider>;
}

// 骨架或「讀取中」的外框：它掛著，這一欄就是未完成。骨架存在與否就是旗標本身。
export function Busy({ children }: { children: ReactNode }): ReactNode {
  useBusy(true);
  return children;
}

// 同一個 loading 旗標：真的時候畫骨架，也報忙。給「骨架與內容走同一條分支」之外、旗標在外面算好的地方。
export function BusyWhen({ loading, children }: { loading: boolean; children: ReactNode }): ReactNode {
  useBusy(loading);
  return children;
}

// 回傳 loading 原樣，方便寫 `const wait = useBusy(x === null)`。
export function useBusy(loading: boolean): boolean {
  const store = useContext(Ctx);
  const id = useId();
  useLayoutEffect(() => {
    if (store === null) return;
    store.set(id, loading);
  }, [store, id, loading]);
  useEffect(() => {
    if (store === null) return;
    return () => store.set(id, false);
  }, [store, id]);
  return loading;
}
