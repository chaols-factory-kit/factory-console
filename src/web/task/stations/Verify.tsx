import { Text as MText } from "@mantine/core";
import { useContext, useMemo, useRef, type ReactNode } from "react";
import type { PullRequest, PullRound, Task } from "../../../shared/model.ts";
import { isQueued } from "../../../shared/queue.ts";
import type { BlockView } from "../../../shared/waiting-on.ts";
import type { EvidenceRef } from "../../../shared/update-log.ts";
import { runRows, type RunRow } from "../../../shared/run-rows.ts";
import { AnnotatableText } from "../../article-annotate/AnnotatableText.tsx";
import { annotateOf, verifyDoc, verifyScope } from "../../article-annotate/gateDoc.ts";
import { QueueCheckMoving } from "../../detail/QueueCheckMoving.tsx";
import { useHaltRounds } from "../../halt/HaltWaitStep.tsx";
import { BoxIcon, StateDispatchWait, StateRunning } from "../../icons/index.ts";
import { Icon } from "../../icons/Icon.tsx";
import { MergingLines } from "../../merging/MergingLine.tsx";
import { useGateSettingsContext } from "../../settings/GateSettingsContext.tsx";
import { SHOWCASE } from "../../showcase/flag.ts";
import { Text } from "../../Text.tsx";
import { useIsMobile } from "../../useIsMobile.ts";
import { AccountUnknownNote } from "../AccountUnknownNote.tsx";
import { PrLine } from "../PrLine.tsx";
import type { RunShare } from "../run/RunRail.tsx";
import { Stepper, type RoundSpec, type StepSpec } from "../stepper/Stepper.tsx";
import { DoneRun } from "./DoneRun.tsx";
import { StationRunningLog } from "./StationRunningLog.tsx";
import { stationRunning } from "./stationRunning.ts";
import { useArticleFiles } from "./useArticleFiles.ts";
import { WaitBody } from "./WaitBody.tsx";
import { waitLine } from "./waitLine.ts";
import { WaitViewContext } from "./WaitViewContext.ts";
import { decisionKey } from "../decisionKey.ts";
import { VerifyButtons, VerifyDecided } from "./VerifyDecide.tsx";
import { VerifyThumbs } from "./VerifyThumbs.tsx";
import { verifySteps, type VerifyStep } from "./verifySteps.ts";

// 驗證站：照歷史排成一條 stepper，預設只展開最後一步（specs/task-verify-stepper/design.md 6.2）。
// 每一輪畫自己的證據檔：最新一輪不帶 commit，舊輪展開才請求、帶那一輪的 commit（specs/evidence-old-rounds）。

// 驗證站所有輪的那幾列。清單還沒讀到、沒有任何一輪都是空的。
function stationRows(task: Task, share: RunShare | null): RunRow[] {
  const list = share?.list;
  if (list === undefined || list.phase !== "loaded" || list.result.status !== "ok") return [];
  return runRows(list.result.runs, task.line?.stations ?? []).filter((r) => r.station === "驗證");
}

// 這一輪沒有證據：帳號還問不到就寫明原因，否則照舊。
function Empty({ task }: { task: Task }): ReactNode {
  return task.account_unknown === true ? <AccountUnknownNote /> : <MText className="round-none">沒有紀錄</MText>;
}

// 一輪的證據：PR 資訊、證據全文、其他截圖與錄影、決定按鈕（specs/evidence-article-layout/design.md 6.4）。
// 最新一輪的全文可標註（PR 已經合併的只讀）、清單不帶 commit；以前的輪次只讀，步驟展開才掛上、帶那一輪的 commit。
function EvidenceRound({
  task,
  repo,
  mobile,
  pull,
  round,
  newest,
  awaiting,
  cache,
}: {
  task: Task;
  repo: string;
  mobile: boolean;
  pull: PullRequest;
  round: PullRound;
  newest: boolean;
  awaiting: boolean;
  cache: Map<string, EvidenceRef[]>;
}): ReactNode {
  const [article, used] = useArticleFiles(round.evidence?.body ?? null);
  return (
    <div className="verify-pull" data-pull={pull.number}>
      <PrLine pull={pull.number} repo={repo} showNumber={task.pulls.length > 1} />
      {round.evidence === null ? (
        <Empty task={task} />
      ) : (
        <div ref={article}>
          {newest && task.place?.ship === undefined ? (
            <AnnotatableText
              doc={verifyDoc(pull.number)}
              markdown={round.evidence.body}
              scope={verifyScope(task.number)}
              textProps={{ pull: pull.number, shortPaths: true, chapters: true, ...(annotateOf(task) === undefined ? {} : { annotate: { task: task.number } }) }}
              mobile={mobile}
            />
          ) : (
            <Text pull={pull.number} shortPaths chapters>{round.evidence.body}</Text>
          )}
        </div>
      )}
      {newest ? (
        <VerifyThumbs number={pull.number} annotate={annotateOf(task)} used={used} />
      ) : (
        <VerifyThumbs number={pull.number} commit={round.commit} cache={cache} used={used} />
      )}
      {/* 驗證關卡是自動決定的沒有按鈕：排在合併佇列裡時，在放按鈕的同一個位置寫「合併中」 */}
      {awaiting ? <VerifyButtons task={task} /> : newest && !SHOWCASE ? <MergingLines task={task} /> : null}
    </div>
  );
}

function stepSpec(
  task: Task,
  repo: string,
  share: RunShare | null,
  mobile: boolean,
  running: boolean,
  lastEvidence: VerifyStep | undefined,
  cache: Map<string, EvidenceRef[]>,
  view: BlockView | null,
  step: VerifyStep,
): StepSpec {
  const base = { key: step.key, title: step.title, state: step.state, time: step.time };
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
    case "證據": {
      const pull = step.pull;
      const round = step.round;
      const newest = step === lastEvidence;
      return {
        ...base,
        icon: <Icon of={BoxIcon.驗證} size={16} />,
        // 自動決定的任務這一步預設收著：排在合併佇列裡時打開，裡面那一行才看得到。
        ...(newest && isQueued(task) ? { defaultOpen: true } : {}),
        children:
          pull === undefined || round === undefined ? (
            <Empty task={task} />
          ) : (
            <EvidenceRound
              task={task}
              repo={repo}
              mobile={mobile}
              pull={pull}
              round={round}
              newest={newest}
              awaiting={step.awaiting === true}
              cache={cache}
            />
          ),
      };
    }
    case "決定":
      return {
        ...base,
        icon: <Icon of={BoxIcon.驗證} size={16} />,
        ...(step.decision === undefined ? {} : { decisionKey: decisionKey(task, step.decision) }),
        children: (
          <VerifyDecided
            auto={step.auto === true}
            {...(step.unknown === undefined ? {} : { unknown: step.unknown })}
            {...(step.decision === undefined ? {} : { decision: step.decision })}
          />
        ),
      };
  }
}

export function Verify({
  task,
  repo,
  share = null,
  parent = null,
  parentGate = "known",
  asking = false,
}: {
  task: Task;
  repo: string;
  share?: RunShare | null;
  parent?: Task | null;
  // 主任務讀到了沒：不是 known 就不算關卡設定，決定那一步寫讀取中或讀不到。
  parentGate?: "known" | "loading" | "failed";
  // 這一站停下來問、上面已經有問題：不畫「還沒有東西可看」。
  asking?: boolean;
}): ReactNode {
  const mobile = useIsMobile();
  const view = useContext(WaitViewContext);
  // 舊輪讀過的證據清單：步驟收合會卸掉內容，留在這裡才不會再展開就再請求。
  const cache = useRef(new Map<string, EvidenceRef[]>());
  const settings = useGateSettingsContext();
  const rows = useMemo(() => stationRows(task, share), [task, share]);
  const { rounds } = useMemo(() => verifySteps(task, rows, settings, parent, parentGate), [task, rows, settings, parent, parentGate]);
  const running = stationRunning(task, "verify");
  const empty = !asking && !running && rounds.length === 0 && task.pulls.length === 0;
  const lastEvidence = rounds.at(-1)?.steps.find((s) => s.title === "證據");
  const withHalt = useHaltRounds(task, "verify");
  const specs: RoundSpec[] = withHalt(
    rounds.map((r) => ({
      n: r.n,
      time: r.time,
      steps: r.steps.map((s) => stepSpec(task, repo, share, mobile, running, lastEvidence, cache.current, view, s)),
    })),
  );
  return (
    <div className="station-panel-body verify-scene" data-station-panel="verify">
      <QueueCheckMoving task={task} />
      {empty && specs.length === 0 ? <MText data-part="station-empty">還沒有東西可看</MText> : null}
      {/* 帳號問不到時伺服器不給任何一輪，stepper 沒有證據那一步可以放字，所以放在它上面 */}
      {task.account_unknown === true && lastEvidence === undefined && task.pulls.length > 0 ? <AccountUnknownNote /> : null}
      <Stepper rounds={specs} />
    </div>
  );
}
