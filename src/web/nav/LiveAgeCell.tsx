import type { ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import { LoadWait, Warn } from "../icons/index.ts";
import { liveAgeText } from "../poll/liveAge.ts";
import { staleMain } from "../poll/UpdatedAt.tsx";
import { useLiveAgeContext } from "./LiveAgeContext.tsx";

// 頂端鈴鐺左邊那一格：即時資料多久前更新。依序判斷：不畫、警告、更新中、平常。
// 失敗壓過更新中：stale 要到下一次成功才清。
export function LiveAgeCell(): ReactNode {
  const { show, now, lastOk, reading, stale } = useLiveAgeContext();
  if (!show) return null;
  const text = liveAgeText(now, lastOk);
  if (text === null && stale === null) return null;
  // 文字每秒變，不用 aria-live；只有警告與更新中（狀態變了才有意義）才通知。
  const live = stale !== null || reading ? "polite" : "off";
  if (stale !== null) {
    return (
      <span className="live-age live-age-warn" data-top="live-age" role="status" aria-live={live}>
        <Icon of={Warn} size={14} /> <span className="live-age-num">{staleMain(stale.at)}</span>
      </span>
    );
  }
  if (reading) {
    return (
      <span className="live-age live-age-reading" data-top="live-age" role="status" aria-live={live}>
        <Icon of={LoadWait} size={14} /> <span>更新中…</span>
      </span>
    );
  }
  return (
    <span className="live-age" data-top="live-age" role="status" aria-live={live}>
      <span className="live-age-num">{text}</span>
    </span>
  );
}
