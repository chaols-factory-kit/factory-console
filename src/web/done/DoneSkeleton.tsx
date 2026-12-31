import { UnstyledButton, VisuallyHidden } from "@mantine/core";
import type { ReactNode } from "react";
import listClasses from "../lists/lists.module.css";
import { PagerSkel } from "../lists/PagerSkel.tsx";
import { Skel } from "../skeleton/Skel.tsx";
import type { Mode } from "./model.ts";
import classes from "./DonePage.module.css";

// 讀取中的圖卡與清單。規則見 specs/list-loading/design.md 6.4，版面照 docs/design/list-loading/。
// 外框與格線用讀完之後那一套，讀完時圖卡高度與清單開始的位置不動。

// 八筆標題各多寬。手機一律 85%。
const TITLES = ["46%", "62%", "38%", "54%", "70%", "42%", "58%", "50%"];

interface Props {
  // 讀超過 0.3 秒了沒。沒有的時候整塊先留白
  late: boolean;
  // 時段的那一句，跟讀完用同一段
  lead: ReactNode;
  mode: Mode;
  onMode: (mode: Mode) => void;
  // 清單上方要不要留換頁的位置
  pager: boolean;
  narrow: boolean;
}

// 一筆的格子與順序跟 DoneList 的一行一樣，沒有占位塊的格空著。
// sub 跟 DoneList 一樣掛 data-sub：手機的子任務清單左邊留白比較小。
function Row({ title, narrow, sub }: { title: string; narrow: boolean; sub: boolean }): ReactNode {
  const skel = (w: number): ReactNode => <Skel w={w} h="1em" />;
  return (
    <div className={`${classes.row} ${classes.skelRow}`} data-part="skel-row" {...(sub ? { "data-sub": "" } : {})}>
      <span className={classes.arrowCell} />
      <span className={classes.time}>{skel(narrow ? 40 : 38)}</span>
      <span className={classes.cell}>{skel(50)}</span>
      <div className={classes.title}>
        <Skel w={narrow ? "85%" : title} h="1.1em" />
      </div>
      <span className={classes.cell}>{skel(narrow ? 60 : 32)}</span>
      <span className={classes.cell}>{narrow ? null : skel(68)}</span>
      <span className={classes.back} />
      <span className={classes.cell} />
      <span className={classes.cell}>{narrow ? null : skel(56)}</span>
    </div>
  );
}

export function DoneSkeleton({ late, lead, mode, onMode, pager, narrow }: Props): ReactNode {
  return (
    <>
      {/* 一進讀取就在，不跟著下面那一塊留白 */}
      <VisuallyHidden role="status">讀取中</VisuallyHidden>
      <div className={late ? undefined : listClasses.blank} data-part="skeleton">
        <section className={`${classes.card} ${classes.chart}`} aria-label="結束的任務">
          <div className={classes.top}>
            <div className={classes.totals}>
              <div className={classes.lead} data-part="lead" aria-live="polite">
                {lead}完成
              </div>
              <div className={classes.two} role="group" aria-label="看哪一種">
                {(["main", "sub"] as const).map((kind) => (
                  <UnstyledButton key={kind} className={classes.count} data-kind={kind} aria-pressed={mode === kind} onClick={() => onMode(kind)}>
                    <i className={classes.key} />
                    {kind === "main" ? "主任務" : "子任務"}{" "}
                    <b>
                      <Skel w={36} h="1em" />
                    </b>{" "}
                    筆
                  </UnstyledButton>
                ))}
              </div>
            </div>
          </div>
          <div className={classes.skelPlot} data-part="skel-plot">
            <Skel w="100%" h={126} />
          </div>
          <p className={`${classes.hint} ${listClasses.blank}`}>在圖上拖一段，或點一根長條，只看那一段。</p>
        </section>

        {pager && <PagerSkel />}
        <section className={`${classes.card} ${classes.list}`} aria-hidden="true">
          <h2 className={classes.day}>
            <Skel w={150} h="1em" />
          </h2>
          {TITLES.map((title) => (
            <Row key={title} title={title} narrow={narrow} sub={mode === "sub"} />
          ))}
        </section>
      </div>
    </>
  );
}
