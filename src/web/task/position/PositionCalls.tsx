import { Button, List, UnstyledButton } from "@mantine/core";
import { useState, type ReactNode, type RefObject } from "react";
import type { RunCall, RunRecord } from "../../../shared/run-record.ts";
import { formatClock, formatDuration } from "../run/callCost.ts";
import { rawTarget } from "../run/callText.ts";
import { laterOf } from "../run/laterPass.ts";
import { mergeSaid, type Merged } from "../run/RunCalls.tsx";
import { SaidRow, saidRowsOf } from "../run/SaidRow.tsx";
import css from "./position.module.css";

// 定位畫面的動作清單。一列：開始時間、工具名、花多久，下面是指令或目標。一打開全部收著，失敗的也是。

export interface PositionCall {
  // 那一輪第幾個 tool_use，從 1 起。帶位置的網址用的就是它。
  index: number;
  call: RunCall;
}

export function callsOf(record: RunRecord): PositionCall[] {
  return record.steps.flatMap((s) => s.calls).map((call, i) => ({ index: i + 1, call }));
}

// 「N 個動作・M 個失敗」。失敗數跟任務頁總覽行同一個算法：被擋的、後來過了的不算。
export function CountLine({ record }: { record: RunRecord }): ReactNode {
  const calls = callsOf(record).map((c) => c.call);
  const failed = laterOf(calls).filter((l) => l.kind === "failed").length;
  return (
    <p className={css.count} data-part="count">
      {`${calls.length} 個動作${failed > 0 ? `・${failed} 個失敗` : ""}`}
    </p>
  );
}

const MARK: Partial<Record<RunCall["status"], string>> = { failed: "失敗", blocked: "被擋" };

function Row({
  item,
  open,
  onToggle,
  framed,
  warn,
}: {
  item: PositionCall;
  open: boolean;
  onToggle: () => void;
  framed: RefObject<HTMLElement | null> | null;
  // 花多久用提醒色（花最久的那幾列）。
  warn: boolean;
}): ReactNode {
  const { call, index } = item;
  return (
    <li
      className={framed === null ? css.row : `${css.row} ${css.framed}`}
      data-call={index}
      data-status={call.status}
      {...(framed === null ? {} : { "data-framed": "true", ref: framed as RefObject<HTMLLIElement | null> })}
    >
      <UnstyledButton className={css.line} aria-expanded={open} onClick={onToggle}>
        <span className={css.time}>{formatClock(call.started_at_ms)}</span>
        <span className={css.name}>{call.name}</span>
        <span className={css.mark}>{MARK[call.status] ?? ""}</span>
        <span className={css.duration} data-part="duration" {...(warn ? { "data-warn": "true" } : {})}>
          {formatDuration(call.duration_ms, call.status === "pending")}
        </span>
        <span className={css.target} data-part="target">
          {rawTarget(call)}
        </span>
      </UnstyledButton>
      {open ? (
        <div className={css.body} data-part="body">
          <pre className={css.full}>{call.input}</pre>
          {call.error === null ? null : <pre className={css.error}>{call.error.kind === "text" ? call.error.text : "沒有存錯誤訊息"}</pre>}
        </div>
      ) : null}
    </li>
  );
}

export function CallList({
  items,
  framed = null,
  frameRef,
  warn = false,
}: {
  items: Merged<PositionCall>[];
  // 要框第幾個動作。
  framed?: number | null;
  frameRef?: RefObject<HTMLElement | null>;
  warn?: boolean;
}): ReactNode {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = (id: string): void =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  return (
    <List type="ordered" listStyleType="none" className="run-call-list">
      {items.map((it) =>
        it.kind === "call" ? (
          <Row
            key={`call-${it.row.index}`}
            item={it.row}
            open={open.has(`call-${it.row.index}`)}
            onToggle={() => toggle(`call-${it.row.index}`)}
            framed={framed === it.row.index ? (frameRef ?? null) : null}
            warn={warn}
          />
        ) : (
          <SaidRow key={`said-${it.row.index}`} row={it.row} open={open.has(`said-${it.row.index}`)} onToggle={() => toggle(`said-${it.row.index}`)} />
        ),
      )}
    </List>
  );
}

// 整輪的全部動作，由舊到新，工人中途說的話插在中間。
export function AllCalls({ record, framed, frameRef }: { record: RunRecord; framed?: number | null; frameRef?: RefObject<HTMLElement | null> }): ReactNode {
  return <CallList items={mergeSaid(callsOf(record), saidRowsOf(record))} framed={framed ?? null} {...(frameRef === undefined ? {} : { frameRef })} />;
}

// 收著的一段，點一下展開。
export function Fold({ show, hide, children }: { show: string; hide: string; children: ReactNode }): ReactNode {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button type="button" variant="default" size="sm" className={css.fold} aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? hide : show}
      </Button>
      {open ? children : null}
    </>
  );
}
