import { useCallback, useState } from "react";

export type OpenState = {
  isOpen: (key: string) => boolean;
  toggle: (key: string) => void;
  open: (key: string) => void;
};

// 展開狀態。key 是「輪號加步驟名」，資料更新之間要穩定，不用陣列位置。
// 預設只有最後一步展開；廠主點過的步驟記在 touched，以他點的為準，不被最後一步的更換收合。
// 沒點過的舊最後一步，在最後一步換掉之後自然收合。
export function useOpenState(lastKey: string | null, defaultOpenKeys: readonly string[] = []): OpenState {
  const [touched, setTouched] = useState<ReadonlyMap<string, boolean>>(() => new Map());

  const isOpen = useCallback(
    (key: string): boolean => {
      const t = touched.get(key);
      if (t !== undefined) return t;
      return key === lastKey || defaultOpenKeys.includes(key);
    },
    [touched, lastKey, defaultOpenKeys],
  );

  const toggle = useCallback(
    (key: string): void => {
      setTouched((prev) => {
        const now = prev.get(key) ?? (key === lastKey || defaultOpenKeys.includes(key));
        const next = new Map(prev);
        next.set(key, !now);
        return next;
      });
    },
    [lastKey, defaultOpenKeys],
  );

  const open = useCallback((key: string): void => {
    setTouched((prev) => {
      if (prev.get(key) === true) return prev;
      const next = new Map(prev);
      next.set(key, true);
      return next;
    });
  }, []);

  return { isOpen, toggle, open };
}
