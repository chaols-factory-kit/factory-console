import { UnstyledButton } from "@mantine/core";
import { useState, type ReactNode } from "react";
import { Close, Done } from "../icons/index.ts";
import { Icon } from "../icons/Icon.tsx";
import { focusHref } from "./focusAction.ts";
import type { SendEntry } from "./SendFeed.tsx";
import css from "./SendRows.module.css";

const MAX_SHOWN = 3;

// 卡的上段「你送出的」。列的排序由 SendFeed 的 rows() 決定（失敗在上），這裡只畫。
// 最多三列，其餘收成「還有 N 則」，點了展開全部。
export function SendRows({ rows, onDismiss }: { rows: SendEntry[]; onDismiss: (id: number) => void }): ReactNode {
  const [all, setAll] = useState(false);
  if (rows.length === 0) return null;
  const shown = all ? rows : rows.slice(0, MAX_SHOWN);
  const more = rows.length - shown.length;
  return (
    <div className={css["rows"]} data-send-rows="">
      {shown.map((e) => (
        <SendRow key={e.id} entry={e} onDismiss={onDismiss} />
      ))}
      {more > 0 ? (
        <UnstyledButton type="button" className={css["more"]} onClick={() => setAll(true)}>
          還有 {more} 則
        </UnstyledButton>
      ) : null}
    </div>
  );
}

function SendRow({ entry, onDismiss }: { entry: SendEntry; onDismiss: (id: number) => void }): ReactNode {
  const num = entry.task === null ? "" : ` #${entry.task}`;
  if (entry.status === "fail") {
    return (
      <div className={`${css["row"]} ${css["fail"]}`} data-send-row="fail">
        <div className={css["body"]}>
          <b>送出失敗：{entry.label}</b>
          {num === "" ? null : <span className={css["task"]}>{num}</span>}
          <div className={css["reason"]}>{entry.reason}</div>
          {entry.task === null ? null : (
            <a className={`${css["back"]} text-link`}href={focusHref(entry.task, entry.actionKey, window.location.hash.startsWith("#/m/"))}>
              回到 #{entry.task} 再按一次
            </a>
          )}
        </div>
        <UnstyledButton type="button" className={css["x"]} aria-label={`關閉：${entry.label}`} onClick={() => onDismiss(entry.id)}>
          <Icon of={Close} size={16} />
        </UnstyledButton>
      </div>
    );
  }
  return (
    <div className={`${css["row"]} ${css["ok"]}`} data-send-row="ok">
      <div className={css["body"]}>
        <Icon of={Done} size={14} />
        <b>{entry.doneLabel ?? `${entry.label}完成`}</b>
        {num === "" ? null : <span className={css["task"]}>{num}</span>}
      </div>
    </div>
  );
}
