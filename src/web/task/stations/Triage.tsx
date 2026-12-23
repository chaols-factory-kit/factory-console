import { Box } from "@mantine/core";
import { useMemo, type ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import type { RunCall } from "../../../shared/run-record.ts";
import { runRows, type RunRow } from "../../../shared/run-rows.ts";
import { formatTokens } from "../../../shared/run-text.ts";
import { classifyComment, parseQuestions } from "../../actions/decision.ts";
import { Triage as TriageActions, triageAvailable } from "../../actions/Triage.tsx";
import { Heading } from "../../heading/Heading.tsx";
import { BoxIcon, StateDispatchWait, StateParked, StateRunning, Warn } from "../../icons/index.ts";
import { Icon } from "../../icons/Icon.tsx";
import { Busy, BusyWhen } from "../../ready/ColumnBusy.tsx";
import { useStationRuns } from "../../standing/useStationRuns.ts";
import { Text } from "../../Text.tsx";
import { Chip } from "../Chip.tsx";
import { chipKind } from "../chipKind.ts";
import type { RunShare } from "../run/RunRail.tsx";
import { useRunRecord } from "../run/useRunRecord.ts";
import { RunCalls } from "../run/RunCalls.tsx";
import { Stepper, type RoundSpec, type StepSpec } from "../stepper/Stepper.tsx";
import { runHref } from "../stepHref.ts";
import { RECENT_CALLS, runningLogMode } from "./runningLog.ts";
import { TriageButtons } from "./TriageButtons.tsx";
import { sumTokens, triageScene, waitReason } from "./triageScene.ts";
import { triageSteps, type TriageStep } from "./triageSteps.ts";

// 分辨站的中欄：照歷史排成一條 stepper，預設只展開最後一步（specs/middle-stepper/design.md 6.3）。
// 站名、格名、狀態標籤用帶圖示的標籤；工人寫的字（路線說明、問題）照原樣，不換。
// 左欄與右欄已有的東西（狀態短句、等級、類型、執行紀錄清單）這裡不放。

// 動作紀錄的工具名（Read、Bash、Write 是實際出現的值）對成白話的種類；不在表上的照原名。
const CALL_KIND: Record<string, string> = { Read: "讀", Bash: "指令", Write: "寫" };

export const stationChip = <Chip icon={BoxIcon.分辨} kind={chipKind("分辨")}>分辨站</Chip>;

// 分辨站所有輪的那幾列，由舊到新。清單還沒讀到、沒有任何一輪都是空的。
export function stationRows(task: Task, share: RunShare | null, station: string = "分辨"): RunRow[] {
  const list = share?.list;
  if (list === undefined || list.phase !== "loaded" || list.result.status !== "ok") return [];
  return runRows(list.result.runs, task.line?.stations ?? [])
    .filter((r) => r.station === station)
    .sort((a, b) => a.n - b.n);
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

export function Running({ share, station = "分辨" }: { share: RunShare | null; station?: "分辨" | "上線" }): ReactNode {
  const standing = useStationRuns(null);
  const typical = standing?.typical[station];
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
        {station === "分辨" ? stationChip : <Chip icon={BoxIcon[station]} kind={chipKind(station)}>{station}站</Chip>}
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
          <BusyWhen loading={phase === "loading"}>
            <p data-part="log-note" role={phase === "loaded" || phase === "loading" ? "status" : "alert"}>
              {note}
            </p>
          </BusyWhen>
        )}
      </section>
    </>
  );
}

export function Failed({ task, row }: { task: Task; row: RunRow | null }): ReactNode {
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

// 做完的執行紀錄：展開才讀那一輪的紀錄，一輪一份。失敗的那一個由 RunCalls 標紅。
export function DoneRun({ task, runN }: { task: Task; runN: number | null }): ReactNode {
  const state = useRunRecord(task.number, runN);
  if (runN === null) return <p data-part="log-note">這一輪沒有存執行紀錄</p>;
  if (state === null || state.phase === "loading") return <Busy><p data-part="log-note" role="status">讀取中</p></Busy>;
  if (state.phase === "failed") return <p data-part="log-note" role="alert">{`讀取失敗：${state.reason}`}</p>;
  if (state.result.status !== "ok") return <p data-part="log-note" role="alert">這一輪的執行紀錄讀不到</p>;
  return (
    <section data-block="triage-calls" data-log-mode="full" aria-label="執行紀錄">
      <RunCalls steps={state.result.record.steps} />
    </section>
  );
}

export function Abnormal({ labels }: { labels: string[] }): ReactNode {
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

function ms(iso: string): number {
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : Number.NaN;
}

// 這一輪（時間範圍 [from, to)）裡分辨站的留言，由舊到新。
function commentsIn(task: Task, from: number, to: number): { body: string; at: number; fromAccount: boolean | undefined }[] {
  const station = task.line?.stations.find((s) => s.station === "分辨");
  return (station?.comments ?? [])
    .filter((c) => !c.impersonated)
    .map((c) => ({ body: c.body, at: ms(c.at), fromAccount: c.from_account }))
    .filter((c) => Number.isFinite(c.at) && c.at >= from && c.at < to);
}

// 題目與選項的一行摘要。
function questionSummary(body: string): string {
  const qs = parseQuestions(body);
  const lines = qs.map((q) => {
    const title = q.title.replace(/^(選項|問題|題)\s*\d+\s*[：:]?\s*/, "").trim() || q.body.split("\n").find((l) => l.trim() !== "")?.replace(/^#+\s*/, "").trim() || "（沒有題目）";
    return q.options.length === 0 ? title : `${title}（${q.options.map((o) => `${o.id} ${o.text}`).join("；")}）`;
  });
  return lines.join("　");
}

// 答完的問題：題目與選項的摘要，下面引用廠主的回答。task.decisions 每站只留最近 20 筆，回答被擠掉就不畫那一行。
function AnsweredQuestion({ task, step }: { task: Task; step: TriageStep }): ReactNode {
  const inRound = commentsIn(task, step.from, step.to);
  // 提問是派工帳號寫的；from_account 明確是 false 的是廠主（人）寫的，不當成提問。
  const q = inRound.filter((c) => c.fromAccount !== false && classifyComment(c.body) === "question").at(-1);
  // 廠主的回答：task.decisions 裡分辨站的那一筆，沒有就找提問之後第一則人寫的留言（回答框送出的就是留言）。
  // task.decisions 目前只有規格與驗證兩站的紀錄，所以多半走留言。兩邊都沒有就不畫回答那一行。
  const decided = (task.decisions ?? [])
    .filter((d) => d.station === "triage" && Number.isFinite(ms(d.at)) && q !== undefined && ms(d.at) >= q.at && ms(d.at) <= step.to)
    .sort((a, b) => ms(a.at) - ms(b.at))[0]?.result;
  const commented = q === undefined ? undefined : inRound.find((c) => c.fromAccount === false && c.at > q.at)?.body;
  const answer = decided ?? commented;
  return (
    <section data-block="triage-question" data-answered aria-label="問題">
      {q === undefined ? null : <p data-part="question-summary">{questionSummary(q.body)}</p>}
      {answer === undefined ? null : (
        <div className="stepper-quote" data-part="owner-answer">
          <Text>{answer}</Text>
        </div>
      )}
    </section>
  );
}

function stepSpec(task: Task, share: RunShare | null, rows: RunRow[], waiting: boolean, step: TriageStep): StepSpec {
  const base = { key: step.key, title: step.title, state: step.state, time: step.time };
  const row = rows.at(-1) ?? null;
  switch (step.title) {
    case "待開工": {
      const comments = commentsIn(task, step.from, step.to);
      return {
        ...base,
        icon: <Icon of={StateParked} size={16} />,
        children:
          step.state === "current" ? (
            <>
              <p data-part="scene-text">
                現在是 <Chip icon={StateParked} kind="wait">待開工</Chip>，標籤是 <Chip icon={BoxIcon.待裁決} kind={chipKind("待裁決")}>待裁決</Chip>，還沒進 {stationChip}。按「開始」之後才進{" "}
                {stationChip}。
              </p>
              {waiting ? <TriageActions task={task} part="answer" /> : null}
            </>
          ) : comments.length === 0 ? (
            <p data-part="scene-text" className="dim">這段期間沒有留言。</p>
          ) : (
            comments.map((c, i) => (
              <Text key={`${i}-${c.body.slice(0, 20)}`} taskLinks>
                {c.body}
              </Text>
            ))
          ),
      };
    }
    case "待派工": {
      const reason = waitReason(task);
      return {
        ...base,
        icon: <Icon of={StateDispatchWait} size={16} />,
        children: (
          <p data-part="scene-text">
            <Chip icon={StateDispatchWait} kind="queue">待派工</Chip>
            {reason === null ? null : `：${reason}`}
          </p>
        ),
      };
    }
    case "執行紀錄": {
      const icon = <Icon of={StateRunning} size={16} />;
      if (step.state === "done") return { ...base, icon, children: <DoneRun task={task} runN={step.runN ?? null} /> };
      const scene = triageScene(task, row?.result === "failure" ? { outcome: "failure" } : null).under;
      return { ...base, icon, children: scene === "failed" ? <Failed task={task} row={row} /> : <Running share={share} /> };
    }
    case "問題": {
      const waitingLabel = task.status_labels.includes("fac-needs-info") ? "待補充" : "待裁決";
      return {
        ...base,
        icon: <Icon of={BoxIcon[waitingLabel]} size={16} />,
        children:
          step.state === "current" && waiting ? (
            <section data-block="triage-question" aria-label="問題">
              <p data-part="scene-text">
                <Chip icon={BoxIcon[waitingLabel]} kind={chipKind(waitingLabel)}>{waitingLabel}</Chip>
              </p>
              <TriageActions task={task} part="answer" />
            </section>
          ) : (
            <AnsweredQuestion task={task} step={step} />
          ),
      };
    }
    case "路線說明": {
      const latest = commentsIn(task, step.from, step.to).filter((c) => classifyComment(c.body) === "route").at(-1);
      return {
        ...base,
        icon: <Icon of={BoxIcon.分辨} size={16} />,
        children:
          latest === undefined ? null : (
            <section data-block="triage-result" aria-label="路線說明">
              <Text taskLinks>{latest.body}</Text>
            </section>
          ),
      };
    }
  }
}

// waiting：這一頁正是等你回答的那一站。不是的話（例如待補充掛在別的站，現在看的是分辨站），
// 先放著、待補充、待裁決的回答區與按鈕不畫，只畫題目的摘要。
export function Triage({ task, share = null, waiting = true }: { task: Task; share?: RunShare | null; waiting?: boolean }): ReactNode {
  const rows = useMemo(() => stationRows(task, share), [task, share]);
  const { rounds } = useMemo(() => triageSteps(task, rows), [task, rows]);
  const specs: RoundSpec[] = rounds.map((r) => ({
    n: r.n,
    time: r.time,
    steps: r.steps.map((s) => {
      // 這一輪的輪列：只有這一輪的時間範圍內的。
      const mine = rows.filter((row) => {
        const t = Date.parse(row.started_at ?? "");
        return Number.isFinite(t) && t >= s.from && t < s.to;
      });
      return stepSpec(task, share, s.title === "執行紀錄" && s.state === "current" ? rows : mine, waiting, s);
    }),
  }));
  const found = triageScene(task, rows.at(-1)?.result === "failure" ? { outcome: "failure" } : null);
  return (
    <div className="station-panel-body triage-scene" data-station-panel="triage" data-scene={found.scene}>
      {found.scene === "abnormal" ? <Abnormal labels={task.status_labels} /> : null}
      <Stepper rounds={specs} />
    </div>
  );
}
