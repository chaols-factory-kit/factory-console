import { Button, Text as MText } from "@mantine/core";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { decisionKey } from "./decisionKey.ts";
import { parentGateOf } from "./parentGate.ts";
import type { Task } from "../../shared/model.ts";
import { ArticlePullSource } from "../article-lightbox/pullSource.tsx";
import { stationStates, stationOfKey, type StationKey } from "../../shared/task-stations.ts";
import { useRefreshTask } from "../feedback/RefreshTask.tsx";
import { decisionQueue } from "../decide/queue.ts";
import { ReqJumpContext, useReqJumpState } from "../docs/reqJump.ts";
import type { DocTab } from "../docs/SpecDocs.tsx";
import { CacheNote } from "../detail/CacheNote.tsx";
import type { SpecState } from "../detail/Now.tsx";
import type { GlossaryState } from "../detail/useGlossary.ts";
import type { Held } from "../detail/useQueueTrail.ts";
import type { HeldDetail, PullDetailCache } from "./stations/usePullDetail.ts";
import { ColumnBusyScope } from "../ready/ColumnBusy.tsx";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import type { RelationsState, RelationView } from "../relations/useRelations.ts";
import { useGateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { Removed } from "../showcase/Removed.tsx";
import { Skel } from "../skeleton/Skel.tsx";
import { LoadingScreen } from "../load/LoadingScreen.tsx";
import { TASK_LOAD_KEYS } from "../load/pageNeeds.ts";
import type { LoadState } from "../load/useLoad.ts";
import { ActionDock } from "./ActionDock.tsx";
import { newSpecVersionsCache, type SpecVersionsCache } from "./stations/useSpecVersions.ts";
import { waitingOn } from "../../shared/waiting-on.ts";
import { useDispatchHaltView } from "../halt/DispatchHaltContext.ts";
import { haltSteps, taskHalt, unlistedStep } from "../halt/taskHalt.ts";
import { TaskHaltContext } from "../halt/TaskHaltContext.ts";
import { WaitViewContext } from "./stations/WaitViewContext.ts";
import { RevealContext } from "./stepper/RevealContext.ts";
import { StepperSkel } from "./stepper/StepperSkel.tsx";
import { Ask } from "./Ask.tsx";
import { NextBarOrphan } from "./NextBar.tsx";
import { Review } from "./stations/Review.tsx";
import { Spec } from "./stations/Spec.tsx";
import { Verify } from "./stations/Verify.tsx";
import { DraftProvider, useDraftFilled } from "./DraftStore.tsx";
import { useTaskNav } from "../taskDrawer/TaskNavContext.ts";
import { FollowButton } from "./FollowButton.tsx";
import { useFollow } from "./useFollow.ts";
import { InfoRail } from "./InfoRail.tsx";
import { InfoToggle } from "./InfoToggle.tsx";
import widthCss from "./articleWidth.module.css";
import { ReadingScope } from "./ReadingScope.tsx";
import { useReadingToc } from "./useReadingToc.ts";
import { ReadingToc, TOC_STEPS } from "./ReadingToc.tsx";

import { stationOfStep, stepHref } from "./stepHref.ts";
import { HistoryPage, useHistoryOf } from "./history/HistoryPage.tsx";
import { specDocStep, specStationActive, writingStep } from "./specStep.ts";
import { StepRail } from "./StepRail.tsx";
import { awaitingSubtasks, stepOfStation, taskSteps, type StepKey } from "./steps.ts";
import { taskKind } from "./taskKind.ts";
import { ThreeColHead } from "./ThreeColHead.tsx";
import { Implement } from "./stations/Implement.tsx";
import { SubtaskList } from "./SubtaskList.tsx";
import { Ship } from "./stations/Ship.tsx";
import { Body } from "./stations/Body.tsx";
import { DesignClosedContext } from "./design/designClosed.ts";
import { Triage } from "./stations/Triage.tsx";
import { DecideScene } from "./stations/TriageScene.tsx";
import { decideLayout } from "./stations/triageScene.ts";
import { stoppedKind } from "../../shared/stoppedKind.ts";
import { StoppedScene } from "./stopped/StoppedScene.tsx";
import type { HistoryState } from "./history/useTaskHistory.ts";
import { triageAvailable } from "../actions/Triage.tsx";
import { RunView } from "./run/RunView.tsx";
import { RunPlaceContext } from "./run/RunPlaceTag.tsx";
import type { RunShare } from "./run/RunRail.tsx";
import { useRunShare } from "./run/useRunShare.ts";
import { FailedRunLink } from "./run/FailedRunLink.tsx";
import { PositionView } from "./position/PositionView.tsx";
import type { RunAt } from "../../shared/run-position.ts";

// ── 外框 ─────────────────────────────────────────────────────────────────

// 整頁還沒讀到：標題一條膠囊、內容是照 stepper 排的骨架。role="status" 只在 StepperSkel 上，這裡不再包一層。
function TaskPageSkel(): ReactNode {
  return (
    <div>
      <Skel shape="pill" w="40%" h="1.2em" />
      <StepperSkel />
    </div>
  );
}

export interface TaskPageProps {
  number: number | null;
  raw: string;
  tasks: Task[];
  now: string;
  repo?: string;
  relation?: RelationView;
  relations?: RelationsState;
  spec?: SpecState;
  onSpecDone?: () => void;
  glossary?: GlossaryState;
  // 重讀還沒回來。只在編號不在清單裡時有意義：寫讀取中，不寫找不到。
  loading?: boolean;
  // 這一筆是精簡版時，讀完整版的進度（useFullTask）。讀取中與失敗都不畫分頁。
  full?: { state: "ready" | "loading" | "failed" | "not-found"; reason: string | null; load?: LoadState | null; retry: () => void };
  // 網址帶的站：null 沒帶，"unknown" 帶了但認不得。選中的站由它決定，不是元件 state。
  station?: StepKey | "unknown" | null;
  // 規格與關係都讀完了（成功或失敗），而且重讀過一次（第一份清單的 place 還沒帶規格）。沒讀完時，哪一站走得到還會變，所以不先把網址補成現在的站。
  settled?: boolean;
  // 網址有 run 段時中間換成那一輪的執行紀錄。沒有這個欄位就是照舊。
  run?: number | "latest";
  // 網址有 history 段時中間換成歷史頁，左欄右欄不動。
  history?: boolean;
  // 歷史頁畫成手機版。手機寬度的任務抽屜用；手機整頁走自己的 MobileHistory。
  mobileHistory?: boolean;
  // 網址有 at 段時中間換成定位畫面，左欄右欄不動。
  at?: RunAt;
}

// 任務頁：#/task/<編號>[/<站>]。上方固定區、一排七站分頁、下面一站一頁。
// 只讀 tasks、relations、spec、full，自己不 fetch；沒開的站不掛載。
export function TaskPage({
  number,
  raw,
  tasks,
  now,
  repo = "",
  relation,
  relations,
  spec = { phase: "idle" },
  onSpecDone: onSpecDoneProp,
  glossary = { phase: "idle" },
  loading = false,
  full = { state: "ready", reason: null, retry: () => {} },
  station = null,
  settled = true,
  run,
  history = false,
  mobileHistory = false,
  at,
}: TaskPageProps): ReactNode {
  const refreshTask = useRefreshTask();
  // 預設：成功後只重抓這一筆，不整頁重讀。
  const onSpecDone = onSpecDoneProp ?? ((): void => void (number === null ? undefined : refreshTask(number)));
  const settings = useGateSettingsContext();
  const relationMap = relations?.phase === "loaded" && relations.status === "ok" ? relations.relations : undefined;
  const parentNumberOf = (n: number): number | null => relationMap?.[n]?.parent ?? null;
  const gate = settings === null ? undefined : { settings, parentOf: parentNumberOf };
  const queue = decisionQueue(tasks, gate);
  // 審查停的任務被加進待決定時 place 已經改成 waiting，所以從 queue 找。
  const task = number === null ? undefined : (queue.find((t) => t.number === number) ?? tasks.find((t) => t.number === number));
  useReadyWhen("found", task !== undefined || !loading);
  if (task === undefined) {
    if (loading) {
      return (
        <article className="decide" data-decide="loading">
          <TaskPageSkel />
        </article>
      );
    }
    return (
      <article className="decide" data-decide="not-found">
        <MText role="alert">{`找不到 #${number ?? raw}`}</MText>
      </article>
    );
  }
  if (full.state !== "ready") {
    if (full.state === "not-found") {
      return (
        <article className="decide" data-decide="not-found">
          <MText role="alert">{`找不到 #${number ?? raw}`}</MText>
        </article>
      );
    }
    return (
      <article className="decide" data-decide={full.state}>
        {full.state === "loading" ? (
          full.load === undefined || full.load === null ? <TaskPageSkel /> : <LoadingScreen state={full.load} only={TASK_LOAD_KEYS} />
        ) : (
          <>
            <MText role="alert">{full.reason}</MText>
            <Button type="button" variant="default" onClick={full.retry}>重試</Button>
          </>
        )}
      </article>
    );
  }
  // 編號當 key：換任務整頁重掛，草稿清空、「已經到…」的基準重算。
  // DraftProvider 在外面：TaskPageBody 要讀「有沒有字」來決定跟隨中要不要切。
  // 這一筆任務的內文、留言、提問裡的圖，從它最新的 PR 找。整頁與抽屜都走這裡。
  return (
    <ArticlePullSource pulls={task.pulls}>
      <DraftProvider key={task.number}>
        <TaskPageBody
          task={task}
          tasks={tasks}
          queue={queue}
          now={now}
          repo={repo}
          relation={relation}
          relations={relations}
          relationMap={relationMap}
          parentNumberOf={parentNumberOf}
          spec={spec}
          onSpecDone={onSpecDone}
          glossary={glossary}
          station={station}
          settled={settled}
          run={run}
          history={history}
          mobileHistory={mobileHistory}
          at={at}
        />
      </DraftProvider>
    </ArticlePullSource>
  );
}

const PANEL_ID = "line-tabpanel";

// 規格四份：步驟對 SpecDocs 的分頁（畫面那一份在 SpecDocs 叫 screen）。
const DOC_OF_STEP: Partial<Record<StepKey, DocTab>> = {
  "spec-requirements": "requirements",
  "spec-ui": "screen",
  "spec-design": "design",
  "spec-tasks": "tasks",
};

function TaskPageBody({
  task: listed,
  tasks,
  queue,
  now,
  repo,
  relation,
  relations,
  relationMap,
  parentNumberOf,
  spec,
  onSpecDone,
  glossary,
  station,
  settled,
  run,
  history,
  mobileHistory,
  at,
}: {
  settled: boolean;
  run: number | "latest" | undefined;
  history: boolean;
  mobileHistory: boolean;
  at: RunAt | undefined;
  task: Task;
  tasks: Task[];
  queue: Task[];
  now: string;
  repo: string;
  relation: RelationView | undefined;
  relations: RelationsState | undefined;
  relationMap: Record<number, RelationView> | undefined;
  parentNumberOf: (n: number) => number | null;
  spec: SpecState;
  onSpecDone: () => void;
  glossary: GlossaryState;
  station: StepKey | "unknown" | null;
}): ReactNode {
  // queue 的讀取結果：切走再切回「上線」不重讀。換任務整頁重掛，ref 跟著清掉。
  const queueCache = useRef<Held | null>(null);
  // PR 細節的讀取結果：切走再切回「實作」不重讀。
  const detailCache = useRef<HeldDetail | null>(null);
  // 規格歷史的讀取結果：一個任務一份，切站再切回不重讀。換任務整頁重掛，跟著丟。
  const versionsCache = useRef<SpecVersionsCache | null>(null);
  versionsCache.current ??= newSpecVersionsCache();
  // 廠主收起來的設計稿列：切到別站再回內文還是收著。換任務整頁重掛，跟著丟。
  const [designClosed] = useState(() => new Set<string>());
  const inDrawer = useTaskNav().inDrawer;
  const task = listed;
  // 輪清單與正在跑的那一輪，任務頁讀一次，中間各站共用。不依賴右欄。
  const share = useRunShare(task);
  // 歷史讀一次，右欄的入口與中欄的歷史頁共用。
  const taskHistory = useHistoryOf(task);
  const parentNumber = parentNumberOf(task.number);
  const parent = parentNumber === null ? null : (tasks.find((t) => t.number === parentNumber) ?? null);
  const childNumbers = relation !== undefined && relation.status === "ok" ? relation.children : null;
  const kids = useMemo(
    () => (childNumbers ?? []).flatMap((n) => tasks.find((t) => t.number === n) ?? []),
    [childNumbers, tasks],
  );
  const states = useMemo(() => stationStates(task, parent, kids), [task, parent, kids]);
  const { stations } = states;
  // 排隊中的任務在等誰：算一次，各站「待派工」那一步讀（specs/task-queued-step/design.md 6 的 B4）。
  const waitView = useMemo(
    () => (task.state === "open" && task.place?.state === "queued" ? waitingOn(task, relations ?? { phase: "loading" }, tasks) : null),
    [task, relations, tasks],
  );
  // 開哪一站：等你決定的那一站（待決定併進它停下來的站），沒有就是現在所在的站。
  const statusWaiting = stations.find((s) => s.status === "waiting")?.key ?? null;
  const current: StationKey = statusWaiting ?? states.current;

  const specFiles =
    spec.phase === "loaded" ? spec.feature : spec.phase === "loading" || spec.phase === "idle" ? "loading" : spec.phase === "none" ? "none" : null;
  const kind = taskKind(task, parent, kids, relation !== undefined && relation.status === "ok");
  const steps = useMemo(
    () => taskSteps(task, parent, kids, specFiles, now, kind, { specTitle: true }),
    [task, parent, kids, specFiles, now, kind],
  );
  // 跟隨的目標：現在的站。主任務拆完在等子任務時換成「子任務」。
  const followed = awaitingSubtasks(task, kind) ? "subtasks" : current;
  // 對到左欄的哪一步：主任務的實作、審查、驗證都是「子任務」。
  const currentStep = stepOfStation(kind, followed);
  // 派工暫停中的待派工任務：左欄小字與中間「待派工」那一步改字（specs/dispatch-paused design 6 的 B3）。
  const haltView = useDispatchHaltView();
  useReadyWhen("halt", haltView.settled);
  // 子任務停在分辨或規格站：左欄沒有那一步，中間照樣要寫原因。
  const unlisted = unlistedStep({ steps, task, parent, kids, now, current, kind });
  // 照現在的站判，不照跟隨的目標：等收尾的主任務預設開「子任務」，左欄的規格照樣要寫派工暫停中。
  const paused = taskHalt({ task, view: waitView, step: unlisted ?? steps.find((s) => s.key === stepOfStation(kind, current)), halt: haltView.data?.halt ?? null });
  const specFeature = spec.phase === "loaded" ? spec.feature : null;
  // 規格有四份可點時，「規格」是標題。舊網址 spec 與跟隨走到規格，都換成其中一份。
  const docsListed = steps.some((s) => s.key === "spec-requirements");

  // 選中的步驟由網址決定。沒帶、認不得、指到不能選的步驟，都開現在的站。
  const requested = station !== null && station !== "unknown" ? steps.find((s) => s.key === station) : undefined;
  const requestedOk = station === "spec" ? docsListed : requested !== undefined && requested.selectable;
  // 網址不帶站也沒有 run 段就是跟隨中：顯示正在進行的站，網址不動。
  const filled = useDraftFilled();
  const follow = useFollow({
    number: task.number,
    station,
    run,
    history,
    ...(at === undefined ? {} : { at }),
    current: followed,
    filled,
    settled,
    closed: task.place === null,
    requestedOk,
  });
  const picked: StepKey = follow.following ? stepOfStation(kind, follow.shown) : requestedOk ? (station as StepKey) : currentStep;
  const fromUrl: StepKey =
    picked === "spec" && docsListed ? specDocStep(specFeature, !follow.following && station === "spec" ? "url" : "follow") : picked;
  // 從拆單的「對應需求」跳過來：中欄換成需求，網址不動。網址自己換了（歷史、執行紀錄、別的站）就放掉。
  const reqJump = useReqJumpState();
  const dropReqJump = reqJump.drop;
  useEffect(() => dropReqJump(), [station, run, history, at, dropReqJump]);
  const selected: StepKey = reqJump.active !== null && docsListed ? "spec-requirements" : fromUrl;
  const selectedStation = stationOfStep(selected);
  // 中欄是歷史頁（定位畫面蓋過它）：左欄不選任何站。
  const historyShown = history && at === undefined;
  // 歷史頁要展開哪一件（entryKey）。只記在任務頁，不進網址。離開歷史頁就忘掉。
  const [historyTarget, setHistoryTarget] = useState<string | null>(null);
  useEffect(() => {
    if (!historyShown) return;
    return () => setHistoryTarget(null);
  }, [historyShown]);
  // 工人失敗的執行紀錄連結放在正在寫的那一份上面；規格以外的站照舊。
  // 分辨站的中欄自己畫這個連結（triage-middle-states R5.1），這裡不重複。
  const failedLinkHere =
    selectedStation === states.current &&
    selectedStation !== "triage" && (selectedStation !== "spec" || !docsListed || selected === (writingStep(specFeature, task) ?? specDocStep(specFeature, "follow")));

  // 開的這一份正是規格站正在寫的那一份：中欄放執行紀錄。
  const writingHere = docsListed && specStationActive(task) && selected === writingStep(specFeature, task);

  const scopeRef = useRef<HTMLDivElement | null>(null);
  // 驗證站的證據上下有介面的字（PR 那一行、停下來的說明），目錄只列文章的。
  const toc = useReadingToc(scopeRef, `${selected}:${run ?? ""}:${history ? "history" : ""}:${at === undefined ? "" : "at"}`, { articlesOnly: selected === "verify" });

  // 歷史頁的「回到」：記最後一個不是歷史頁也不是執行紀錄的站。重整後沒有記，回到跟隨的現在那一站。
  const backRef = useRef<{ href: string; label: string } | null>(null);
  if (!history && run === undefined && at === undefined) {
    const label =
      selectedStation !== null ? stationOfKey(selectedStation) : selected === "body" ? "內文" : "子任務";
    backRef.current = { href: follow.following ? stepHref(task.number) : stepHref(task.number, selected), label };
  }
  const back = backRef.current ?? { href: stepHref(task.number), label: followed === "subtasks" ? "子任務" : stationOfKey(followed) };

  // 右欄點一筆決定：記下要捲的那一筆，站換好之後找得到就捲過去並標示。
  // reveal：要中欄展開的那一步（Stepper 讀）。找不到那一步時設起來，展開之後再找一次。
  const [jump, setJump] = useState<string | null>(null);
  const [reveal, setReveal] = useState<string | null>(null);
  const jumpTo = (key: string): void => {
    reqJump.drop();
    setReveal(null);
    setJump(key);
  };
  useEffect(() => {
    if (jump === null) return;
    const scope = scopeRef.current;
    const hit = scope === null ? null : Array.from(scope.querySelectorAll<HTMLElement>("[data-decision-key]")).find((e) => e.dataset.decisionKey === jump);
    if (hit !== undefined && hit !== null) {
      hit.scrollIntoView({ block: "center" });
      hit.setAttribute("data-flash", "");
      hit.addEventListener("animationend", () => hit.removeAttribute("data-flash"), { once: true });
      setReveal(jump);
      setJump(null);
      return;
    }
    // 找不到：已經在那一筆所屬的站，先設 reveal 讓那一步展開，下一次再找；
    // 設過了還找不到，就是它不存在，清掉。不在那一站就等下一次換站。
    const decision = (task.decisions ?? []).find((d) => decisionKey(task, d) === jump);
    if (decision === undefined) setJump(null);
    else if (decision.station === selectedStation) {
      if (reveal === jump) setJump(null);
      else setReveal(jump);
    }
  }, [jump, reveal, selected, selectedStation, task]);

  const select = (key: StepKey): void => {
    reqJump.drop();
    // 現在在規格：點它預設開的那一份，等於點現在的站。
    if (key === currentStep || (followed === "spec" && key === specDocStep(specFeature, "follow"))) follow.follow();
    else if (key !== fromUrl || run !== undefined || history || at !== undefined) follow.pause(key);
  };
  const followNow = (): void => {
    reqJump.drop();
    follow.follow();
  };

  // 等你決定掛在哪一站由 stationStates 判。判不出來（待補充或待裁決沒有來源）而任務在待決定清單裡，
  // 就掛在現在的站，免得決定的按鈕沒有地方放。
  const inQueue = queue.some((t) => t.number === task.number);
  const waitingStation = statusWaiting ?? (inQueue ? current : null);

  const rail = (
    <InfoRail
      task={task}
      tasks={tasks}
      relation={relation}
      {...(relations ? { relations } : {})}
      queueCache={queueCache}
      repo={repo}
      history={taskHistory}
      historyShown={historyShown}
      onPickHistory={setHistoryTarget}
      touch={mobileHistory}
      onJump={jumpTo}
    />
  );

  return (
      <article className="decide three-col" data-decide={task.number} data-station={selectedStation ?? selected} {...(inDrawer ? { "data-in-drawer": "true" } : {})}>
        <ThreeColHead task={task} repo={repo} />
        <CacheNote task={task} now={now} />
        <div className="three-col-body" data-task-station={selectedStation ?? selected}>
          <ColumnBusyScope name="col-left">
            <nav className="three-col-left" aria-label="步驟">
              <StepRail steps={paused?.relabel ? haltSteps(steps) : steps} selected={historyShown ? null : selected} onSelect={select} panelId={PANEL_ID} />
              <FollowButton mode={follow.mode} newsStation={follow.newsStation} onFollow={followNow} />
            </nav>
          </ColumnBusyScope>
          <ColumnBusyScope name="col-middle">
          <ReadingScope scopeRef={scopeRef} role="tabpanel" id={PANEL_ID} {...(historyShown ? { "aria-label": "完整歷史" } : { "aria-labelledby": `line-tab-${selected}` })} className={`handling-tabpanel three-col-mid ${widthCss.article}`}>
            <DesignClosedContext.Provider value={designClosed}>
            <RevealContext.Provider value={reveal}>
            <ReqJumpContext.Provider value={reqJump}>
            <WaitViewContext.Provider value={waitView}>
            <TaskHaltContext.Provider value={paused === null ? null : { body: paused.body, mobile: false, station: current }}>
            {/* 只有現在正在跑的那一站寫在哪一台跑。 */}
            <RunPlaceContext.Provider value={task.place?.state === "running" && selectedStation === states.current ? task.number : null}>
            {run === undefined && !history && at === undefined && TOC_STEPS.has(selected) ? <ReadingToc toc={toc} /> : null}
            {at !== undefined ? (
              <PositionView number={task.number} at={at} />
            ) : history ? (
              <HistoryPage number={task.number} history={taskHistory} back={back} target={historyTarget} mobile={mobileHistory} />
            ) : run !== undefined ? (
              <RunView number={task.number} run={run} share={share} />
            ) : selected === "subtasks" ? (
              (task as { line?: Task["line"] }).line == null ? (
                <Removed />
              ) : (
                <>
                  <SubtaskList children={childNumbers ?? []} tasks={tasks} relations={relations} now={now} />
                  {waitingStation !== null && stepOfStation(kind, waitingStation) === "subtasks" ? (
                    <div className="station-decide" data-part="decide">
                      <ActionDock task={task} parent={parent} spec={spec} onSpecDone={onSpecDone} />
                    </div>
                  ) : null}
                </>
              )
            ) : selectedStation === null ? (
              <Body task={task} relation={relation} />
            ) : (
              <>
              {failedLinkHere ? <FailedRunLink task={task} station={selectedStation} share={share} /> : null}
              <Panel
                station={selectedStation}
                currentStation={current}
                doc={DOC_OF_STEP[selected] ?? null}
                waitingStation={waitingStation}
                share={share}
                writing={writingHere}
                task={task}
                tasks={tasks}
                relation={relation}
                relations={relations}
                repo={repo}
                parent={parent}
                spec={spec}
                onSpecDone={onSpecDone}
                glossary={glossary}
                queueCache={queueCache}
                detailCache={detailCache}
                versionsCache={versionsCache.current}
                byChildren={stations.find((s) => s.key === selectedStation)?.byChildren === true}
                now={now}
                history={taskHistory}
              />
              </>
            )}
            </RunPlaceContext.Provider>
            </TaskHaltContext.Provider>
            </WaitViewContext.Provider>
            </ReqJumpContext.Provider>
            </RevealContext.Provider>
            </DesignClosedContext.Provider>
            {/* 放在中欄裡面：放在外面會多佔格線的一格，跑到右欄。 */}
            <NextBarOrphan task={task} />
          </ReadingScope>
          </ColumnBusyScope>
          <ColumnBusyScope name="col-right">
            {inDrawer ? (
              <aside className="three-col-right" data-block="info-rail" data-open="true" aria-label="資訊">
                {rail}
              </aside>
            ) : (
              <InfoToggle historyShown={historyShown}>{rail}</InfoToggle>
            )}
          </ColumnBusyScope>
        </div>
      </article>
  );
}

type PanelProps = Parameters<typeof PanelBody>[0];

// 停下來那四種（工人失敗、工人停了、標籤沒變、連續被砍掉）：現在停的那一站，中欄換成它的排版，
// 在待裁決排版（decideLayout）之前判；每一輪（站自己的內容）放在下面。
function Panel(props: PanelProps & { currentStation: StationKey }): ReactNode {
  const { currentStation, ...rest } = props;
  const stopped = stoppedKind(props.task);
  if (
    stopped !== null &&
    props.station === currentStation &&
    props.station !== "triage" &&
    !props.byChildren &&
    (props.task as { line?: Task["line"] }).line != null
  ) {
    return (
      <StoppedScene task={props.task} kind={stopped} now={props.now} history={props.history}>
        <PanelBody {...rest} plain />
      </StoppedScene>
    );
  }
  return <PanelBody {...rest} />;
}

// 每一站先放沿用現有元件的最小面板（第 4、5 塊替換）。只畫選中的那一站，沒開的不掛載。
function PanelBody({
  station,
  doc,
  waitingStation,
  share,
  writing,
  task,
  tasks,
  relation,
  relations,
  repo,
  parent,
  spec,
  onSpecDone,
  glossary,
  queueCache,
  detailCache,
  versionsCache,
  byChildren,
  now,
  history,
  plain = false,
}: {
  // 停下來那四種的排版已經畫了題目以外的東西：這裡不再畫待裁決排版、題目、回答框與按鈕。
  plain?: boolean;
  history: HistoryState | undefined;
  share: RunShare | null;
  writing: boolean;
  byChildren: boolean;
  now: string;
  station: StationKey;
  doc: DocTab | null;
  waitingStation: StationKey | null;
  task: Task;
  tasks: Task[];
  relation: RelationView | undefined;
  relations: RelationsState | undefined;
  repo: string;
  parent: Task | null;
  spec: SpecState;
  onSpecDone: () => void;
  glossary: GlossaryState;
  queueCache: React.MutableRefObject<Held | null>;
  detailCache: PullDetailCache;
  versionsCache: SpecVersionsCache;
}): ReactNode {
  if ((task as { line?: Task["line"] }).line == null) return <Removed />;
  if (byChildren) {
    const childNumbers = relation !== undefined && relation.status === "ok" ? relation.children : [];
    return (
      <>
        <SubtaskList children={childNumbers} tasks={tasks} relations={relations} now={now} />
        {station === waitingStation ? (
          <div className="station-decide" data-part="decide">
            <ActionDock task={task} parent={parent} spec={spec} onSpecDone={onSpecDone} />
          </div>
        ) : null}
      </>
    );
  }
  if (station === "triage" || station === "implement" || station === "ship") {
    const box = task.place?.box ?? null;
    const asksInTriage = box === "待補充" || box === "待裁決";
    const body =
      station === "triage" ? (
        <Triage task={task} share={share} waiting={station === waitingStation && asksInTriage} />
      ) : station === "implement" ? (
        <Implement task={task} repo={repo} detailCache={detailCache} share={share} />
      ) : (
        <Ship task={task} queueCache={queueCache} share={share} />
      );
    const waitingHere = station === waitingStation && !plain;
    // 其他站的工人停下來問、任務停在待裁決：中欄換成待裁決的排版。分辨站停下來問的照舊（#2653）。
    if (waitingHere && station !== "triage" && decideLayout(task) && triageAvailable(task)) {
      return (
        <DecideScene task={task} now={now} history={history}>
          {body}
        </DecideScene>
      );
    }
    // 分辨等你回答時，問題、回答框在 Triage 自己的最上面，按鈕在最下面，這裡不再放問你什麼與底部列。
    // 回答區回傳空的時候（狀態標籤不是剛好一個、任務有異常），底部列照舊放，才看得到為什麼不能按。
    const triageOwns = station === "triage" && asksInTriage && triageAvailable(task);
    return (
      <>
        {waitingHere && !triageOwns ? <Ask task={task} /> : null}
        {body}
        {waitingHere && !triageOwns ? <ActionDock task={task} parent={parent} spec={spec} onSpecDone={onSpecDone} /> : null}
      </>
    );
  }
  const waiting = station === waitingStation && !plain;
  // 審查、驗證、規格停下來問、任務停在待裁決：中欄換成待裁決的排版，站自己的內容放在問題下面。
  const asking = waiting && (station === "review" || station === "verify" || station === "spec") && decideLayout(task) && triageAvailable(task);
  const dock = waiting && !asking ? <ActionDock task={task} parent={parent} spec={spec} onSpecDone={onSpecDone} /> : null;
  if (station === "spec") {
    const specPanel = (
      <Spec key={doc ?? "default"} doc={doc} task={task} tasks={tasks} spec={spec} relation={relation} {...(relations === undefined ? {} : { relations })} waiting={waiting && !asking} onSpecDone={onSpecDone} writing={writing} share={share} versionsCache={versionsCache} />
    );
    if (asking) {
      return (
        <DecideScene task={task} now={now} history={history}>
          {specPanel}
        </DecideScene>
      );
    }
    return (
      <>
        {specPanel}
        {dock}
      </>
    );
  }
  if (station === "review" || station === "verify") {
    // 主任務讀到了沒：不是已知就不算關卡設定（specs/gate-parent-loading/design.md 6 的 B3）。
    const parentGate = parentGateOf(task.number, relations, relation, tasks).state;
    const panel =
      station === "review" ? (
        <Review task={task} repo={repo} share={share} parent={parent} parentGate={parentGate} asking={asking} />
      ) : (
        <Verify task={task} repo={repo} share={share} parent={parent} parentGate={parentGate} asking={asking} />
      );
    // 走到審查或驗證之後才判不做的：這兩站自己沒有「關掉」「送回分辨」，底部列接在後面。
    return asking ? (
      <DecideScene task={task} now={now} history={history}>
        {panel}
      </DecideScene>
    ) : (
      <>
        {panel}
        {task.place?.box === "不處理" ? dock : null}
      </>
    );
  }
  return <>{dock}</>;
}
