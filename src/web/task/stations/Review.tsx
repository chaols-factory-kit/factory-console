import { Text as MText } from "@mantine/core";
import { useContext, useMemo, type ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import type { BlockView } from "../../../shared/waiting-on.ts";
import { runRows, type RunRow } from "../../../shared/run-rows.ts";
import { AnnotatableText } from "../../article-annotate/AnnotatableText.tsx";
import { reviewDoc, reviewScope } from "../../article-annotate/gateDoc.ts";
import { useHaltRounds } from "../../halt/HaltWaitStep.tsx";
import { BoxIcon, StateDispatchWait, StateRunning } from "../../icons/index.ts";
import { Icon } from "../../icons/Icon.tsx";
import { useGateSettingsContext } from "../../settings/GateSettingsContext.tsx";
import { Text } from "../../Text.tsx";
import { useIsMobile } from "../../useIsMobile.ts";
import { AccountUnknownNote } from "../AccountUnknownNote.tsx";
import { AdviceLine } from "../AdviceLine.tsx";
import { decisionKey } from "../decisionKey.ts";
import { PrLine } from "../PrLine.tsx";
import type { RunShare } from "../run/RunRail.tsx";
import { Stepper, type RoundSpec, type StepSpec } from "../stepper/Stepper.tsx";
import { DoneRun } from "./DoneRun.tsx";
import { ReviewButtons, ReviewDecided } from "./ReviewDecide.tsx";
import { reviewSteps, type ReviewStep } from "./reviewSteps.ts";
import { StationRunningLog } from "./StationRunningLog.tsx";
import { stationRunning } from "./stationRunning.ts";
import { WaitBody } from "./WaitBody.tsx";
import { waitLine } from "./waitLine.ts";
import { WaitViewContext } from "./WaitViewContext.ts";

// 審查站：照歷史排成一條 stepper，預設只展開最後一步（specs/task-stepper-review/design.md 6.2）。
// 「難撤銷 × 大範圍」那一塊放在 stepper 上面，不屬於任何一輪。

// 審查站所有輪的那幾列。清單還沒讀到、沒有任何一輪都是空的。
function stationRows(task: Task, share: RunShare | null): RunRow[] {
  const list = share?.list;
  if (list === undefined || list.phase !== "loaded" || list.result.status !== "ok") return [];
  return runRows(list.result.runs, task.line?.stations ?? []).filter((r) => r.station === "審查");
}

// 這一輪沒有風險說明：帳號還問不到就寫明原因，否則照舊。
function Empty({ task }: { task: Task }): ReactNode {
  return task.account_unknown === true ? <AccountUnknownNote /> : <MText className="round-none">沒有紀錄</MText>;
}

function stepSpec(
  task: Task,
  repo: string,
  share: RunShare | null,
  parent: Task | null,
  mobile: boolean,
  running: boolean,
  lastNote: ReviewStep | undefined,
  view: BlockView | null,
  step: ReviewStep,
): StepSpec {
  const base = {
    key: step.key,
    title: step.title,
    state: step.state,
    ...(step.time === undefined ? {} : { time: step.time }),
  };
  switch (step.title) {
    case "待派工": {
      const line = waitLine(task, view);
      return { ...base, title: line.title, icon: <Icon of={StateDispatchWait} size={16} />, children: <WaitBody line={line} /> };
    }
    case "執行紀錄":
      return {
        ...base,
        icon: <Icon of={StateRunning} size={16} />,
        children:
          step.state === "current" && running ? <StationRunningLog share={share} /> : <DoneRun task={task} runN={step.runN ?? null} />,
      };
    case "程式檢查結果": {
      const pull = step.pull;
      const round = step.round;
      return {
        ...base,
        icon: <Icon of={BoxIcon.審查} size={16} />,
        children:
          pull === undefined || round === undefined ? (
            <Empty task={task} />
          ) : (
            <div className="review-pull" data-pull={pull.number}>
              <PrLine pull={pull.number} repo={repo} showNumber={task.pulls.length > 1} />
              {round.risk_note === null ? (
                <Empty task={task} />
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
              {step.waiting === true ? <ReviewButtons task={task} parent={parent} /> : null}
            </div>
          ),
      };
    }
    case "決定":
      return {
        ...base,
        ...(step.decision === undefined ? {} : { decisionKey: decisionKey(task, step.decision) }),
        icon: <Icon of={BoxIcon.審查} size={16} />,
        children: <ReviewDecided task={task} auto={step.auto === true} {...(step.unknown === undefined ? {} : { unknown: step.unknown })} />,
      };
  }
}

export function Review({
  task,
  repo,
  share = null,
  parent = null,
  parentGate = "known",
  asking = false,
  advice = true,
}: {
  task: Task;
  repo: string;
  // 手機任務頁把建議那一行放在頁首，這裡不再畫一次。抽屜裡的任務頁照畫。
  advice?: boolean;
  share?: RunShare | null;
  parent?: Task | null;
  // 主任務讀到了沒：不是 known 就不算關卡設定，決定那一步寫讀取中或讀不到。
  parentGate?: "known" | "loading" | "failed";
  // 這一站停下來問、上面已經有問題：不畫「還沒有東西可看」。
  asking?: boolean;
}): ReactNode {
  const mobile = useIsMobile();
  const view = useContext(WaitViewContext);
  const settings = useGateSettingsContext();
  const rows = useMemo(() => stationRows(task, share), [task, share]);
  const { rounds } = useMemo(() => reviewSteps(task, rows, settings, parent, parentGate), [task, rows, settings, parent, parentGate]);
  // 難撤銷 × 大範圍：要逐行讀 diff。連到編號最新的 PR；沒有 PR 只寫字。其他格與標籤矛盾（level 是 null）都不畫。
  const latest = task.pulls.reduce<number | null>((m, p) => (m === null || p.number > m ? p.number : m), null);
  const running = stationRunning(task, "review");
  const empty = !asking && !running && rounds.length === 0 && task.pulls.length === 0 && task.severity.level !== "major";
  const lastNote = rounds.at(-1)?.steps.find((s) => s.title === "程式檢查結果");
  const withHalt = useHaltRounds(task, "review");
  const specs: RoundSpec[] = withHalt(
    rounds.map((r) => ({
      n: r.n,
      ...(r.time === undefined ? {} : { time: r.time }),
      steps: r.steps.map((s) => stepSpec(task, repo, share, parent, mobile, running, lastNote, view, s)),
    })),
  );
  return (
    <div className="station-panel-body review-scene" data-station-panel="review">
      {advice ? <AdviceLine task={task} /> : null}
      {empty && specs.length === 0 ? <MText data-part="station-empty">還沒有東西可看</MText> : null}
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
      {/* 帳號問不到時伺服器不給任何一輪，stepper 沒有風險說明那一步可以放字，所以放在它上面 */}
      {task.account_unknown === true && lastNote === undefined && task.pulls.length > 0 ? <AccountUnknownNote /> : null}
      <Stepper rounds={specs} />
    </div>
  );
}
