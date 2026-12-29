import { useEffect, type ReactNode } from "react";
import { outerHref } from "../map/taskHref.ts";

// 外迴圈任務沒有任務頁，也沒有回答、退回那幾頁：到了就換成外迴圈頁。
// 用取代，返回鍵不會回到任務網址又被轉一次。
export function ToOuterLoop({ mobile = false }: { mobile?: boolean }): ReactNode {
  useEffect(() => window.location.replace(outerHref(mobile)), [mobile]);
  return null;
}
