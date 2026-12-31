import { Tooltip, UnstyledButton } from "@mantine/core";
import { Fragment, useState, type CSSProperties, type ReactElement, type ReactNode } from "react";
import { SEVERITY, SEVERITY_LEVELS, type SeverityLevel } from "../../shared/severity.ts";
import type { UpdateLogItem } from "../../shared/update-log.ts";
import { dateText } from "../lists/time.ts";
import { SEVERITY_CLASS } from "../severity/SeverityBadge.tsx";
import css from "./LevelChart.module.css";
import { axisEvery, cellName, clockText, type LevelCell, type LevelChartData } from "./levelChart.ts";

// 由上到下：重大、重要、留意、一般。
const ROWS = [...SEVERITY_LEVELS].reverse();

// 說明最多列幾則標題。
const TIP_ITEMS = 4;

interface Props {
  data: LevelChartData;
  // 時段的名字
  phrase: ReactNode;
  mobile: boolean;
  // last：是不是最後一格
  onPick: (level: SeverityLevel, cell: LevelCell, last: boolean) => void;
  // 「回到…」鈕的字；null 不畫
  back: string | null;
  onBack: () => void;
}

// items 由新到舊。
function tipText(head: string, items: UpdateLogItem[]): ReactNode {
  return (
    <>
      <div className={css.tipHead} data-tip="true">
        {head}
      </div>
      {items.slice(0, TIP_ITEMS).map((i) => (
        <div key={i.issue} data-tip="true">
          {i.title}
        </div>
      ))}
      {items.length > TIP_ITEMS ? (
        <div className={css.tipMore} data-tip="true">
          還有 {items.length - TIP_ITEMS} 則
        </div>
      ) : null}
    </>
  );
}

// 有則數的一格。tip 是 null（手機版）就沒有說明。
function Cell({ tip, children }: { tip: ReactNode; children: (close: { onClick: () => void; reset: () => void }) => ReactElement }): ReactNode {
  // 點下去就把說明關掉；游標或焦點離開之後才會再開。
  const [closed, setClosed] = useState(false);
  const button = children({ onClick: () => setClosed(true), reset: () => setClosed(false) });
  if (tip === null) return button;
  return (
    <Tooltip
      label={tip}
      disabled={closed}
      events={{ hover: true, focus: true, touch: false }}
      position="bottom-start"
      offset={6}
      multiline
      w="max-content"
      maw={360}
      classNames={{ tooltip: css.tip }}
    >
      {button}
    </Tooltip>
  );
}

// 更新日誌的等級圖：一個等級一列，時間往右，格子寫那一段上線幾則。版面照 docs/design/update-log-levels/mock.html。
export function LevelChart({ data, phrase, mobile, onPick, back, onBack }: Props): ReactNode {
  const { cells, step } = data;
  const every = axisEvery(cells.length, mobile);
  // 換了格長就整批重畫：焦點與說明框跟著舊的格子一起收掉。
  const cellKey = (cell: LevelCell): string => `${cell.start}:${"minutes" in step ? `${step.minutes}m` : `${step.days}d`}`;
  return (
    <section className={css.chart} aria-label="每段時間上線的等級" data-mobile={mobile ? "true" : undefined}>
      <div className={css.head} data-head="true">
        <span>
          {phrase}上線 {data.count} 則{data.unrated > 0 ? `，其中 ${data.unrated} 則沒有等級` : ""}
        </span>
        {back === null ? null : (
          <UnstyledButton type="button" className={css.back} onClick={onBack}>
            {back}
          </UnstyledButton>
        )}
      </div>
      <div className={css.grid} style={{ "--cells": cells.length } as CSSProperties}>
        {ROWS.map((level) => (
          <Fragment key={level}>
            <span className={css.name} data-row={level}>
              {SEVERITY[level].name}
              <small>{data.totals[level]}</small>
            </span>
            {cells.map((cell, i) => {
              const items = cell.items[level];
              const n = items.length;
              if (n === 0) return <span key={cellKey(cell)} className={css.empty} data-level={level} />;
              const name = cellName(cell, step);
              return (
                <Cell key={cellKey(cell)} tip={mobile ? null : tipText(`${name}　${SEVERITY[level].name} ${n} 則`, items)}>
                  {({ onClick, reset }) => (
                    <UnstyledButton
                      type="button"
                      className={`${css.cell} sev ${SEVERITY_CLASS[level]}`}
                      data-level={level}
                      aria-label={`${name}，${SEVERITY[level].name} ${n} 則`}
                      onClick={() => {
                        onClick();
                        onPick(level, cell, i === cells.length - 1);
                      }}
                      onMouseLeave={reset}
                      onBlur={reset}
                    >
                      {n}
                    </UnstyledButton>
                  )}
                </Cell>
              );
            })}
          </Fragment>
        ))}
        <span />
        {cells.map((cell, i) => (
          <span key={cellKey(cell)} className={css.axis} data-axis="true">
            {i % every !== 0 ? "" : "minutes" in step ? clockText(cell.start) : dateText(cell.from)}
          </span>
        ))}
      </div>
    </section>
  );
}
