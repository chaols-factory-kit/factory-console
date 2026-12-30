import { List, Text as MText } from "@mantine/core";
import { useContext, useMemo, type ReactNode } from "react";
import type { PullRequest, Task } from "../../../shared/model.ts";
import type { BlockView } from "../../../shared/waiting-on.ts";
import type { PullDetailErrorKind, PullDetailResult } from "../../../shared/pull-detail.ts";
import { runRows, type RunRow } from "../../../shared/run-rows.ts";
import { useHaltRounds } from "../../halt/HaltWaitStep.tsx";
import { HelpButton } from "../../help/HelpButton.tsx";
import { BoxIcon, StateDispatchWait, StateRunning, Warn } from "../../icons/index.ts";
import { Icon } from "../../icons/Icon.tsx";
import { Busy } from "../../ready/ColumnBusy.tsx";
import { Text } from "../../Text.tsx";
import { CI_NAME, PR_STATE_NAME } from "../pullFacts.ts";
import { RunPlaceTag } from "../run/RunPlaceTag.tsx";
import type { RunShare } from "../run/RunRail.tsx";
import { Stepper, type RoundSpec, type StepSpec } from "../stepper/Stepper.tsx";
import { implementSteps, type ImplementStep } from "./implementSteps.ts";
import { StationRunningLog } from "./StationRunningLog.tsx";
import { stationRunning } from "./stationRunning.ts";
import { DoneRun } from "./Triage.tsx";
import { usePullDetail, type PullDetailCache, type PullDetailState } from "./usePullDetail.ts";
import { WaitBody } from "./WaitBody.tsx";
import { waitLine } from "./waitLine.ts";
import { WaitViewContext } from "./WaitViewContext.ts";

const ERROR_KIND: Record<PullDetailErrorKind, string> = {
  auth: "沒有權限",
  not_found: "找不到",
  rate_limit: "GitHub 限流",
  network: "連不上",
  other: "其他原因",
};

const NO_NOTE = "這一輪沒有寫改了什麼。";

type Slot = { phase: "loading" } | { phase: "failed"; reason: string } | { phase: "result"; result: PullDetailResult | null };

function slotOf(state: PullDetailState, number: number): Slot {
  if (state.phase === "loading") return { phase: "loading" };
  if (state.phase === "failed") return { phase: "failed", reason: state.reason };
  return { phase: "result", result: state.response.pulls.find((p) => p.number === number) ?? null };
}

function Unreadable({ kind, reason }: { kind: string; reason: string }): ReactNode {
  return (
    <MText data-state="unreadable">
      讀不到（{kind}）{reason === "" ? "" : `：${reason}`}
    </MText>
  );
}

function ms(iso: string): number {
  return Date.parse(iso);
}

// 第 1 輪：說明全文。第 2 輪起：這一輪時間範圍內最新一則「這一輪改了什麼」，沒有就寫沒有寫。
function Explain({ pull, step, result }: { pull: PullRequest; step: ImplementStep; result: Extract<PullDetailResult, { status: "ok" }> }): ReactNode {
  // key 是「輪號-步驟名」（implementSteps）。
  if (step.key.startsWith("1-")) {
    return <div data-part="pull-body">{result.body.trim() === "" ? <MText>沒有說明</MText> : <Text pull={pull.number}>{result.body}</Text>}</div>;
  }
  const latest = (result.round_notes ?? [])
    .filter((n) => {
      const t = ms(n.at);
      return Number.isFinite(t) && t >= step.from && t < step.to;
    })
    .at(-1);
  return (
    <div data-part="round-note">
      {latest === undefined ? <MText>{NO_NOTE}</MText> : <Text pull={pull.number}>{latest.body}</Text>}
    </div>
  );
}

function Files({ pull, repo, files }: { pull: PullRequest; repo: string; files: Extract<PullDetailResult, { status: "ok" }>["files"] }): ReactNode {
  return (
    <div data-part="pull-files">
      {files.length === 0 ? (
        <MText>沒有改檔案</MText>
      ) : (
        <details className="pull-files">
          <summary>改了 {files.length} 個檔案</summary>
          <List size="sm" spacing={2} mt={6}>
            {files.map((f) => (
              <List.Item key={f.path}>
                <a
                  href={`https://github.com/${repo}/pull/${pull.number}/files#diff-${f.anchor}`}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  {f.path}
                </a>{" "}
                <span className="pull-add">+{f.additions}</span> <span className="pull-del">-{f.deletions}</span>
              </List.Item>
            ))}
          </List>
        </details>
      )}
    </div>
  );
}

function Detail({ pull, repo, slot, step }: { pull: PullRequest; repo: string; slot: Slot; step: ImplementStep }): ReactNode {
  if (slot.phase === "loading") return <Busy><MText data-state="loading">讀取中</MText></Busy>;
  if (slot.phase === "failed") return <Unreadable kind="其他原因" reason={slot.reason} />;
  const r = slot.result;
  if (r === null) return <Unreadable kind="其他原因" reason="伺服器沒有回這個 PR" />;
  if (r.status === "unreadable") return <Unreadable kind={ERROR_KIND[r.kind]} reason={r.reason} />;
  return (
    <>
      <Explain pull={pull} step={step} result={r} />
      <Files pull={pull} repo={repo} files={r.files} />
    </>
  );
}

function PullStep({ task, repo, state, step }: { task: Task; repo: string; state: PullDetailState; step: ImplementStep }): ReactNode {
  const p = task.pulls.find((x) => x.number === step.pull);
  if (p === undefined) return null;
  return (
    <div data-pull={p.number}>
      {/* 只有一個 PR 時右欄全有，不畫這一列（specs/pr-row） */}
      {task.pulls.length > 1 ? (
        <div className="pr-line" data-part="implement-line">
          <a href={`https://github.com/${repo}/pull/${p.number}`} target="_blank" rel="noreferrer noopener">
            PR #{p.number}
          </a>
          <span>{PR_STATE_NAME[p.state]}</span>
          <span data-field="ci">CI {CI_NAME[p.ci]}</span>
        </div>
      ) : null}
      <Detail pull={p} repo={repo} slot={slotOf(state, p.number)} step={step} />
    </div>
  );
}

function stepSpec(task: Task, repo: string, share: RunShare | null, pulls: PullDetailState, view: BlockView | null, step: ImplementStep): StepSpec {
  // Stepper 自己會在 key 前面加輪號，這裡先拿掉 implementSteps 帶的輪號。
  const base = { key: step.key.replace(/^\d+-/, ""), title: step.title, state: step.state, time: step.time };
  switch (step.title) {
    case "退回原因":
      return {
        ...base,
        icon: <Icon of={Warn} size={16} />,
        children: (
          <section data-block="implement-returned" aria-label="退回原因">
            <HelpButton block="程式檢查結果" />
            <Text taskLinks>{step.body ?? ""}</Text>
          </section>
        ),
      };
    case "待派工": {
      const line = waitLine(task, view);
      return { ...base, title: line.title, icon: <Icon of={StateDispatchWait} size={16} />, children: <WaitBody line={line} /> };
    }
    case "執行紀錄": {
      const icon = <Icon of={StateRunning} size={16} />;
      // 目前這一步在跑：用右欄已經在讀的那一份，不另外請求。失敗與做完的：展開才讀那一輪。
      // 正在跑的那一步預設展開：看得到現在的動作，不用點。
      if (step.state === "current" && stationRunning(task, "implement"))
        return { ...base, icon, defaultOpen: true, children: <StationRunningLog share={share} /> };
      return { ...base, icon, children: <DoneRun task={task} runN={step.runN ?? null} /> };
    }
    case "PR":
      return { ...base, icon: <Icon of={BoxIcon.實作} size={16} />, children: <PullStep task={task} repo={repo} state={pulls} step={step} /> };
  }
}

// 實作站的中欄：照歷史排成一條 stepper，預設只展開最後一步。（specs/task-stepper-implement/design.md 6.3）
export function Implement({
  task,
  repo,
  detailCache,
  share = null,
}: {
  task: Task;
  repo: string;
  detailCache: PullDetailCache;
  share?: RunShare | null;
}): ReactNode {
  const pulls = usePullDetail(task.number, detailCache);
  const view = useContext(WaitViewContext);
  const list = share?.list;
  const rows = useMemo<RunRow[]>(() => {
    if (list === undefined || list.phase !== "loaded" || list.result.status !== "ok") return [];
    return runRows(list.result.runs, task.line?.stations ?? [])
      .filter((r) => r.station === "實作")
      .sort((a, b) => a.n - b.n);
  }, [list, task]);
  const { rounds } = useMemo(() => implementSteps(task, rows), [task, rows]);
  const running = stationRunning(task, "implement");
  const withHalt = useHaltRounds(task, "implement");
  const specs: RoundSpec[] = withHalt(
    rounds.map((r) => ({ n: r.n, time: r.time, steps: r.steps.map((s) => stepSpec(task, repo, share, pulls, view, s)) })),
  );

  if (specs.length === 0) {
    return (
      <div className="station-panel-body" data-station-panel="implement">
        {running ? (
          <>
            <RunPlaceTag />
            <StationRunningLog share={share} />
          </>
        ) : (
          <MText data-part="station-empty">還沒有東西可看</MText>
        )}
      </div>
    );
  }
  return (
    <div className="station-panel-body" data-station-panel="implement">
      <Stepper rounds={specs} />
    </div>
  );
}
