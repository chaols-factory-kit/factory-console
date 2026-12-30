import { UnstyledButton } from "@mantine/core";
import type { ReactNode } from "react";
import { ThemeMenu } from "../nav/ThemeMenu.tsx";
import { useOuterStart } from "../outer/useOuterStart.ts";
import { SHOWCASE } from "../showcase/flag.ts";
import { preferDesktop } from "../useIsMobile.ts";

function OuterItems({ open }: { open: boolean }): ReactNode {
  const outer = useOuterStart(open, "#/m/outer-loop");
  return (
    <>
      <div className="m-more-item" role="listitem">
        <UnstyledButton type="button" className="m-more-outer" aria-disabled={outer.disabled ? true : undefined} onClick={outer.start}>
          <span data-name>啟動外迴圈</span>
          <small>{outer.note}</small>
        </UnstyledButton>
      </div>
      <div className="m-more-item" role="listitem">
        <a href="#/m/outer-loop">工廠外迴圈</a>
      </div>
    </>
  );
}

// 更多頁：新任務、跑派工、啟動外迴圈與工廠外迴圈（展示版沒有）、前情知識、每一頁被打開幾次（展示版沒有）、
// 亮暗切換（只寫本機偏好，不送請求）、電腦版。即時用量、版本與重新整理在頭像選單（MobileAvatar）。
// open：現在看的是這一頁。左右滑的隔壁窗格是先掛好但看不到的，不讀。
export function MobileMore({ open = true }: { open?: boolean } = {}): ReactNode {
  return (
    <section aria-label="更多" className="m-more" role="list">
      <div className="m-more-item" role="listitem">
        <a href="#/m/new-task">新任務</a>
      </div>
      <div className="m-more-item" role="listitem">
        <a href="#/m/dispatch">跑派工</a>
      </div>
      {SHOWCASE ? null : <OuterItems open={open} />}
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
