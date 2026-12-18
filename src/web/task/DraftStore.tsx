import { createContext, useContext, useMemo, useRef, useState, type ReactNode } from "react";

// 打到一半的字，存在任務頁上。分頁卸載、字還在；任務頁以編號當 key 重掛，換任務就清空。
// 只活在這一頁的記憶體裡，不寫 localStorage、不寫任何地方（前端不持有任何東西）。
interface Store {
  get: (key: string) => string | undefined;
  set: (key: string, value: string) => void;
  // 任何一筆草稿 trim 之後非空就是 true。
  filled: () => boolean;
}

const DraftContext = createContext<Store | null>(null);

export function DraftProvider({ children }: { children: ReactNode }): ReactNode {
  const map = useRef(new Map<string, string>());
  const [version, setVersion] = useState(0);
  // 值要隨版本換一個新物件：用 useContext 的欄位才會重畫。只換 state 的話，children 沒變，React 會跳過它們。
  const store = useMemo<Store>(
    () => ({
      get: (key) => map.current.get(key),
      set: (key, value) => {
        map.current.set(key, value);
        setVersion((n) => n + 1);
      },
      filled: () => [...map.current.values()].some((v) => v.trim() !== ""),
    }),
    [version],
  );
  return <DraftContext.Provider value={store}>{children}</DraftContext.Provider>;
}

// 這一頁有沒有任何輸入框有字。沒有 provider 時是 false。
export function useDraftFilled(): boolean {
  const store = useContext(DraftContext);
  return store === null ? false : store.filled();
}

// 沒有 provider 時退回 useState，單獨渲染的元件行為與以前一樣。
export function useDraft(key: string, initial = ""): [string, (v: string) => void] {
  const store = useContext(DraftContext);
  const [local, setLocal] = useState(initial);
  if (store === null) return [local, setLocal];
  return [store.get(key) ?? initial, (v) => store.set(key, v)];
}
