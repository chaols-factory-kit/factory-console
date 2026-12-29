import { useEffect, useRef } from "react";
import type { Device, PageKind } from "../../shared/page-opens.ts";
import type { Route } from "../route.ts";
import { pageOfRoute } from "./record.ts";

export type RecordOpen = (device: Device, kind: PageKind) => void;

// 換到另一頁才記一次。重新整理是新的 ref，所以會再記。
// hold 為真時什麼都不做（手機的落點還沒定）。
export function useRecordPageOpen(route: Route, isMobile: boolean, hold: boolean, record: RecordOpen | undefined): void {
  const last = useRef<string | null>(null);
  useEffect(() => {
    if (hold || record === undefined) return;
    const opened = pageOfRoute(route, isMobile);
    if (opened === null || opened.id === last.current) return;
    last.current = opened.id;
    try {
      record(isMobile ? "mobile" : "desktop", opened.kind);
    } catch {
      // 記不成不能弄壞頁面。
    }
  }, [route, isMobile, hold, record]);
}
