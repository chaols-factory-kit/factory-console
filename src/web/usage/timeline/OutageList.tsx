import { List, UnstyledButton } from "@mantine/core";
import { useState, type ReactNode } from "react";
import type { TimelineHelper } from "../../../shared/model.ts";
import { durationText, outageText } from "./format.ts";
import styles from "./MachineHistory.module.css";

// 輔機連不上的清單：新的在上面，不受圖例開關影響（specs/machine-history design 第 6 節）。
const SHOWN = 6;

export function OutageList({ helpers, now }: { helpers: TimelineHelper[]; now: string }): ReactNode {
  const [all, setAll] = useState(false);
  const rows = helpers
    .flatMap((h) => h.outages.map((o) => ({ ...o, key: h.key, label: h.label })))
    .sort((a, b) => Date.parse(b.from) - Date.parse(a.from));

  if (rows.length === 0) {
    // 有一台沒有紀錄或讀失敗時，不能說沒有連不上。
    return helpers.every((h) => h.log === "ok") ? <p className={styles.outs}>這段時間沒有連不上</p> : null;
  }

  const count = helpers.reduce((sum, h) => sum + h.outage_count, 0);
  return (
    <div className={styles.outs}>
      <b>輔機連不上 {count} 次</b>
      <List listStyleType="none" classNames={{ root: styles.list, itemWrapper: styles.item, itemLabel: styles.item }}>
        {(all ? rows : rows.slice(0, SHOWN)).map((o) => (
          <List.Item key={`${o.key}-${o.from}`}>
            <span className={styles.row}>
              <span className={styles.when} data-part="when">
                {helpers.length > 1 ? `${o.label} ` : ""}
                {outageText(o)}
              </span>
              <span className={styles.dur} data-part="dur">
                {durationText(Date.parse(o.to ?? now) - Date.parse(o.from))}
              </span>
            </span>
          </List.Item>
        ))}
      </List>
      {rows.length > SHOWN ? (
        <UnstyledButton type="button" className={styles.more} aria-expanded={all} onClick={() => setAll(!all)}>
          {all ? "收起" : "展開全部"}
        </UnstyledButton>
      ) : null}
    </div>
  );
}
