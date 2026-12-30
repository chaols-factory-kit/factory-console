// 「啟動外迴圈」：電腦的動作選單與手機的更多頁共用。specs/outer-loop-page/design.md 第 6 節「入口與紀錄頁」。
import { useEffect, useState } from "react";
import type { OuterLoopResponse } from "../../shared/outer-loop.ts";
import { useSend } from "../actions/common.tsx";
import { formatTime } from "../time.ts";
import { useOuterStatusContext } from "./OuterStatusContext.tsx";
import { readOuterLoop } from "./useOuterLoop.ts";

export interface OuterStart {
  // 按鈕下面那一行小字。
  note: string;
  disabled: boolean;
  start: () => void;
}

function noteOf(res: OuterLoopResponse | null): string {
  if (res === null) return "讀取中";
  if (!res.ok) return `讀不到外迴圈：${res.reason}`;
  const last = res.view.last_started;
  return last === null ? "還沒跑過" : `上次 ${formatTime(last).slice(5, 10)}，到期會自動跑`;
}

// open：選單或更多頁現在開著。每打開一次讀一次，不輪詢。page：送出成功後打開的網址。
export function useOuterStart(open: boolean, page: "#/outer-loop" | "#/m/outer-loop"): OuterStart {
  const [res, setRes] = useState<OuterLoopResponse | null>(null);
  useEffect(() => {
    if (!open) return;
    const ctl = new AbortController();
    void readOuterLoop(ctl.signal).then((r) => {
      if (!ctl.signal.aborted) setRes(r);
    });
    // 收起就丟掉，下次打開不拿舊的來判能不能按。
    return () => {
      ctl.abort();
      setRes(null);
    };
  }, [open]);
  const { refresh } = useOuterStatusContext();
  const { pending, send } = useSend(
    () => {
      // 頁首的 icon 換成新那一次的，不等下一個 10 秒。
      refresh();
      window.location.hash = page;
    },
    { task: null, actionKey: "outer-loop:start", label: "啟動外迴圈", doneLabel: "啟動外迴圈已送出" },
  );
  const disabled = pending || res === null || !res.ok || !res.view.can_start;
  return {
    note: noteOf(res),
    disabled,
    start: () => {
      if (!disabled) void send("/api/outer-loop/start", {});
    },
  };
}
