import type { ReactNode } from "react";
import { Busy } from "../../ready/ColumnBusy.tsx";
import { Skel } from "../../skeleton/Skel.tsx";

// 新版執行紀錄讀取中的骨架：輪數一條、圓點加標題、右邊兩塊時間、總覽三塊、下面 8 列。
// 目標寬度用固定的幾個值輪流，不用亂數，兩次畫出來一樣。
export const RUN_LOG_SKELETON_ROWS = 8;
export const RUN_LOG_SKELETON_TARGET_WIDTHS = ["38%", "62%", "24%", "71%", "45%", "58%", "33%", "66%"] as const;

export function RunLogSkeleton(): ReactNode {
  return (
    <Busy>
      <div className="run-log-skeleton" role="status" aria-label="讀取中">
        <div className="run-log-skeleton-round">
          <Skel w="9rem" h="14px" />
        </div>
        <div className="run-log-skeleton-title">
          <Skel shape="circle" size="28px" />
          <Skel w="7rem" h="18px" />
          <span className="run-log-skeleton-when">
            <Skel w="5rem" h="14px" />
            <Skel w="7.5rem" h="14px" />
          </span>
        </div>
        <div className="run-log-skeleton-sum">
          <Skel w="72px" h="14px" />
          <Skel w="80px" h="14px" />
          <Skel w="110px" h="14px" />
        </div>
        {Array.from({ length: RUN_LOG_SKELETON_ROWS }, (_, i) => (
          <div key={i} className="run-log-skeleton-row">
            <Skel w="1.2em" h="14px" />
            <Skel w="100%" h="14px" />
            <Skel w={RUN_LOG_SKELETON_TARGET_WIDTHS[i % RUN_LOG_SKELETON_TARGET_WIDTHS.length]!} h="14px" />
          </div>
        ))}
      </div>
    </Busy>
  );
}
