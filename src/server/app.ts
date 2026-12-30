import { readFile, stat } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import { Hono } from "hono";
import type { Source } from "./config.ts";
import type { DispatchRunner } from "./dispatch/run.ts";
import type { DockerRun } from "./docker/docker.ts";
import { guard, securityHeaders, type LanGuard } from "./guard.ts";
import { monitorLog } from "./monitor-log/middleware.ts";
import type { MonitorLogWriter } from "./monitor-log/writer.ts";
import { registerPairRoutes } from "./pairing.ts";
import { registerAvatarRoutes } from "./routes/avatar.ts";
import { registerContainerRoutes } from "./routes/containers.ts";
import { registerDispatchHaltRoutes } from "./routes/dispatch-halt.ts";
import type { HaltFiles } from "./local/dispatch-halt.ts";
import { registerFactoryLogRoutes } from "./routes/factory-log.ts";
import { registerGateStateRoutes } from "./routes/gate-state.ts";
import { createStartedOuter } from "./outer/started.ts";
import { OUTER_ACTION_ROUTES, registerOuterActionRoutes } from "./routes/outer-actions.ts";
import { registerOuterRoutes } from "./routes/outer.ts";
import { registerScaffoldDiffRoutes, type ScaffoldFiles } from "./routes/scaffold-diff.ts";
import { registerPageOpenRoutes } from "./routes/page-open.ts";
import { registerUsagePageOpensRoutes } from "./routes/usage-page-opens.ts";
import { createCiCache } from "./history/cache.ts";
import { registerCiLogRoutes } from "./routes/ci-log.ts";
import { registerHistoryRoutes } from "./routes/history.ts";
import { registerRunLogRoutes } from "./routes/run-logs.ts";
import { registerRunRecordRoutes } from "./routes/run-record.ts";
import type { ReadTail } from "./runs/run-logs.ts";
import type { EventContext } from "./events/context.ts";
import { registerDispatchRoutes } from "./routes/dispatch.ts";
import { createPlaywrightScreenshotter, type Screenshotter } from "./annotate/screenshot.ts";
import { ACTION_ROUTES, NO_CREDENTIAL, registerActionRoutes, seedActionGate } from "./routes/actions.ts";
import type { Console, StandingRuns } from "../shared/model.ts";
import { registerLoadRoutes } from "./routes/load.ts";
import { registerSettingsLoadRoutes } from "./routes/settings-load.ts";
import { registerTaskLoadRoutes } from "./routes/task-load.ts";
import { registerSpecsLoadRoutes } from "./routes/specs-load.ts";
import { createNotifyCache } from "./notify/cache.ts";
import { createMemo } from "./poll/memo.ts";
import { registerNotificationRoutes } from "./routes/notifications.ts";
import { OPEN_FRESH_MS, registerNotifyWatchRoutes } from "./routes/notify-watch.ts";
import { registerPollRoutes } from "./routes/poll.ts";
import { registerQuotaRoutes } from "./routes/quota.ts";
import type { QuotaTracker } from "./source/quota.ts";
import { registerStandingRoutes } from "./routes/standing.ts";
import { registerMachineRoutes } from "./routes/machines.ts";
import { registerAddressRoutes } from "./routes/addresses.ts";
import type { AddressReader } from "./local/addresses.ts";
import type { MachineSampler } from "./local/machine-sampler.ts";
import type { MachineFiles } from "./local/machines.ts";
import type { TypicalStats } from "./local/typical-cache.ts";
import { registerUsageRoutes, type UsageDirs } from "./routes/usage.ts";
import { registerUsageWeeklyRoutes } from "./routes/usage-weekly.ts";
import { registerUsageWhereRoutes } from "./routes/usage-where.ts";
import { registerUsageTimelineRoutes } from "./routes/usage-timeline.ts";
import { registerUsageReportsRoutes, type ReportsDirs } from "./routes/usage-reports.ts";
import { registerVersionRoutes } from "./routes/version.ts";
import { registerReadRoutes, type LineContext } from "./routes/read.ts";
import type { ReadSource } from "./source/types.ts";
import type { UpdateLogStore } from "./update-log/snapshot.ts";

export interface AppOptions {
  port: number;
  // 方案 port。由 main.ts 注入；有給控制台的 CSP 才多 frame-src。
  annotatePort?: number;
  // 標註送出用的截圖器。測試注入假的；沒給就用 Playwright（送出時才啟動瀏覽器）。
  screenshotter?: Screenshotter;
  repo: string;
  source: Source;
  // 由 main.ts 注入。app 不匯入 credential，拿不到憑證本身。
  hasCredential: () => boolean;
  webRoot: string;
  // 展示版的建置產物（dist/showcase）。只有 seed 模式才會用它，掛在 /showcase/。
  showcaseRoot?: string;
  // 「現在」。seed 模式由 main.ts 注入固定的時間；沒給就是處理請求的時間。
  now?: () => string;
  // server 啟動的時間（ISO）。由 main.ts 記一次；seed 模式用固定時間。
  startedAt?: string;
  // 讀取來源。由 main.ts 注入；沒給就是沒有東西可讀。
  reader?: ReadSource;
  // 產品產線推導要的派工表與派工紀錄。由 main.ts 注入。
  line?: LineContext;
  // CONTEXT.md 與 CLAUDE.md 所在的目錄。由 main.ts 注入；沒給就沒有 /api/glossary。
  glossaryDir?: string;
  // 跑派工。由 main.ts 注入；沒給就沒有 /api/dispatch。
  dispatch?: DispatchRunner;
  // 送 GitHub 事件用的環境。由 main.ts 注入；沒給就是送不出去。
  events?: EventContext;
  // seed/ 所在的目錄。由 main.ts 注入；source 為 seed 時容器資料從這裡讀。
  seedDir?: string;
  // 跑 docker 唯讀指令。測試注入假的；沒給就用 execFile 的預設。
  docker?: DockerRun;
  // .factory/runs/ 與動作紀錄的目錄。由 main.ts 注入（github 模式）；沒給就當沒有存檔。
  runs?: { runsDir: string; traceDir: string };
  // 測試用：注入讀 log 檔的函式。
  readRunTail?: ReadTail;
  // 派工記的 dispatch-running.json 與動作紀錄的目錄。由 main.ts 注入（seed 模式指到 seed/）；沒給就讀不到。
  standing?: { runningFile: string; traceDir: string; configFile?: string };
  // 每一台機器的狀況要讀的三個檔案。由 main.ts 注入（seed 模式指到 seed/）；沒給就當成單台。
  machineFiles?: MachineFiles;
  // 每一台機器位址的讀取器。由 main.ts 在 github 模式注入；沒給就沒有位址可回。
  addresses?: AddressReader;
  // 派工暫停要讀的三個檔案。由 main.ts 注入（seed 模式指到 seed/）；沒給就當沒有暫停。
  haltFiles?: HaltFiles;
  // 各站平常的快取實例。main.ts 注入，startServer 起好後預熱它；沒給就由路由自己建，不預熱。
  standingCache?: { get(): StandingRuns["typical"]; stats?(): TypicalStats };
  // 用量頁讀的檔案與目錄。由 main.ts 注入（seed 模式指到 seed/）；沒給就讀不到。
  usage?: UsageDirs;
  // 用量頁最後一區讀的報告目錄。由 main.ts 注入；沒給就讀不到。
  reports?: ReportsDirs;
  // 工廠帳本的路徑。由 main.ts 注入（seed 模式指到 seed/）；沒給就是找不到。
  factoryLogFile?: string;
  // 外迴圈狀態檔的目錄。由 main.ts 注入（seed 模式指到 seed/outer/）；沒給就是還沒跑過。
  outerDir?: string;
  // 升級檔與安裝版本的路徑。由 main.ts 在 github 模式注入；seed 模式不讀它們。
  scaffoldFiles?: ScaffoldFiles;
  // 區網模式。由 main.ts 注入；沒給就是關。
  lan?: LanGuard;
  // 測試用：任何一次要打 GitHub 的動作都會先呼叫它。
  onOctokitCall?: () => void;
  // 日誌的 writer。由 main.ts 在 github 模式注入；沒給就不掛中介層，也不會有任何檔案。
  monitorLog?: MonitorLogWriter;
  // 額度記錄。由 main.ts 在 github 模式注入；沒給 /api/quota 回 null。
  quota?: QuotaTracker;
  // 機器取樣器。由 main.ts 在 github 模式注入並 start；startServer 關閉時 stop。沒給機器那一塊是 ok: false。
  machine?: MachineSampler;
  // 讀一個 commit 的 committer 時間。由 main.ts 在 github 模式注入；沒給 /api/version 回 { commit: null }。
  fetchCommitTime?: (commit: string) => Promise<string>;
  // 更新日誌結果快取的磁碟副本。由 main.ts 在 github 模式注入；沒給就只放記憶體。
  updateLogStore?: UpdateLogStore;
  // 預覽照清單讀：建一個只看得到這幾筆的來源。由 main.ts 只在 seed 模式注入。
  scopedReader?: (only: ReadonlySet<number>) => ReadSource;
  // 這個 app 看得到的任務。由 scoped-app.ts 給；管不經過來源的那兩件事（執行紀錄、進行中的工人）。
  visibleTasks?: ReadonlySet<number>;
}

// design B1「路由」那張表裡全部的 POST。表外的路徑回 404。
const POST_ROUTES = [
  "/api/tasks",
  "/api/tasks/:number/answer",
  "/api/tasks/:number/start",
  "/api/tasks/:number/status",
  "/api/tasks/:number/kind",
  "/api/tasks/:number/gate",
  "/api/tasks/:number/reviewed",
  "/api/tasks/:number/step-back",
  "/api/tasks/:number/close",
  "/api/tasks/:number/retriage",
  "/api/tasks/:number/rerun",
  "/api/specs/:feature/files/:file",
  "/api/specs/:feature/approve",
  "/api/specs/:feature/return",
  "/api/specs/:feature/annotate",
  "/api/pulls/:number/review",
  "/api/pulls/:number/merge",
  "/api/settings",
  "/api/dispatch/run",
  "/api/outer-loop/start",
  "/api/outer-loop/:issue/decision",
  "/api/outer-loop/:issue/choice",
  "/api/scaffold-diff/upgrade",
  "/api/scaffold-diff/skip",
  "/api/scaffold-diff/confirm",
];

const MIME: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webm": "video/webm",
  ".mp4": "video/mp4",
  ".ico": "image/x-icon",
};

export function createApp(opts: AppOptions): Hono {
  const app = new Hono();

  // 最外層，在 securityHeaders 之前，被 guard 擋下的請求也記一行。
  if (opts.monitorLog) app.use("*", monitorLog(opts.monitorLog));
  app.use("*", securityHeaders(opts.annotatePort));
  app.use("*", guard(opts.port, opts.lan));
  if (opts.lan?.pairing) registerPairRoutes(app, opts.lan.pairing);

  // 預覽照清單讀：執行紀錄與 container 不經過來源，清單外的編號在這裡擋。要在 guard 之後、路由之前。
  // 結尾的 /* 也比對得到沒有後段的路徑。
  const visible = opts.visibleTasks;
  if (visible) {
    for (const part of ["runs", "rounds", "containers"]) {
      app.use(`/api/tasks/:number/${part}/*`, async (c, next) => {
        const raw = c.req.param("number") ?? "";
        if (/^\d+$/.test(raw) && !visible.has(Number(raw))) return c.text("找不到", 404);
        await next();
      });
    }
  }

  app.get("/api/health", (c) => c.text("ok"));

  // 沒給就是這個 app 建好的時間，只記一次。
  const startedAt = opts.startedAt ?? new Date().toISOString();
  const consoleInfo = (): Console => ({
    repo: opts.repo,
    has_credential: opts.hasCredential(),
    source: opts.source,
    now: opts.now ? opts.now() : new Date().toISOString(),
    started_at: startedAt,
  });
  app.get("/api/console", (c) => c.json(consoleInfo()));

  // 額度：只讀記憶體，不依賴 reader。掛在 guard 之後。
  registerQuotaRoutes(app, {
    source: opts.source,
    ...(opts.quota ? { tracker: opts.quota } : {}),
    now: () => (opts.now ? opts.now() : new Date().toISOString()),
  });

  // 版本：唯讀，seed 模式不打 GitHub。
  registerVersionRoutes(app, {
    source: opts.source,
    repo: opts.repo,
    ...(opts.seedDir ? { seedDir: opts.seedDir } : {}),
    ...(opts.fetchCommitTime ? { fetchCommitTime: opts.fetchCommitTime } : {}),
  });

  // 開頁紀錄：不打 GitHub，不用憑證。寫進日誌的是最外層的中介層。
  registerPageOpenRoutes(app);

  // 頭像代抓：只放行設定帳號，不帶憑證。
  registerAvatarRoutes(app, { account: () => opts.line?.account ?? null });

  // 任務清單也要讀外迴圈狀態檔。照抄屬性定義而不是展開：account 是 getter，展開會把它定住。
  const line =
    opts.line &&
    (Object.defineProperties(
      {},
      { ...Object.getOwnPropertyDescriptors(opts.line), ...(opts.outerDir ? { outerDir: { value: opts.outerDir, enumerable: true } } : {}) },
    ) as LineContext);

  registerReadRoutes(app, opts.reader, line, opts.glossaryDir, opts.source, opts.seedDir, opts.annotatePort, opts.updateLogStore);
  // 完整歷史：只有 GET，七種來源各自成敗。跑完的 CI 的快取與失敗 log 路由共用一份。
  const ciCache = createCiCache();
  registerHistoryRoutes(app, {
    reader: opts.reader,
    line,
    source: opts.source,
    repo: opts.repo,
    ciCache,
    ...(opts.seedDir ? { seedDir: opts.seedDir } : {}),
    ...(opts.runs ? { dirs: opts.runs } : {}),
  });
  registerCiLogRoutes(app, { reader: opts.reader, cache: ciCache });
  // 一筆任務的關卡狀態：唯讀。在不在跑照派工的清單判。
  registerGateStateRoutes(app, { reader: opts.reader, line, source: opts.source, runningFile: opts.standing?.runningFile });
  registerLoadRoutes(app, { reader: opts.reader, line, consoleInfo, source: opts.source, monitorLog: opts.monitorLog });
  registerTaskLoadRoutes(app, { reader: opts.reader, line, source: opts.source, now: () => (opts.now ? opts.now() : new Date().toISOString()) });
  registerSettingsLoadRoutes(app, { reader: opts.reader, source: opts.source });
  registerSpecsLoadRoutes(app, {
    reader: opts.reader,
    source: opts.source,
    ...(opts.seedDir ? { seedDir: opts.seedDir } : {}),
  });
  // 通知：通知路由用自己的暫存；與 poll 共用一份輪詢暫存。
  const notifyCache = createNotifyCache();
  const pollMemo = createMemo();
  // 開著的任務暫存：/api/poll 餵它，/api/notify-watch 讀它。與 notifyCache 分開（那份含已關的）。
  const openCache = createNotifyCache(OPEN_FRESH_MS);
  const nowFn = () => (opts.now ? opts.now() : new Date().toISOString());
  // 剛啟動的那一筆，通知那一支、外迴圈的讀與啟動共用。本機與區網是同一個 app，所以電腦與手機看到的也是同一份。
  const startedOuter = createStartedOuter(opts.events);
  registerNotifyWatchRoutes(app, {
    reader: opts.reader,
    line,
    source: opts.source,
    now: nowFn,
    ...(opts.seedDir ? { seedDir: opts.seedDir } : {}),
    cache: openCache,
    memo: pollMemo,
    started: startedOuter,
    outerDir: opts.outerDir,
  });
  registerPollRoutes(app, {
    openCache,
    reader: opts.reader,
    line,
    source: opts.source,
    now: nowFn,
    ...(opts.seedDir ? { seedDir: opts.seedDir } : {}),
    memo: pollMemo,
  });
  registerNotificationRoutes(app, {
    reader: opts.reader,
    line,
    source: opts.source,
    now: nowFn,
    ...(opts.seedDir ? { seedDir: opts.seedDir } : {}),
    cache: notifyCache,
    memo: pollMemo,
  });
  // 容器：不依賴 reader，沒有 GitHub 憑證也註冊。掛在 guard 之後。
  registerContainerRoutes(app, {
    source: opts.source,
    ...(opts.seedDir ? { seedDir: opts.seedDir } : {}),
    ...(opts.docker ? { docker: opts.docker } : {}),
    ...(opts.now ? { now: opts.now } : {}),
  });
  // 存下來的 log：只讀 .factory/runs/，不依賴 reader，沒有憑證也註冊。
  registerRunLogRoutes(app, {
    source: opts.source,
    ...(opts.seedDir ? { seedDir: opts.seedDir } : {}),
    ...(opts.runs ? { dirs: opts.runs } : {}),
    ...(opts.readRunTail ? { readTail: opts.readRunTail } : {}),
  });
  // 一輪的合成紀錄：只讀 .factory/runs/ 與 Docker 的 ps、inspect、logs。seed 模式不碰 Docker。
  registerRunRecordRoutes(app, {
    source: opts.source,
    ...(opts.seedDir ? { seedDir: opts.seedDir } : {}),
    ...(opts.runs ? { dirs: opts.runs } : {}),
    ...(opts.readRunTail ? { readTail: opts.readRunTail } : {}),
    ...(opts.docker ? { docker: opts.docker } : {}),
    // 在輔機跑的那一輪照派工紀錄判，不問主機的 Docker。
    ...(opts.standing ? { runningFile: opts.standing.runningFile } : {}),
    // 跟站內時間共用同一份平常快取，檔案沒變就不重讀。
    ...(opts.standingCache?.stats ? { typical: { stats: opts.standingCache.stats } } : {}),
  });
  // 站內時間：只讀 dispatch-running.json 與動作紀錄，不依賴 reader。
  registerStandingRoutes(app, {
    ...(opts.standing ? { dirs: opts.standing } : {}),
    ...(opts.standingCache ? { cache: opts.standingCache } : {}),
    ...(visible ? { visibleTasks: visible } : {}),
  });
  // 每一台機器：只讀主機上的三個檔案，不依賴 reader，不連輔機。
  registerMachineRoutes(app, {
    source: opts.source,
    now: () => (opts.now ? opts.now() : new Date().toISOString()),
    ...(opts.machineFiles ? { files: opts.machineFiles } : {}),
    ...(opts.seedDir ? { seedDir: opts.seedDir } : {}),
    ...(visible ? { visibleTasks: visible } : {}),
  });
  // 每一台機器的位址：唯讀。回應只有 IPv4 或 null；預覽只讀 seed/addresses/。
  registerAddressRoutes(app, {
    source: opts.source,
    ...(opts.addresses ? { addresses: opts.addresses } : {}),
    ...(opts.seedDir ? { seedDir: opts.seedDir } : {}),
  });
  // 派工暫停：只讀主機上的三個檔案，不依賴 reader，不打 GitHub。
  registerDispatchHaltRoutes(app, {
    source: opts.source,
    now: () => (opts.now ? opts.now() : new Date().toISOString()),
    ...(opts.haltFiles ? { files: opts.haltFiles } : {}),
    ...(opts.seedDir ? { seedDir: opts.seedDir } : {}),
    ...(visible ? { visibleTasks: visible } : {}),
  });
  // 用量：只讀記憶體與本機檔案，不依賴 reader，不打 GitHub。
  registerUsageRoutes(app, {
    source: opts.source,
    now: () => (opts.now ? opts.now() : new Date().toISOString()),
    ...(opts.usage ? { dirs: opts.usage } : {}),
    ...(opts.quota ? { tracker: opts.quota } : {}),
    ...(opts.machine ? { machine: opts.machine } : {}),
  });
  // 用量頁第三區：同樣只讀本機檔案。失敗只影響自己，所以是另一條路由。
  registerUsageWhereRoutes(app, {
    source: opts.source,
    now: () => (opts.now ? opts.now() : new Date().toISOString()),
    ...(opts.usage
      ? {
          dirs: {
            traceDir: opts.usage.traceDir,
            ...(opts.usage.configFile ? { configFile: opts.usage.configFile } : {}),
            ...(opts.usage.whereTraceDir ? { whereTraceDir: opts.usage.whereTraceDir } : {}),
            ...(opts.usage.whereExtremeDir ? { whereExtremeDir: opts.usage.whereExtremeDir } : {}),
          },
        }
      : {}),
  });
  // 用量頁第二區：本機檔案加本機 git，失敗只影響自己，所以也是另一條路由。
  registerUsageTimelineRoutes(app, {
    source: opts.source,
    now: () => (opts.now ? opts.now() : new Date().toISOString()),
    ...(opts.usage
      ? {
          dirs: {
            traceDir: opts.usage.traceDir,
            ...(opts.usage.configFile ? { configFile: opts.usage.configFile } : {}),
            ...(opts.usage.roundsFile ? { roundsFile: opts.usage.roundsFile } : {}),
            ...(opts.usage.localPath ? { localPath: opts.usage.localPath } : {}),
            ...(opts.usage.timelineDir ? { timelineDir: opts.usage.timelineDir } : {}),
            ...(opts.usage.machinesFile ? { machinesFile: opts.usage.machinesFile } : {}),
          },
        }
      : {}),
  });
  // 用量頁最上面的每週結論：同樣只讀本機檔案，不打 GitHub。一題失敗只影響自己。
  registerUsageWeeklyRoutes(app, {
    source: opts.source,
    now: () => (opts.now ? opts.now() : new Date().toISOString()),
    ...(opts.usage
      ? {
          dirs: {
            traceDir: opts.usage.traceDir,
            ...(opts.usage.configFile ? { configFile: opts.usage.configFile } : {}),
            ...(opts.usage.roundsFile ? { roundsFile: opts.usage.roundsFile } : {}),
            ...(opts.usage.logFile ? { logFile: opts.usage.logFile } : {}),
            ...(opts.usage.localPath ? { localPath: opts.usage.localPath } : {}),
            ...(opts.usage.weeklySeedFile ? { seedFile: opts.usage.weeklySeedFile } : {}),
          },
        }
      : {}),
  });
  // 每一頁被打開幾次：讀本機的日誌。手機版也讀它。
  registerUsagePageOpensRoutes(app, {
    source: opts.source,
    now: () => (opts.now ? opts.now() : new Date().toISOString()),
    ...(opts.usage?.pageOpensLog ? { logFile: opts.usage.pageOpensLog } : {}),
    ...(opts.usage?.pageOpensSeedFile ? { seedFile: opts.usage.pageOpensSeedFile } : {}),
  });
  // 用量頁最後一區：同樣只讀本機檔案，各自讀、各自失敗。
  registerUsageReportsRoutes(app, {
    source: opts.source,
    now: () => (opts.now ? opts.now() : new Date().toISOString()),
    ...(opts.reports ? { dirs: opts.reports } : {}),
  });
  // 外迴圈紀錄頁：只讀工廠帳本，不打 GitHub。
  registerFactoryLogRoutes(app, {
    source: opts.source,
    repo: opts.repo,
    ...(opts.factoryLogFile ? { file: opts.factoryLogFile } : {}),
  });
  // 外迴圈頁：讀本機的狀態檔與開著的任務清單；點開來源才讀執行紀錄。
  registerOuterRoutes(app, {
    reader: opts.reader,
    started: startedOuter,
    dir: opts.outerDir,
    source: opts.source,
    ...(opts.seedDir ? { seedDir: opts.seedDir } : {}),
    runs: opts.runs,
    readTail: opts.readRunTail,
    // 跟任務抽屜共用同一份平常快取，清單與抽屜的數字才一樣。
    typical: opts.standingCache?.stats ? { stats: opts.standingCache.stats } : undefined,
  });
  // 與腳手架差異：讀派工寫的升級檔、安裝版本與升級任務。
  const scaffold = registerScaffoldDiffRoutes(app, {
    reader: opts.reader,
    source: opts.source,
    ...(opts.seedDir ? { seedDir: opts.seedDir } : {}),
    ...(opts.scaffoldFiles ? { files: opts.scaffoldFiles } : {}),
  });
  // 預覽造動作結果。只在 seed 模式有作用，要在所有送出路由（含跑派工）之前。
  app.use("/api/*", seedActionGate(opts.source));
  registerActionRoutes(app, {
    events: opts.events,
    reader: opts.reader,
    line,
    hasCredential: opts.hasCredential,
    noCredential: NO_CREDENTIAL,
    source: opts.source,
    runningFile: opts.standing?.runningFile,
    scaffold,
    annotate:
      opts.annotatePort === undefined
        ? undefined
        : { screenshotter: opts.screenshotter ?? createPlaywrightScreenshotter(), port: opts.annotatePort },
  });

  // 外迴圈的啟動與決定。授權跟上面那一套相同。
  registerOuterActionRoutes(app, {
    events: opts.events,
    hasCredential: opts.hasCredential,
    noCredential: NO_CREDENTIAL,
    dir: opts.outerDir,
    now: () => (opts.now ? opts.now() : new Date().toISOString()),
    started: startedOuter,
  });

  if (opts.dispatch) {
    const runner = opts.dispatch;
    // 預覽不跑派工，不管有沒有憑證；其他情況照 B1 的規則，沒有憑證不送。
    app.post("/api/dispatch/run", async (c, next) => {
      if (opts.source !== "seed" && !opts.hasCredential()) {
        return c.json({ ok: false, error: NO_CREDENTIAL });
      }
      await next();
    });
    registerDispatchRoutes(app, runner);
  }

  // 已經有真的實作的路由上面接好了。其餘還是骨架。
  for (const path of POST_ROUTES.filter((p) => !ACTION_ROUTES.includes(p) && !OUTER_ACTION_ROUTES.includes(p))) {
    app.post(path, (c) => {
      if (!opts.hasCredential()) {
        return c.json({ ok: false, error: NO_CREDENTIAL });
      }
      // 這一塊只管骨架。真正送事件是 B4 以後。
      return c.json({ ok: false, error: "尚未實作" }, 501);
    });
  }

  // 靜態檔：dist/web。其他一律 404。
  app.get("*", async (c) => {
    if (c.req.path.startsWith("/api/")) return c.text("找不到", 404);
    // 展示版（dist/showcase）只在 seed 模式、掛在 /showcase/ 底下送出，給預覽與驗證站看。
    // 生產（github 模式）不送它。
    const inShowcase = opts.source === "seed" && opts.showcaseRoot !== undefined && c.req.path.startsWith("/showcase");
    if (inShowcase && c.req.path === "/showcase") return c.redirect("/showcase/", 302);
    if (inShowcase && !c.req.path.startsWith("/showcase/")) return c.text("找不到", 404);
    const path = inShowcase ? c.req.path.slice("/showcase".length) : c.req.path;
    const rel = path === "/" ? "index.html" : decodeURIComponentSafe(path.slice(1));
    if (rel === undefined) return c.text("找不到", 404);
    const root = resolve(inShowcase ? (opts.showcaseRoot as string) : opts.webRoot);
    const full = resolve(join(root, rel));
    if (!full.startsWith(root + sep)) return c.text("找不到", 404);
    try {
      if (!(await stat(full)).isFile()) return c.text("找不到", 404);
      const body = await readFile(full);
      return new Response(body, {
        headers: { "Content-Type": MIME[extname(full).toLowerCase()] ?? "application/octet-stream" },
      });
    } catch {
      return c.text("找不到", 404);
    }
  });

  app.notFound((c) => c.text("找不到", 404));
  return app;
}

function decodeURIComponentSafe(s: string): string | undefined {
  try {
    return decodeURIComponent(s);
  } catch {
    return undefined;
  }
}
