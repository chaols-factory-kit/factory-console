import { Text } from "@mantine/core";
import { useState, type ReactNode } from "react";
import { sendAction } from "../api.ts";
import { SHOWCASE } from "../showcase/flag.ts";

// 成功才重讀畫面。預設是整頁重讀，因為控制台不存狀態。
export const reloadPage = (): void => window.location.reload();

// 送出之後顯示「送出中」。失敗原樣顯示原因，畫面維持送出前的樣子。
export function useSend(onDone: () => void = reloadPage): {
  pending: boolean;
  error: string | null;
  send: (path: string, body: unknown) => Promise<void>;
} {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const send = async (path: string, body: unknown): Promise<void> => {
    if (SHOWCASE) return;
    setError(null);
    const r = await sendAction(path, body, { onPending: setPending });
    if (r.ok) onDone();
    else setError(r.error);
  };
  return { pending, error, send };
}

export function SendStatus({ pending, error }: { pending: boolean; error: string | null }): ReactNode {
  return (
    <>
      {pending ? <Text span className="sending">送出中</Text> : null}
      {error ? <Text c="red" className="send-error" role="alert">送出失敗：{error}</Text> : null}
    </>
  );
}
