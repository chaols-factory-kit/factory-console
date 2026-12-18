import type { ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import { Warn } from "../icons/index.ts";
import { useRelationsNotice } from "./RelationsNoticeContext.ts";

// 全站外框的關係提示列：桌機 Shell 與手機 MobileBanners 畫同一個。沒有按鈕，讀不到會自動重讀。
export function RelationsBar(): ReactNode {
  const notice = useRelationsNotice();
  if (notice === null) return null;
  if (notice === "loading") {
    return (
      <div className="relations-bar banner banner-medium" role="status">
        <div className="banner-text">
          <span className="banner-main">讀取關係中</span>
        </div>
      </div>
    );
  }
  return (
    <div className="relations-bar banner banner-medium" role="status">
      <Icon of={Warn} />
      <div className="banner-text">
        <span className="banner-main">關聯讀取失敗。</span>
        <span className="banner-sub">卡片上的先後順序可能不完整，會自動重讀</span>
      </div>
    </div>
  );
}
