// 更新程序：取 main、建在旁邊、換上去、重啟、確認、換回、寫紀錄。
// 步驟見 specs/auto-update/design.md 6.2。
// git、npm、systemctl、檔案系統、健康檢查都由 deps 注入，測試用假的。
// 紀錄一行：<ISO 時間> <步驟> <錯誤種類>。只有這三樣，子程序輸出與例外訊息一律丟掉。

import { execFile, spawn } from "node:child_process";
import { realpathSync } from "node:fs";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { decide } from "./decide.mjs";

const HEALTH_TRIES = 30;

export function loadConfig(env, home) {
  const usedDefaults = [];
  const pick = (name, fallback) => {
    if (env[name]) return env[name];
    usedDefaults.push(name);
    return fallback;
  };
  const root = pick("AUTO_UPDATE_ROOT", path.join(home, ".local/share/factory-console"));
  const config = {
    root,
    repo: pick("AUTO_UPDATE_REPO", path.join(root, "repo")),
    service: pick("AUTO_UPDATE_SERVICE", "factory-console"),
    healthUrl: pick("AUTO_UPDATE_HEALTH_URL", "http://127.0.0.1:4870/api/health"),
    healthTries: HEALTH_TRIES,
    // 工廠目錄。沒設就不寫狀態檔。
    factory: pick("AUTO_UPDATE_FACTORY", null),
  };
  return { config, usedDefaults };
}

export async function runOnce({ config, deps }) {
  const { fs, git, npm, showcase, systemctl, health, sleep, now, log } = deps;
  const releases = path.join(config.root, "releases");
  const state = (name) => path.join(config.root, "state", name);
  const currentLink = path.join(config.root, "current");
  const newLink = path.join(config.root, "current.new");

  const emit = (step, kind) => log(`${now().toISOString()} ${step} ${kind}`);
  const attempt = async (fn) => {
    try {
      await fn();
      return true;
    } catch {
      return false;
    }
  };
  // 狀態檔：結局寫一次，失敗吞掉。見 specs/deploy-trigger/design.md 6.1。
  const report = async (result, commit, tried) => {
    if (!config.factory || typeof fs.writeStatus !== "function") return;
    await attempt(() => fs.writeStatus(config.factory, { commit, result, tried, at: now().toISOString() }));
  };
  // current 只用 rename 換，被打斷時不是舊的就是新的。
  const pointTo = async (target) => {
    await fs.remove(newLink);
    await fs.symlink(target, newLink);
    await fs.rename(newLink, currentLink);
  };

  // 0. 清掉殘留的 .tmp。不算失敗。
  await attempt(async () => {
    for (const name of await fs.list(releases)) {
      if (name.endsWith(".tmp")) await fs.remove(path.join(releases, name));
    }
    await git.worktreePrune();
  });

  const oldTarget = await fs.readlink(currentLink);
  if (!oldTarget) {
    // 第一次跑：要廠主先照 deploy/README.md 遷移。
    emit("swap", "swap-failed");
    return;
  }
  const running = path.basename(oldTarget);

  // 1. 取 main。失敗不寫 last-failed，網路斷不是這個 commit 的錯。
  let main;
  let changed = [];
  try {
    await git.fetch();
    main = (await git.revParse()).trim();
    if (main !== running) changed = await git.diffNames(running, main);
  } catch {
    emit("fetch", "fetch-failed");
    return;
  }

  // 2、3. 判斷。
  const lastSeen = (await fs.read(state("last-seen")))?.trim() ?? "";
  const lastFailed = (await fs.read(state("last-failed")))?.trim() ?? "";
  // 沒有、讀不出時間、負數（時鐘倒退）都當作不受間隔限制。
  const swappedAt = Date.parse((await fs.read(state("last-swapped")))?.trim() ?? "");
  const elapsed = now().getTime() - swappedAt;
  const sinceLastSwapMs = Number.isFinite(elapsed) && elapsed >= 0 ? elapsed : null;
  const decision = decide({ main, running, lastSeen, lastFailed, changed, sinceLastSwapMs });
  const clearQueued = () => attempt(() => fs.remove(state("queued")));
  if (decision.action === "wait") {
    // 同一個 commit 已有記號就不動，保留最早排隊的時間。不寫紀錄行。
    const queued = (await fs.read(state("queued")))?.trim() ?? "";
    if (queued.split(" ")[1] !== main) {
      await attempt(() => fs.write(state("queued"), `${now().toISOString()} ${main}`));
    }
    return;
  }
  await clearQueued();
  if (decision.action === "skip") {
    await report(decision.reason === "already-failed" ? "failed" : "ok", running, main);
    return;
  }
  if (decision.action === "record") {
    await fs.write(state("last-seen"), main);
    await report("ok", running, main);
    return;
  }

  const markFailed = () => attempt(() => fs.write(state("last-failed"), main));
  const tmpDir = path.join(releases, `${main}.tmp`);
  const finalDir = path.join(releases, main);
  const dropTmp = async () => {
    await attempt(() => git.worktreeRemove(tmpDir));
    await attempt(() => fs.remove(tmpDir));
  };
  const failBuild = async (step, kind) => {
    emit(step, kind);
    await markFailed();
    await dropTmp();
    await report("failed", running, main);
  };

  // 4. 只取 origin/main 的內容。
  if (!(await attempt(() => git.worktreeAdd(tmpDir, main)))) {
    await failBuild("checkout", "checkout-failed");
    return;
  }
  // 5. lockfile 有變才 npm ci，否則複製現有的 node_modules。
  const installed = await attempt(() =>
    decision.installDeps ? npm.ci(tmpDir) : fs.copyDir(path.join(oldTarget, "node_modules"), path.join(tmpDir, "node_modules")),
  );
  if (!installed) {
    await failBuild("install", "install-failed");
    return;
  }
  // 6.
  if (!(await attempt(() => npm.build(tmpDir)))) {
    await failBuild("build", "build-failed");
    return;
  }
  // 6.1 6.2 展示版：建置、掃描。任何失敗只記一筆、只移除 dist/showcase，往下走。
  // 不寫 last-failed、不 dropTmp、結局照樣報 ok。見 specs/showcase-auto-build/design.md 6.1。
  const showcaseDir = path.join(tmpDir, "dist", "showcase");
  const dropShowcase = (kind) => {
    emit("showcase", kind);
    return attempt(() => fs.remove(showcaseDir));
  };
  if (!(await attempt(() => npm.buildShowcase(tmpDir)))) {
    await dropShowcase("showcase-build-failed");
  } else {
    let clean = false;
    try {
      clean = (await showcase.scan(showcaseDir)) === true;
    } catch {
      clean = false;
    }
    if (!clean) await dropShowcase("showcase-scan-failed");
  }
  // 7. 8. 改名、記下舊的、換 current。
  if (
    !(await attempt(async () => {
      await fs.rename(tmpDir, finalDir);
      await fs.write(state("previous"), oldTarget);
      await pointTo(finalDir);
    }))
  ) {
    emit("swap", "swap-failed");
    await markFailed();
    await report("failed", running, main);
    return;
  }

  // 9. 10. 重啟並確認。
  let failure = null;
  if (!(await attempt(() => systemctl.restart()))) {
    failure = ["restart", "restart-failed"];
  } else {
    let healthy = false;
    for (let i = 0; i < config.healthTries && !healthy; i += 1) {
      try {
        healthy = Boolean(await health());
      } catch {
        healthy = false;
      }
      if (!healthy && i < config.healthTries - 1) await attempt(() => sleep(1000));
    }
    if (!healthy) failure = ["health", "health-failed"];
  }

  // 11. 換回。
  if (failure) {
    emit(failure[0], failure[1]);
    const back = await attempt(async () => {
      await pointTo(oldTarget);
      await systemctl.restart();
    });
    if (!back) {
      emit("rollback", "rollback-failed");
      return;
    }
    await markFailed();
    emit("rollback", "rolled-back");
    await report("rolled_back", running, main);
    return;
  }

  // 12. 成功。清不掉不算失敗。
  await fs.write(state("last-seen"), main);
  await fs.write(state("last-swapped"), now().toISOString());
  await report("ok", main, main);
  await attempt(async () => {
    const keep = new Set([path.basename(finalDir), path.basename(oldTarget)]);
    for (const name of await fs.list(releases)) {
      if (!keep.has(name)) await fs.remove(path.join(releases, name));
    }
  });
}

// ---- 真的依賴 ----

const enoent = (err) => err && err.code === "ENOENT";

function runQuiet(cmd, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, stdio: "ignore" });
    child.on("error", () => reject(new Error("spawn")));
    child.on("close", (code) => (code === 0 ? resolve() : reject(new Error("exit"))));
  });
}

function capture(cmd, args, cwd) {
  return new Promise((resolve, reject) => {
    execFile(cmd, args, { cwd, maxBuffer: 16 * 1024 * 1024 }, (err, stdout) => (err ? reject(new Error("exit")) : resolve(stdout)));
  });
}

export function realDeps(config) {
  const repo = config.repo;
  return {
    fs: {
      read: async (p) => {
        try {
          return await fsp.readFile(p, "utf8");
        } catch (err) {
          if (enoent(err)) return null;
          throw err;
        }
      },
      write: (p, s) => fsp.writeFile(p, `${s}\n`),
      // 只寫這一個檔，不建目錄。
      writeStatus: (dir, json) => fsp.writeFile(path.join(dir, ".factory/deploy/status.json"), `${JSON.stringify(json)}\n`),
      readlink: async (p) => {
        try {
          return await fsp.readlink(p);
        } catch (err) {
          if (enoent(err)) return null;
          throw err;
        }
      },
      list: async (p) => {
        try {
          return await fsp.readdir(p);
        } catch (err) {
          if (enoent(err)) return [];
          throw err;
        }
      },
      remove: (p) => fsp.rm(p, { recursive: true, force: true }),
      rename: (a, b) => fsp.rename(a, b),
      symlink: (target, p) => fsp.symlink(target, p),
      copyDir: (a, b) => fsp.cp(a, b, { recursive: true, verbatimSymlinks: true }),
    },
    git: {
      fetch: () => runQuiet("git", ["fetch", "origin", "main"], repo),
      revParse: () => capture("git", ["rev-parse", "origin/main"], repo),
      diffNames: async (a, b) =>
        (await capture("git", ["diff", "--name-only", a, b], repo)).split("\n").filter(Boolean),
      worktreeAdd: (dir, commit) => runQuiet("git", ["worktree", "add", "--detach", dir, commit], repo),
      worktreeRemove: (dir) => runQuiet("git", ["worktree", "remove", "--force", dir], repo),
      worktreePrune: () => runQuiet("git", ["worktree", "prune"], repo),
    },
    npm: {
      ci: (dir) => runQuiet("npm", ["ci"], dir),
      build: (dir) => runQuiet("npm", ["run", "build"], dir),
      buildShowcase: (dir) => runQuiet("npm", ["run", "build:showcase"], dir),
    },
    // 只回乾淨與否。命中的檔名與內容不離開這裡。
    // 用到才載入：run.mjs 本身不因為掃描器不在而起不來。
    showcase: { scan: async (dir) => (await import("../showcase/scan.mjs")).scanSnapshot(dir).ok },
    systemctl: { restart: () => runQuiet("systemctl", ["--user", "restart", config.service]) },
    health: async () => {
      const res = await fetch(config.healthUrl, { signal: AbortSignal.timeout(2000) });
      return res.ok;
    },
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    now: () => new Date(),
    log: (line) => console.log(line),
  };
}

// node 會把 import.meta.url 的符號連結解開，argv[1] 不會。經過 current 啟動時兩邊要解開再比。
function isDirectRun() {
  if (!process.argv[1]) return false;
  try {
    return import.meta.url === pathToFileURL(realpathSync(process.argv[1])).href;
  } catch {
    return false;
  }
}

if (isDirectRun()) {
  const { config, usedDefaults } = loadConfig(process.env, os.homedir());
  const deps = realDeps(config);
  if (usedDefaults.length > 0) deps.log(`${deps.now().toISOString()} config defaults-used`);
  runOnce({ config, deps }).catch(() => {
    // 例外訊息可能含路徑或環境變數，不印。
    process.exitCode = 1;
  });
}
