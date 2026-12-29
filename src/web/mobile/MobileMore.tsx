import type { ReactNode } from "react";
import { ThemeMenu } from "../nav/ThemeMenu.tsx";
import { SHOWCASE } from "../showcase/flag.ts";
import { preferDesktop } from "../useIsMobile.ts";

// 更多頁：新任務、跑派工、前情知識、每一頁被打開幾次（展示版沒有）、亮暗切換（只寫本機偏好，不送請求）、電腦版。
// 即時用量、版本與重新整理在頭像選單（MobileAvatar）。
export function MobileMore(): ReactNode {
  return (
    <section aria-label="更多" className="m-more" role="list">
      <div className="m-more-item" role="listitem">
        <a href="#/m/new-task">新任務</a>
      </div>
      <div className="m-more-item" role="listitem">
        <a href="#/m/dispatch">跑派工</a>
      </div>
      <div className="m-more-item" role="listitem">
        <a href="#/m/learn">前情知識</a>
      </div>
      {SHOWCASE ? null : (
        <div className="m-more-item" role="listitem">
          <a href="#/m/page-opens">每一頁被打開幾次</a>
        </div>
      )}
      <div className="m-more-item" role="listitem">
        <span>亮暗切換</span>
        <ThemeMenu />
      </div>
      <div className="m-more-item" role="listitem">
        <a href="#/" onClick={() => preferDesktop()}>
          電腦版
        </a>
      </div>
    </section>
  );
}
