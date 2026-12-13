// 桌面通知的封裝。只帶任務編號、任務標題與關卡名。
import type { PendingGate } from "../../shared/gate-notify.ts";
import { NOTIFY_AUTO_NAME } from "../state/AutoMark.tsx";

export type DesktopState = "granted" | "default" | "denied" | "unsupported";

export function desktopState(): DesktopState {
  const N = (globalThis as { Notification?: { permission?: string } }).Notification;
  if (!N) return "unsupported";
  const p = N.permission;
  return p === "granted" || p === "default" || p === "denied" ? p : "unsupported";
}

// 一批一則。失敗不往外丟，頁內提示照樣有。
export function sendDesktop(batch: PendingGate[]): void {
  if (batch.length === 0 || desktopState() !== "granted") return;
  try {
    const first = batch[0]!;
    const one = batch.length === 1;
    const mark = (g: PendingGate): string => (g.handling === "auto" ? `（${NOTIFY_AUTO_NAME}）` : "");
    const title = one ? `#${first.number} 到了${first.gate}${mark(first)}` : `${batch.length} 筆任務在等你`;
    const body = one
      ? first.title
      : batch
          .slice(0, 3)
          .map((g) => `#${g.number} ${g.gate}${mark(g)}`)
          .join("\n");
    const n = new Notification(title, {
      body,
      tag: one ? `gate-${first.key}` : "gate-batch",
      silent: true,
    });
    n.onclick = () => {
      window.focus();
      if (one) window.location.hash = `#/task/${first.number}`;
    };
  } catch {
    // 桌面通知建構失敗：不影響頁內提示。
  }
}
