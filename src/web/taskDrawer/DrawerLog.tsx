import type { ReactNode } from "react";
import { ReadyRegistry } from "../ready/ReadyRegistry.tsx";
import { UpdateLogDetail } from "../updatelog/UpdateLogDetail.tsx";
import { useIsMobile } from "../useIsMobile.ts";

// 抽屜裡的更新日誌內頁：跟整頁同一個 UpdateLogDetail。
// 自己的登記處：裡面的 useReadyWhen 不影響底下那一頁的就緒判斷。呼叫的人用編號當 key。
export function DrawerLog({ number }: { number: number }): ReactNode {
  const mobile = useIsMobile();
  return (
    <ReadyRegistry routeKey={`drawer-log:${number}`}>
      <UpdateLogDetail number={number} raw={String(number)} mobile={mobile} inDrawer />
    </ReadyRegistry>
  );
}
