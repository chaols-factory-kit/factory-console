import { Card, Text as MText } from "@mantine/core";
import { useContext, useMemo, type MutableRefObject, type ReactNode } from "react";
import type { Task } from "../../../shared/model.ts";
import type { BlockView } from "../../../shared/waiting-on.ts";
import { QueueTrail } from "../../detail/QueueTrail.tsx";
import { type Held, useQueueTrail } from "../../detail/useQueueTrail.ts";
import { useHaltRounds } from "../../halt/HaltWaitStep.tsx";
import { BoxIcon, StateDispatchWait, StateRunning } from "../../icons/index.ts";
import { Icon } from "../../icons/Icon.tsx";
import { useReadyWhen } from "../../ready/ReadyRegistry.tsx";
import { Text } from "../../Text.tsx";
import { chipKind } from "../chipKind.ts";
import type { RunShare } from "../run/RunRail.tsx";
import { Stepper, type RoundSpec, type StepSpec } from "../stepper/Stepper.tsx";
import { DoneRun, Failed, Running, stationRows } from "./Triage.tsx";
import { shipSteps, type ShipStep } from "./shipSteps.ts";
import { WaitBody } from "./WaitBody.tsx";
import { waitLine } from "./waitLine.ts";
import { WaitViewContext } from "./WaitViewContext.ts";

// 上線站的中欄：照歷史排成一條 stepper，預設只展開最後一步（specs/ship-stepper/design.md 6）。

// 部署結果：上線站最新一則非冒充留言全文。不放作者與時間。
function Deployed({ task }: { task: Task }): ReactNode {
  const station = task.line?.stations.find((s) => s.station === "上線");
  const all = (station?.comments ?? []).filter((c) => !c.impersonated);
  const latest = all.reduce<(typeof all)[number] | null>((m, c) => (m === null || Date.parse(c.at) >= Date.parse(m.at) ? c : m), null);
  if (latest === null) return null;
  return (
    <section data-block="deploy-result" aria-label="部署結果">
      <Card withBorder>
        <Text taskLinks>{latest.body}</Text>
      </Card>
    </section>
  );
}

// useQueueTrail 在 Ship 這一層（走過上線才掛載）；步驟只拿結果來畫。
function stepSpec(
  task: Task,
  share: RunShare | null,
  rows: ReturnType<typeof stationRows>,
  trail: ReturnType<typeof useQueueTrail>,
  view: BlockView | null,
  step: ShipStep,
): StepSpec {
  const base = { key: step.key, title: step.label ?? step.title, state: step.state, time: step.time };
  switch (step.title) {
    case "合併佇列":
      return { ...base, icon: <Icon of={BoxIcon.上線} size={16} />, children: <QueueTrail state={trail} /> };
    case "待派工": {
      const line = waitLine(task, view);
      return { ...base, title: step.label ?? line.title, icon: <Icon of={StateDispatchWait} size={16} />, children: <WaitBody line={line} /> };
    }
    case "執行紀錄": {
      const icon = <Icon of={StateRunning} size={16} />;
      if (step.state === "done") return { ...base, icon, children: <DoneRun task={task} runN={step.runN ?? null} /> };
      const failed = task.place?.state !== "running";
      return { ...base, icon, children: failed ? <Failed task={task} row={rows.at(-1) ?? null} /> : <Running share={share} station="上線" /> };
    }
    case "部署結果":
      return { ...base, icon: <Icon of={BoxIcon.上線} size={16} />, children: <Deployed task={task} /> };
  }
}

function Steps({ task, share, queueCache }: { task: Task; share: RunShare | null; queueCache: MutableRefObject<Held | null> }): ReactNode {
  const view = useContext(WaitViewContext);
  const trail = useQueueTrail(task.number, queueCache);
  useReadyWhen("queue", trail.phase === "loaded");
  const rows = useMemo(() => stationRows(task, share, "上線"), [task, share]);
  const { rounds } = useMemo(() => shipSteps(task, rows), [task, rows]);
  const withHalt = useHaltRounds(task, "ship");
  const specs: RoundSpec[] = withHalt(rounds.map((r) => ({ n: r.n, time: r.time, steps: r.steps.map((s) => stepSpec(task, share, rows, trail, view, s)) })));
  return <Stepper rounds={specs} />;
}

// 還沒上線：不畫 stepper，也不掛 useQueueTrail，不發請求。
export function Ship({
  task,
  queueCache,
  share = null,
}: {
  task: Task;
  queueCache: MutableRefObject<Held | null>;
  share?: RunShare | null;
}): ReactNode {
  const station = task.line?.stations.find((s) => s.station === "上線");
  const visited = station?.visited === true;
  return (
    <div className="station-panel-body" data-station-panel="ship">
      {visited ? (
        <Steps task={task} share={share} queueCache={queueCache} />
      ) : (
        <section data-block="deploy-result" aria-label="部署結果">
          <Card withBorder>
            <MText>{station?.not_visited_note ?? "還沒上線"}</MText>
          </Card>
        </section>
      )}
    </div>
  );
}
