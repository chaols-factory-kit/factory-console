import type { ReactNode } from "react";
import type { Box } from "../../shared/model.ts";
import { StationName } from "../icons/StationName.tsx";

// 外迴圈頁寫站名的那一塊。各站內容、建議卡、來源清單共用。

export const NONE = "—";

const BOXES: readonly Box[] = ["分辨", "規格", "實作", "審查", "驗證", "上線", "監控"];

// 資料裡的站名是一串字，可能是「驗證站」「規格站、派工」。認得的配圖示，其他照原字。
export function ProductStations({ names }: { names: string | null }): ReactNode {
  if (names === null) return NONE;
  return names.split("、").map((part, i) => {
    const box = BOXES.find((b) => part === b || part === `${b}站`);
    return (
      <span key={i}>
        {i === 0 ? null : "、"}
        {box === undefined ? part : <StationName box={box}>{part.slice(box.length)}</StationName>}
      </span>
    );
  });
}
