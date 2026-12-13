import { useState, type ReactNode } from "react";
import { SHOWCASE } from "../showcase/flag.ts";
import type { PollStatus } from "./usePoll.ts";
import { usePageVisible } from "./visibility.ts";

// 首頁頂端列下緣的倒數進度條：從滿縮到空，縮到空就是重讀的時候。
// 重讀中停在空；回應回來（成功失敗都算，status 離開 reading）換一個 key 重掛，從滿重跑。
// 純 CSS 動畫，沒有計時器，不碰請求。沒有文字，螢幕閱讀器不念。
export function PollBar({ status, intervalMs }: { status: PollStatus; intervalMs: number }): ReactNode {
  const visible = usePageVisible();
  const [prev, setPrev] = useState(status);
  const [round, setRound] = useState(0);
  if (prev !== status) {
    setPrev(status);
    if (prev === "reading") setRound(round + 1);
  }
  if (SHOWCASE || status === "off") return null;
  const reading = status === "reading";
  return (
    <div className="poll-bar" aria-hidden="true">
      <div
        key={`${round}:${intervalMs}`}
        className={reading ? "poll-bar-fill is-empty" : visible ? "poll-bar-fill" : "poll-bar-fill is-paused"}
        style={reading ? undefined : { animationDuration: `${intervalMs}ms` }}
      />
    </div>
  );
}
