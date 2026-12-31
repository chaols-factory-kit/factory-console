import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { readTaskOnce } from "./detail/readTaskOnce.ts";
import { RefreshTaskContext, type RefreshTask } from "./feedback/RefreshTask.tsx";
import { settleBlocked } from "./merging/blocked.ts";
import { isQueued } from "../shared/queue.ts";
import { TaskPullsProvider } from "./article-lightbox/pullSource.tsx";
import type { Task } from "../shared/model.ts";
import { releaseSeenQueued, useQueuedLocal } from "./actions/queuedLocal.ts";
import { reconcile } from "./actions/sentDecision.ts";
import { TaskRoute } from "./task/TaskRoute.tsx";
import { TaskDrawerProvider, useTaskDrawer } from "./taskDrawer/TaskDrawerContext.tsx";
import { TaskLinkDrawer } from "./taskDrawer/TaskLinkDrawer.tsx";
import { DirectTaskNotice } from "./detail/DirectTaskNotice.tsx";
import { neighborTasks, useDirectTask } from "./detail/useDirectTask.ts";
import { FactoryLogPage } from "./factorylog/FactoryLogPage.tsx";
import { ScaffoldDiffPage } from "./scaffold/ScaffoldDiffPage.tsx";
import { OuterLoopPage } from "./outer/OuterLoopPage.tsx";
import { ToOuterLoop } from "./outer/ToOuterLoop.tsx";
import { OuterStatusContext, useOuterStatus } from "./outer/OuterStatusContext.tsx";
import { DonePage } from "./done/DonePage.tsx";
import { GithubLinks } from "./mobile/GithubLinks.tsx";
import { GateSettingsProvider } from "./settings/GateSettingsContext.tsx";
import { Home } from "./Home.tsx";
import { useFocusAction } from "./feedback/focusAction.ts";
import { DispatchHaltContext } from "./halt/DispatchHaltContext.ts";
import { useDispatchHalt } from "./halt/useDispatchHalt.ts";
import { SendFeedProvider } from "./feedback/SendFeed.tsx";
import { RowLockProvider } from "./feedback/useRowLock.ts";
import { parseSeedSpeed } from "../shared/poll.ts";
import { loadGaps, loadGapsSettled, pollGaps } from "./load/gaps.ts";
import { useClock } from "./poll/clock.ts";
import { toMinute } from "./lists/time.ts";
import { usePoll } from "./poll/usePoll.ts";
import { quotaFromRate } from "./quota/fromRate.ts";
import { useQuotaState } from "./quota/useQuota.ts";
import { LoadingScreen } from "./load/LoadingScreen.tsx";
import { neededKeys } from "./load/pageNeeds.ts";
import { useLoad, type LoadState } from "./load/useLoad.ts";
import { ReadyRegistry, ReadyWhen, useIsReady, useReadyWhen } from "./ready/ReadyRegistry.tsx";
import { parseRoute, routeForViewport, type Route } from "./route.ts";
import { parentGateOf } from "./task/parentGate.ts";
import { relationOf, unheld, useClosedRelations, useRelationsFollowPoll, type RelationsState } from "./relations/useRelations.ts";
import { SubtaskProvider } from "./relations/SubtaskContext.tsx";
import { RelationsNoticeContext } from "./relations/RelationsNoticeContext.ts";
import { computeRelationsNotice } from "./relations/routeUsesRelations.ts";
import { pageTitle } from "./notify/title.ts";
import { productName } from "./avatar/ProductAvatar.tsx";
import { useTabIcon } from "./avatar/useTabIcon.ts";
import { useBellFeed } from "./notify/useBellFeed.ts";
import { useGateWatch } from "./notify/useGateWatch.ts";
import { useHandlingCtx, usePlacedTasks, useReviewGate } from "./state/useHandlingCtx.ts";
import { decisionQueue } from "./decide/queue.ts";
import { DecisionQueueProvider, type DecisionQueueValue } from "./task/DecisionQueueContext.tsx";
import { countByHandling, isQueueChecking, taskHandling } from "../shared/handling.ts";
import { LiveAgeProvider } from "./nav/LiveAgeContext.tsx";
import { MobileGatePage } from "./mobile/MobileGatePage.tsx";
import { MobilePageSkel } from "./mobile/MobilePageSkel.tsx";
import { Shell } from "./Shell.tsx";
import { SHOWCASE } from "./showcase/flag.ts";
import { UpdateLog } from "./updatelog/UpdateLog.tsx";
import { UpdateLogDetail } from "./updatelog/UpdateLogDetail.tsx";
import { SpecRedirect } from "./specs/SpecRedirect.tsx";
import { MobileAnswer } from "./mobile/MobileAnswer.tsx";
import { MobileDone } from "./mobile/MobileDone.tsx";
import type { MobileBannersProps } from "./mobile/MobileBanners.tsx";
import { MobileLine } from "./mobile/MobileLine.tsx";
import { MobileHome, useSpecRefs, type SpecRef } from "./mobile/MobileHome.tsx";
import { MobileActionPage } from "./mobile/MobileActionPage.tsx";
import { MobileDispatch } from "./mobile/MobileDispatch.tsx";
import { MobileNewTask } from "./mobile/MobileNewTask.tsx";
import { MobileMore } from "./mobile/MobileMore.tsx";
import { MobilePageOpens } from "./page-opens/MobilePageOpens.tsx";
import { MobileShell, type Tab } from "./mobile/MobileShell.tsx";
import { MobileSpec } from "./mobile/MobileSpec.tsx";
import { MobileTask } from "./mobile/MobileTask.tsx";
import { MobileWontDoPage } from "./mobile/MobileWontDo.tsx";
import { MobileSpecs, MobileSpecView } from "./mobile/MobileSpecs.tsx";
import { useIsMobile } from "./useIsMobile.ts";
import { useRecordPageOpen, type RecordOpen } from "./page-opens/useRecordPageOpen.ts";
import { UsagePage } from "./usage/UsagePage.tsx";
import { MachinesProvider } from "./machines/MachinesContext.tsx";
import { useMachines } from "./machines/useMachines.ts";
import { UsageMenuProvider } from "./usage/UsageMenuContext.tsx";
import { useUsage } from "./usage/useUsage.ts";
import { VersionProvider } from "./version/VersionContext.tsx";
import { useVersion } from "./version/useVersion.ts";

// 手機任務頁的規格清單：App 這一層沒有現成的，useSpecRefs 一掛上就多一個 /api/specs 請求，
// 進頁不准有新請求（R6.5）。規格那一站用到它的那一塊（B）自己決定怎麼取。
const NO_SPECS: SpecRef[] = [];
const NO_TASKS: Task[] = [];

// 單筆重抓的結果換進清單：有那一筆就換掉，沒有就補在後面。其他任務原樣。沒有要換的回原本那個陣列。
export function overlayRefreshed(tasks: Task[], byNumber: ReadonlyMap<number, Task> | null): Task[] {
  if (byNumber === null || byNumber.size === 0) return tasks;
  const seen = new Set<number>();
  const out = tasks.map((t) => {
    const next = byNumber.get(t.number);
    if (next === undefined) return t;
    seen.add(t.number);
    return next;
  });
  for (const [n, t] of byNumber) if (!seen.has(n)) out.push(t);
  return out;
}

// 手機做決定的四頁：回答、審查、驗證、不處理。
function isMobileDecisionRoute(r: Route): r is Extract<Route, { page: "m-answer" | "m-review" | "m-verify" | "m-wont-do" }> {
  return r.page === "m-answer" || r.page === "m-review" || r.page === "m-verify" || r.page === "m-wont-do";
}

// 展示版不收外迴圈紀錄與「與腳手架差異」：直接打網址畫更新日誌。開頁次數也不收：手機打次數頁的網址畫「更多」。
// 「外迴圈」也不收：打網址轉回首頁。
const SHOWCASE_INSTEAD: Partial<Record<Route["page"], Route>> = {
  "factory-log": { page: "update-log" },
  "m-factory-log": { page: "m-specs" },
  "scaffold-diff": { page: "update-log" },
  "m-scaffold-diff": { page: "m-specs" },
  "outer-loop": { page: "home" },
  "m-outer-loop": { page: "m-home" },
  "m-page-opens": { page: "m-more" },
};

// 回報目前開著的抽屜是哪一筆：ref 給單筆重抓判斷還在不在那一頁；
// onTask 給「抽屜裡已關的任務讀關聯」，現在是更新日誌就是 null。
function DrawerProbe({ target, onTask }: { target: { current: number | null }; onTask: (n: number | null) => void }): ReactNode {
  const drawer = useTaskDrawer();
  target.current = drawer?.current ?? null;
  const task = drawer === null || drawer.currentLog !== null ? null : drawer.current;
  useEffect(() => onTask(task), [task, onTask]);
  return null;
}

// 手機首頁用 useLoad 讀到的同一份 tasks。擋住進入的那一類失敗，就寫失敗與原因。
function MobileHomeRoute({
  load,
  tasks,
  now,
  banners,
  relations,
}: {
  load: LoadState;
  tasks: Task[] | null;
  now: string;
  banners: MobileBannersProps;
  relations: RelationsState;
}): ReactNode {
  const specs = useSpecRefs();
  const failedLine = load.lines.find((l) => l.key === "tasks" && l.state === "fail") ?? (load.failed ? load.lines.find((l) => l.state === "fail") : undefined);
  const failure = failedLine ? (failedLine.reason ?? "沒有原因文字") : null;
  return <MobileHome tasks={tasks} now={now} failure={failure} specs={specs} banners={banners} relations={relations} />;
}

// 手機回答畫面：同一份 useLoad 的 tasks。還沒讀完寫讀取中。
// tasks 是重讀後的版本（pageTasks）；頁面不重掛，回答框的字與改判選項不會被洗掉。
function MobileAnswerRoute({
  load,
  number,
  tasks,
  banners,
}: {
  load: LoadState;
  number: number | null;
  tasks: Task[] | null;
  banners: MobileBannersProps;
}): ReactNode {
  const failedLine = load.lines.find((l) => l.key === "tasks" && l.state === "fail") ?? (load.failed ? load.lines.find((l) => l.state === "fail") : undefined);
  if (failedLine) return <MobileAnswer task={null} failure={failedLine.reason ?? "沒有原因文字"} number={number} banners={banners} />;
  if (load.ready === null || tasks === null) return <MobilePageSkel />;
  const task = number === null ? null : (tasks.find((t) => t.number === number) ?? null);
  return <MobileAnswer task={task} failure={null} number={number} banners={banners} />;
}

// 手機產線頁與已完成頁：擋住進入的那一類失敗的原因；沒有失敗是 null。
function mobileFailure(load: LoadState): string | null {
  const failedLine = load.lines.find((l) => l.key === "tasks" && l.state === "fail") ?? (load.failed ? load.lines.find((l) => l.state === "fail") : undefined);
  return failedLine ? (failedLine.reason ?? "沒有原因文字") : null;
}

// 設定讀一次，任務頁、新任務視窗、決定頁共用。
// 這一頁打開時要讀哪些已關任務的關係。key 是 null 就不讀；key 換了才讀一次（輪詢不會換它）。
// preloadNeighbors：手機目前這一頁已 ready，左右隔壁已掛上。已完成頁的隔壁（待決定、更新日誌）
// 也讀已關任務的關係，等同它是目前頁；key 同一個 "done"，換過去不重讀。
export function closedToRead(route: Route, tasks: Task[] | null, preloadNeighbors = false): { numbers: number[]; key: string | null } {
  if (tasks === null) return { numbers: [], key: null };
  if (preloadNeighbors && (route.page === "m-home" || route.page === "m-specs")) return closedToRead({ page: "m-done" }, tasks);
  if (route.page === "task" || route.page === "m-task") {
    const n = route.number;
    if (n === null || !tasks.some((t) => t.number === n && t.state === "closed")) return { numbers: [], key: null };
    return { numbers: [n], key: `task:${n}` };
  }
  if (route.page === "done" || route.page === "m-done") {
    const numbers = tasks.filter((t) => t.state === "closed").map((t) => t.number);
    return { numbers, key: numbers.length === 0 ? null : "done" };
  }
  return { numbers: [], key: null };
}

// 回報目前這一頁 ready 了沒。放在外殼外面、登記處裡面，認的是目前頁的登記。
function ReadyProbe({ onChange }: { onChange: (ready: boolean) => void }): ReactNode {
  const ready = useIsReady();
  useEffect(() => {
    onChange(ready);
  }, [ready, onChange]);
  return null;
}

// 失敗列的連結帶 ?focus=…：這一頁 ready 之後捲到按鈕、閃兩下。
function FocusProbe(): ReactNode {
  useFocusAction(useIsReady());
  return null;
}

// 登記處的換頁 key：路由的 page 加編號或名字。key 一變，整份登記重設。
function routeKeyOf(route: Route): string {
  const r = route as { page: string; number?: number | null; name?: string; raw?: string; lesson?: string };
  const id = r.number ?? r.name ?? r.raw ?? r.lesson ?? "";
  return `${r.page}:${String(id)}`;
}

// recordOpen：換到一種頁時記一次。main.tsx 傳進來；沒傳就不記。
export function App({ recordOpen }: { recordOpen?: RecordOpen } = {}): ReactNode {
  return (
    <GateSettingsProvider>
      <SendFeedProvider>
        <RowLockProvider>
          <AppBody recordOpen={recordOpen} />
        </RowLockProvider>
      </SendFeedProvider>
    </GateSettingsProvider>
  );
}

// 直接開任務網址：桌面是任務頁，手機是 m-task，而且有編號。
function isDirectTaskRoute(route: Route, mobile: boolean): boolean {
  return mobile ? route.page === "m-task" && route.number !== null : route.page === "task" && route.number !== null;
}

function AppBody({ recordOpen }: { recordOpen: RecordOpen | undefined }): ReactNode {
  const isMobile = useIsMobile();
  const [parsedRoute, setRoute] = useState<Route>(() => parseRoute(window.location.hash));
  // 帶位置的網址照螢幕寬度換成電腦版或手機版，網址不改寫。
  // 記住結果：下面有地方拿物件本身比對是不是同一頁。
  const rawRoute = useMemo(
    () => routeForViewport((SHOWCASE ? SHOWCASE_INSTEAD[parsedRoute.page] : undefined) ?? parsedRoute, isMobile),
    [parsedRoute, isMobile],
  );
  useEffect(() => {
    const onHash = (): void => setRoute(parseRoute(window.location.hash));
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  // 直接開任務網址：先讀單筆，單筆結束（成功、失敗、找不到）之後才開始讀整座工廠。
  const [startLoad, setStartLoad] = useState<boolean>(() => !isDirectTaskRoute(rawRoute, isMobile));
  const load = useLoad(startLoad);
  const directRoute: Route = isDirectTaskRoute(rawRoute, isMobile) ? rawRoute : { page: "home" };
  const direct = useDirectTask(directRoute, load.ready !== null);
  useEffect(() => {
    if (!startLoad && (direct.phase === "idle" || direct.settled)) setStartLoad(true);
  }, [startLoad, direct.phase, direct.settled]);
  // 舊網址 #/specs 導向更新日誌。#/specs/<名稱> 由 SpecRedirect 依任務開關導向。
  useEffect(() => {
    if (/^#\/specs\/?$/.test(window.location.hash)) window.location.replace("#/update-log");
  }, [rawRoute]);
  // 關係從串流來，ready 之後才讀完，慢或壞都不拖住任務。
  const { ready } = load;
  // 手機路由在電腦外殼上當首頁。
  const route: Route = rawRoute.page.startsWith("m-") ? { page: "home" } : rawRoute;
  // 首頁、任務頁、決定頁共用同一個重讀，也自己算現在。其他頁不用。
  // 兩頁重讀不會洗掉輸入框的字：頁面不重掛，只是 tasks 換成新陣列。
  const onHome = ready !== null && route.page === "home" && !isMobile;
  // 手機只有待決定頁、產線頁、已完成頁、規格頁與答覆頁接重讀；其他手機頁不接。
  // 規格頁與答覆頁的輸入框是元件自己的狀態，重讀只換資料不重掛，字不會被洗掉。
  // 任務頁平常不接：那一筆排在合併佇列裡時才接，開始之後停在這一頁就一直讀（specs/merging-line）。
  const mTaskNumber = rawRoute.page === "m-task" ? rawRoute.number : null;
  const [liveTask, setLiveTask] = useState<number | null>(null);
  const onMobileLive =
    ready !== null &&
    isMobile &&
    (rawRoute.page === "m-home" ||
      rawRoute.page === "m-line" ||
      rawRoute.page === "m-done" ||
      rawRoute.page === "m-spec" ||
      rawRoute.page === "m-answer" ||
      rawRoute.page === "m-review" ||
      rawRoute.page === "m-verify" ||
      rawRoute.page === "m-wont-do" ||
      (mTaskNumber !== null && mTaskNumber === liveTask));
  const polling = onMobileLive || (ready !== null && !isMobile && (route.page === "home" || route.page === "task" || route.page === "usage" || route.page === "done"));
  const needsPoll =
    ready !== null && route.page === "task" && route.number !== null && !ready.tasks.some((t) => t.number === route.number);
  // 已完成頁的重讀多要「離開期間關掉的」。電腦版進來就先讀一次。
  const onDesktopDone = ready !== null && !isMobile && route.page === "done";
  const poll = usePoll({
    active: polling,
    info: ready?.info ?? null,
    readAtOnce: needsPoll || onDesktopDone,
    waitFirst: rawRoute.page === "m-task",
    tasks: ready?.tasks ?? null,
    closedSince: onDesktopDone || (ready !== null && rawRoute.page === "m-done"),
  });
  // 額度橫幅：跟著首頁的重讀，每一輪結束讀一次。重讀進行中不讀，免得一輪讀兩次。
  // 輪詢帶了額度就用它，同一條橫幅；沒帶（預覽的 seed 模式）才用 /api/quota 讀到的。
  // 手機已完成頁沒有額度橫幅，跟電腦版一樣不另外讀 /api/quota：暫停補讀看重讀帶的額度。
  const { quota: fetchedQuota, settled: quotaSettled } = useQuotaState(onHome || (onMobileLive && rawRoute.page !== "m-done"),`${poll.status}|${poll.lastOk ?? ""}`, poll.status !== "reading");
  const quota = poll.rate ? quotaFromRate(poll.rate, Date.now()) : fetchedQuota;
  // 關係的重讀：額度用完就暫停，基本間隔跟著輪詢。
  const rereadOpts = { paused: quota?.state === "out", baseMs: poll.intervalMs };
  // 每次重讀成功，關係也重讀；沒重讀過就用打開那一次的。
  // 整座工廠的關係還沒到時，用單筆讀到的這一筆的關係，任務頁不退回讀取中。
  const baseRelations = load.relations.phase === "loading" && direct.phase === "ready" ? direct.relations : load.relations;
  const { state: polledRelations, failed: pollFailed } = useRelationsFollowPoll(baseRelations, poll.polled ? poll.lastOk : null, rereadOpts);
  // 已關任務的關係只在要看的那一頁打開時讀一次：任務頁與決定頁讀路由那一筆，已完成頁（含手機）讀全部已關的。
  // 規格頁（手機）由 MobileSpec 自己讀，它才知道 feature.issue。
  const [pageReady, setPageReady] = useState(false);
  // 重讀後的清單。已完成頁照它算要讀哪些。任務頁那一筆打開時就在清單裡的照舊用打開時的，
  // 不因為重讀多讀；打開時沒有的（開著時才開、又關掉）只有重讀後的清單認得它。
  const baseTasks = poll.tasks ?? ready?.tasks ?? null;
  const taskNumber = rawRoute.page === "task" || rawRoute.page === "m-task" ? rawRoute.number : null;
  const openedWithIt = taskNumber !== null && (ready?.tasks.some((t) => t.number === taskNumber) ?? false);
  const closed = closedToRead(rawRoute, openedWithIt ? (ready?.tasks ?? null) : baseTasks, isMobile && pageReady);
  // 已完成頁用開站讀到的關聯，只補讀缺的。開站的還沒到就等：這時手上只有輪詢或單筆讀到的那幾筆。
  const openPending = load.relations.phase === "loading";
  const { state: relations, failed: closedFailed, settled: closedSettled } = useClosedRelations(polledRelations, closed.numbers, closed.key, rereadOpts, closed.key === "done", openPending);
  // 已完成頁要的關聯讀完了沒。掛在隔壁窗格時看手上的齊了沒：不齊算讀取中，不寫成 0 筆。
  const closedNumbers = closedToRead({ page: "m-done" }, baseTasks).numbers;
  const doneSettled =
    closed.key === "done"
      ? closedSettled
      : closedNumbers.length === 0 || (!openPending && polledRelations.phase === "loaded" && unheld(polledRelations, closedNumbers).length === 0);
  // 手機的分頁窗格不卸載：離開已完成頁就換一次，條件與展開回到預設。
  const [doneVisit, setDoneVisit] = useState(0);
  const onMobileDone = rawRoute.page === "m-done";
  useEffect(() => {
    if (!onMobileDone) return;
    return () => setDoneVisit((n) => n + 1);
  }, [onMobileDone]);
  // 手機任務頁那一筆是已關的，外殼才把它算在已完成那一格；找不到、讀取中、失敗都當進行中。
  const closedTask = rawRoute.page === "m-task" && closed.key !== null;
  // 登記用：tasks 那一類讀完（成功或失敗）。relations 不是 loading。
  const tasksLine = load.lines.find((l) => l.key === "tasks")?.state;
  // ready 事件要擋住進入的四類（含 tasks）都 done 才送，所以 ready 到手就是 tasks 讀完了。
  const tasksSettled = tasksLine === "fail" || ready !== null;
  const relationsSettled = relations.phase !== "loading";
  const lineSettled = (k: string): boolean => {
    const s = load.lines.find((l) => l.key === k)?.state;
    return s === "done" || s === "fail";
  };
  const relationsNotice = computeRelationsNotice(rawRoute, relations, pollFailed || closedFailed);
  // 用量頁的第三區：跟著同一條重讀，每一輪結束讀一次，不另起計時器。
  const usageTick = `${poll.status}|${poll.lastOk ?? ""}`;
  // 選單的用量：選單開著才讀，每 10 秒。持有者在這裡，與路由無關，每一頁一樣。
  const [menuOpen, setMenuOpen] = useState(false);
  const menuUsage = useUsage(menuOpen);
  const usageMenu = useMemo(() => ({ state: menuUsage, onOpenChange: setMenuOpen }), [menuUsage]);
  // 合併佇列還沒讀到：畫面用的還是打開那一次的清單（還沒有任何一次重讀成功），而且佇列那一行沒結束。
  const queueState = load.lines.find((l) => l.key === "queue")?.state;
  const queuePending = ready !== null && !poll.polled && (queueState === "wait" || queueState === "run");
  const speed = ready?.info.source === "seed" ? parseSeedSpeed(window.location.search) : 1;
  const clockNow = useClock(poll.lastOk, polling && !SHOWCASE, speed);
  // 已完成頁的「現在」只到分鐘：同一分鐘內清單與圖不重算。第一次重讀回來之前 clockNow 是空的。
  const doneNow = toMinute(clockNow || (poll.lastOk ?? ready?.info.now ?? ""));
  // 「外迴圈」不接整座工廠的重讀，「已經多久」從打開時 server 給的現在往下走。
  const outerNow = useClock(ready?.info.now ?? null, rawRoute.page === "outer-loop" || rawRoute.page === "m-outer-loop", speed);
  // 更新日誌的時段跟著時間走。只到分鐘，一分鐘換一次，不重讀資料。
  const logNow = toMinute(useClock(ready?.info.now ?? null, rawRoute.page === "update-log" || rawRoute.page === "m-specs", speed, 60_000));
  // 頂端「多久前更新」那一格：跟著接重讀的頁畫（電腦版產線、任務頁、用量；手機六頁，任務頁有在佇列的也算），展示版不畫。
  const liveShow = polling && !SHOWCASE;
  // 第一次重讀回來之前 clockNow 是空的：「合併中」的分鐘數用打開時 server 給的現在。
  const serverNow = clockNow === "" ? (ready?.info.now ?? "") : clockNow;
  const liveAge = useMemo(
    () => ({ show: liveShow, now: clockNow, serverNow, lastOk: poll.lastOk, reading: poll.status === "reading", stale: poll.stale }),
    [liveShow, clockNow, serverNow, poll.lastOk, poll.status, poll.stale],
  );
  // 動作成功之後單筆重抓的結果，蓋在目前這份清單上。下一次輪詢回來就整份丟掉，以輪詢為準。
  // 打開那一次晚到的清單（合併佇列、規格檔案、動作紀錄讀完補送）不丟：它用的是打開時讀的任務資料，比單筆重抓的舊。
  // heldOn：在手機決定頁上抓到的那一次。
  const [refreshed, setRefreshed] = useState<{ polled: Task[] | null; byNumber: Map<number, Task>; heldOn: Route | null } | null>(null);
  // 還停在送出的那一次決定頁，那一筆先不蓋：一蓋，「已送出」的畫面會整頁換掉。離開就蓋，再回來也蓋。
  const held = refreshed !== null && refreshed.heldOn === rawRoute && isMobileDecisionRoute(rawRoute) ? rawRoute.number : null;
  const overlaid = useMemo(() => {
    let byNumber = refreshed !== null && refreshed.polled === poll.tasks ? refreshed.byNumber : null;
    if (byNumber !== null && held !== null) byNumber = new Map([...byNumber].filter(([n]) => n !== held));
    return overlayRefreshed(baseTasks ?? NO_TASKS, byNumber);
  }, [baseTasks, poll.tasks, refreshed, held]);
  // server 讀到在佇列裡了，本機那一份記號就可以放掉（看的是還沒補記號的那一份）。
  useEffect(() => releaseSeenQueued(overlaid), [overlaid]);
  // 會停的 clean 改放審查關卡、待決定，一次，改在清單進各畫面之前（review-clean-at-gate）。
  const pageTasks = usePlacedTasks(useQueuedLocal(overlaid), relations);
  useEffect(() => settleBlocked(pageTasks), [pageTasks]);
  // 抽屜裡那一筆是已關的、而這一頁本來沒有要讀它：另外讀它的關聯，只交給抽屜。
  // key 跟任務頁一樣是 task:<編號>，讀線上。
  const [drawerTask, setDrawerTask] = useState<number | null>(null);
  const drawerClosed =
    drawerTask !== null && !closed.numbers.includes(drawerTask) && pageTasks.some((t) => t.number === drawerTask && t.state === "closed")
      ? drawerTask
      : null;
  const { state: drawerRelations } = useClosedRelations(relations, drawerClosed === null ? [] : [drawerClosed], drawerClosed === null ? null : `task:${drawerClosed}`, rereadOpts);
  const mTaskQueued = mTaskNumber !== null && pageTasks.some((t) => t.number === mTaskNumber && isQueued(t));
  useEffect(() => {
    setLiveTask((cur) => (mTaskQueued ? mTaskNumber : cur === mTaskNumber ? cur : null));
  }, [mTaskNumber, mTaskQueued]);
  const polledRef = useRef(poll.tasks);
  polledRef.current = poll.tasks;
  const routeRef = useRef(rawRoute);
  routeRef.current = rawRoute;
  const drawerRef = useRef<number | null>(null);
  const directRef = useRef(direct);
  directRef.current = direct;
  const refreshTask = useCallback<RefreshTask>(async (number, opts) => {
    // 判斷用現在的值，不用按下去那一刻的值：已換頁就不抓。
    const onPageOf = (r: Route): boolean => (r.page === "task" || r.page === "m-task" || isMobileDecisionRoute(r)) && r.number === number;
    if (!onPageOf(routeRef.current) && drawerRef.current !== number) return;
    const got = await readTaskOnce(number);
    if (got === null) return;
    if (!onPageOf(routeRef.current) && drawerRef.current !== number) return;
    const polled = polledRef.current;
    // opts.now：按下去被擋下，畫面是舊的，決定頁也馬上蓋上。
    const heldOn = opts?.now !== true && isMobileDecisionRoute(routeRef.current) ? routeRef.current : null;
    setRefreshed((prev) => {
      const byNumber = new Map(prev !== null && prev.polled === polled ? prev.byNumber : []);
      byNumber.set(number, got.task);
      return { polled, byNumber, heldOn };
    });
    await directRef.current.refresh(number, got);
  }, []);
  // 直接開的任務頁：ready 到手後，清單裡那一筆若是精簡版（已關），沿用單筆讀到的完整版，不再讀第二次。
  const directTask = direct.phase === "ready" ? direct.task : undefined;
  const mergedTaskPageTasks = useMemo(
    () => (directTask === undefined ? pageTasks : pageTasks.map((t) => (t.number === directTask.number && t.slim === true ? directTask : t))),
    [pageTasks, directTask],
  );
  const taskPageTasks = usePlacedTasks(mergedTaskPageTasks, relations);
  // 第一次重讀回來之前 clockNow 是空的：直接開網址時先用打開頁面的那一刻。
  const [directNow] = useState(() => new Date().toISOString());
  // 單筆讀到之後、ready 之前：這一筆加上別筆卡片的標題與狀態。
  const rawDirectTasks = useMemo(() => (directTask === undefined ? [] : [directTask, ...neighborTasks(direct.neighbors)]), [directTask, direct.neighbors]);
  const directTasks = usePlacedTasks(rawDirectTasks, direct.phase === "ready" ? direct.relations : relations);
  // 網址的編號不是正整數的，重讀也不會讓它出現，直接寫找不到。
  const pageLoading = !poll.polled && poll.stale === null && route.page === "task" && route.number !== null;
  // 待決定的通知。首頁用 usePoll 的輸出；其他頁（含手機）自己讀，不換掉頁面的 tasks。
  const handling = useHandlingCtx(pageTasks, relations);
  const reviewGate = useReviewGate(relations);
  // 外迴圈的狀況：頁首 icon 用。定時的那一份跟著下面的通知讀取回來。
  const outerStatus = useOuterStatus(ready?.info ?? null);
  const watch = useGateWatch({
    info: ready?.info ?? null,
    homeTasks: onHome ? (poll.tasks ?? ready?.tasks ?? null) : (ready?.tasks ?? null),
    handling,
    queuePending,
    takeOuter: outerStatus.take,
  });
  // 手機泡泡的任務：會重讀的頁用 pageTasks（跟清單同一份），其他頁用背景讀取的 watch.tasks。
  // 都過 useQueuedLocal，送進佇列立刻反映。hook 不放在條件裡。
  const watchedTasks = usePlacedTasks(useQueuedLocal(watch.tasks ?? pageTasks), relations);
  const badgeTasks = onMobileLive ? pageTasks : watchedTasks;
  const badgeHandling = useHandlingCtx(badgeTasks, relations);
  // 待決定筆數：與電腦版首頁同一個過濾。還沒讀完或 tasks 那一類失敗就是 null，不當 0。
  const tasksFailed = load.lines.some((l) => l.key === "tasks" && l.state === "fail");
  // 泡泡只算「親自決定」：待開工與自動決定不算，判法與待決定頁分段同一個（countByHandling）。
  const waitingQueue = useMemo(
    () => (ready === null || tasksFailed ? null : decisionQueue(badgeTasks, reviewGate)),
    [ready, tasksFailed, badgeTasks, reviewGate],
  );
  // 每一輪新清單交給「已送出的決定」判放手。只在記憶體裡掃，不打請求。
  useEffect(() => {
    if (waitingQueue !== null) reconcile(waitingQueue, Date.now(), (t) => taskHandling(t, badgeHandling) !== "auto");
  }, [waitingQueue, badgeHandling]);
  // 下一筆那一條從這份挑：現在這一頁讀到的清單，不新增請求。
  // 擋住進入的別類失敗時清單也不會來了，一樣算讀不到。關係看整座工廠那一份：直接開任務頁時手上只有那一筆的。
  // 合併佇列還沒讀完時，停在驗證關卡的那幾筆還不能挑。佇列讀失敗就不等了（queuePending 是 false）。
  // 規格檔案還沒讀完時，等廠主核准的規格不在清單裡。清單要等規格與動作紀錄都收尾才重組一次
  // （server 的 load.ts），所以兩類都等。規格讀失敗就不等；重讀過之後用重讀的清單。
  const specsFailed = load.lines.some((l) => l.key === "specs" && l.state === "fail");
  const specsPending = !poll.polled && !specsFailed && !(lineSettled("specs") && lineSettled("traces"));
  const nextStatus: DecisionQueueValue["status"] =
    tasksFailed || (ready === null && load.failed)
      ? "failed"
      : ready === null || load.relations.phase === "loading" || queuePending || specsPending
        ? "loading"
        : "ready";
  const nextQueue = useMemo<DecisionQueueValue>(
    () => ({ queue: ready === null || tasksFailed ? [] : decisionQueue(pageTasks, reviewGate), ctx: handling, status: nextStatus }),
    [ready, tasksFailed, pageTasks, reviewGate, handling, nextStatus],
  );
  const handlingCounts = waitingQueue === null ? null : countByHandling(waitingQueue, badgeHandling);
  const pending = handlingCounts === null ? null : handlingCounts.owner;
  // 待決定頁列出的全部筆數，含合併佇列還沒定的。null 不當 0，分頁列才不會在讀取中誤灰。
  const waitingTotal = waitingQueue === null ? null : waitingQueue.length;
  const anyQueueChecking = waitingQueue?.some(isQueueChecking) ?? false;
  // 打開手機版的第一個落點：有親自決定或合併佇列還沒定的停在待決定頁，否則換到產線頁。只判一次。
  const landingDecided = useRef(false);
  // 停在哪裡已經看得出來了。要換走的那一次不設，等網址真的換掉。
  const [landed, setLanded] = useState(false);
  useEffect(() => {
    if (!isMobile) return;
    if (rawRoute.page !== "m-home") {
      landingDecided.current = true;
      setLanded(true);
      return;
    }
    if (landingDecided.current) return;
    if (!tasksFailed && (pending === null || !relationsSettled)) return;
    landingDecided.current = true;
    if (pending === null || (pending === 0 && !anyQueueChecking)) window.location.replace("#/m/line");
    else setLanded(true);
  }, [isMobile, rawRoute.page, tasksFailed, pending, anyQueueChecking, relationsSettled]);
  // 開頁紀錄。手機打開在 #/m、還沒決定停不停在這裡時先不記。
  useRecordPageOpen(rawRoute, isMobile, isMobile && rawRoute.page === "m-home" && !landed, recordOpen);
  // 版本：載入時讀一次，之後每重讀一次再讀一次。電腦跟 usePoll 的 lastOk；
  // 手機沒有 usePoll（lastOk 不動），跟 useGateWatch 自己讀成功的次數。電腦與手機外殼共用。
  const liveTick = `${poll.lastOk ?? ""}|${watch.reads}`;
  const version = useVersion(ready !== null, liveTick);
  // 每一台機器的狀況：跟版本同一個 tick，整個前端共用一份。
  const machines = useMachines(liveTick, ready !== null);
  // 派工暫停：自己的計時器，不跟重讀的節拍（GitHub 讀不到時節拍會停）。首頁、產線頁與任務頁共用。
  const dispatchHalt = useDispatchHalt({ info: ready?.info ?? null });
  // 鈴鐺的資料只在這裡讀一次，電腦與手機外殼共用，不會各打一次請求。
  const feed = useBellFeed({ info: ready?.info ?? null });
  const titleOwner = watch.pendingByHandling.owner;
  // 分頁標題與圖示寫正在看的產品。
  const repo = ready?.info.repo ?? "";
  const product = productName(repo);
  useEffect(() => {
    document.title = pageTitle(titleOwner, product);
  }, [titleOwner, product]);
  useTabIcon(repo);
  // hook 都在這一行前面，順序才不會變。後面各路徑照舊 return，外面統一包 SubtaskProvider。
  const render = (): ReactNode => {
  // 手機外殼。回答畫面（F 塊）還沒有，先放建置中；現有外殼與行為不動。
  if (isMobile) {
    // 第一次重讀回來之前 clockNow 是空的，先用打開時的 now。
    const mobileNow = clockNow === "" ? (ready?.info.now ?? "") : clockNow;
    const mobileBanners: MobileBannersProps = {
      info: ready?.info ?? null,
      version,
      quota,
      readAt: poll.polled ? poll.lastOk : null,
      gaps: poll.gaps === null ? loadGaps(load.lines) : pollGaps(poll.gaps),
      queuePending,
      stale: poll.stale,
      intervalMs: poll.intervalMs,
    };
    const tasksReg = <ReadyWhen k="tasks" done={tasksSettled} />;
    const homeRegs = (
      <>
        {tasksReg}
        <ReadyWhen k="relations" done={relationsSettled} />
      </>
    );
    // 五個分頁根路由的頁面：目前窗格與隔壁窗格用同一個函式、同一份 tasks 與 relations。
    // 一個 Fragment 裡放登記與頁面，目前窗格與隔壁窗格的形狀一樣，換頁時不重掛。
    const pageForTab = (tab: Tab): ReactNode => {
      switch (tab) {
        case "line":
          return (
            <>
              {homeRegs}
              <ReadyWhen k="halt" done={dispatchHalt.settled} />
              <MobileLine tasks={ready === null ? null : pageTasks} now={mobileNow} repo={ready?.info.repo ?? ""} failure={mobileFailure(load)} relations={relations} banners={mobileBanners} />
            </>
          );
        case "done":
          return (
            <>
              {tasksReg}
              <ReadyWhen k="closed" done={closedSettled} />
              <MobileDone
                tasks={ready === null ? null : pageTasks}
                repo={ready?.info.repo ?? ""}
                failure={mobileFailure(load)}
                relations={relations}
                settled={doneSettled}
                now={doneNow}
                resetKey={doneVisit}
              />
            </>
          );
        case "specs":
          return <MobileSpecs now={logNow} />;
        case "more":
          return (
            <>
              <ReadyWhen k="now" done />
              <MobileMore open={rawRoute.page === "m-more"} />
            </>
          );
        default:
          return (
            <>
              {homeRegs}
              <MobileHomeRoute load={load} tasks={ready === null ? null : pageTasks} now={mobileNow} banners={mobileBanners} relations={relations} />
            </>
          );
      }
    };
    const shell = (page: ReactNode, regs: ReactNode = null): ReactNode => (
      <>
        <ReadyProbe onChange={setPageReady} />
        <MobileShell info={ready?.info ?? null} route={rawRoute} closedTask={closedTask} feed={feed} pending={pending} waitingTotal={waitingTotal} toast={watch.toast} renderTab={pageForTab}>
          {regs === null ? (
            page
          ) : (
            <>
              {regs}
              {page}
            </>
          )}
        </MobileShell>
      </>
    );
    // 五個分頁根路由：頁面與登記都在 pageForTab 裡，沒有額外的登記。
    const tabShell = (tab: Tab): ReactNode => shell(pageForTab(tab));
    // 手機任務頁。ready 之前（直接開網址）用單筆讀到的；ready 之後換成整座工廠的，同一個位置，不重掛。
    const mobileTask = (): ReactNode => {
      if (rawRoute.page !== "m-task") return null;
      const preReady = ready === null;
      const pending = preReady && direct.phase !== "ready";
      return shell(
        <MobileTask
          tasks={preReady ? (direct.phase === "ready" ? directTasks : null) : taskPageTasks}
          number={rawRoute.number}
          raw={rawRoute.raw}
          history={rawRoute.history === true}
          {...(rawRoute.at === undefined ? {} : { at: rawRoute.at })}
          failure={mobileFailure(load)}
          relations={relations}
          relation={rawRoute.number === null ? undefined : relationOf(relations, rawRoute.number)}
          repo={ready?.info.repo ?? ""}
          specs={NO_SPECS}
          now={mobileNow}
          onRetry={() => window.location.reload()}
          {...(pending && (direct.phase === "loading" || direct.phase === "failed" || direct.phase === "not-found")
            ? { direct: { phase: direct.phase, load: direct.load, reason: direct.reason, retry: direct.retry } }
            : {})}
        />,
        tasksReg,
      );
    };
    // 外迴圈任務在手機沒有任務頁與決定頁：任務清單或單筆讀到是它，就換成外迴圈頁。
    const asked = rawRoute.page === "m-task" || isMobileDecisionRoute(rawRoute) ? rawRoute.number : null;
    if (asked !== null && [...pageTasks, ...directTasks].some((t) => t.number === asked && t.outer !== undefined)) {
      return shell(<ToOuterLoop mobile />);
    }
    // ready 之前，每一頁都在內容區畫電腦版同一個讀取畫面。讀失敗也停在這裡，沒有重試按鈕。
    // 例外：直接開 m-task，畫單筆讀取的結果。
    if (ready === null) return rawRoute.page === "m-task" && direct.phase !== "idle" ? mobileTask() : shell(<LoadingScreen state={load} />);
    switch (rawRoute.page) {
      case "m-spec":
        return shell(
          <MobileSpec
            key={rawRoute.name}
            name={rawRoute.name}
            tasks={ready === null ? null : pageTasks}
            relations={relations}
            banners={mobileBanners}
            readAt={poll.polled ? poll.lastOk : null}
          />,
        );
      case "m-task":
        return mobileTask();
      case "m-answer":
        return shell(<MobileAnswerRoute load={load} number={rawRoute.number} tasks={ready === null ? null : pageTasks} banners={mobileBanners} />, tasksReg);
      case "m-review":
      case "m-verify":
        return shell(
          <MobileGatePage
            kind={rawRoute.page === "m-review" ? "review" : "verify"}
            tasks={ready === null ? null : pageTasks}
            failure={mobileFailure(load)}
            number={rawRoute.number}
            repo={ready?.info.repo ?? ""}
            parentGateOf={(t) => parentGateOf(t.number, relations, relationOf(relations, t.number), pageTasks)}
          />,
          tasksReg,
        );
      case "m-wont-do":
        return shell(<MobileWontDoPage tasks={ready === null ? null : pageTasks} failure={mobileFailure(load)} number={rawRoute.number} />, tasksReg);
      case "m-more":
        return tabShell("more");
      case "m-new-task":
        return shell(
          <MobileActionPage>
            <MobileNewTask />
          </MobileActionPage>,
          <ReadyWhen k="now" done />,
        );
      case "m-dispatch":
        return shell(
          <MobileActionPage>
            <MobileDispatch />
          </MobileActionPage>,
          <ReadyWhen k="now" done />,
        );
      case "m-page-opens":
        return shell(
          <MobileActionPage>
            <MobilePageOpens />
          </MobileActionPage>,
        );
      case "m-specs":
        return tabShell("specs");
      case "m-factory-log":
        return shell(<FactoryLogPage mobile />);
      case "m-scaffold-diff":
        return shell(<ScaffoldDiffPage mobile />);
      case "m-outer-loop":
        return shell(<OuterLoopPage repo={ready.info.repo} now={outerNow || ready.info.now} mobile />);
      case "m-spec-view":
        return shell(<MobileSpecView key={rawRoute.name} name={rawRoute.name} />);
      // 已完成頁的「更新日誌」在手機上也開那一則。裡面的任務連結改進手機任務頁。
      case "update-log-item":
        return shell(
          <GithubLinks repo={ready.info.repo}>
            <UpdateLogDetail key={rawRoute.raw} number={rawRoute.number} raw={rawRoute.raw} mobile />
          </GithubLinks>,
        );
      case "m-line":
        return tabShell("line");
      case "m-done":
        return tabShell("done");
      default:
        return tabShell("waiting");
    }
  }
  // 任務頁的內容。ready 之前（直接開網址）與之後畫在同一個位置，頁面不重掛。
  const taskBody = (tasks: Task[], rel: RelationsState, repo: string): ReactNode => {
    if (route.page !== "task") return null;
    return (
      <>
        <ReadyWhen k="load:specs" done={lineSettled("specs")} />
        <ReadyWhen k="load:traces" done={lineSettled("traces")} />
        <ReadyWhen k="load:relations" done={lineSettled("relations")} />
        <ReadyWhen k="closed" done={closedSettled} />
        <TaskRoute number={route.number} raw={route.raw} station={route.station} {...(route.run === undefined ? {} : { run: route.run })} {...(route.history === undefined ? {} : { history: true })} {...(route.at === undefined ? {} : { at: route.at })} tasks={tasks} now={clockNow === "" ? directNow : clockNow} relations={rel} repo={repo} loading={pageLoading} pollAt={poll.polled ? poll.lastOk : null} seedQuery={poll.seedQuery} settled={lineSettled("specs") && lineSettled("relations") && (poll.polled || poll.stale !== null || poll.status === "off")} />
      </>
    );
  };
  // 還沒 ready，但單筆已經在讀或讀完：內容區畫單筆的結果，不畫整頁讀取畫面。
  if (ready === null && route.page === "task" && direct.phase !== "idle") {
    return (
      <Shell info={null} route={route} tasks={direct.phase === "ready" ? directTasks : undefined} toast={watch.toast} feed={feed}>
        {direct.phase === "ready" ? taskBody(directTasks, direct.relations, "") : <DirectTaskNotice direct={direct} number={route.number} raw={route.raw} />}
      </Shell>
    );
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
  // relations 失敗不擋：頁面照畫，外框的提示列說明，並自動重讀（specs/relations-auto-reread）。
  // 直接開的任務頁已經畫出來了：規格、動作紀錄、關係還沒讀完也不退回讀取畫面。
  const waiting = (route.page === "task" && direct.phase === "ready" ? [] : neededKeys(route)).filter((k) => {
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
      >
        <ReadyWhen k="tasks" done={tasksSettled} />
        <ReadyWhen k="relations" done={relationsSettled} />
        <ReadyWhen k="quota" done={poll.rate !== null || quotaSettled} />
        <ReadyWhen k="halt" done={dispatchHalt.settled} />
        <ReadyWhen k="gaps" done={loadGapsSettled(load.lines) || poll.polled || poll.stale !== null || poll.status === "off"} />
        <ReadyWhen k="queue" done={!queuePending} />
        <Home
          tasks={homeTasks}
          now={clockNow}
          pollAt={poll.lastOk}
          stale={poll.stale}
          intervalMs={poll.intervalMs}
          gaps={poll.gaps === null ? loadGaps(load.lines) : pollGaps(poll.gaps)}
          queuePending={queuePending}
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
      <Shell info={state.info} route={route} tasks={pageTasks} toast={watch.toast} feed={feed}>
        <ReadyWhen k="closed" done={closedSettled} />
        <DonePage tasks={pageTasks} relations={relations} settled={doneSettled} now={doneNow} repo={state.info.repo} />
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
  if (route.page === "task") {
    return (
      <Shell info={state.info} route={route} tasks={pageTasks} toast={watch.toast} feed={feed}>
        {taskBody(taskPageTasks, relations, state.info.repo)}
      </Shell>
    );
  }
  return (
    <Shell info={state.info} route={route} tasks={state.tasks} toast={watch.toast} feed={feed}>
      {route.page === "spec" ? (
        <SpecRedirect key={route.name} name={route.name} tasks={state.tasks} />
      ) : route.page === "update-log-item" ? (
        <UpdateLogDetail key={route.raw} number={route.number} raw={route.raw} />
      ) : route.page === "factory-log" ? (
        <FactoryLogPage />
      ) : route.page === "scaffold-diff" ? (
        <ScaffoldDiffPage />
      ) : route.page === "outer-loop" ? (
        <OuterLoopPage repo={state.info.repo} now={outerNow || state.info.now} />
      ) : (
        <UpdateLog now={logNow} />
      )}
    </Shell>
  );
  };
  // 規格頁只知道任務編號，靠這份清單找那一筆的 PR。包在最外面，電腦、手機、抽屜都在裡面。
  return (
    <OuterStatusContext.Provider value={outerStatus}>
    <DispatchHaltContext.Provider value={dispatchHalt}>
    <TaskPullsProvider tasks={ready === null ? directTasks : pageTasks}>
    <VersionProvider value={version}>
      <MachinesProvider value={machines}>
      <UsageMenuProvider value={usageMenu}>
        <LiveAgeProvider value={liveAge}>
          <RelationsNoticeContext.Provider value={relationsNotice}>
            <SubtaskProvider tasks={pageTasks} relations={relations}>
              <TaskDrawerProvider repo={ready?.info.repo ?? ""}>
                <DrawerProbe target={drawerRef} onTask={setDrawerTask} />
                <RefreshTaskContext.Provider value={refreshTask}>
                  {/* 抽屜裡的任務頁也有下一筆那一條，跟底下那一頁拿同一份清單。 */}
                  <DecisionQueueProvider value={nextQueue}>
                    <ReadyRegistry routeKey={routeKeyOf(rawRoute)}>
                      {render()}
                      <FocusProbe />
                    </ReadyRegistry>
                    {/* 抽屜裡的麵包屑（of 主任務）也要看得到抽屜另外讀的那一筆。 */}
                    <SubtaskProvider tasks={pageTasks} relations={drawerRelations}>
                      <TaskLinkDrawer
                        tasks={pageTasks}
                        relations={drawerRelations}
                        now={clockNow === "" ? directNow : clockNow}
                        repo={ready?.info.repo ?? ""}
                        pollAt={poll.polled ? poll.lastOk : null}
                        seedQuery={poll.seedQuery}
                        settled={lineSettled("specs") && lineSettled("relations") && (poll.polled || poll.stale !== null || poll.status === "off")}
                      />
                    </SubtaskProvider>
                  </DecisionQueueProvider>
                </RefreshTaskContext.Provider>
                {/* 抽屜是外層的兄弟節點，不在任務頁或首頁的樹裡：底下那一頁不重掛、不重讀。 */}
              </TaskDrawerProvider>
            </SubtaskProvider>
          </RelationsNoticeContext.Provider>
        </LiveAgeProvider>
      </UsageMenuProvider>
      </MachinesProvider>
    </VersionProvider>
    </TaskPullsProvider>
    </DispatchHaltContext.Provider>
    </OuterStatusContext.Provider>
  );
}
