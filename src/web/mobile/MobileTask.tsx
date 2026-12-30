import { Button } from "@mantine/core";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import type { RunAt } from "../../shared/run-position.ts";
import { PositionView } from "../task/position/PositionView.tsx";
import { ArticlePullSource } from "../article-lightbox/pullSource.tsx";
import { stationStates, type StationKey } from "../../shared/task-stations.ts";
import { waitingOn } from "../../shared/waiting-on.ts";
import { useFullTask } from "../detail/useFullTask.ts";
import { useDispatchHaltView } from "../halt/DispatchHaltContext.ts";
import { haltSteps, taskHalt, unlistedStep } from "../halt/taskHalt.ts";
import { TaskHaltContext } from "../halt/TaskHaltContext.ts";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import { LoadingScreen } from "../load/LoadingScreen.tsx";
import { TASK_LOAD_KEYS } from "../load/pageNeeds.ts";
import type { LoadState } from "../load/useLoad.ts";
import { RelationsBar } from "../relations/RelationsBar.tsx";
import { useHistoryOf } from "../task/history/HistoryPage.tsx";
import type { RelationsState, RelationView } from "../relations/useRelations.ts";
import { Skel } from "../skeleton/Skel.tsx";
import { awaitingSubtasks, stepOfStation, taskSteps, type StepKey } from "../task/steps.ts";
import { DesignClosedContext } from "../task/design/designClosed.ts";
import { NextBarOrphan } from "../task/NextBar.tsx";
import { RevealContext } from "../task/stepper/RevealContext.ts";
import { taskKind } from "../task/taskKind.ts";
import { statusLine } from "../task/ThreeColHead.tsx";
import type { SpecRef } from "./MobileHome.tsx";
import { MobileHistory } from "./MobileHistory.tsx";
import { MobileHistoryEntry } from "./MobileHistoryEntry.tsx";
import { MobilePageSkel } from "./MobilePageSkel.tsx";
import { MobileStepFloat } from "./MobileStepFloat.tsx";
import { initialStep, MobileStepper, StepContent } from "./MobileStepper.tsx";
import { MobileTaskHead } from "./MobileTaskHead.tsx";
import { MobileTaskLists } from "./MobileTaskLists.tsx";
import { useDecisionJump } from "./useDecisionJump.ts";

// 手機任務頁（specs/mobile-task-page）。網址多 /history 就畫手機歷史頁（specs/mobile-task-history）。
// 這一頁的送出都在各站自己的元件裡（例如停下來那一塊的「重新派工」），這一層只接手下一筆那一條。
// 內文與留言是別人寫的字，一律當文字節點放，不當 Markdown 或 HTML。

export interface MobileTaskProps {
  // null：還沒讀完。
  tasks: Task[] | null;
  number: number | null;
  raw: string;
  // 讀取失敗的原因。沒有失敗是 null。
  failure: string | null;
  relations: RelationsState;
  // 這一筆的關聯，供步驟找子任務與主任務。
  relation: RelationView | undefined;
  repo: string;
  // 規格清單：步驟列的規格那一站用（B）。
  specs: SpecRef[];
  // 畫面上的現在，由 App 的時鐘傳進來。
  now: string;
  onRetry: () => void;
  // 網址是歷史頁。
  history?: boolean;
  // 網址帶位置：整頁換成定位畫面。
  at?: RunAt;
  // 直接開網址、單筆還沒讀完（或失敗、找不到）：整頁換成這一份。其餘時候不給。
  direct?: { phase: "loading" | "failed" | "not-found"; load: LoadState | null; reason: string | null; retry: () => void };
}

function Back({ to }: { to: "line" | "done" }): ReactNode {
  return (
    <a className="m-back" href={to === "line" ? "#/m/line" : "#/m/done"}>
      {to === "line" ? "‹ 產線" : "‹ 已完成"}
    </a>
  );
}

// 一個區塊裡的內容還沒到：幾條膠囊。
function SectionSkel(): ReactNode {
  return (
    <div role="status" aria-label="讀取中">
      <Skel shape="pill" w="100%" h="1em" />
      <Skel shape="pill" w="70%" h="1em" />
    </div>
  );
}

function Notice({ children }: { children: ReactNode }): ReactNode {
  return (
    <div className="m-task">
      <Back to="line" />
      {children}
    </div>
  );
}

function TaskBody({
  task,
  tasks,
  relations,
  relation,
  repo,
  specs,
  now,
  history,
}: {
  task: Task;
  tasks: Task[];
  relations: RelationsState;
  relation: RelationView | undefined;
  repo: string;
  specs: SpecRef[];
  now: string;
  history: boolean;
}): ReactNode {
  // 已關任務在清單裡是精簡版，進頁讀一次完整版。開著的不讀，也不發請求。
  const full = useFullTask(task);
  const shown = full.task ?? task;
  // 進任務頁讀一次歷史，入口與歷史頁共用。已關任務等完整版讀完再讀：精簡版與完整版的留言數不同，會讀兩次。
  const taskHistory = useHistoryOf(shown, full.state !== "loading");
  // 歷史頁要展開哪一件（entryKey）。只記在任務頁，不進網址。離開歷史頁就忘掉。
  const [historyTarget, setHistoryTarget] = useState<string | null>(null);
  useEffect(() => {
    if (!history) return;
    return () => setHistoryTarget(null);
  }, [history]);
  // 狀態那一行與剛移走提醒用的步驟：規格四步用不到，不讀規格。
  const parentNumber = relation !== undefined && relation.status === "ok" ? relation.parent : null;
  const parent = parentNumber === null ? null : (tasks.find((t) => t.number === parentNumber) ?? null);
  const childNumbers = relation !== undefined && relation.status === "ok" ? relation.children : null;
  const kids = useMemo(() => (childNumbers ?? []).flatMap((n) => tasks.find((t) => t.number === n) ?? []), [childNumbers, tasks]);
  const states = useMemo(() => stationStates(task, parent, kids), [task, parent, kids]);
  const current: StationKey = states.stations.find((s) => s.status === "waiting")?.key ?? states.current;
  const relationLoaded = relation !== undefined && relation.status === "ok";
  const kind = useMemo(() => taskKind(task, parent, kids, relationLoaded), [task, parent, kids, relationLoaded]);
  const steps = useMemo(() => taskSteps(task, parent, kids, null, now, kind), [task, parent, kids, now, kind]);
  // 選著哪一步：一定有一站。一進頁面是等你決定的站。按另一步換過去，按已選著的不變。不寫進網址。
  const [picked, setSelected] = useState<StepKey>(() => initialStep(task, steps, states, kind));
  // 直接開網址時關係還沒讀到，種類先是「分辨不出」，選中的站可能在讀到之後的步驟列裡不存在（主任務沒有實作）。
  // 這時退回依現在的種類算出來的預設選中，不然步驟列沒有任何一格被選著。
  const selected: StepKey = steps.some((s) => s.key === picked) ? picked : initialStep(task, steps, states, kind);
  const stepperRef = useRef<HTMLDivElement | null>(null);
  const contentRef = useRef<HTMLDivElement | null>(null);
  // 廠主收起來的設計稿列：換步驟再回內文還是收著。TaskBody 以任務編號重掛，跟著丟。
  const [designClosed] = useState(() => new Set<string>());
  // 主任務的實作、審查、驗證由「子任務」代表，所以拿步驟比，不拿站比。
  const childrenTurn = awaitingSubtasks(task, kind);
  const currentStep = stepOfStation(kind, childrenTurn ? "subtasks" : current);
  // 廠主沒有自己換到別的步驟，子任務開出來時才跟著換過去。
  const following = useRef(true);
  const select = (key: StepKey): void => {
    following.current = key === currentStep;
    setSelected(key);
  };
  useEffect(() => {
    if (childrenTurn && following.current) setSelected("subtasks");
  }, [childrenTurn]);
  const jump = useDecisionJump({ steps, select, contentRef });
  // 廠主自己換步驟：先清掉點決定留下的展開與亮，換回來時不自己展開。
  const choose = (key: StepKey): void => {
    jump.clear();
    select(key);
  };
  // 派工暫停中的待派工任務：頂端那一行、步驟列與中間「待派工」那一步改字（specs/dispatch-paused design 6 的 B3）。
  const haltView = useDispatchHaltView();
  useReadyWhen("halt", haltView.settled);
  const view = useMemo(
    () => (task.state === "open" && task.place?.state === "queued" ? waitingOn(task, relations, tasks) : null),
    [task, relations, tasks],
  );
  // 子任務停在分辨或規格站：步驟列沒有那一步。頂端那一行與中間照樣要寫。
  const unlisted = unlistedStep({ steps, task, parent, kids, now, current, kind });
  const paused = taskHalt({ task, view, step: unlisted ?? steps.find((s) => s.key === stepOfStation(kind, current)), halt: haltView.data?.halt ?? null });
  const shownSteps = paused?.relabel ? haltSteps(steps) : steps;
  const headSteps = paused?.relabel && unlisted !== undefined ? haltSteps([...steps, unlisted]) : shownSteps;
  // 主任務的實作、審查、驗證由「子任務」代表，所以拿步驟比，不拿站比。
  const onCurrent = selected === currentStep;
  // 輪詢帶來新的「現在的站」，而廠主不在看它：不跳，只出提醒。跟電腦版一樣。
  const [seen, setSeen] = useState<StationKey>(current);
  useEffect(() => {
    if (onCurrent && seen !== current) setSeen(current);
  }, [onCurrent, current, seen]);
  const moved = seen !== current && !onCurrent ? current : null;
  const fullPending = full.state === "loading";
  const fullFailed = full.state === "failed";
  const failed = fullFailed ? (
    <>
      <p role="alert">讀不到：{full.reason ?? "沒有原因文字"}</p>
      <Button type="button" className="m-task-retry" onClick={full.retry}>
        重試
      </Button>
    </>
  ) : null;
  const back = <Back to={task.state === "closed" ? "done" : "line"} />;
  // 讀取中：Back 之下整塊換成一個讀取畫面，不是每一節各一個。
  if (fullPending && full.load !== null) {
    return (
      <div className="m-task">
        {back}
        <LoadingScreen state={full.load} only={TASK_LOAD_KEYS} />
      </div>
    );
  }
  if (full.state === "not-found") {
    return (
      <div className="m-task">
        {back}
        <p>找不到 #{task.number}</p>
      </div>
    );
  }
  // 歷史頁換掉任務頁。TaskBody 不重掛，回任務頁時選著的那一步還在。
  if (history) return <MobileHistory number={task.number} title={task.title} history={taskHistory} target={historyTarget} />;
  return (
    <ArticlePullSource pulls={shown.pulls}>
      <div className="m-task">
        {back}
        <MobileTaskHead
          task={task}
          tasks={tasks}
          relation={relation}
          relations={relations}
          repo={repo}
          now={now}
          status={statusLine(task, headSteps, current)}
          onStatus={() => choose(stepOfStation(kind, current))}
          moved={moved}
          specs={specs}
        />
        {fullPending ? (
          <SectionSkel />
        ) : (
          failed ?? (
            <>
              <div ref={stepperRef}>
                <MobileStepper steps={shownSteps} selected={selected} onSelect={choose} idPrefix="m-" />
              </div>
              <div ref={contentRef}>
                <DesignClosedContext.Provider value={designClosed}>
                  <RevealContext.Provider value={jump.reveal}>
                    <TaskHaltContext.Provider value={paused === null ? null : { body: paused.body, mobile: true, station: current }}>
                      <StepContent task={shown} tasks={tasks} states={states} relation={relation} relations={relations} repo={repo} specs={specs} selected={selected} now={now} unlisted={unlisted !== undefined} />
                    </TaskHaltContext.Provider>
                  </RevealContext.Provider>
                </DesignClosedContext.Provider>
              </div>
              <MobileStepFloat targetRef={stepperRef} steps={shownSteps} selected={selected} onSelect={choose} contentRef={contentRef} />
            </>
          )
        )}
        <MobileTaskLists task={shown} tasks={tasks} relation={relation} onDecision={jump.pick} />
        <MobileHistoryEntry number={task.number} history={taskHistory} onPick={setHistoryTarget} />
        {/* 按鈕那一排卸掉之後（換站、讀回新資料），下一筆那一條由這裡接手，貼底。 */}
        <NextBarOrphan task={{ number: task.number }} flow={false} />
      </div>
    </ArticlePullSource>
  );
}

export function MobileTask({ tasks, number, raw, failure, relations, relation, repo, specs, now, onRetry, direct, history = false, at }: MobileTaskProps): ReactNode {
  if (direct !== undefined) {
    if (direct.phase === "not-found") return <Notice><p>找不到 #{number ?? raw}</p></Notice>;
    if (direct.phase === "failed") {
      return (
        <Notice>
          <p role="alert">讀取失敗：{direct.reason ?? "沒有原因文字"}</p>
          <Button type="button" className="m-task-retry" onClick={direct.retry}>
            重試
          </Button>
        </Notice>
      );
    }
    return <Notice>{direct.load === null ? <MobilePageSkel /> : <LoadingScreen state={direct.load} only={TASK_LOAD_KEYS} />}</Notice>;
  }
  if (failure !== null) {
    return (
      <Notice>
        <p role="alert">讀取失敗：{failure}</p>
        <Button type="button" className="m-task-retry" onClick={onRetry}>
          重試
        </Button>
      </Notice>
    );
  }
  if (tasks === null) {
    return (
      <Notice>
        <MobilePageSkel />
      </Notice>
    );
  }
  if (number === null) return <Notice><p>找不到 #{raw}</p></Notice>;
  const task = tasks.find((t) => t.number === number);
  if (task === undefined) return <Notice><p>找不到 #{number}</p></Notice>;
  return (
    <>
      <div className="m-banners">
        <RelationsBar />
      </div>
      {at === undefined ? (
        <TaskBody key={task.number} task={task} tasks={tasks} relations={relations} relation={relation} repo={repo} specs={specs} now={now} history={history} />
      ) : (
        // 定位畫面不經過 TaskBody：不讀完整版、不讀歷史，也沒有步驟列。
        <div className="m-task">
          <a className="m-back" href={`#/m/task/${task.number}`}>
            ‹ 回任務頁
          </a>
          <ArticlePullSource pulls={task.pulls}>
            <PositionView number={task.number} at={at} />
          </ArticlePullSource>
        </div>
      )}
    </>
  );
}
