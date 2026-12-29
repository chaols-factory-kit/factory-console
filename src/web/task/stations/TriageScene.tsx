import { useContext, useMemo, type ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import { runRows, type RunRow } from "../../../shared/run-rows.ts";
import { classifyComment, parseDecision } from "../../actions/decision.ts";
import { decideHead } from "../decide/decideHead.ts";
import css from "../decide/decide.module.css";
import { Passage } from "../decide/Passage.tsx";
import { redLine } from "../decide/redLine.ts";
import { parseWorkerText } from "../decide/WorkerText.ts";
import type { HistoryState } from "../history/useTaskHistory.ts";
import { Triage as TriageActions } from "../../actions/Triage.tsx";
import { Heading } from "../../heading/Heading.tsx";
import { BoxIcon, StateParked } from "../../icons/index.ts";
import { Text } from "../../Text.tsx";
import { Chip } from "../Chip.tsx";
import { chipKind } from "../chipKind.ts";
import { RunPlaceTag } from "../run/RunPlaceTag.tsx";
import type { RunShare } from "../run/RunRail.tsx";
import { Abnormal, Failed, Running, stationChip } from "./Triage.tsx";
import { triageScene, type SceneResult } from "./triageScene.ts";
import { WaitBody } from "./WaitBody.tsx";
import { waitLine } from "./waitLine.ts";
import { WaitViewContext } from "./WaitViewContext.ts";
// 分辨站的情境畫面（九種情境各畫各的）。任務頁中欄已經改成 stepper（Triage.tsx），
// 手機版與詳細頁照舊用這一份（specs/middle-stepper/requirements.md 5.4）。
// （specs/triage-middle-states/design.md 6.3、6.4）

// 分辨站最新一輪的那一列。清單還沒讀到、沒有任何一輪都是 null。
function latestRow(task: Task, share: RunShare | null): RunRow | null {
  const list = share?.list;
  if (list === undefined || list.phase !== "loaded" || list.result.status !== "ok") return null;
  return runRows(list.result.runs, task.line?.stations ?? []).find((r) => r.station === "分辨") ?? null;
}

function Fold({ block, title, items }: { block: string; title: string; items: string[] }): ReactNode {
  if (items.length === 0) return null;
  return (
    <details data-block={block}>
      <summary>{`${title}（${items.length}）`}</summary>
      {items.map((body, i) => (
        <Text key={`${i}-${body.slice(0, 20)}`} taskLinks>
          {body}
        </Text>
      ))}
    </details>
  );
}

// 手機分辨站的「待派工」情境：在等誰由任務頁放進 context（沒有就是「待派工」加短句）。
function Waiting({ task }: { task: Task }): ReactNode {
  const view = useContext(WaitViewContext);
  return <WaitBody line={waitLine(task, view)} />;
}

function SceneBody({ task, share, result, row }: { task: Task; share: RunShare | null; result: SceneResult; row: RunRow | null }): ReactNode {
  switch (result.under) {
    case "parked":
      return (
        <>
          <p data-part="scene-text">
            現在是 <Chip icon={StateParked} kind="wait">待開工</Chip>，標籤是 <Chip icon={BoxIcon.待裁決} kind={chipKind("待裁決")}>待裁決</Chip>，還沒進 {stationChip}。按「開始」之後才進{" "}
            {stationChip}。
          </p>
          <TriageActions task={task} part="answer" />
        </>
      );
    case "asking":
    case "deciding":
      return (
        <section data-block="triage-question" aria-label="問題">
          <Heading title="問題" sub="分辨站問的" help="各站紀錄" />
          <TriageActions task={task} part="answer" />
        </section>
      );
    case "running":
      return (
        <>
          <RunPlaceTag />
          <Running share={share} />
        </>
      );
    case "failed":
      return <Failed task={task} row={row} />;
    case "waiting":
      return <Waiting task={task} />;
    case "result":
      return result.latest === null ? null : (
        <section data-block="triage-result" aria-label="結果">
          <Heading title="結果" sub="分辨站的判斷" help="各站紀錄" />
          <Text taskLinks>{result.latest.body}</Text>
        </section>
      );
  }
}

// 待裁決任務頁中欄（畫面稿 docs/design/task-decide/）：字頭、標題、副標、虛線框、「工人說」、題目與選項、
// 回答與按鈕、每一輪（children，移到問題下面）。標題、副標、題目先畫；經過等 /history 回來才畫。
// 工人的字認不出就全文從頭顯示，虛線框放在全文上面，不畫「工人說」。（specs/task-decide-page/design.md 6.4）
export function DecideScene({ task, now, history, children }: { task: Task; now: string; history: HistoryState | undefined; children?: ReactNode }): ReactNode {
  const parsed = useMemo(() => parseDecision(task), [task]);
  const worker = useMemo(() => (parsed.source === null ? null : parseWorkerText(parsed.source.body)), [parsed]);
  const head = decideHead(task, now);
  const red = useMemo(() => redLine(task), [task]);
  return (
    <div className="station-panel-body" data-decide-page data-station-panel="decide">
      {head.length === 0 ? null : (
        <p className={css.head} data-part="decide-head">
          {head.join(" · ")}
        </p>
      )}
      {worker?.title == null ? null : (
        <h2 className={css.title} data-part="decide-title">
          {worker.title}
        </h2>
      )}
      {worker?.subtitle == null ? null : (
        <p className={css.subtitle} data-part="decide-subtitle">
          {worker.subtitle}
        </p>
      )}
      {worker === null && parsed.rest !== "" ? (
        <div className={css.full} data-part="decide-full">
          <Passage history={history} red={red} />
          <Text taskLinks>{parsed.rest}</Text>
        </div>
      ) : (
        <Passage history={history} red={red} />
      )}
      {worker?.said == null ? null : (
        <blockquote className={css.said} data-part="decide-said">
          {worker.said}
        </blockquote>
      )}
      <TriageActions task={task} part="answer" page nextBar />
      {children === undefined ? null : (
        <div className={css.rounds} data-part="decide-rounds">
          {children}
        </div>
      )}
    </div>
  );
}

// waiting：這一頁正是等你回答的那一站。不是的話（例如待補充掛在別的站，現在看的是分辨站），
// 先放著、待補充、待裁決的回答區與按鈕不畫，照有結果畫。
export function TriageScene({ task, share = null, waiting = true }: { task: Task; share?: RunShare | null; waiting?: boolean }): ReactNode {
  const row = useMemo(() => latestRow(task, share), [task, share]);
  const found = triageScene(task, row?.result === "failure" ? { outcome: "failure" } : null);
  const asks = found.under === "parked" || found.under === "asking" || found.under === "deciding";
  const result: SceneResult =
    asks && !waiting
      ? { ...found, under: "result", scene: found.scene === "abnormal" ? "abnormal" : "result", latest: found.routes[0] ?? null, previous: found.routes.slice(1) }
      : found;
  const station = task.line?.stations.find((s) => s.station === "分辨");
  const questions = (station?.comments ?? []).filter((c) => !c.impersonated && classifyComment(c.body) === "question").map((c) => c.body);
  // 等回答時，最新那一則提問在回答區，不重複放。
  const asking = (found.under === "asking" || found.under === "deciding") && waiting;
  const earlier = (asking ? questions.slice(0, -1) : questions).reverse();
  return (
    <div className="station-panel-body triage-scene" data-station-panel="triage" data-scene={result.scene}>
      {result.scene === "abnormal" ? <Abnormal labels={task.status_labels} /> : null}
      <SceneBody task={task} share={share} result={result} row={row} />
      <Fold block="triage-asked" title="問過的問題" items={earlier} />
      <Fold block="triage-previous" title="以前的結果" items={result.previous.map((c) => c.body)} />
    </div>
  );
}
