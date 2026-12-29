import { Button, List, UnstyledButton } from "@mantine/core";
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import type { RunCall, RunRecord } from "../../../shared/run-record.ts";
import { Icon } from "../../icons/Icon.tsx";
import { Done } from "../../icons/index.ts";
import { formatClock, formatDuration } from "../run/callCost.ts";
import { rawTarget } from "../run/callText.ts";
import { LaterLine, type RowLink } from "../run/CallRow.tsx";
import { laterOf, type RowKind } from "../run/laterPass.ts";
import { FRAME_MS, mergeSaid, type Merged } from "../run/RunCalls.tsx";
import { SaidRow, saidRowsOf } from "../run/SaidRow.tsx";
import css from "./position.module.css";

// 定位畫面的動作清單。一列：開始時間、工具名、花多久，下面是指令或目標。一打開全部收著，失敗的也是。
// 沒過、後來過了的分法跟執行紀錄一樣（specs/run-log-later-passed 6.1）。

export interface PositionCall {
  // 那一輪第幾個 tool_use，從 1 起。帶位置的網址用的就是它。
  index: number;
  call: RunCall;
}

// 要捲到第幾個動作。每點一次是一個新物件，同一列再點一次照樣捲。
export interface Jump {
  index: number;
}

export function callsOf(record: RunRecord): PositionCall[] {
  return record.steps.flatMap((s) => s.calls).map((call, i) => ({ index: i + 1, call }));
}

// 「N 個動作・M 個失敗・K 個後來過了」。跟任務頁總覽行同一個算法：「失敗」不含被擋的、後來過了的。
export function CountLine({ record }: { record: RunRecord }): ReactNode {
  const calls = callsOf(record).map((c) => c.call);
  const kinds = laterOf(calls).map((l) => l.kind);
  const failed = kinds.filter((k) => k === "failed").length;
  const later = kinds.filter((k) => k === "later").length;
  return (
    <p className={css.count} data-part="count">
      {`${calls.length} 個動作${failed > 0 ? `・${failed} 個失敗` : ""}`}
      {later > 0 ? (
        <>
          ・<span className={css.laterCount}>{`${later} 個後來過了`}</span>
        </>
      ) : null}
    </p>
  );
}

const MARK: Partial<Record<RunCall["status"], string>> = { failed: "失敗", blocked: "被擋" };

function Row({
  item,
  kind,
  links,
  open,
  onToggle,
  onJump,
  framed,
  hit,
  warn,
}: {
  item: PositionCall;
  kind: RowKind;
  links: RowLink[];
  open: boolean;
  onToggle: () => void;
  onJump: (index: number) => void;
  framed: RefObject<HTMLElement | null> | null;
  // 剛跳到這一列：短暫框起來。
  hit: boolean;
  // 花多久用提醒色（花最久的那幾列）。
  warn: boolean;
}): ReactNode {
  const { call, index } = item;
  return (
    <li
      className={framed === null ? css.row : `${css.row} ${css.framed}`}
      data-call={index}
      data-status={kind === "later" || kind === "passed" ? kind : call.status}
      data-hit={hit ? "true" : undefined}
      {...(framed === null ? {} : { "data-framed": "true", ref: framed as RefObject<HTMLLIElement | null> })}
    >
      <UnstyledButton className={css.line} aria-expanded={open} onClick={onToggle}>
        <span className={css.time}>{formatClock(call.started_at_ms)}</span>
        <span className={css.name}>{call.name}</span>
        <span className={css.mark} data-part="mark">
          {kind === "later" ? (
            "沒過，後來過了"
          ) : kind === "passed" ? (
            <>
              <Icon of={Done} size={14} /> 過了，前面 {links.length} 次沒過
            </>
          ) : (
            (MARK[call.status] ?? "")
          )}
        </span>
        <span className={css.duration} data-part="duration" {...(warn ? { "data-warn": "true" } : {})}>
          {formatDuration(call.duration_ms, call.status === "pending")}
        </span>
        <span className={css.target} data-part="target">
          {rawTarget(call)}
        </span>
      </UnstyledButton>
      {open ? (
        <div className={css.body} data-part="body">
          <LaterLine kind={kind} links={links} onJump={onJump} lineClass={css.next} jumpClass={css.jump} />
          <pre className={css.full}>{call.input}</pre>
          {call.error === null ? null : <pre className={css.error}>{call.error.kind === "text" ? call.error.text : "沒有存錯誤訊息"}</pre>}
        </div>
      ) : null}
    </li>
  );
}

export function CallList({
  items,
  all,
  framed = null,
  frameRef,
  warn = false,
  jump = null,
  onOutside,
}: {
  items: Merged<PositionCall>[];
  // 整輪的全部動作。items 可能只是其中幾個，分列要看整輪。
  all: PositionCall[];
  // 要框第幾個動作。
  framed?: number | null;
  frameRef?: RefObject<HTMLElement | null>;
  warn?: boolean;
  // 別的清單要這一份捲到哪一列。
  jump?: Jump | null;
  // 要跳的那一列不在這一份清單裡。
  onOutside?: (index: number) => void;
}): ReactNode {
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const [goal, setGoal] = useState<Jump | null>(jump);
  const listRef = useRef<HTMLOListElement | null>(null);
  const later = laterOf(all.map((c) => c.call));
  const toggle = (id: string): void =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  useEffect(() => {
    if (jump !== null) setGoal(jump);
  }, [jump]);

  useEffect(() => {
    if (goal === null) return;
    listRef.current?.querySelector(`[data-call="${goal.index}"]`)?.scrollIntoView({ block: "center" });
    const timer = window.setTimeout(() => setGoal(null), FRAME_MS);
    return () => window.clearTimeout(timer);
  }, [goal]);

  const jumpTo = (index: number): void => {
    if (items.some((it) => it.kind === "call" && it.row.index === index)) setGoal({ index });
    else onOutside?.(index);
  };

  const renderRow = (item: PositionCall): ReactNode => {
    const { kind, passedAt, failedBefore } = later[item.index - 1]!;
    // laterOf 的位置從 0 起，data-call 從 1 起。
    const links = (passedAt === null ? failedBefore : [passedAt]).map((i) => ({ index: i + 1, at_ms: all[i]!.call.started_at_ms }));
    const id = `call-${item.index}`;
    return (
      <Row
        key={id}
        item={item}
        kind={kind}
        links={links}
        open={open.has(id)}
        onToggle={() => toggle(id)}
        onJump={jumpTo}
        framed={framed === item.index ? (frameRef ?? null) : null}
        hit={goal?.index === item.index}
        warn={warn}
      />
    );
  };

  return (
    <List ref={listRef} type="ordered" listStyleType="none" className="run-call-list">
      {items.map((it) =>
        it.kind === "call" ? (
          renderRow(it.row)
        ) : (
          <SaidRow key={`said-${it.row.index}`} row={it.row} open={open.has(`said-${it.row.index}`)} onToggle={() => toggle(`said-${it.row.index}`)} />
        ),
      )}
    </List>
  );
}

// 整輪的全部動作，由舊到新，工人中途說的話插在中間。
export function AllCalls({
  record,
  framed,
  frameRef,
  jump,
}: {
  record: RunRecord;
  framed?: number | null;
  frameRef?: RefObject<HTMLElement | null>;
  jump?: Jump | null;
}): ReactNode {
  const calls = callsOf(record);
  return (
    <CallList items={mergeSaid(calls, saidRowsOf(record))} all={calls} framed={framed ?? null} jump={jump ?? null} {...(frameRef === undefined ? {} : { frameRef })} />
  );
}

// 收著的一段，點一下展開。要從外面打開就傳 state。
export function Fold({
  show,
  hide,
  children,
  state,
}: {
  show: string;
  hide: string;
  children: ReactNode;
  state?: { open: boolean; onToggle: () => void };
}): ReactNode {
  const [own, setOwn] = useState(false);
  const { open, onToggle } = state ?? { open: own, onToggle: () => setOwn(!own) };
  return (
    <>
      <Button type="button" variant="default" size="sm" className={css.fold} aria-expanded={open} onClick={onToggle}>
        {open ? hide : show}
      </Button>
      {open ? children : null}
    </>
  );
}
