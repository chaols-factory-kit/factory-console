import { UnstyledButton } from "@mantine/core";
import type { ReactNode } from "react";
import { Icon } from "../../icons/Icon.tsx";
import { Blocked, Failed } from "../../icons/index.ts";
import type { RunCall } from "../../../shared/run-record.ts";
import { describeCall } from "./callText.ts";
import { formatClock, formatCostShort, formatDuration, isCostly, isSlow } from "./callCost.ts";

// 一列：開始時間、動詞、目標、失敗或被擋、花多久、費用。沒有編號。
// 讀不到的格留空，不猜。內容一律當純文字。

export interface CallRowData {
  // 攤平後的位置。只用來記「使用者翻過哪幾列」。
  index: number;
  call: RunCall;
  // 這個動作那一格的費用。一次回應有好幾個動作時只放在第一列；還在跑的那一輪是 null。
  cost: number | null;
  // 點開多一行的 token 字。讀不到是 null。
  tokenLine: string | null;
}

function StatusMark({ call }: { call: RunCall }): ReactNode {
  if (call.status === "failed") {
    return (
      <span className="run-call-mark">
        <Icon of={Failed} size={14} /> 失敗
      </span>
    );
  }
  if (call.status === "blocked") {
    return (
      <span className="run-call-mark">
        <Icon of={Blocked} size={14} /> 被擋
      </span>
    );
  }
  return <span className="run-call-mark" />;
}

export function CallRow({
  row,
  open,
  onToggle,
  rowRef,
}: {
  row: CallRowData;
  open: boolean;
  onToggle: () => void;
  rowRef?: ((el: HTMLLIElement | null) => void) | undefined;
}): ReactNode {
  const { call, cost, tokenLine } = row;
  const { verb, target } = describeCall(call);
  const pending = call.status === "pending";
  const duration = formatDuration(call.duration_ms, pending);
  return (
    <li className="run-call" data-status={call.status} ref={rowRef}>
      <UnstyledButton className="run-call-head" aria-expanded={open} onClick={onToggle}>
        <span className="run-call-time run-num">{formatClock(call.started_at_ms)}</span>
        <span className="run-call-verb">{verb}</span>
        <span className="run-call-target">{target}</span>
        <StatusMark call={call} />
        <span className="run-call-dur run-num" {...(isSlow(call.duration_ms) ? { "data-warn": "true" } : {})}>
          {pending ? <span className="run-call-spin" aria-hidden="true" /> : null}
          {duration}
        </span>
        <span className="run-call-cost run-num" {...(isCostly(cost) ? { "data-warn": "true" } : {})}>
          {formatCostShort(cost)}
        </span>
      </UnstyledButton>
      {open ? (
        <div className="run-call-body">
          {tokenLine === null ? null : <p className="run-call-tokens">{tokenLine}</p>}
          {call.input === "" ? null : <pre className="run-call-input">{call.input}</pre>}
          {call.error === null ? null : (
            <pre className="run-call-error">{call.error.kind === "text" ? call.error.text : "沒有存錯誤訊息"}</pre>
          )}
        </div>
      ) : null}
    </li>
  );
}
