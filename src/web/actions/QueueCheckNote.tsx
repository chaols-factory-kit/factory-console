import { Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { QueueCheck } from "../../shared/model.ts";

// 合併與退回旁邊那一行，電腦與手機共用。還沒讀到是說明（兩顆不能按）；讀失敗是黃字（照原條件可以按）。
export function QueueCheckNote({ check }: { check: QueueCheck }): ReactNode {
  const unreadable = check.status === "unreadable";
  return (
    <MText role="status" fz={13} c={unreadable ? "var(--warn)" : "dimmed"} mb={8} data-queue-check={check.status}>
      {unreadable ? "合併佇列沒讀到，可能已經在排隊" : "合併佇列還在讀，讀完才能按"}
    </MText>
  );
}
