// 一輪的入口：鎖 → 讀 → 過濾 → 寫 → 掃描 → 比上次 → 頻率檢查 → 發布 → 更新狀態檔。design 第 8 節。
// 任何一步失敗就停在那一步，狀態檔不動。日誌只寫在本機：種類與前綴，不寫命中的內容、不寫權杖。
import { appendFileSync, existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_BASE } from "./allowlist.mjs";
import { MAX_PER_HOUR, acquireLock, publishSnapshot, readState, recentPushes, writeState, HOUR_MS } from "./publish.mjs";
import { liveFailed, runLiveCheck } from "./live-check.mjs";
import { makeCtx } from "./seed-snapshot.mjs";
import { runSnapshot } from "./snapshot.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

export const defaultStateDir = () => process.env.SHOWCASE_STATE_DIR ?? join(homedir(), ".local", "state", "factory-console-snapshot");

// 憑證檔：systemd 的 LoadCredential 放在 $CREDENTIALS_DIRECTORY/token，手動跑就讀 ~/.config。
export function defaultTokenFile() {
  if (process.env.SHOWCASE_TOKEN_FILE) return process.env.SHOWCASE_TOKEN_FILE;
  if (process.env.CREDENTIALS_DIRECTORY) return join(process.env.CREDENTIALS_DIRECTORY, "token");
  return join(homedir(), ".config", "factory-console-snapshot", "token");
}

export async function runOnce({
  stateDir = defaultStateDir(),
  siteDir = join(root, "dist", "showcase"),
  remote = process.env.SHOWCASE_REMOTE,
  tokenFile = defaultTokenFile(),
  base = DEFAULT_BASE,
  ctx = makeCtx(),
  now = () => Date.now(),
  snapshot = runSnapshot,
  publish = publishSnapshot,
  fetchImpl = globalThis.fetch,
} = {}) {
  mkdirSync(stateDir, { recursive: true });
  const logFile = join(stateDir, "run.log");
  const log = (msg) => appendFileSync(logFile, `${new Date(now()).toISOString()} ${msg}\n`);
  const stateFile = join(stateDir, "last.json");
  const outDir = join(stateDir, "out");

  const lock = acquireLock(join(stateDir, "run.lock"));
  if (!lock) {
    log("跳過：上一輪還沒結束");
    return { status: "busy" };
  }
  try {
    const result = await round();
    // 檢查在原本流程之後、鎖放掉之前：每輪最多一次。例外一律轉成 check-failed，不改原結果。
    let live;
    try {
      live = await runLiveCheck({ remote, stateDir, log, fetchImpl });
    } catch {
      live = { state: "check-failed", kind: "other" };
      try {
        log("線上檢查失敗 other");
      } catch {
        // 日誌寫不了也不改原結果
      }
    }
    return { ...result, live };
  } finally {
    lock.release();
  }

  async function round() {
    if (!existsSync(join(siteDir, "index.html"))) {
      log(`失敗 other：${siteDir} 沒有 index.html，先 npm run build:showcase`);
      return { status: "no-site" };
    }
    const state = readState(stateFile);
    let r;
    try {
      r = await snapshot({ base, ctx, outDir, previous: state.manifest });
    } catch (e) {
      log(`讀取失敗，不發布：${e instanceof Error ? e.message : String(e)}`);
      return { status: "snapshot-failed" };
    }
    if (r.status === "scan-hit") {
      for (const line of r.log) log(line);
      log("不發布，上一次的狀態不動");
      return { status: "scan-hit" };
    }
    if (r.status === "unchanged") {
      log("沒變，不推");
      return { status: "unchanged" };
    }
    const t = now();
    const recent = recentPushes(state, t);
    if (recent >= MAX_PER_HOUR) {
      log(`跳過：一小時內已推 ${recent} 次，上限 ${MAX_PER_HOUR}`);
      return { status: "rate-limited" };
    }
    const p = await publish({ snapshotDir: outDir, siteDir, remote, tokenFile });
    if (!p.ok && p.kind === "scan-hit") {
      for (const line of p.log ?? []) log(line);
      log("不發布，上一次的狀態不動");
      return { status: "scan-hit" };
    }
    if (!p.ok) {
      log(`推送失敗 ${p.kind}，下一輪重試`);
      return { status: "push-failed", kind: p.kind };
    }
    const pushes = [...(Array.isArray(state.pushes) ? state.pushes : []).filter((x) => typeof x === "number" && x > t - HOUR_MS), t];
    writeState(stateFile, { manifest: { files: r.manifest.files }, pushes });
    log(`已推送，${Object.keys(r.manifest.files).length} 個檔`);
    return { status: "published" };
  }
}

// main() 的結束碼：原本的失敗狀態，或線上是空白。檢查失敗與 ok 不影響。
export function shouldFail(r) {
  const failed = ["snapshot-failed", "scan-hit", "push-failed", "no-site"].includes(r.status);
  return failed || liveFailed(r.live);
}

async function main() {
  const r = await runOnce();
  process.exit(shouldFail(r) ? 1 : 0);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) await main();
