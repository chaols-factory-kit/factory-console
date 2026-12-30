import { useState, type ReactNode, type RefObject } from "react";
import type { RunRecord } from "../../../shared/run-record.ts";
import { formatTokens, tokenTotal } from "../../../shared/run-text.ts";
import { AllCalls, CallList, callsOf, CountLine, Fold, type Jump, type PositionCall } from "./PositionCalls.tsx";
import css from "./position.module.css";

// 停在整輪：跑了多久與 token 兩個大數字框起來，寫平常與倍數；下面是花最久的 5 個動作。

const LONGEST = 5;

// 這三個外迴圈的來源清單也用（outer/SourceList）：清單與抽屜的數字寫法要一樣。
export function spanText(ms: number): string {
  const seconds = Math.round(ms / 1000);
  return seconds < 60 ? `${seconds} 秒` : `${Math.round(seconds / 60)} 分鐘`;
}

export function tokenText(n: number): string {
  return n >= 1_000_000 ? `${Math.round(n / 10_000).toLocaleString("en-US")} 萬` : formatTokens(n);
}

// 平常那一行。比值不到 2 不寫倍數。
export function usualText(value: number | null, typical: number | null, format: (n: number) => string): string | null {
  if (typical === null) return null;
  const usual = `平常 ${format(typical)}`;
  if (value === null || typical <= 0 || value / typical < 2) return usual;
  return `${usual}，約 ${Math.round(value / typical)} 倍`;
}

function Metric({
  part,
  label,
  value,
  typical,
  running,
  format,
}: {
  part: string;
  label: string;
  value: number | null;
  typical: number | null;
  running: boolean;
  format: (n: number) => string;
}): ReactNode {
  const note = running ? usualText(null, typical, format) : value === null ? null : usualText(value, typical, format);
  return (
    <div data-part={part}>
      <span className={css.label}>{label}</span>
      <span className={css.value} data-part="value">
        {running ? "還在算" : value === null ? "沒有紀錄" : format(value)}
      </span>
      {note === null ? null : (
        <span className={css.sub} data-part="note">
          {note}
        </span>
      )}
    </div>
  );
}

// 有花多久的裡面取最久的 5 個，再照開始時間由早到晚排。
function longestOf(calls: PositionCall[]): PositionCall[] {
  return calls
    .filter((c) => c.call.duration_ms !== null)
    .sort((a, b) => b.call.duration_ms! - a.call.duration_ms!)
    .slice(0, LONGEST)
    .sort((a, b) => (a.call.started_at_ms ?? 0) - (b.call.started_at_ms ?? 0) || a.index - b.index);
}

export function PositionTotal({
  record,
  durationMs,
  typical,
  frameRef,
}: {
  record: RunRecord;
  durationMs: number | null;
  typical: { duration_ms: number | null; tokens: number | null };
  frameRef: RefObject<HTMLElement | null>;
}): ReactNode {
  const running = record.alive === "running";
  const tokens = record.total?.tokens ?? null;
  const calls = callsOf(record);
  const longest = longestOf(calls);
  const [allOpen, setAllOpen] = useState(false);
  const [jump, setJump] = useState<Jump | null>(null);
  // 開合一次就丟掉上一次要跳的那一列，重新展開不再捲。
  const toggleAll = (): void => {
    setAllOpen(!allOpen);
    setJump(null);
  };
  // 花最久的清單裡沒有要跳的那一列：展開全部動作，捲到那一列。
  const jumpInAll = (index: number): void => {
    setAllOpen(true);
    setJump({ index });
  };
  return (
    <>
      <div className={`${css.totals} ${css.framed}`} data-part="totals" data-framed="true" ref={frameRef as RefObject<HTMLDivElement | null>}>
        <Metric part="metric-duration" label="跑了多久" value={durationMs} typical={typical.duration_ms} running={running} format={spanText} />
        <Metric part="metric-tokens" label="token" value={tokens === null ? null : tokenTotal(tokens)} typical={typical.tokens} running={running} format={tokenText} />
      </div>
      <CountLine record={record} />
      <h3 className={css.title}>花最久的 5 個動作</h3>
      {longest.length === 0 ? (
        <p className={css.count}>沒有動作時間</p>
      ) : (
        <div data-part="longest">
          <CallList items={longest.map((row) => ({ kind: "call" as const, row }))} all={calls} warn onOutside={jumpInAll} />
        </div>
      )}
      <Fold show="展開全部動作" hide="收起全部動作" state={{ open: allOpen, onToggle: toggleAll }}>
        <div data-part="all">
          <AllCalls record={record} jump={jump} />
        </div>
      </Fold>
    </>
  );
}
