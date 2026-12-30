import { Text } from "@mantine/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { EventResult } from "../../shared/model.ts";
import { sendAction } from "../api.ts";
import { SHOWCASE } from "../showcase/flag.ts";
import type { ActionButtonState } from "../feedback/ActionButton.tsx";
import { useRefreshTask } from "../feedback/RefreshTask.tsx";
import { useSendFeed, type SendMeta } from "../feedback/SendFeed.tsx";
import { markBlocked } from "../merging/blocked.ts";
import { beginDecision, lockButton, settleButton, settleDecision, useButtonLock, type Signature } from "./sentDecision.ts";
import { useRowLock } from "../feedback/useRowLock.ts";

// 沒給 meta 的舊呼叫端才用整頁重讀。給了 meta 的走單筆重抓（refreshTask）。
export const reloadPage = (): void => window.location.reload();

// 結果字樣停留到重抓完成為止；重抓完成之後按鈕還在，再停 2 秒回到原本的標籤。
// 決定動作（decision）另外有按鈕鎖：新資料到之前不回到可以按。
export const OK_HOLD_MS = 2000;

const NO_SIGNATURE: Signature = { box: null, since: null };

// 送出之後顯示「已送出」。失敗原樣顯示在右上角的卡裡，不在按鈕旁。
// 第三個參數 meta 選填：給了，就登記進送出紀錄，並用 group 鎖住同一排；沒給，行為與以前相同。
export interface UseSendMeta extends SendMeta {
  group?: string;
  // 七種決定動作才設。看到才記進「已送出的決定」；沒設的行為不變。
  decision?: boolean;
  // 按下那一刻該筆的 place。decision 時用來判放手。沒給就記成 null。
  seenAt?: Signature;
  // 按的是哪一排。下一筆那一條只畫在這一排。沒給是 main（中欄與手機）。
  anchor?: string;
}

// 成功之後做的事。拿得到伺服器回的結果（例如合併回「已進佇列」）。
export type DoneFn = (r?: EventResult) => void | Promise<void>;

export function useSend(
  onDone: DoneFn | undefined,
  meta: UseSendMeta,
  // 測試或呼叫端換掉送出的那一步。沒給就是 sendAction。
  transport?: (path: string, body: unknown) => Promise<EventResult>,
): {
  pending: boolean;
  error: string | null;
  // over：同一個 hook 底下有好幾顆按鈕時，每顆各自的 actionKey、label、doneLabel。
  send: (path: string, body: unknown, over?: Partial<UseSendMeta>) => Promise<void>;
  // 同一排有別的按鈕在送出中，而且不是自己。
  locked: boolean;
  // 這一顆按鈕現在是哪個樣子。沒給 actionKey 就用 meta 的。
  stateOf: (actionKey?: string) => ActionButtonState;
} {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [active, setActive] = useState<{ key: string; phase: "sent" | "ok" } | null>(null);
  const feed = useSendFeed();
  const lock = useRowLock(meta?.group);
  const buttonLock = useButtonLock(meta?.decision === true ? meta.task : null, meta?.seenAt ?? NO_SIGNATURE);
  const refresh = useRefreshTask();
  const mounted = useRef(true);
  const hold = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
      if (hold.current !== null) clearTimeout(hold.current);
    };
  }, []);
  const send = async (path: string, body: unknown, over?: Partial<UseSendMeta>): Promise<void> => {
    if (SHOWCASE) return;
    setError(null);
    const m: UseSendMeta = { ...meta, ...over };
    const id = feed.begin(m);
    lock.hold();
    // 同一個同步的 tick 內就是已送出。
    setPending(true);
    setActive({ key: m.actionKey, phase: "sent" });
    const decided = m.decision === true && m.task !== null ? m.task : null;
    if (decided !== null) {
      beginDecision(decided, m.seenAt ?? NO_SIGNATURE, m.doneLabel, m.anchor);
      lockButton(m.actionKey, decided, m.seenAt ?? NO_SIGNATURE);
    }
    const fail = (reason: string): void => {
      if (decided !== null) {
        settleDecision(decided, false);
        settleButton(m.actionKey, false);
      }
      feed.settle(id, { ok: false, error: reason });
      setPending(false);
      setActive(null);
      lock.release();
    };
    try {
      const r = await (transport ?? sendAction)(path, body);
      if (!r.ok) {
        fail(r.error);
        // 已經在合併佇列裡所以沒送：畫面是舊的，記下來並馬上重讀，不等輪詢。
        if (r.in_queue === true && m.task !== null) {
          markBlocked(m.task);
          void refresh(m.task, { now: true });
        }
        return;
      }
      if (decided !== null) {
        settleDecision(decided, true);
        settleButton(m.actionKey, true);
      }
      feed.settle(id, { ok: true });
      setPending(false);
      setActive({ key: m.actionKey, phase: "ok" });
      try {
        await (onDone ?? (() => (m.task === null ? undefined : refresh(m.task))))(r);
      } catch {
        // 動作已經成功。重抓或 onDone 的錯不算送出失敗，下一次輪詢會補上。
      }
      lock.release();
      if (mounted.current) {
        hold.current = setTimeout(() => {
          hold.current = null;
          if (mounted.current) setActive(null);
        }, OK_HOLD_MS);
      }
    } catch (e) {
      fail(e instanceof Error ? e.message : String(e));
    }
  };
  const stateOf = (actionKey?: string): ActionButtonState => {
    const key = actionKey ?? meta?.actionKey;
    if (active !== null) return active.key === key ? active.phase : "locked";
    return buttonLock(key ?? "") ?? (lock.locked ? "locked" : "idle");
  };
  return { pending, error, send, locked: lock.locked && !pending, stateOf };
}

export function SendStatus({ pending, error }: { pending: boolean; error: string | null }): ReactNode {
  return (
    <>
      {pending ? <Text span className="sending">送出中</Text> : null}
      {error ? <Text c="red" className="send-error" role="alert">送出失敗：{error}</Text> : null}
    </>
  );
}
