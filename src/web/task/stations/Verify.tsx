import { Text as MText } from "@mantine/core";
import { useMemo, type ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import { runRows, type RunRow } from "../../../shared/run-rows.ts";
import { AnnotatableText } from "../../article-annotate/AnnotatableText.tsx";
import { annotateOf, verifyDoc, verifyScope } from "../../article-annotate/gateDoc.ts";
import { BoxIcon, StateDispatchWait, StateRunning } from "../../icons/index.ts";
import { Icon } from "../../icons/Icon.tsx";
import { useGateSettingsContext } from "../../settings/GateSettingsContext.tsx";
import { Text } from "../../Text.tsx";
import { useIsMobile } from "../../useIsMobile.ts";
import { Chip } from "../Chip.tsx";
import { PrLine } from "../PrLine.tsx";
import type { RunShare } from "../run/RunRail.tsx";
import { Stepper, type RoundSpec, type StepSpec } from "../stepper/Stepper.tsx";
import { DoneRun } from "./DoneRun.tsx";
import { StationRunningLog } from "./StationRunningLog.tsx";
import { stationRunning } from "./stationRunning.ts";
import { waitReason } from "./triageScene.ts";
import { VerifyDecide } from "./VerifyDecide.tsx";
import { VerifyThumbs } from "./VerifyThumbs.tsx";
import { verifySteps, type VerifyStep } from "./verifySteps.ts";

// 驗證站：照歷史排成一條 stepper，預設只展開最後一步（specs/task-verify-stepper/design.md 6.2）。
// 證據檔只有最新一輪還在磁碟上：舊輪不請求，縮圖列位置寫「檔案沒有留下來」。

// 驗證站所有輪的那幾列。清單還沒讀到、沒有任何一輪都是空的。
function stationRows(task: Task, share: RunShare | null): RunRow[] {
  const list = share?.list;
  if (list === undefined || list.phase !== "loaded" || list.result.status !== "ok") return [];
  return runRows(list.result.runs, task.line?.stations ?? []).filter((r) => r.station === "驗證");
}

function stepSpec(
  task: Task,
  repo: string,
  share: RunShare | null,
  mobile: boolean,
  running: boolean,
  lastEvidence: VerifyStep | undefined,
  step: VerifyStep,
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
    case "證據": {
      const pull = step.pull;
      const round = step.round;
      const newest = step === lastEvidence;
      return {
        ...base,
        icon: <Icon of={BoxIcon.驗證} size={16} />,
        children:
          pull === undefined || round === undefined ? (
            <MText className="round-none">沒有紀錄</MText>
          ) : (
            <div className="verify-pull" data-pull={pull.number}>
              <PrLine pull={pull.number} version={round.commit} repo={repo} showDiff />
              {newest ? (
                <VerifyThumbs number={pull.number} annotate={annotateOf(task)} />
              ) : (
                <MText className="evidence-files evidence-missing" c="dimmed">檔案沒有留下來</MText>
              )}
              {round.evidence === null ? (
                <MText className="round-none">沒有紀錄</MText>
              ) : newest ? (
                // 最後一輪的證據全文可標註；以前的輪次只讀
                <AnnotatableText
                  doc={verifyDoc(pull.number)}
                  markdown={round.evidence.body}
                  scope={verifyScope(task.number)}
                  textProps={{ pull: pull.number, shortPaths: true }}
                  mobile={mobile}
                />
              ) : (
                <Text pull={pull.number} shortPaths>{round.evidence.body}</Text>
              )}
            </div>
          ),
      };
    }
    case "決定":
      return {
        ...base,
        icon: <Icon of={BoxIcon.驗證} size={16} />,
        children: <VerifyDecide task={task} state={step.state} {...(step.decision === undefined ? {} : { decision: step.decision })} />,
      };
  }
}

export function Verify({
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
  const { rounds } = useMemo(() => verifySteps(task, rows, settings, parent), [task, rows, settings, parent]);
  const running = stationRunning(task, "verify");
  const empty = !running && rounds.length === 0 && task.pulls.length === 0;
  const lastEvidence = rounds.at(-1)?.steps.find((s) => s.title === "證據");
  const specs: RoundSpec[] = rounds.map((r) => ({
    n: r.n,
    steps: r.steps.map((s) => stepSpec(task, repo, share, mobile, running, lastEvidence, s)),
  }));
  return (
    <div className="station-panel-body verify-scene" data-station-panel="verify">
      {empty ? <MText data-part="station-empty">還沒有東西可看</MText> : null}
      <Stepper rounds={specs} />
    </div>
  );
}
