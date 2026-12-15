import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { Task } from "../shared/model.ts";
import { useQueuedLocal } from "./actions/queuedLocal.ts";
import { DecidePage } from "./decide/DecidePage.tsx";
import { oldestWaiting } from "./decide/queue.ts";
import { DetailPage } from "./detail/DetailPage.tsx";
import { useFullTask } from "./detail/useFullTask.ts";
import { useGlossary } from "./detail/useGlossary.ts";
import { useSpec } from "./detail/useSpec.ts";
import { History } from "./history/History.tsx";
import { GateSettingsProvider, useGateSettingsContext } from "./settings/GateSettingsContext.tsx";
import { Home } from "./Home.tsx";
import { LearnPage } from "./learn/LearnPage.tsx";
import { parseSeedSpeed } from "../shared/poll.ts";
import { loadGaps, pollGaps } from "./load/gaps.ts";
import { useClock } from "./poll/clock.ts";
import { usePoll } from "./poll/usePoll.ts";
import { quotaFromRate } from "./quota/fromRate.ts";
import { useQuotaState } from "./quota/useQuota.ts";
import { LoadingScreen } from "./load/LoadingScreen.tsx";
import { neededKeys } from "./load/pageNeeds.ts";
import { useLoad, type LoadState } from "./load/useLoad.ts";
import { ReadyRegistry, ReadyWhen, useReadyWhen } from "./ready/ReadyRegistry.tsx";
import { parseRoute, type Route } from "./route.ts";
import { relationOf, useClosedRelations, useRelationsFollowPoll, type RelationsState } from "./relations/useRelations.ts";
import { SubtaskProvider } from "./relations/SubtaskContext.tsx";
import { RelationsRetryContext } from "./relations/RelationsRetryContext.ts";
import { pageTitle } from "./notify/title.ts";
import { useBellFeed } from "./notify/useBellFeed.ts";
import { useGateWatch } from "./notify/useGateWatch.ts";
import { useHandlingCtx } from "./state/useHandlingCtx.ts";
import { Shell } from "./Shell.tsx";
import { SHOWCASE } from "./showcase/flag.ts";
import { SpecIndex } from "./specs/SpecIndex.tsx";
import { SpecPage } from "./specs/SpecPage.tsx";
import { MobileAnswer } from "./mobile/MobileAnswer.tsx";
import { MobileDone } from "./mobile/MobileDone.tsx";
import { MobileLine } from "./mobile/MobileLine.tsx";
import { MobileHome,useSpecRefs, waitingCards } from "./mobile/MobileHome.tsx";
import { MobileMore } from "./mobile/MobileMore.tsx";
import { MobileShell } from "./mobile/MobileShell.tsx";
import { MobileSpec } from "./mobile/MobileSpec.tsx";
import { MobileSpecs, MobileSpecView } from "./mobile/MobileSpecs.tsx";
import { useIsMobile } from "./useIsMobile.ts";
import { UsagePage } from "./usage/UsagePage.tsx";
import { UsageMenuProvider } from "./usage/UsageMenuContext.tsx";
import { useUsage } from "./usage/useUsage.ts";
import { VersionProvider } from "./version/VersionContext.tsx";
import { useVersion } from "./version/useVersion.ts";

function TaskRoute(props: {
  number: number | null;
  raw: string;
  tasks: Task[];
  now: string;
  relations: RelationsState;
  loading: boolean;
}): ReactNode {
  const glossary = useGlossary();
  return (
    <DetailPage
      number={props.number}
      raw={props.raw}
      tasks={props.tasks}
      now={props.now}
      loading={props.loading}
      relation={props.number === null ? undefined : relationOf(props.relations, props.number)}
      relations={props.relations}
      glossary={glossary}
    />
  );
}

function DecideRoute(props: {
  number: number | null;
  raw: string;
  tasks: Task[];
  now: string;
  relations: RelationsState;
  repo: string;
  loading: boolean;
  pollAt: string | null;
  seedQuery: string;
}): ReactNode {
  // 網址不帶編號而且有任務在等：用等最久那一筆（導覽列連的同一筆），並把網址換成帶編號的。
  const settings = useGateSettingsContext();
  const relationMap = props.relations.phase === "loaded" && props.relations.status === "ok" ? props.relations.relations : undefined;
  const gate = settings === null ? undefined : { settings, parentOf: (n: number) => relationMap?.[n]?.parent ?? null };
  const oldest = props.raw === "" ? oldestWaiting(props.tasks, gate) : null;
  const number = oldest === null ? props.number : oldest.number;
  const raw = oldest === null ? props.raw : String(oldest.number);
  const task = number === null ? undefined : props.tasks.find((t) => t.number === number);
  const spec = useSpec(task, props.pollAt, props.seedQuery);
  // 已關的任務在清單裡是精簡版：讀完整版換進去給決定頁。
  const full = useFullTask(task);
  // 登記：規格（idle 算完成，但規格關卡的任務在 effect 跑之前還是 idle，那一格不算）、完整版、找不到之前的讀取中。
  const specPending = spec.phase === "loading" || (task?.place?.box === "規格關卡" && spec.phase === "idle");
  useReadyWhen("spec", !specPending);
  useReadyWhen("full", full.state !== "loading");
  useReadyWhen("found", task !== undefined || !props.loading);
  const tasks = useMemo(
    () => (full.task === undefined || full.task === task ? props.tasks : props.tasks.map((t) => (t.number === full.task!.number ? full.task! : t))),
    [props.tasks, task, full.task],
  );
  const replaceTo = oldest === null ? null : oldest.number;
  useEffect(() => {
    if (replaceTo !== null) window.location.replace(`#/decide/${replaceTo}`);
  }, [replaceTo]);
  return (
    <DecidePage
      number={number}
      raw={raw}
      tasks={tasks}
      full={{ state: full.state, reason: full.reason, retry: full.retry }}
      now={props.now}
      repo={props.repo}
      relation={number === null ? undefined : relationOf(props.relations, number)}
      relations={props.relations.phase === "loaded" && props.relations.status === "ok" ? props.relations.relations : undefined}
      spec={spec}
      loading={props.loading}
    />
  );
}

// 手機首頁用 useLoad 讀到的同一份 tasks。擋住進入的那一類失敗，就寫失敗與原因。
function MobileHomeRoute({ load }: { load: LoadState }): ReactNode {
  const specs = useSpecRefs();
  const failedLine = load.lines.find((l) => l.key === "tasks" && l.state === "fail") ?? (load.failed ? load.lines.find((l) => l.state === "fail") : undefined);
  const failure = failedLine ? (failedLine.reason ?? "沒有原因文字") : null;
  return <MobileHome tasks={load.ready?.tasks ?? null} now={load.ready?.info.now ?? ""} failure={failure} specs={specs} />;
}

// 手機回答畫面：同一份 useLoad 的 tasks。還沒讀完寫讀取中。
function MobileAnswerRoute({ load, number }: { load: LoadState; number: number | null }): ReactNode {
  const failedLine = load.lines.find((l) => l.key === "tasks" && l.state === "fail") ?? (load.failed ? load.lines.find((l) => l.state === "fail") : undefined);
  if (failedLine) return <MobileAnswer task={null} failure={failedLine.reason ?? "沒有原因文字"} number={number} />;
  if (load.ready === null) return <p>讀取中</p>;
  const task = number === null ? null : (load.ready.tasks.find((t) => t.number === number) ?? null);
  return <MobileAnswer task={task} failure={null} number={number} />;
}

// 手機產線頁與已完成頁：擋住進入的那一類失敗的原因；沒有失敗是 null。
function mobileFailure(load: LoadState): string | null {
  const failedLine = load.lines.find((l) => l.key === "tasks" && l.state === "fail") ?? (load.failed ? load.lines.find((l) => l.state === "fail") : undefined);
  return failedLine ? (failedLine.reason ?? "沒有原因文字") : null;
}

// 設定讀一次，任務頁、新任務視窗、決定頁共用。
// 這一頁打開時要讀哪些已關任務的關係。key 是 null 就不讀；key 換了才讀一次（輪詢不會換它）。
function closedToRead(route: Route, tasks: Task[] | null): { numbers: number[]; key: string | null } {
  if (tasks === null) return { numbers: [], key: null };
  if (route.page === "task" || route.page === "decide") {
    const n = route.number;
    if (n === null || !tasks.some((t) => t.number === n && t.state === "closed")) return { numbers: [], key: null };
    return { numbers: [n], key: `${route.page}:${n}` };
  }
  if (route.page === "done" || route.page === "m-done") {
    const numbers = tasks.filter((t) => t.state === "closed").map((t) => t.number);
    return { numbers, key: numbers.length === 0 ? null : "done" };
  }
  return { numbers: [], key: null };
}

// 登記處的換頁 key：路由的 page 加編號或名字。key 一變，整份登記重設。
function routeKeyOf(route: Route): string {
  const r = route as { page: string; number?: number | null; name?: string; raw?: string; lesson?: string };
  const id = r.number ?? r.name ?? r.raw ?? r.lesson ?? "";
  return `${r.page}:${String(id)}`;
}

export function App(): ReactNode {
  return (
    <GateSettingsProvider>
      <AppBody />
    </GateSettingsProvider>
  );
}

function AppBody(): ReactNode {
  const load = useLoad();
  const isMobile = useIsMobile();
  const [rawRoute, setRoute] = useState<Route>(() => parseRoute(window.location.hash));
  useEffect(() => {
    const onHash = (): void => setRoute(parseRoute(window.location.hash));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  // 關係從串流來，ready 之後才讀完，慢或壞都不拖住任務。
  const { ready } = load;
  // 手機路由在電腦外殼上當首頁。
  const route: Route = rawRoute.page.startsWith("m-") ? { page: "home" } : rawRoute;
  // 首頁、任務頁、決定頁共用同一個重讀，也自己算現在。其他頁不用。
  // 兩頁重讀不會洗掉輸入框的字：頁面不重掛，只是 tasks 換成新陣列。
  const onHome = ready !== null && route.page === "home" && !isMobile;
  const polling = ready !== null && !isMobile && (route.page === "home" || route.page === "task" || route.page === "decide" || route.page === "usage");
  const needsPoll =
    ready !== null && (route.page === "task" || route.page === "decide") && route.number !== null && !ready.tasks.some((t) => t.number === route.number);
  const poll = usePoll({ active: polling, info: ready?.info ?? null, readAtOnce: needsPoll, tasks: ready?.tasks ?? null });
  // 每次重讀成功，關係也重讀；沒重讀過就用打開那一次的。
  const { state: polledRelations, retry: pollRetry } = useRelationsFollowPoll(load.relations, poll.polled ? poll.lastOk : null);
  // 已關任務的關係只在要看的那一頁打開時讀一次：任務頁與決定頁讀路由那一筆，已完成頁（含手機）讀全部已關的。
  // 規格頁（手機）由 MobileSpec 自己讀，它才知道 feature.issue。
  const closed = closedToRead(rawRoute, ready?.tasks ?? null);
  const { state: relations, retry: closedRetry, settled: closedSettled } = useClosedRelations(polledRelations, closed.numbers, closed.key);
  // 登記用：tasks 那一類讀完（成功或失敗）。relations 不是 loading。
  const tasksLine = load.lines.find((l) => l.key === "tasks")?.state;
  // ready 事件要擋住進入的四類（含 tasks）都 done 才送，所以 ready 到手就是 tasks 讀完了。
  const tasksSettled = tasksLine === "fail" || ready !== null;
  const relationsSettled = relations.phase !== "loading";
  const lineSettled = (k: string): boolean => {
    const s = load.lines.find((l) => l.key === k)?.state;
    return s === "done" || s === "fail";
  };
  const relationsRetry = useMemo(
    () => ({
      failed: pollRetry.failed || closedRetry.failed,
      retrying: pollRetry.retrying || closedRetry.retrying,
      retry: (): void => {
        if (pollRetry.failed || !closedRetry.failed) pollRetry.retry();
        if (closedRetry.failed) closedRetry.retry();
      },
    }),
    [pollRetry, closedRetry],
  );
  // 額度橫幅：跟著首頁的重讀，每一輪結束讀一次。重讀進行中不讀，免得一輪讀兩次。
  // 輪詢帶了額度就用它，同一條橫幅；沒帶（預覽的 seed 模式）才用 /api/quota 讀到的。
  const { quota: fetchedQuota, settled: quotaSettled } = useQuotaState(onHome && poll.status !== "reading", `${poll.status}|${poll.lastOk ?? ""}`);
  const quota = poll.rate ? quotaFromRate(poll.rate, Date.now()) : fetchedQuota;
  // 用量頁的第三區：跟著同一條重讀，每一輪結束讀一次，不另起計時器。
  const usageTick = `${poll.status}|${poll.lastOk ?? ""}`;
  // 選單的用量：選單開著才讀，每 10 秒。持有者在這裡，與路由無關，每一頁一樣。
  const [menuOpen, setMenuOpen] = useState(false);
  const menuUsage = useUsage(menuOpen);
  const usageMenu = useMemo(() => ({ state: menuUsage, onOpenChange: setMenuOpen }), [menuUsage]);
  const speed = ready?.info.source === "seed" ? parseSeedSpeed(window.location.search) : 1;
  const clockNow = useClock(poll.lastOk, polling && !SHOWCASE, speed);
  const pageTasks = useQueuedLocal(poll.tasks ?? ready?.tasks ?? []);
  // 網址的編號不是正整數的，重讀也不會讓它出現，直接寫找不到。
  const pageLoading = !poll.polled && poll.stale === null && (route.page === "task" || route.page === "decide") && route.number !== null;
  // 待決定的通知。首頁用 usePoll 的輸出；其他頁（含手機）自己讀，不換掉頁面的 tasks。
  const handling = useHandlingCtx(pageTasks, relations);
  const watch = useGateWatch({
    info: ready?.info ?? null,
    onHome,
    homeTasks: onHome ? (poll.tasks ?? ready?.tasks ?? null) : (ready?.tasks ?? null),
    tasks: ready?.tasks ?? null,
    handling,
  });
  // 版本：載入時讀一次，之後每重讀一次再讀一次。電腦跟 usePoll 的 lastOk；
  // 手機沒有 usePoll（lastOk 不動），跟 useGateWatch 自己讀成功的次數。電腦與手機外殼共用。
  const version = useVersion(ready !== null, `${poll.lastOk ?? ""}|${watch.reads}`);
  // 鈴鐺的資料只在這裡讀一次，電腦與手機外殼共用，不會各打一次請求。
  const feed = useBellFeed({ info: ready?.info ?? null });
  const titleOwner = watch.pendingByHandling.owner;
  useEffect(() => {
    document.title = pageTitle(titleOwner);
  }, [titleOwner]);
  // hook 都在這一行前面，順序才不會變。後面各路徑照舊 return，外面統一包 SubtaskProvider。
  const render = (): ReactNode => {
  // 手機外殼。回答畫面（F 塊）還沒有，先放建置中；現有外殼與行為不動。
  if (isMobile) {
    // 待決定筆數：與電腦版首頁同一個過濾。還沒讀完或 tasks 那一類失敗就傳 null，不當 0。
    const tasksFailed = load.lines.some((l) => l.key === "tasks" && l.state === "fail");
    const pending = ready === null || tasksFailed ? null : waitingCards(ready.tasks).length;
    const shell = (page: ReactNode, regs: ReactNode = null): ReactNode => (
      <MobileShell info={ready?.info ?? null} route={rawRoute} feed={feed} pending={pending}>
        {regs}
        {page}
      </MobileShell>
    );
    const tasksReg = <ReadyWhen k="tasks" done={tasksSettled} />;
    const homeRegs = (
      <>
        {tasksReg}
        <ReadyWhen k="relations" done={relationsSettled} />
      </>
    );
    switch (rawRoute.page) {
      case "m-spec":
        return shell(<MobileSpec key={rawRoute.name} name={rawRoute.name} tasks={ready?.tasks ?? null} relations={relations} />);
      case "m-learn":
        return shell(<LearnPage lesson={rawRoute.lesson} />);
      case "m-answer":
        return shell(<MobileAnswerRoute load={load} number={rawRoute.number} />, tasksReg);
      case "m-more":
        return shell(<MobileMore />, <ReadyWhen k="now" done />);
      case "m-specs":
        return shell(<MobileSpecs />);
      case "m-spec-view":
        return shell(<MobileSpecView key={rawRoute.name} name={rawRoute.name} />);
      case "m-line":
        return shell(<MobileLine tasks={ready?.tasks ?? null} now={ready?.info.now ?? ""} repo={ready?.info.repo ?? ""} failure={mobileFailure(load)} relations={relations} />, homeRegs);
      case "m-done":
        return shell(
          <MobileDone tasks={ready?.tasks ?? null} repo={ready?.info.repo ?? ""} failure={mobileFailure(load)} relations={relations} />,
          <>
            {tasksReg}
            <ReadyWhen k="closed" done={closedSettled} />
          </>,
        );
      default:
        return shell(<MobileHomeRoute load={load} />, homeRegs);
    }
  }
  // 還沒 ready，或讀失敗：停在讀取畫面。
  if (ready === null) {
    return (
      <Shell info={null} route={route} feed={feed}>
        <LoadingScreen state={load} />
      </Shell>
    );
  }
  const state = ready;
  // 這一頁要的類逐類看：全部 done 畫那一頁；否則內容區畫讀取畫面，導覽列照舊。
  // relations 失敗不擋：頁面照畫，各頁的 RetryBar 讓人重試（specs/relations-retry-credential）。
  const waiting = neededKeys(route).filter((k) => {
    const s = load.lines.find((l) => l.key === k)?.state;
    return s !== "done" && !(k === "relations" && s === "fail");
  });
  if (waiting.length > 0) {
    const failed = waiting.some((k) => load.lines.find((l) => l.key === k)?.state === "fail");
    return (
      <Shell info={state.info} route={route} tasks={state.tasks} toast={watch.toast} feed={feed}>
        <LoadingScreen state={{ ...load, failed }} only={waiting} />
      </Shell>
    );
  }
  if (route.page === "home") {
    const homeTasks = pageTasks;
    return (
      <Shell
        info={state.info}
        route={route}
        tasks={homeTasks}
        toast={watch.toast}
        feed={feed}
        poll={{ lastOk: poll.lastOk, intervalMs: poll.intervalMs, stale: poll.stale }}
      >
        <ReadyWhen k="tasks" done={tasksSettled} />
        <ReadyWhen k="relations" done={relationsSettled} />
        <ReadyWhen k="quota" done={poll.rate !== null || quotaSettled} />
        <ReadyWhen k="gaps" done={poll.polled || poll.stale !== null || poll.status === "off"} />
        <Home
          tasks={homeTasks}
          now={clockNow}
          pollAt={poll.lastOk}
          gaps={poll.gaps === null ? loadGaps(load.lines) : pollGaps(poll.gaps)}
          relations={relations}
          quota={quota}
          info={state.info}
          version={version}
        />
      </Shell>
    );
  }
  if (route.page === "done") {
    return (
      <Shell info={state.info} route={route} tasks={state.tasks} toast={watch.toast} feed={feed}>
        <ReadyWhen k="closed" done={closedSettled} />
        <History tasks={state.tasks} relations={relations} />
      </Shell>
    );
  }
  if (route.page === "learn") {
    return (
      <Shell info={state.info} route={route} tasks={state.tasks} toast={watch.toast} feed={feed}>
        <LearnPage lesson={route.lesson} />
      </Shell>
    );
  }
  if (route.page === "usage") {
    const tasksFailed = load.lines.some((l) => l.key === "tasks" && l.state === "fail");
    return (
      <Shell info={state.info} route={route} tasks={pageTasks} toast={watch.toast} feed={feed}>
        <UsagePage tasks={tasksFailed ? null : pageTasks} active={polling && poll.status !== "reading"} tick={usageTick} repo={state.info.repo} />
      </Shell>
    );
  }
  if (route.page === "decide") {
    return (
      <Shell info={state.info} route={route} tasks={pageTasks} toast={watch.toast} feed={feed}>
        <ReadyWhen k="load:specs" done={lineSettled("specs")} />
        <ReadyWhen k="load:traces" done={lineSettled("traces")} />
        <ReadyWhen k="load:relations" done={lineSettled("relations")} />
        <ReadyWhen k="closed" done={closedSettled} />
        <DecideRoute number={route.number} raw={route.raw} tasks={pageTasks} now={clockNow} relations={relations} repo={state.info.repo} loading={pageLoading} pollAt={poll.polled ? poll.lastOk : null} seedQuery={poll.seedQuery} />
      </Shell>
    );
  }
  if (route.page === "task") {
    return (
      <Shell info={state.info} route={route} tasks={pageTasks} toast={watch.toast} feed={feed}>
        <ReadyWhen k="load:specs" done={lineSettled("specs")} />
        <ReadyWhen k="load:traces" done={lineSettled("traces")} />
        <ReadyWhen k="load:relations" done={lineSettled("relations")} />
        <ReadyWhen k="closed" done={closedSettled} />
        <TaskRoute number={route.number} raw={route.raw} tasks={pageTasks} now={clockNow} relations={relations} loading={pageLoading} />
      </Shell>
    );
  }
  return (
    <Shell info={state.info} route={route} tasks={state.tasks} toast={watch.toast} feed={feed}>
      {route.page === "spec" ? <SpecPage key={route.name} name={route.name} /> : <SpecIndex />}
    </Shell>
  );
  };
  return (
    <VersionProvider value={version}>
      <UsageMenuProvider value={usageMenu}>
        <RelationsRetryContext.Provider value={relationsRetry}>
          <SubtaskProvider tasks={pageTasks} relations={relations}>
            <ReadyRegistry routeKey={routeKeyOf(rawRoute)}>{render()}</ReadyRegistry>
          </SubtaskProvider>
        </RelationsRetryContext.Provider>
      </UsageMenuProvider>
    </VersionProvider>
  );
}
