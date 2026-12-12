import type { ReactNode } from "react";

// 快照把被拿掉的欄位值換成這個形狀（design 第 7 節）。
export const REMOVED_TEXT = "展示版不提供";

export interface RemovedShape {
  removed: string;
}

export function isRemoved(x: unknown): x is RemovedShape {
  return typeof x === "object" && x !== null && typeof (x as { removed?: unknown }).removed === "string";
}

export function Removed(): ReactNode {
  return <span className="showcase-removed">{REMOVED_TEXT}</span>;
}
