import { useMemo, type ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import type { RunAt } from "../../shared/run-position.ts";
import { useFullTask } from "../detail/useFullTask.ts";
import { useGlossary } from "../detail/useGlossary.ts";
import { useSpec } from "../detail/useSpec.ts";
import { ToOuterLoop } from "../outer/ToOuterLoop.tsx";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import { relationOf, type RelationsState } from "../relations/useRelations.ts";
import type { Route } from "../route.ts";
import { TaskPage } from "./TaskPage.tsx";

// 任務頁的資料接線：讀規格、已關任務的完整版、詞彙表，畫 TaskPage。
// 整頁（#/task/<編號>[/<站>]）與任務連結抽屜共用同一個。
export function TaskRoute(props: {
  number: number | null;
  raw: string;
  station: Extract<Route, { page: "task" }>["station"];
  run?: number | "latest";
  history?: boolean;
  mobileHistory?: boolean;
  at?: RunAt;
  tasks: Task[];
  now: string;
  relations: RelationsState;
  repo: string;
  loading: boolean;
  pollAt: string | null;
  seedQuery: string;
  settled: boolean;
}): ReactNode {
  const glossary = useGlossary();
  const { number, raw } = props;
  const task = number === null ? undefined : props.tasks.find((t) => t.number === number);
  const spec = useSpec(task, props.pollAt, props.seedQuery);
  // 已關的任務在清單裡是精簡版：讀完整版換進去給決定頁。
  const full = useFullTask(task);
  // 登記：規格（idle 算完成，但規格關卡的任務在 effect 跑之前還是 idle，那一格不算）、完整版、找不到之前的讀取中。
  const specPending = spec.phase === "loading" || (task?.place?.box === "規格關卡" && spec.phase === "idle");
  useReadyWhen("spec", !specPending);
  useReadyWhen("full", full.state !== "loading");
  const tasks = useMemo(
    () => (full.task === undefined || full.task === task ? props.tasks : props.tasks.map((t) => (t.number === full.task!.number ? full.task! : t))),
    [props.tasks, task, full.task],
  );
  if (task?.outer !== undefined) return <ToOuterLoop />;
  return (
    <TaskPage
      number={number}
      raw={raw}
      tasks={tasks}
      full={{ state: full.state, reason: full.reason, load: full.load, retry: full.retry }}
      now={props.now}
      repo={props.repo}
      relation={number === null ? undefined : relationOf(props.relations, number)}
      relations={props.relations}
      glossary={glossary}
      spec={spec}
      loading={props.loading}
      station={props.station}
      settled={props.settled}
      {...(props.run === undefined ? {} : { run: props.run })}
      {...(props.history === true ? { history: true } : {})}
      {...(props.mobileHistory === true ? { mobileHistory: true } : {})}
      {...(props.at === undefined ? {} : { at: props.at })}
    />
  );
}
