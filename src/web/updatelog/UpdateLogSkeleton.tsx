import { VisuallyHidden } from "@mantine/core";
import { Fragment, type CSSProperties, type ReactNode } from "react";
import { SEVERITY, SEVERITY_LEVELS } from "../../shared/severity.ts";
import listClasses from "../lists/lists.module.css";
import { PagerSkel } from "../lists/PagerSkel.tsx";
import { SHOWCASE } from "../showcase/flag.ts";
import { Skel } from "../skeleton/Skel.tsx";
import chart from "./LevelChart.module.css";
import css from "./UpdateLogSkeleton.module.css";

// 更新日誌進頁後的占位塊：等級圖、換頁、清單。版面照 docs/design/list-loading/mock.html。
// 外框與格線用讀完之後的那一套樣式，讀完時圖卡高度與清單開始的位置不動。

// 由上到下：重大、重要、留意、一般。
const ROWS = [...SEVERITY_LEVELS].reverse();

// 清單八筆，標題占位塊的寬。
const TITLE_WIDTHS = ["46%", "62%", "38%", "54%", "70%", "42%", "58%", "50%"];

interface Props {
  // 讀超過 0.3 秒。之前位置留著，畫面沒有東西
  late: boolean;
  // 時段的名字，跟 LevelChart 收的同一個
  phrase: ReactNode;
  // 起點不知道，或時段超過 7 天
  pager: boolean;
  mobile: boolean;
}

// 一筆的子元素個數與順序跟 UpdateLog 的 Row 一樣。展示版沒有縮圖與按鈕。
function Row({ width, mobile }: { width: string; mobile: boolean }): ReactNode {
  const kind = <Skel shape="pill" w={46} h={22} />;
  const title = (
    <div className={css.title} data-title="true">
      <Skel w={mobile ? "85%" : width} h="1.1em" />
    </div>
  );
  const thumbs = SHOWCASE ? null : (
    <div className="ul-ms">
      <div className="ul-thumbs">
        {[0, 1, 2].map((i) => (
          <span key={i} className={css.fixed}>
            <Skel w={72} h={45} />
          </span>
        ))}
      </div>
    </div>
  );
  // 手機的按鈕在第一行靠右，寬不影響別的東西。電腦版見 .action 的註解。
  const action = SHOWCASE ? null : mobile ? (
    <span className={css.fixed}>
      <Skel w={84} h={44} />
    </span>
  ) : (
    <span className={css.action}>
      <span className={`ul-go ${css.sizer}`} aria-hidden="true">
        看規格
      </span>
      <span className={css.over}>
        <Skel w={84} h={36} />
      </span>
    </span>
  );
  if (mobile) {
    return (
      <div className={`ul-row ${css.row}`} data-mobile="true">
        <div className="ul-head">
          <span className={css.fixed}>{kind}</span>
          {action}
        </div>
        {title}
        {thumbs}
      </div>
    );
  }
  return (
    <div className={`ul-row ${css.row}`}>
      <span className={css.kind}>{kind}</span>
      {title}
      {thumbs}
      {action}
    </div>
  );
}

export function UpdateLogSkeleton({ late, phrase, pager, mobile }: Props): ReactNode {
  return (
    <div className={css.root} data-loading="update-log">
      <VisuallyHidden role="status">讀取中</VisuallyHidden>
      <div className={late ? undefined : listClasses.blank}>
        <section className={chart.chart} data-mobile={mobile ? "true" : undefined} data-chart="true">
          <div className={chart.head} data-head="true">
            <span>
              {phrase}上線 <Skel w={36} h="1em" /> 則
            </span>
          </div>
          <div className={chart.grid} style={{ "--cells": 1 } as CSSProperties}>
            {ROWS.map((level) => (
              <Fragment key={level}>
                <span className={chart.name} data-row={level}>
                  {SEVERITY[level].name}
                  <small>
                    <Skel w={20} h="1em" />
                  </small>
                </span>
                <span className={css.bar}>
                  <Skel w="100%" h={mobile ? 38 : 24} />
                </span>
              </Fragment>
            ))}
            {/* 時間軸那一列：只留高度，沒有字 */}
            <span />
            <span className={chart.axis} data-axis="true" />
          </div>
        </section>
        <div>
          {pager ? <PagerSkel /> : null}
          <div className="ul-card">
            <section className="ul-day">
              <h2 className={css.day} aria-hidden="true">
                <Skel w={150} h="1em" />
              </h2>
              {TITLE_WIDTHS.map((width) => (
                <Row key={width} width={width} mobile={mobile} />
              ))}
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
