import { Text as MText } from "@mantine/core";
import { useMemo, type ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import { runRows, type RunRow } from "../../../shared/run-rows.ts";
import { AnnotatableText } from "../../article-annotate/AnnotatableText.tsx";
import { reviewDoc, reviewScope } from "../../article-annotate/gateDoc.ts";
import { BoxIcon, StateDispatchWait, StateRunning } from "../../icons/index.ts";
import { Icon } from "../../icons/Icon.tsx";
import { useGateSettingsContext } from "../../settings/GateSettingsContext.tsx";
import { Text } from "../../Text.tsx";
import { useIsMobile } from "../../useIsMobile.ts";
import { Chip } from "../Chip.tsx";
import { PrLine } from "../PrLine.tsx";
import { RunCalls } from "../run/RunCalls.tsx";
import type { RunShare } from "../run/RunRail.tsx";
import { useRunRecord } from "../run/useRunRecord.ts";
import { Stepper, type RoundSpec, type StepSpec } from "../stepper/Stepper.tsx";
import { ReviewDecide } from "./ReviewDecide.tsx";
import { reviewSteps, type ReviewStep } from "./reviewSteps.ts";
import { StationRunningLog } from "./StationRunningLog.tsx";
import { stationRunning } from "./stationRunning.ts";
import { waitReason } from "./triageScene.ts";

// 審查站：照歷史排成一條 stepper，預設只展開最後一步（specs/task-stepper-review/design.md 6.2）。
// 「難撤銷 × 大範圍」那一塊放在 stepper 上面，不屬於任何一輪。

// 審查站所有輪的那幾列。清單還沒讀到、沒有任何一輪都是空的。
function stationRows(task: Task, share: RunShare | null): RunRow[] {
  const list = share?.list;
  if (list === undefined || list.phase !== "loaded" || list.result.status !== "ok") return [];
  return runRows(list.result.runs, task.line?.stations ?? []).filter((r) => r.station === "審查");
}

// 做完的執行紀錄：展開才讀那一輪的紀錄，一輪一份。
function DoneRun({ task, runN }: { task: Task; runN: number | null }): ReactNode {
  const state = useRunRecord(task.number, runN);
  if (runN === null) return <p data-part="log-note">這一輪沒有存執行紀錄</p>;
  if (state === null || state.phase === "loading") return <p data-part="log-note" role="status">讀取中</p>;
  if (state.phase === "failed") return <p data-part="log-note" role="alert">{`讀取失敗：${state.reason}`}</p>;
  if (state.result.status !== "ok") return <p data-part="log-note" role="alert">這一輪的執行紀錄讀不到</p>;
  return (
    <section data-block="review-calls" data-log-mode="full" aria-label="執行紀錄">
      <RunCalls steps={state.result.record.steps} />
    </section>
  );
}

function stepSpec(
  task: Task,
  repo: string,
  share: RunShare | null,
  parent: Task | null,
  mobile: boolean,
  running: boolean,
  lastNote: ReviewStep | undefined,
  step: ReviewStep,
): StepSpec {
  const base = { key: step.key, title: step.title, state: step.state };
  switch (step.title) {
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
    case "執行紀錄":
      return {
        ...base,
        icon: <Icon of={StateRunning} size={16} />,
        children:
          step.state === "current" && running ? <StationRunningLog share={share} /> : <DoneRun task={task} runN={step.runN ?? null} />,
      };
    case "風險說明": {
      const pull = step.pull;
      const round = step.round;
      return {
        ...base,
        icon: <Icon of={BoxIcon.審查} size={16} />,
        children:
          pull === undefined || round === undefined ? (
            <MText className="round-none">沒有紀錄</MText>
          ) : (
            <div className="review-pull" data-pull={pull.number}>
              <PrLine pull={pull.number} version={round.commit} repo={repo} showDiff />
              {round.risk_note === null ? (
                <MText className="round-none">沒有紀錄</MText>
              ) : step === lastNote ? (
                // 最後一輪的風險說明可標註；以前的輪次只讀
                <AnnotatableText
                  doc={reviewDoc(pull.number)}
                  markdown={round.risk_note.body}
                  scope={reviewScope(task.number)}
                  textProps={{ pull: pull.number }}
                  mobile={mobile}
                />
              ) : (
                <Text pull={pull.number}>{round.risk_note.body}</Text>
              )}
            </div>
          ),
      };
    }
    case "決定":
      return {
        ...base,
        icon: <Icon of={BoxIcon.審查} size={16} />,
        children: <ReviewDecide task={task} parent={parent} state={step.state} />,
      };
  }
}

export function Review({
  task,
  repo,
  share = null,
  parent = null,
}: {
  task: Task;
  repo: string;
  share?: RunShare | null;
  parent?: Task | null;
}): ReactNode {
  const mobile = useIsMobile();
  const settings = useGateSettingsContext();
  const rows = useMemo(() => stationRows(task, share), [task, share]);
  const { rounds } = useMemo(() => reviewSteps(task, rows, settings, parent), [task, rows, settings, parent]);
  // 難撤銷 × 大範圍：要逐行讀 diff。連到編號最新的 PR；沒有 PR 只寫字。其他格與標籤矛盾（level 是 null）都不畫。
  const latest = task.pulls.reduce<number | null>((m, p) => (m === null || p.number > m ? p.number : m), null);
  const running = stationRunning(task, "review");
  const empty = !running && rounds.length === 0 && task.pulls.length === 0 && task.severity.level !== "major";
  const lastNote = rounds.at(-1)?.steps.find((s) => s.title === "風險說明");
  const specs: RoundSpec[] = rounds.map((r) => ({
    n: r.n,
    steps: r.steps.map((s) => stepSpec(task, repo, share, parent, mobile, running, lastNote, s)),
  }));
  return (
    <div className="station-panel-body review-scene" data-station-panel="review">
      {empty ? <MText data-part="station-empty">還沒有東西可看</MText> : null}
      {task.severity.level === "major" ? (
        <section data-block="read-diff" aria-label="逐行讀 diff">
          <MText fw={600}>這一筆要逐行讀 diff</MText>
          {latest === null ? null : (
            <a href={`https://github.com/${repo}/pull/${latest}/files`} target="_blank" rel="noreferrer noopener">
              {`到 PR #${latest} 看檔案`}
            </a>
          )}
        </section>
      ) : null}
      <Stepper rounds={specs} />
    </div>
  );
}
