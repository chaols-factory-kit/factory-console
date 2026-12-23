import { useEffect, type ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import { Heading } from "../../heading/Heading.tsx";
import { Chip } from "../Chip.tsx";
import { StateDispatchWait } from "../../icons/index.ts";
import { Text } from "../../Text.tsx";
import { Busy, BusyWhen } from "../../ready/ColumnBusy.tsx";
import { pickLog } from "../run/liveLog.ts";
import { RunCalls } from "../run/RunCalls.tsx";
import type { RunShare } from "../run/RunRail.tsx";
import { useRunRecord } from "../run/useRunRecord.ts";
import { waitReason } from "./triageScene.ts";

// 規格站中欄四種步驟的內容（specs/task-stepper-spec/design.md 6.3）。
// 動作清單沿用 pickLog 與 RunCalls，不重寫。

// 正在寫的那一份：放這一輪的執行紀錄，取自右欄已讀的 share.live，不另外請求。
// 框一定畫：還沒讀到寫讀取中，失敗寫原因。
export function WritingLog({ share }: { share: RunShare | null }): ReactNode {
  const pick = pickLog(share?.live ?? null);
  const note =
    pick.kind === "loading" ? "讀取中" : pick.kind === "failed" ? `讀取失敗：${pick.reason}` : pick.kind === "empty" ? "這一輪還沒有動作" : null;
  return (
    <section data-block="spec-log" data-log-state={pick.kind} aria-label="執行紀錄">
      <Heading title="執行紀錄" sub="這一份正在寫" help="各站紀錄" order={3} />
      {pick.kind === "full" ? (
        <RunCalls steps={pick.steps} />
      ) : pick.kind === "recent" ? (
        <>
          <p data-part="log-note" role="status">
            {pick.note}
          </p>
          {pick.calls.map((c, i) => (
            <p key={i} className="spec-log-call" data-status={c.status}>
              {c.input === "" ? c.name : `${c.name} ${c.input}`}
            </p>
          ))}
        </>
      ) : (
        <BusyWhen loading={pick.kind === "loading"}>
          <p data-part="log-note" role={pick.kind === "failed" ? "alert" : "status"}>
            {note}
          </p>
        </BusyWhen>
      )}
    </section>
  );
}

// 做完的執行紀錄：展開才讀那一輪的紀錄，一輪一份。
export function DoneRun({ task, runN }: { task: Task; runN: number | null }): ReactNode {
  const state = useRunRecord(task.number, runN);
  if (runN === null) return <p data-part="log-note">這一輪沒有存執行紀錄</p>;
  if (state === null || state.phase === "loading") return <Busy><p data-part="log-note" role="status">讀取中</p></Busy>;
  if (state.phase === "failed") return <p data-part="log-note" role="alert">{`讀取失敗：${state.reason}`}</p>;
  if (state.result.status !== "ok") return <p data-part="log-note" role="alert">這一輪的執行紀錄讀不到</p>;
  return (
    <section data-block="spec-log" data-log-mode="full" aria-label="執行紀錄">
      <RunCalls steps={state.result.record.steps} />
    </section>
  );
}

export function WaitBody({ task }: { task: Task }): ReactNode {
  const reason = waitReason(task);
  return (
    <p data-part="scene-text">
      <Chip icon={StateDispatchWait} kind="queue">待派工</Chip>
      {reason === null ? null : `：${reason}`}
    </p>
  );
}

// 舊的一輪展開文件時才通知外面去讀歷史版本。外面一份檔案只讀一次。
export function OnOpen({ onOpen, children }: { onOpen: () => void; children: ReactNode }): ReactNode {
  useEffect(() => {
    onOpen();
  }, [onOpen]);
  return children;
}

// 做完的決定：「你退回了」加原因全文、「你核准了」有原話才引用、「自動核准」不引用。
export function DoneDecision({ outcome, auto = false, quote }: { outcome: "approved" | "returned"; auto?: boolean; quote: string | null }): ReactNode {
  const head = outcome === "returned" ? "你退回了" : auto ? "自動核准" : "你核准了";
  return (
    <section data-block="spec-decision" data-outcome={outcome} data-auto={auto ? "" : undefined} aria-label="決定">
      <p data-part="scene-text">{head}</p>
      {quote === null ? null : (
        <div className="stepper-quote" data-part="owner-return">
          <Text>{quote}</Text>
        </div>
      )}
    </section>
  );
}
