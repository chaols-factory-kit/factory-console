import type { ReactNode } from "react";
import { SendFeedProvider, useSendFeed } from "./SendFeed.tsx";
import { RowLockProvider } from "./useRowLock.ts";

// 測試用：給按鈕一份送出紀錄與同排鎖，並把右上角那一段「你送出的」的字攤在旁邊，
// 讓測試看得到失敗原因與成功列，不用把整張卡帶進來。
function Rows(): ReactNode {
  const rows = useSendFeed().rows();
  if (rows.length === 0) return null;
  return (
    <div data-test-feed="">
      {rows.map((e) =>
        e.status === "fail" ? (
          <p key={e.id} role="alert" data-feed-row="fail" data-label={e.label}>
            送出失敗：{e.reason}
          </p>
        ) : (
          <p key={e.id} role="status" data-feed-row="ok">
            {e.doneLabel ?? `${e.label}完成`}
          </p>
        ),
      )}
    </div>
  );
}

export function WithFeed({ children }: { children: ReactNode }): ReactNode {
  return (
    <SendFeedProvider>
      <RowLockProvider>
        {children}
        <Rows />
      </RowLockProvider>
    </SendFeedProvider>
  );
}
