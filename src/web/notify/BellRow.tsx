// 鈴鐺清單的一列。固定高度（--bell-row-h），一整列是一個連結。
// 設計見 specs/bell-notifications/design.md 6.4。時間都由呼叫端傳進來，不讀瀏覽器時鐘。
import type { ReactNode } from "react";
import { isUnread, type NotificationItem, type ReadState, type Where } from "../../shared/notify.ts";
import { Failed, GoTo, StateWaiting, Done, Warn, whereIcon } from "../icons/index.ts";
import { Icon } from "../icons/Icon.tsx";
import { OfParent, useSubtask } from "../relations/SubtaskContext.tsx";
import { chipKind } from "../task/chipKind.ts";

// 多久以前。at 與 now 都是 ISO；now 是 server 給的，往前走由 Bell 的時鐘負責。
export function agoText(at: string, now: string): string {
  const ms = Date.parse(now) - Date.parse(at);
  if (Number.isNaN(ms) || ms < 60_000) return "剛剛";
  const min = Math.floor(ms / 60_000);
  if (min < 60) return `${min} 分鐘前`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour} 小時前`;
  return `${Math.floor(hour / 24)} 天前`;
}

const whereText = (w: Where): string => (w.type === "box" ? w.box : "完成");

const KIND_ICON = {
  decision: StateWaiting,
  info: StateWaiting,
  problem: Failed,
  done: Done,
} as const;

const KIND_CLASS = { decision: "wait", info: "wait", problem: "fail", done: "done" } as const;

// 種類：框名查表；出問題那一格固定 error；完成不輸出。（specs/chip-colors/design.md 6.4）
function Chip({
  where,
  label,
  icon,
  to = false,
  error = false,
}: {
  where: Where;
  label?: string;
  icon?: typeof Failed;
  to?: boolean;
  error?: boolean;
}): ReactNode {
  const kind = error ? "error" : where.type === "box" ? chipKind(where.box) : undefined;
  return (
    <span className={to ? "bell-chip bell-to" : "bell-chip"} data-kind={kind}>
      <Icon of={icon ?? whereIcon(where)} size={13} />
      {label ?? whereText(where)}
    </span>
  );
}

const Arrow = (): ReactNode => (
  <span className="bell-arrow">
    <Icon of={GoTo} size={14} />
  </span>
);

export function BellRow({
  item,
  read,
  now,
  onOpen,
  fresh = false,
}: {
  item: NotificationItem;
  read: ReadState;
  now: string;
  onOpen: (id: string) => void;
  // 頁內提示用：不畫未讀的紫底與紫點（畫空的 <i />，列寬不變）。
  fresh?: boolean;
}): ReactNode {
  const v = useSubtask(item);
  const title = v.shown === "" ? "（沒有標題）" : v.shown;
  const unread = !fresh && isUnread(item, read);
  const past = item.handled !== null;
  const cls = [
    "bell-row",
    `bar-${item.level ?? "none"}`,
    `kind-${KIND_CLASS[item.kind]}`,
    unread ? "is-unread" : "",
    past ? "is-past" : "",
  ]
    .filter((c) => c !== "")
    .join(" ");
  // 出問題：到哪裡那一格寫原因，沒有原因寫「異常」。
  const problem = item.kind === "problem";
  return (
    <a className={cls} href={`#/task/${item.number}`} onClick={() => onOpen(item.id)}>
      <span className="bell-kind">
        <Icon of={KIND_ICON[item.kind]} size={16} />
      </span>
      <span className="bell-mid">
        <span className="bell-route">
          <Chip where={item.from} />
          <Arrow />
          <Chip
            where={item.to}
            to
            {...(problem ? { label: item.reason ?? "異常", icon: Warn, error: true } : {})}
          />
          {item.handled === null ? null : (
            <>
              <Arrow />
              <Chip where={item.handled.to} />
            </>
          )}
        </span>
        <span className="bell-line">
          <b>#{item.number}</b>
          {v.of === null ? null : (
            <>
              {" "}
              <OfParent of={v.of} link={false} />
            </>
          )}{" "}
          <span className="bell-title" title={title === "（沒有標題）" ? undefined : v.shown}>
            {title}
          </span>
        </span>
      </span>
      <span className="bell-end">
        {unread ? <i className="bell-unread-dot" aria-hidden="true" /> : <i />}
        <time className="bell-time" title={new Date(item.at).toLocaleString()}>
          {agoText(item.at, now)}
        </time>
      </span>
    </a>
  );
}
