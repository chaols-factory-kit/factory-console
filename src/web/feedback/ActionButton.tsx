import { Button } from "@mantine/core";
import type { ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import { Done } from "../icons/index.ts";
import css from "./ActionButton.module.css";

// 動作按鈕的四個樣子（docs/design/action-feedback/mock.html）。
// idle：還沒按。sent：按下去那一刻，綠底（打勾圖示加「已送出」），不轉圈。
// ok：結果回來了，顯示結果字樣。locked：同一排的其他按鈕，變灰。
export type ActionButtonState = "idle" | "sent" | "ok" | "locked";

export const SENT_TEXT = "已送出";

export function ActionButton({
  state = "idle",
  label,
  doneLabel,
  primary = false,
  onClick,
  actionKey,
  icon,
  type = "button",
  disabled = false,
  decide = false,
}: {
  /** 決定按鈕：跟待裁決頁「送出回答」一樣大（高 44px、寬至少 9em） */
  decide?: boolean;
  /** 還沒按的時候放在字前面的圖示 */
  icon?: ReactNode;
  type?: "button" | "submit";
  /** 這顆按鈕自己的條件不成立（例如沒填字）。只在 idle 有意義 */
  disabled?: boolean;
  /** 同 useSend 的 meta.actionKey。失敗列的連結用它找回這顆按鈕 */
  actionKey?: string;
  state?: ActionButtonState;
  label: ReactNode;
  /** 結果字樣，例如「已核准」。沒給就寫「完成」，前面都帶打勾圖示 */
  doneLabel?: string;
  /** 主要按鈕（紫底）。沒給是次要（白底） */
  primary?: boolean;
  onClick?: () => void;
}) {
  const done = state === "sent" || state === "ok";
  const text = state === "sent" ? SENT_TEXT : state === "ok" ? (doneLabel ?? "完成") : label;
  return (
    <Button
      className={`${css.btn} ${primary ? css.pri : css.sec} ${done ? css.sent : ""} ${state === "locked" ? css.off : ""}${decide ? ` ${css.decide}` : ""}`}
      data-state={state}
      data-action-key={actionKey}
      type={type}
      disabled={state !== "idle" || disabled}
      onClick={onClick}
      variant="default"
    >
      {!done && icon}
      {done && <Icon of={Done} size={14} />}
      {done ? " " : null}
      {text}
    </Button>
  );
}
