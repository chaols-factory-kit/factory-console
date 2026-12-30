import type { Box } from "../../shared/model.ts";

// 標籤的種類：等你處理、站、排隊、異常、不處理。色碼在 styles.css 的 --chip-<種類>-*。
// （specs/chip-colors/design.md 6.1）
export type ChipKind = "wait" | "station" | "queue" | "error" | "off";

// 框名對種類。型別是 Record<Box, …>，少一個框名編譯就紅。
// 「待開工」「待派工」不是框名，由呼叫端直接指定。
export const CHIP_KIND: Record<Box, ChipKind> = {
  待補充: "wait",
  待裁決: "wait",
  規格關卡: "wait",
  審查關卡: "wait",
  驗證關卡: "wait",
  工廠外迴圈: "wait",
  分辨: "station",
  規格: "station",
  實作: "station",
  審查: "station",
  驗證: "station",
  上線: "station",
  監控: "station",
  異常: "error",
  不處理: "off",
};

export function chipKind(box: Box): ChipKind {
  return CHIP_KIND[box];
}
