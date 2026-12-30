import { useRef, useState } from "react";
import { useSend } from "../actions/common.tsx";
import { sendAction } from "../api.ts";
import { SHOWCASE } from "../showcase/flag.ts";
import { useOuterStatusContext } from "./OuterStatusContext.tsx";

// 外迴圈卡片上的送出。一張卡一個：送出中整張卡的按鈕不能按，失敗的原因寫在那一張卡上。
export function useOuterSend(
  task: number | null,
  key: string,
): { pending: boolean; error: string | null; post: (path: string, body: unknown, label: string, onSent: () => void) => void } {
  // useSend 失敗時只把原因交給右上角的紀錄，不留在 hook 裡；這裡接住路由回的原因。
  const [error, setError] = useState<string | null>(null);
  // send 不回結果，成功的那一步在送出裡做。
  const sent = useRef<() => void>(() => {});
  const { refresh } = useOuterStatusContext();
  const { send, pending } = useSend(undefined, { task, actionKey: `${task}:${key}`, label: key, doneLabel: "已送出" }, async (path, body) => {
    setError(null);
    if (SHOWCASE) return { ok: false, error: "展示版不送出" };
    try {
      const r = await sendAction(path, body);
      if (r.ok) {
        sent.current();
        refresh();
      } else setError(r.error);
      return r;
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      throw e;
    }
  });
  const post = (path: string, body: unknown, label: string, onSent: () => void): void => {
    sent.current = onSent;
    void send(path, body, { label });
  };
  return { pending, error, post };
}
