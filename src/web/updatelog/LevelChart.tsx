import { Fragment, type CSSProperties, type ReactNode } from "react";
import { SEVERITY, SEVERITY_LEVELS } from "../../shared/severity.ts";
import { dateText } from "../lists/time.ts";
import { SEVERITY_CLASS } from "../severity/SeverityBadge.tsx";
import css from "./LevelChart.module.css";
import { axisEvery, cellName, clockText, type LevelChartData } from "./levelChart.ts";

// 由上到下：重大、重要、留意、一般。
const ROWS = [...SEVERITY_LEVELS].reverse();

interface Props {
  data: LevelChartData;
  // 時段的名字
  phrase: ReactNode;
  mobile: boolean;
}

// 更新日誌的等級圖：一個等級一列，時間往右，格子寫那一段上線幾則。版面照 docs/design/update-log-levels/mock.html。
export function LevelChart({ data, phrase, mobile }: Props): ReactNode {
  const { cells, step } = data;
  const every = axisEvery(cells.length, mobile);
  return (
    <section className={css.chart} aria-label="每段時間上線的等級" data-mobile={mobile ? "true" : undefined}>
      <div className={css.head} data-head="true">
        <span>
          {phrase}上線 {data.count} 則{data.unrated > 0 ? `，其中 ${data.unrated} 則沒有等級` : ""}
        </span>
      </div>
      <div className={css.grid} style={{ "--cells": cells.length } as CSSProperties}>
        {ROWS.map((level) => (
          <Fragment key={level}>
            <span className={css.name} data-row={level}>
              {SEVERITY[level].name}
              <small>{data.totals[level]}</small>
            </span>
            {cells.map((cell) => {
              const n = cell.items[level].length;
              return n === 0 ? (
                <span key={cell.start} className={css.empty} data-level={level} />
              ) : (
                <span
                  key={cell.start}
                  className={`${css.cell} sev ${SEVERITY_CLASS[level]}`}
                  data-level={level}
                  role="img"
                  aria-label={`${cellName(cell, step)}，${SEVERITY[level].name} ${n} 則`}
                >
                  {n}
                </span>
              );
            })}
          </Fragment>
        ))}
        <span />
        {cells.map((cell, i) => (
          <span key={cell.start} className={css.axis} data-axis="true">
            {i % every !== 0 ? "" : "minutes" in step ? clockText(cell.start) : dateText(cell.from)}
          </span>
        ))}
      </div>
    </section>
  );
}
