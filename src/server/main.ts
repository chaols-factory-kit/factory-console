import { serve } from "@hono/node-server";
import type { AddressInfo } from "node:net";
import { homedir, networkInterfaces } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createAccountHolder, resolveAccount } from "./account.ts";
import type { AppOptions } from "./app.ts";
import { createConsoleApp } from "./scoped-app.ts";
import { createPlanApp } from "./annotate/plan-server.ts";
import { loadConfig, readConfigFile } from "./config.ts";
import { hasCredential, initCredential } from "./credential.ts";
import { createDispatchRunner } from "./dispatch/run.ts";
import { createEventContext } from "./events/context.ts";
import type { LanGuard } from "./guard.ts";
import { monitorLogPath, RETENTION_DAYS } from "./monitor-log/record.ts";
import { createMonitorLogWriter } from "./monitor-log/writer.ts";
import { createPairing, pickLanAddress } from "./pairing.ts";
import { dispatchOutcomePath, readDispatchOutcome, readReviewPassed } from "./local/dispatch-outcome.ts";
import { dispatchWaitingPath, readDispatchWaiting } from "./local/dispatch-waiting.ts";
import type { HaltFiles } from "./local/dispatch-halt.ts";
import { createAddressReader, systemAddressDeps, type AddressReader } from "./local/addresses.ts";
import { dispatchStatePath, readDispatchState } from "./local/dispatch-state.ts";
import { createMachineSampler, type MachineSampler } from "./local/machine-sampler.ts";
import type { MachineFiles } from "./local/machines.ts";
import { readSeedNow } from "./local/now.ts";
import { loadDispatchTable } from "./line/table.ts";
import { readRuns } from "./local/runs.ts";
import { readTraceIndex } from "./local/traces.ts";
import { createTypicalCache } from "./local/typical-cache.ts";
import type { LineContext } from "./routes/read.ts";
import type { UsageDirs } from "./routes/usage.ts";
import type { ReportsDirs } from "./routes/usage-reports.ts";
import type { ScaffoldFiles } from "./routes/scaffold-diff.ts";
import { createCachedSource } from "./source/cached.ts";
import { createConditionalOctokit } from "./source/conditional.ts";
import { createGithubSource, createOctokitFromCredential, type OctokitLike } from "./source/github.ts";
import { createQuotaOctokit, createQuotaTracker, type QuotaTracker } from "./source/quota.ts";
import { createSeedSource } from "./source/seed.ts";
import { cachePath, createDiskStore } from "./source/disk-store.ts";
import { createMergedStore, mergedPath } from "./source/merged-store.ts";
import { createUpdateLogStore } from "./update-log/snapshot.ts";
import type { DiskStore, MergedStore, ReadSource } from "./source/types.ts";

// 寫死。不從設定讀。
export const BIND_HOSTNAME = "127.0.0.1";
export const DEFAULT_PORT = 4870;

function listen(app: ReturnType<typeof createConsoleApp>, hostname: string, port: number) {
  return new Promise<{ address: AddressInfo; close: () => void }>((resolve, reject) => {
    const server = serve({ fetch: app.fetch, hostname, port }, (address) => {
      resolve({ address, close: () => server.close() });
    });
    server.once("error", reject);
  });
}

// 各站平常預熱：起好後在背景算一次，讓第一個請求命中快取。沒給 standing 不做；出錯吞掉，不擋啟動。
function warmStanding(opts: AppOptions): void {
  const cache = opts.standingCache;
  if (!opts.standing || !cache) return;
  setImmediate(() => {
    try {
      cache.get();
    } catch {
      // 預熱失敗不影響啟動；請求那一路會自己再算。
    }
  });
}

// 關著只綁 127.0.0.1。開著另外綁區網位址（opts.lan.address），不綁 0.0.0.0。
export async function startServer(
  opts: AppOptions,
): Promise<{ address: AddressInfo; addresses: AddressInfo[]; close: () => void }> {
  const app = createConsoleApp(opts);
  const local = await listen(app, BIND_HOSTNAME, opts.port);
  warmStanding(opts);
  const stopMachine = () => opts.machine?.stop();
  if (!opts.lan) {
    return {
      address: local.address,
      addresses: [local.address],
      close: () => {
        local.close();
        stopMachine();
      },
    };
  }
  try {
    // 埠 0 時兩個位址要同一個埠，所以用本機實際拿到的埠。
    const lan = await listen(app, opts.lan.address, local.address.port);
    return {
      address: local.address,
      addresses: [local.address, lan.address],
      close: () => {
        local.close();
        lan.close();
        stopMachine();
      },
    };
  } catch (e) {
    local.close();
    throw e;
  }
}

// 方案 port：只綁 127.0.0.1，不跟區網模式的第二個綁定走。被占用就失敗，不自動換埠。
export async function startPlanServer(opts: {
  port: number;
  consolePort: number;
  reader?: ReadSource | undefined;
}): Promise<{ address: AddressInfo; close: () => void }> {
  const app = createPlanApp(opts);
  try {
    return await new Promise((resolve, reject) => {
      const server = serve({ fetch: app.fetch, hostname: BIND_HOSTNAME, port: opts.port }, (address) => {
        resolve({ address, close: () => server.close() });
      });
      server.once("error", reject);
    });
  } catch (e) {
    throw new Error(`方案 port ${opts.port} 起不來：${e instanceof Error ? e.message : String(e)}`);
  }
}

// github 模式建立並啟動機器取樣器；seed 模式不建立，預覽的數字固定。
export function planMachineSampler(
  source: "github" | "seed",
  create: () => MachineSampler = () => createMachineSampler(),
): MachineSampler | undefined {
  if (source !== "github") return undefined;
  const sampler = create();
  sampler.start();
  return sampler;
}

// github 模式建真的位址讀取器；seed 模式不建立，預覽只回假位址。
export function planAddressReader(
  source: "github" | "seed",
  localPath: string,
  create: (configFile: string) => AddressReader = (configFile) => createAddressReader(systemAddressDeps(configFile)),
): AddressReader | undefined {
  if (source !== "github") return undefined;
  return create(join(localPath, ".factory", "factory.json"));
}

// 區網模式開著才有東西。挑不到私有位址就丟錯，讓啟動失敗。
export function planLan(opts: {
  lan: boolean;
  // 沒給當要配對。只有明確給 false 才不建 Pairing。
  pairing?: boolean;
  interfaces: Parameters<typeof pickLanAddress>[0];
  print: (line: string) => void;
}): LanGuard | undefined {
  if (!opts.lan) return undefined;
  const address = pickLanAddress(opts.interfaces);
  if (opts.pairing === false) return { address };
  return { address, pairing: createPairing({ print: opts.print }) };
}

export const NO_PAIRING_NOTICE =
  "區網模式沒有配對：同一個區網上的任何裝置都能在關卡上操作，用的是你的 GitHub 權限";

export function startupLines(o: {
  local: string;
  repo: string;
  source: string;
  // pairing 沒給當要配對。只有明確給 false 才多印提醒。
  lan?: { url: string; pairing?: boolean };
}): string[] {
  const lines = [`控制台在 ${o.local}，看 ${o.repo}（${o.source}）`];
  if (o.lan) {
    lines.push(`區網模式已開，區網網址 ${o.lan.url}`);
    if (o.lan.pairing === false) lines.push(NO_PAIRING_NOTICE);
  }
  return lines;
}

// 派工表啟動時讀一次，讀不到就丟錯，讓啟動失敗。派工紀錄每一次請求重讀。
export function createLineContext(
  config: { source: "github" | "seed"; local_path: string; account?: string },
  root: string,
  // 給函式（帳號持有者的 get）就每次讀都問它。
  account: string | null | (() => string | null) = resolveAccount(config),
): LineContext {
  const table = loadDispatchTable(config.local_path);
  const statePath = dispatchStatePath({
    source: config.source,
    local_path: config.local_path,
    seedDir: join(root, "seed"),
  });
  // github 模式讀工廠的動作紀錄；seed 模式只讀 seed/traces，不碰前者。
  const traceDir =
    config.source === "seed" ? join(root, "seed", "traces") : join(config.local_path, ".factory", "traces");
  return {
    table,
    get account() {
      return typeof account === "function" ? account() : account;
    },
    dispatchRecords: () => readDispatchState(statePath),
    dispatchOutcomes: () =>
      readDispatchOutcome(
        dispatchOutcomePath({ source: config.source, local_path: config.local_path, seedDir: join(root, "seed") }),
      ),
    reviewPassed: () =>
      readReviewPassed(
        dispatchOutcomePath({ source: config.source, local_path: config.local_path, seedDir: join(root, "seed") }),
      ),
    waitingRecords: () =>
      readDispatchWaiting(
        dispatchWaitingPath({ source: config.source, local_path: config.local_path, seedDir: join(root, "seed") }),
      ),
    traces: () => readTraceIndex(traceDir),
    runningTasks: () => new Set(readRuns(standingDirs(config, root).runningFile).runs.map((r) => r.task)),
    runningStations: () => new Map(readRuns(standingDirs(config, root).runningFile).runs.map((r) => [r.task, r.station])),
  };
}

// 站內時間讀的檔案與目錄。seed 模式只讀 seed/，不碰工廠的 .factory/。
export function standingDirs(
  config: { source: "github" | "seed"; local_path: string },
  root: string,
): { runningFile: string; traceDir: string; configFile?: string } {
  if (config.source === "seed") {
    // configFile：沒有輔機時首頁「進行中」的上限從這裡來，跟 usageDirs、machineFiles 讀同一份。
    return {
      runningFile: join(root, "seed", "dispatch-running.json"),
      traceDir: join(root, "seed", "traces"),
      configFile: join(root, "seed", "factory.json"),
    };
  }
  return {
    runningFile: join(config.local_path, ".factory", "dispatch-running.json"),
    traceDir: join(config.local_path, ".factory", "traces"),
    configFile: join(config.local_path, ".factory", "factory.json"),
  };
}

// 每一台機器的狀況讀的三個檔案。seed 模式只讀 seed/。
export function machineFiles(config: { source: "github" | "seed"; local_path: string }, root: string): MachineFiles {
  const dir = config.source === "seed" ? join(root, "seed") : join(config.local_path, ".factory");
  return {
    configFile: join(dir, "factory.json"),
    statusFile: join(dir, "dispatch-machines.json"),
    runningFile: join(dir, "dispatch-running.json"),
  };
}

// 派工暫停讀的三個檔案。seed 模式只讀 seed/。
export function haltFiles(config: { source: "github" | "seed"; local_path: string }, root: string): HaltFiles {
  const dir = config.source === "seed" ? join(root, "seed") : join(config.local_path, ".factory");
  return {
    waitingFile: join(dir, "dispatch-waiting.json"),
    runningFile: join(dir, "dispatch-running.json"),
    roundsFile: join(dir, "dispatch-rounds.jsonl"),
  };
}

// 工廠帳本。seed 模式只讀 seed/ 的那一份，不碰工廠的。
export function factoryLogFile(config: { source: "github" | "seed"; local_path: string }, root: string): string {
  return config.source === "seed"
    ? join(root, "seed", "factory-log.md")
    : join(config.local_path, "docs", "factory-log.md");
}

// 外迴圈狀態檔的目錄。seed 模式指到 seed/outer/；它底下一種狀態一個資料夾，本身沒有狀態檔。
export function outerDir(config: { source: "github" | "seed"; local_path: string }, root: string): string {
  return config.source === "seed" ? join(root, "seed", "outer") : join(config.local_path, ".factory", "outer");
}

// 「與腳手架差異」讀的兩個檔案。seed 模式不給：預覽讀 seed/scaffold-diff/。
export function scaffoldFiles(config: { source: "github" | "seed"; local_path: string }): ScaffoldFiles | undefined {
  if (config.source === "seed") return undefined;
  const dir = join(config.local_path, ".factory");
  return { upgradeFile: join(dir, "dispatch-upgrade.json"), manifestFile: join(dir, "manifest.json") };
}

// 用量頁讀的檔案與目錄。seed 模式只讀 seed/，不碰工廠的 .factory/。
export function usageDirs(
  config: { source: "github" | "seed"; local_path: string },
  root: string,
): UsageDirs {
  const standing = standingDirs(config, root);
  const seedDir = join(root, "seed");
  return {
    runningFile: standing.runningFile,
    traceDir: standing.traceDir,
    outcomeFile: dispatchOutcomePath({ source: config.source, local_path: config.local_path, seedDir }),
    configFile: config.source === "seed" ? join(seedDir, "factory.json") : join(config.local_path, ".factory", "factory.json"),
    ...(config.source === "seed"
      ? {
          seedUsageFile: join(seedDir, "usage.json"),
          roundsFile: join(seedDir, "dispatch-rounds.jsonl"),
          roundsStaleFile: join(seedDir, "dispatch-rounds-stale.jsonl"),
          whereTraceDir: join(seedDir, "where-traces"),
          whereExtremeDir: join(seedDir, "where-extreme"),
          timelineDir: join(seedDir, "timeline"),
          weeklySeedFile: join(seedDir, "weekly", "weekly.json"),
          pageOpensSeedFile: join(seedDir, "page-opens.json"),
        }
      : {
          roundsFile: join(config.local_path, ".factory", "dispatch-rounds.jsonl"),
          machinesFile: join(config.local_path, ".factory", "dispatch-machines.jsonl"),
          logFile: factoryLogFile(config, root),
          localPath: config.local_path,
          pageOpensLog: monitorLogPath(config.local_path),
        }),
  };
}

// 用量頁最後一區讀的報告目錄。seed 模式只讀 seed/，不碰工廠的 docs/reports。
export function reportsDirs(
  config: { source: "github" | "seed"; local_path: string },
  root: string,
): ReportsDirs {
  const configFile = usageDirs(config, root).configFile;
  if (config.source === "seed") {
    const seedDir = join(root, "seed");
    return {
      reportsDir: join(seedDir, "reports"),
      extremeDir: join(seedDir, "reports-extreme"),
      ...(configFile ? { configFile } : {}),
    };
  }
  return { reportsDir: join(config.local_path, "docs", "reports"), ...(configFile ? { configFile } : {}) };
}

// 組讀取來源。github 模式：請求層包 octokit，分類快取層包 createGithubSource 的結果。
// seed 模式兩層都不包。
export function buildReader(o: {
  source: "github" | "seed";
  seedDir: string;
  seedDelayMs: number;
  octokit?: OctokitLike | undefined;
  owner: string;
  repo: string;
  now: () => number;
  // 額度記錄。給了就包在 octokit 外面、請求層裡面，所以 304 也記得到。
  quota?: QuotaTracker;
  // 磁碟存放。只有 github 模式用；seed 模式即使給了也不接。
  store?: DiskStore;
  // 已合併的分支 head 存哪。只有 github 模式用；seed 模式即使給了也不讀不寫。
  mergedStore?: MergedStore | undefined;
  // 本機的專案資料夾，證據檔從它底下讀。只有 github 模式用。
  localPath?: string | undefined;
  // 規格工人在不在跑。規格目錄樹的快取時間隨它縮短。
  specRunning?: () => boolean;
}): { reader?: ReadSource; scopedReader?: NonNullable<AppOptions["scopedReader"]> } {
  if (o.source === "seed") {
    return {
      reader: createSeedSource(o.seedDir, { delayMs: o.seedDelayMs }),
      scopedReader: (only) => createSeedSource(o.seedDir, { delayMs: o.seedDelayMs, only }),
    };
  }
  if (!o.octokit) return {};
  const metered = o.quota ? createQuotaOctokit(o.octokit, o.quota) : o.octokit;
  const cached = createCachedSource(
    createGithubSource({
      octokit: createConditionalOctokit(metered),
      owner: o.owner,
      repo: o.repo,
      localPath: o.localPath,
      mergedStore: o.mergedStore,
    }),
    o.now,
    o.store,
    o.specRunning ? { specRunning: o.specRunning } : undefined,
  );
  return { reader: cached };
}

async function main(): Promise<void> {
  // 控制台的根目錄：src/server 或 dist/server 往上兩層。
  const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
  const config = loadConfig({ root, env: process.env, raw: readConfigFile(root, process.env) });
  initCredential(config.source);

  const [owner, name] = config.repo.split("/") as [string, string];
  const octokit = config.source === "github" ? createOctokitFromCredential() : undefined;
  const quota = config.source === "github" ? createQuotaTracker(() => Date.now()) : undefined;
  // 磁碟快取只在 github 模式建。路徑在家目錄底下，不在 release 目錄。
  const store =
    config.source === "github" && octokit
      ? createDiskStore({ file: cachePath(homedir(), owner, name), repo: config.repo })
      : undefined;
  // 已合併的分支 head 另開一個檔，建的條件跟磁碟快取一樣。
  const mergedStore =
    config.source === "github" && octokit
      ? createMergedStore({ file: mergedPath(homedir(), owner, name), repo: config.repo })
      : undefined;
  const { reader, scopedReader } = buildReader({
    ...(quota ? { quota } : {}),
    ...(store ? { store } : {}),
    ...(mergedStore ? { mergedStore } : {}),
    source: config.source,
    seedDir: join(root, "seed"),
    seedDelayMs: config.seed_delay_ms,
    octokit,
    owner,
    repo: name,
    now: () => Date.now(),
    localPath: config.local_path,
    specRunning: () =>
      readRuns(standingDirs(config, root).runningFile).runs.some((r) => r.station === "規格"),
  });

  // seed 模式的 now 啟動時讀一次，讀不到或不是 ISO 8601 就啟動失敗。
  const seedNow = config.source === "seed" ? readSeedNow(join(root, "seed")) : undefined;
  // 帳號問不到時每 30 秒再問一次，問到就停。設定檔明寫與 seed 模式本來就有，不起計時。
  const accountHolder = createAccountHolder(config);
  accountHolder.start();
  const baseLine = createLineContext(config, root, accountHolder.get);
  // 留言連結用 owner/repo。seed 模式的 repo 不是真的，不產連結。
  // 展開會把 account 的 getter 變成固定值，所以改用 defineProperty 補回去。
  const line: LineContext =
    config.source === "github"
      ? Object.defineProperty({ ...baseLine, repo: config.repo }, "account", {
          get: accountHolder.get,
          enumerable: true,
          configurable: true,
        })
      : baseLine;
  // 送 GitHub 事件的環境。只有讀得到又有憑證時才有。repo 在這裡綁死。
  const events =
    octokit && reader ? createEventContext({ octokit, owner, repo: name, reader, account: accountHolder.get }) : undefined;

  // 日誌只在 github 模式寫。seed（預覽）不建 writer，中介層根本不存在。
  const monitorLogWriter =
    config.source === "github"
      ? createMonitorLogWriter({
          file: monitorLogPath(config.local_path),
          retentionDays: RETENTION_DAYS,
          now: () => Date.now(),
        })
      : undefined;

  // 配對碼在這裡就印（createPairing 產生時），啟動失敗時不會有碼。
  const lan = planLan({ lan: config.lan, pairing: config.lan_pairing, interfaces: networkInterfaces(), print: (l) => console.log(l) });

  const machine = planMachineSampler(config.source);
  const addressReader = planAddressReader(config.source, config.local_path);

  // 方案 port 先起。起不來整個啟動失敗，這樣控制台 CSP 與 iframe 網址寫的埠一定有人在聽。
  await startPlanServer({ port: config.annotate_port, consolePort: config.port, reader });

  const standing = standingDirs(config, root);
  const scaffold = scaffoldFiles(config);
  const { address, addresses } = await startServer({
    ...(scaffold ? { scaffoldFiles: scaffold } : {}),
    annotatePort: config.annotate_port,
    ...(lan ? { lan } : {}),
    ...(machine ? { machine } : {}),
    ...(addressReader ? { addresses: addressReader } : {}),
    ...(reader ? { reader } : {}),
    ...(scopedReader ? { scopedReader } : {}),
    ...(events ? { events } : {}),
    ...(quota ? { quota } : {}),
    ...(octokit
      ? {
          fetchCommitTime: async (commit: string): Promise<string> => {
            const res = await octokit.request("GET /repos/{owner}/{repo}/commits/{ref}", { owner, repo: name, ref: commit });
            const at = (res.data as { commit?: { committer?: { date?: unknown } } }).commit?.committer?.date;
            if (typeof at !== "string") throw new Error("沒有 committer 時間");
            return at;
          },
        }
      : {}),
    ...(monitorLogWriter ? { monitorLog: monitorLogWriter } : {}),
    ...(store
      ? {
          updateLogStore: createUpdateLogStore({
            file: join(dirname(cachePath(homedir(), owner, name)), `${owner}__${name}.update-log.json`),
          }),
        }
      : {}),
    line,
    standing: standing,
    standingCache: createTypicalCache(standing.traceDir),
    machineFiles: machineFiles(config, root),
    haltFiles: haltFiles(config, root),
    ...(config.source === "github"
      ? {
          runs: {
            runsDir: join(config.local_path, ".factory", "runs"),
            traceDir: join(config.local_path, ".factory", "traces"),
          },
        }
      : {}),
    usage: usageDirs(config, root),
    reports: reportsDirs(config, root),
    factoryLogFile: factoryLogFile(config, root),
    outerDir: outerDir(config, root),
    seedDir: join(root, "seed"),
    // github 讀 local_path，seed 讀控制台自己的 repo 根目錄。
    glossaryDir: config.source === "seed" ? root : config.local_path,
    ...(seedNow ? { now: () => seedNow } : {}),
    startedAt: seedNow ?? new Date().toISOString(),
    dispatch: createDispatchRunner({ source: config.source, localPath: config.local_path }),
    port: config.port,
    repo: config.repo,
    source: config.source,
    hasCredential,
    webRoot: join(root, "dist", "web"),
    showcaseRoot: join(root, "dist", "showcase"),
  });
  const lanAddress = addresses[1];
  for (const line of startupLines({
    local: `http://${address.address}:${address.port}`,
    repo: config.repo,
    source: config.source,
    ...(lanAddress
      ? { lan: { url: `http://${lanAddress.address}:${lanAddress.port}`, pairing: config.lan_pairing } }
      : {}),
  })) {
    console.log(line);
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e: unknown) => {
    console.error(`啟動失敗：${e instanceof Error ? e.message : String(e)}`);
    process.exit(1);
  });
}
