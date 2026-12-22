import { Box } from "@mantine/core";
import { useMemo, type ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import type { RunCall } from "../../../shared/run-record.ts";
import { runRows, type RunRow } from "../../../shared/run-rows.ts";
import { formatTokens } from "../../../shared/run-text.ts";
import { classifyComment } from "../../actions/decision.ts";
import { Triage as TriageActions, triageAvailable } from "../../actions/Triage.tsx";
import { Heading } from "../../heading/Heading.tsx";
import { BoxIcon, StateDispatchWait, StateParked, Warn } from "../../icons/index.ts";
import { useStationRuns } from "../../standing/useStationRuns.ts";
import { Text } from "../../Text.tsx";
import { Chip } from "../Chip.tsx";
import { chipKind } from "../chipKind.ts";
import type { RunShare } from "../run/RunRail.tsx";
import { useRunRecord } from "../run/useRunRecord.ts";
import { RunCalls } from "../run/RunCalls.tsx";
import { runHref } from "../stepHref.ts";
import { RECENT_CALLS, runningLogMode } from "./runningLog.ts";
import { TriageButtons } from "./TriageButtons.tsx";
import { sumTokens, triageScene, waitReason, type SceneResult } from "./triageScene.ts";

// 分辨站的中欄：先判斷現在是九種情境的哪一種，各畫各的。
// 站名、格名、狀態標籤用帶圖示的標籤；工人寫的字（路線說明、問題）照原樣，不換。
// 左欄與右欄已有的東西（狀態短句、等級、類型、執行紀錄清單）這裡不放。
// （specs/triage-middle-states/design.md 6.3、6.4）

// 動作紀錄的工具名（Read、Bash、Write 是實際出現的值）對成白話的種類；不在表上的照原名。
const CALL_KIND: Record<string, string> = { Read: "讀", Bash: "指令", Write: "寫" };

const stationChip = <Chip icon={BoxIcon.分辨} kind={chipKind("分辨")}>分辨站</Chip>;

// 分辨站最新一輪的那一列。清單還沒讀到、沒有任何一輪都是 null。
function latestRow(task: Task, share: RunShare | null): RunRow | null {
  const list = share?.list;
  if (list === undefined || list.phase !== "loaded" || list.result.status !== "ok") return null;
  return runRows(list.result.runs, task.line?.stations ?? []).find((r) => r.station === "分辨") ?? null;
}

// 清單用 Mantine 的 Box 當 ul（src/web/ 不准直接寫預設控件）。
function CallList({ calls }: { calls: RunCall[] }): ReactNode {
  return (
    <Box component="ul" className="triage-calls-list">
      {calls.map((c, i) => (
        <li key={i} data-status={c.status}>
          <span data-part="call-kind">{CALL_KIND[c.name] ?? c.name}</span>
          <span data-part="call-input">{c.input}</span>
        </li>
      ))}
    </Box>
  );
}

function Calls({ title, calls }: { title: string; calls: RunCall[] }): ReactNode {
  if (calls.length === 0) return null;
  return (
    <section data-block="triage-calls" aria-label={title}>
      <Heading title={title} sub="工具呼叫" help="各站紀錄" order={2} />
      <CallList calls={calls} />
    </section>
  );
}

function Running({ share }: { share: RunShare | null }): ReactNode {
  const standing = useStationRuns(null);
  const typical = standing?.typical["分辨"];
  const minutes = typical === undefined || !Number.isFinite(typical) ? null : Math.max(1, Math.round(typical / 60_000));
  const live = share?.live ?? null;
  const record = live !== null && live.state.phase === "loaded" ? live.state.record : null;
  const tokens = record === null ? null : sumTokens(record);
  const allCalls = record === null ? [] : record.steps.flatMap((s) => s.calls);
  const calls = allCalls.slice(-RECENT_CALLS);
  // 動作太多就退回最近的動作（runningLog.ts）。整份用右欄點開同一份的 RunCalls，共用 share.live，不另外請求。
  const full = record !== null && allCalls.length > 0 && runningLogMode(allCalls.length) === "full";
  // 框一定畫。share 還是 null、右欄還沒讀到、右欄收起來（不讀）都是讀取中；不畫成空白。
  const phase = live === null ? "loading" : live.state.phase;
  let note: string | null = null;
  if (phase === "loading") note = "讀取中";
  else if (live !== null && (live.state.phase === "failed" || live.state.phase === "no-record" || live.state.phase === "unreadable"))
    note = `讀取失敗：${live.state.reason}`;
  else if (calls.length === 0) note = "這一輪還沒有動作";
  const title = full ? "執行紀錄" : "最近的動作";
  return (
    <>
      <p data-part="scene-text" className="dim">
        {stationChip}
        {minutes === null ? null : `平常跑 ${minutes} 分鐘。`}
        {tokens === null ? null : `到目前為止用了 ${formatTokens(tokens)} token。`}
      </p>
      <section data-block="triage-calls" data-log-state={note === null ? "calls" : phase === "loading" ? "loading" : calls.length === 0 && phase === "loaded" ? "empty" : "failed"} data-log-mode={full ? "full" : "recent"} aria-label={title}>
        <Heading title={title} sub="工具呼叫" help="各站紀錄" order={2} />
        {note === null && full && record !== null ? (
          <RunCalls steps={record.steps} />
        ) : note === null ? (
          <CallList calls={calls} />
        ) : (
          <p data-part="log-note" role={phase === "loaded" || phase === "loading" ? "status" : "alert"}>
            {note}
          </p>
        )}
      </section>
    </>
  );
}

function Failed({ task, row }: { task: Task; row: RunRow | null }): ReactNode {
  const failed = row !== null && row.result === "failure" ? row : null;
  const state = useRunRecord(task.number, failed === null ? null : failed.n);
  const record = state !== null && state.phase === "loaded" && state.result.status === "ok" ? state.result.record : null;
  const calls = record === null ? [] : record.steps.flatMap((s) => s.calls).slice(-RECENT_CALLS);
  return (
    <>
      {failed === null ? null : (
        <p data-part="failed-run">
          <a href={runHref(task.number, failed.n)}>看這一輪的執行紀錄</a>
        </p>
      )}
      <Calls title="失敗前最後的動作" calls={calls} />
      {triageAvailable(task) ? <TriageButtons task={task} scene="failed" /> : null}
    </>
  );
}

function Abnormal({ labels }: { labels: string[] }): ReactNode {
  return (
    <p data-part="abnormal" role="alert">
      {labels.length === 0 ? (
        "身上沒有任何狀態標籤，要留一個。"
      ) : (
        <>
          身上有{" "}
          {labels.map((l, i) => (
            <span key={l}>
              {i === 0 ? null : "、"}
              <Chip icon={Warn} kind="error">{l}</Chip>
            </span>
          ))}
          {` 共 ${labels.length} 個狀態標籤，只能留一個。`}
        </>
      )}
    </p>
  );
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
      return <Running share={share} />;
    case "failed":
      return <Failed task={task} row={row} />;
    case "waiting": {
      const reason = waitReason(task);
      return (
        <p data-part="scene-text">
          <Chip icon={StateDispatchWait} kind="queue">待派工</Chip>
          {reason === null ? null : `：${reason}`}
        </p>
      );
    }
    case "result":
      return result.latest === null ? null : (
        <section data-block="triage-result" aria-label="結果">
          <Heading title="結果" sub="分辨站的判斷" help="各站紀錄" />
          <Text taskLinks>{result.latest.body}</Text>
        </section>
      );
  }
}

// waiting：這一頁正是等你回答的那一站。不是的話（例如待補充掛在別的站，現在看的是分辨站），
// 先放著、待補充、待裁決的回答區與按鈕不畫，照有結果畫。
export function Triage({ task, share = null, waiting = true }: { task: Task; share?: RunShare | null; waiting?: boolean }): ReactNode {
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
