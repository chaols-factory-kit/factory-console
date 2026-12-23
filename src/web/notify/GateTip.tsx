// 頁內提示。新批一到向既有的 GET 取一次第一頁，配出這一批，每一筆用鈴鐺的 BellRow 畫。
// 設計見 specs/toast-bell-style/design.md 6.2。叉、「還有 N 筆」、「允許桌面通知」只動這個畫面，不改任務。
import { UnstyledButton } from "@mantine/core";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { NotificationItem } from "../../shared/notify.ts";
import { SendRows } from "../feedback/SendRows.tsx";
import { useSendFeed } from "../feedback/SendFeed.tsx";
import { HelpButton } from "../help/HelpButton.tsx";
import { Close } from "../icons/index.ts";
import { Icon } from "../icons/Icon.tsx";
import { createClock } from "../poll/clock.ts";
import { BellRow } from "./BellRow.tsx";
import { desktopState, type DesktopState } from "./desktop.ts";
import { matchToast, type ToastBatch } from "./matchToast.ts";
import { requestOpenBell } from "./openBell.ts";
import type { BellFeed } from "./useBellFeed.ts";

const MAX_SHOWN = 3;
const TICK_MS = 30_000;
const FIRST_MS = 5000;
const LEAVE_MS = 1000;

interface Shown {
  toast: ToastBatch;
  items: NotificationItem[];
  now: string;
}

export function GateTip(props: { toast: ToastBatch | null; feed?: BellFeed | undefined; permission?: DesktopState; hideDesktopAllow?: boolean }): ReactNode {
  const { toast, feed, hideDesktopAllow = false } = props;
  const sendFeed = useSendFeed();
  const [perm, setPerm] = useState<DesktopState>(props.permission ?? desktopState());
  const [shown, setShown] = useState<Shown | null>(null);
  // 記下被關掉的那一批；下一批新到是另一個物件，會取代它。
  const [dismissed, setDismissed] = useState<ToastBatch | null>(null);
  const [tick, setTick] = useState(0);
  const latest = feed?.latest;

  // 新批一到取一次。同一個物件不重取；被新批取代就中斷舊的請求。失敗不畫。沒給 feed 就只畫上段。
  useEffect(() => {
    setShown(null);
    if (toast === null || latest === undefined) return;
    const ctl = new AbortController();
    latest(ctl.signal).then(
      (page) => {
        if (ctl.signal.aborted) return;
        setShown({ toast, items: matchToast(toast, page.items), now: page.now });
      },
      () => {
        // 取資料失敗：不畫提示。紅點、標題、桌面通知不受影響。
      },
    );
    return () => ctl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [toast]);

  // 多久以前：server 的 now 對齊，performance.now() 往前走，每 30 秒重算。不讀瀏覽器的時鐘。
  const clock = useMemo(() => createClock(1), []);
  const serverNow = shown?.now ?? null;
  useEffect(() => {
    if (serverNow !== null) clock.sync(serverNow, performance.now());
    setTick((t) => t + 1);
  }, [clock, serverNow]);
  const open = shown !== null && shown.items.length > 0 && dismissed !== shown.toast;
  useEffect(() => {
    if (!open) return;
    const id = window.setInterval(() => setTick((t) => t + 1), TICK_MS);
    return () => window.clearInterval(id);
  }, [open]);
  // 自動關閉：游標或焦點在提示上就不計時。狀態記的是哪一批，換批自然失效，從 5 秒重算。
  const [hoverOf, setHoverOf] = useState<ToastBatch | null>(null);
  const [focusOf, setFocusOf] = useState<ToastBatch | null>(null);
  const leftOnce = useRef<ToastBatch | null>(null);
  const stay = toast !== null && (hoverOf === toast || focusOf === toast);
  useEffect(() => {
    if (!open || toast === null) return;
    if (stay) {
      leftOnce.current = toast;
      return;
    }
    const id = window.setTimeout(() => setDismissed(toast), leftOnce.current === toast ? LEAVE_MS : FIRST_MS);
    return () => window.clearTimeout(id);
  }, [open, toast, stay]);
  const now = useMemo(
    () => clock.read(performance.now()) ?? serverNow ?? "",
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [clock, serverNow, tick],
  );

  const sendRows = sendFeed.rows();
  const factoryOpen = open && shown !== null && toast !== null && shown.toast === toast;
  if (!factoryOpen && sendRows.length === 0) return null;

  const items = factoryOpen && shown !== null ? shown.items : [];
  const more = items.length - MAX_SHOWN;
  const allow = (): void => {
    void Notification.requestPermission().then(() => setPerm(desktopState()));
  };
  const closeAll = (): void => {
    if (toast !== null) setDismissed(toast);
    sendFeed.dismissAll();
  };

  return (
    <div
      className="gate-tip"
      role="status"
      onMouseEnter={() => setHoverOf(toast)}
      onMouseLeave={() => setHoverOf(null)}
      onFocus={() => setFocusOf(toast)}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setFocusOf(null);
      }}
    >
      <div className="gate-tip-head">
        <b>新通知</b>
        {items.length >= 2 ? <span className="gate-tip-count">{items.length} 筆</span> : null}
        <UnstyledButton type="button" className="gate-tip-close" aria-label="關閉" onClick={closeAll}>
          <Icon of={Close} size={18} />
        </UnstyledButton>
      </div>
      {sendRows.length > 0 ? (
        <section className="gate-tip-section" data-section="sent">
          <div className="gate-tip-sub">
            <b>你送出的</b>
            <HelpButton block="你送出的" />
          </div>
          <SendRows rows={sendRows} onDismiss={sendFeed.dismiss} />
        </section>
      ) : null}
      {factoryOpen && feed !== undefined ? (
        <section className="gate-tip-section" data-section="factory">
          <div className="gate-tip-sub">
            <b>工廠來的</b>
          </div>
          <div className="gate-tip-rows">
            {items.slice(0, MAX_SHOWN).map((it) => (
              <BellRow key={it.id} item={it} read={feed.read} now={now} onOpen={feed.mark} fresh />
            ))}
          </div>
        </section>
      ) : null}
      {factoryOpen && more > 0 ? (
        <UnstyledButton type="button" className="gate-tip-more" onClick={requestOpenBell}>
          還有 {more} 筆
        </UnstyledButton>
      ) : null}
      {!factoryOpen || perm === "granted" || hideDesktopAllow ? null : (
        <div className="gate-tip-foot">
          {perm === "denied" ? (
            <span>瀏覽器已拒絕桌面通知。分頁標題與頁內提示仍然有效</span>
          ) : (
            <>
              <span>控制台沒開在前面也想知道？</span>
              <UnstyledButton type="button" className="gate-tip-btn" onClick={allow}>
                允許桌面通知
              </UnstyledButton>
            </>
          )}
        </div>
      )}
    </div>
  );
}
