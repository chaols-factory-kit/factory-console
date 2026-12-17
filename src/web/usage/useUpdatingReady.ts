import { useEffect, useRef, useState } from "react";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";

export interface UpdatingReadyState {
  hasData: boolean;
  stale: boolean;
  updating: boolean;
}

// 用量頁兩區的讀完標記。更新中（手上是別的範圍的數字）不標，新的回來或等滿 capMs 才標。
// 標過一次就不收回。上限用一次性計時器：更新中才開，結束或卸載就清。計時器不發請求。
export function useUpdatingReady(key: string, s: UpdatingReadyState, capMs = 10_000): void {
  const [capped, setCapped] = useState(false);
  const latched = useRef(false);
  const { hasData, stale, updating } = s;
  useEffect(() => {
    if (!updating) {
      setCapped(false);
      return;
    }
    const t = setTimeout(() => setCapped(true), capMs);
    return () => clearTimeout(t);
  }, [updating, capMs]);
  if (stale || (hasData && (!updating || capped))) latched.current = true;
  useReadyWhen(key, latched.current);
}
