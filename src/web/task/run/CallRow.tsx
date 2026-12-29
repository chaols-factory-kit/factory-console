import { UnstyledButton } from "@mantine/core";
import { Fragment, type ReactNode } from "react";
import { Icon } from "../../icons/Icon.tsx";
import { Blocked, Done, Failed } from "../../icons/index.ts";
import type { RunCall } from "../../../shared/run-record.ts";
import { describeCall } from "./callText.ts";
import { formatClock, formatCostShort, formatDuration, isCostly, isSlow } from "./callCost.ts";
import type { RowKind } from "./laterPass.ts";

// 一列：開始時間、動詞、目標、狀態、花多久、費用。沒有編號。
// 狀態是失敗、被擋、「沒過，後來過了」或「過了，前面 N 次沒過」；後兩種點開多一行，時間可以點。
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

// 點開多一行裡的一個時間：跳到第 index 個動作。
export interface RowLink {
  index: number;
  at_ms: number | null;
}

function StatusMark({ call, kind, links }: { call: RunCall; kind: RowKind; links: RowLink[] }): ReactNode {
  if (kind === "later") {
    return <span className="run-call-mark run-call-note">沒過，後來過了</span>;
  }
  if (kind === "passed") {
    return (
      <span className="run-call-mark run-call-note">
        <Icon of={Done} size={14} /> 過了，前面 {links.length} 次沒過
      </span>
    );
  }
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

// 定位畫面共用，樣式類別換成它自己的。
export function LaterLine({
  kind,
  links,
  onJump,
  lineClass = "run-call-next",
  jumpClass = "run-jump run-num",
}: {
  kind: RowKind;
  links: RowLink[];
  onJump: (index: number) => void;
  lineClass?: string;
  jumpClass?: string;
}): ReactNode {
  if (kind !== "later" && kind !== "passed") return null;
  const times = links.map((l, i) => (
    <Fragment key={l.index}>
      {i > 0 ? "、" : null}
      <UnstyledButton className={jumpClass} onClick={() => onJump(l.index)}>
        {formatClock(l.at_ms) || "那一次"}
      </UnstyledButton>
    </Fragment>
  ));
  return (
    <p className={lineClass} data-part="next">
      {kind === "later" ? <>後來在 {times} 過了</> : <>前面沒過的：{times}</>}
    </p>
  );
}

export function CallRow({
  row,
  kind,
  links,
  open,
  framed,
  onToggle,
  onJump,
}: {
  row: CallRowData;
  kind: RowKind;
  links: RowLink[];
  open: boolean;
  // 剛跳到這一列：短暫框起來。
  framed: boolean;
  onToggle: () => void;
  onJump: (index: number) => void;
}): ReactNode {
  const { call, cost, tokenLine } = row;
  const { verb, target } = describeCall(call);
  const pending = call.status === "pending";
  const duration = formatDuration(call.duration_ms, pending);
  return (
    <li className="run-call" data-status={kind === "later" || kind === "passed" ? kind : call.status} data-row={row.index} data-hit={framed ? "true" : undefined}>
      <UnstyledButton className="run-call-head" aria-expanded={open} onClick={onToggle}>
        <span className="run-call-time run-num">{formatClock(call.started_at_ms)}</span>
        <span className="run-call-verb">{verb}</span>
        <span className="run-call-target">{target}</span>
        <StatusMark call={call} kind={kind} links={links} />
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
          <LaterLine kind={kind} links={links} onJump={onJump} />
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
