import { createContext, useContext } from "react";

// 全站外框的關係提示：讀取中、讀不到、或不用說。沒有函式，畫面上沒有按鈕。
export type RelationsNotice = "loading" | "failed" | null;

// 沒有 provider（測試單獨畫一頁）是 null，RelationsBar 不畫。
export const RelationsNoticeContext = createContext<RelationsNotice>(null);

export function useRelationsNotice(): RelationsNotice {
  return useContext(RelationsNoticeContext);
}
