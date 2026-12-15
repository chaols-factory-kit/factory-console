import { Button } from "@mantine/core";
import type { ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import { Warn } from "../icons/index.ts";
import { useRelationsRetry } from "../relations/RelationsRetryContext.ts";

// 關聯讀失敗而有憑證時，頁面上方的提示列。一頁一顆，不放進任何卡片（卡片是連結）。
// 不放在 relations/：那一層有測試擋按鈕標籤（Home.test.tsx「新檔案沒有」那一條）。
export function RetryBar(): ReactNode {
  const r = useRelationsRetry();
  if (r === null || !r.failed) return null;
  return (
    <div className="retry-bar banner banner-medium" role="status">
      <Icon of={Warn} />
      <div className="banner-text">
        <span className="banner-main">關聯讀取失敗。</span>
        <span className="banner-sub">卡片上的擋住者可能不完整</span>
      </div>
      <Button type="button" size="xs" disabled={r.retrying} onClick={r.retry}>
        {r.retrying ? "重讀中" : "重試"}
      </Button>
    </div>
  );
}
