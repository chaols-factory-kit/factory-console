import type { ReactNode } from "react";
import { SHOWCASE } from "./flag.ts";
import { formatSnapshotTime, getSnapshotTime } from "./snapshotTime.ts";

// 頂端列的快照時間，展示版每個畫面都看得到。不是展示版就什麼都不畫。
export function SnapshotTime({ at = getSnapshotTime() }: { at?: string | null }): ReactNode {
  if (!SHOWCASE) return null;
  return (
    <span className="snapshot-time" data-top="snapshot-time">
      展示版快照時間：{at === null ? "不明" : formatSnapshotTime(at)}
    </span>
  );
}
