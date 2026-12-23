import { Text } from "@mantine/core";
import { useState, type ReactNode } from "react";
import { sendAction } from "../api.ts";
import { SHOWCASE } from "../showcase/flag.ts";
import { useSendFeed, type SendMeta } from "../feedback/SendFeed.tsx";
import { useRowLock } from "../feedback/useRowLock.ts";

// 成功才重讀畫面。預設是整頁重讀，因為控制台不存狀態。
export const reloadPage = (): void => window.location.reload();

// 送出之後顯示「送出中」。失敗原樣顯示原因，畫面維持送出前的樣子。
// 第三個參數 meta 選填：給了，就登記進送出紀錄（失敗在右上角的卡裡，不在 error），
// 並用 group 鎖住同一排；沒給，行為與以前相同。
export interface UseSendMeta extends SendMeta {
  group?: string;
}

export function useSend(
  onDone: () => void = reloadPage,
  meta?: UseSendMeta,
): {
  pending: boolean;
  error: string | null;
  send: (path: string, body: unknown) => Promise<void>;
  // 同一排有別的按鈕在送出中，而且不是自己。
  locked: boolean;
} {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const feed = useSendFeed();
  const lock = useRowLock(meta?.group);
  const send = async (path: string, body: unknown): Promise<void> => {
    if (SHOWCASE) return;
    setError(null);
    if (meta === undefined) {
      const r = await sendAction(path, body, { onPending: setPending });
      if (r.ok) onDone();
      else setError(r.error);
      return;
    }
    const id = feed.begin(meta);
    lock.hold();
    // 同一個同步的 tick 內就是送出中。
    setPending(true);
    try {
      const r = await sendAction(path, body);
      if (r.ok) {
        feed.settle(id, { ok: true });
        setPending(false);
        lock.release();
        onDone();
      } else {
        feed.settle(id, { ok: false, error: r.error });
        setPending(false);
        lock.release();
      }
    } catch (e) {
      feed.settle(id, { ok: false, error: e instanceof Error ? e.message : String(e) });
      setPending(false);
      lock.release();
    }
  };
  return { pending, error, send, locked: lock.locked && !pending };
}

export function SendStatus({ pending, error }: { pending: boolean; error: string | null }): ReactNode {
  return (
    <>
      {pending ? <Text span className="sending">送出中</Text> : null}
      {error ? <Text c="red" className="send-error" role="alert">送出失敗：{error}</Text> : null}
    </>
  );
}
