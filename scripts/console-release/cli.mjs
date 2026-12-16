// 掛到別座工廠的控制台安裝工具。見 specs/console-release/design.md 6.3。
// 只用 Node 內建模組。外部動作（gh、systemctl、probe、家目錄、暫存目錄）由 deps 注入。
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { download, extract, verify } from "./fetch.mjs";
import { dataBase, factoryId, rootOf, switchCurrent } from "./layout.mjs";
import { writeManifestVersion } from "./manifest.mjs";
import { pickPorts } from "./ports.mjs";
import { HEALTH_MAX, linkVersion, swapBack, swapTo } from "./swap.mjs";
import { renderUnit, unitName } from "./unit.mjs";

const VERSION_RE = /^\d+\.\d+\.\d+$/;
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const USAGE = [
  "用法：",
  "  node cli.mjs install --factory <工廠路徑> --version <版本> [--port N] [--annotate-port N] --from <owner/name> [--repo <owner/name>]",
  "  node cli.mjs update --factory <工廠路徑> [--version <版本>]",
  "  node cli.mjs rollback --factory <工廠路徑>",
].join("\n");

class Fail extends Error {}

function parseFlags(argv) {
  const flags = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (!a.startsWith("--")) throw new Fail(`不認得的參數：${a}\n${USAGE}`);
    const v = argv[i + 1];
    if (v === undefined || v.startsWith("--")) throw new Fail(`${a} 需要一個值\n${USAGE}`);
    flags[a.slice(2)] = v;
    i++;
  }
  return flags;
}

function portFlag(flags, name) {
  if (flags[name] === undefined) return undefined;
  if (!/^\d+$/.test(flags[name])) throw new Fail(`--${name} 必須是整數，拿到 ${flags[name]}`);
  return Number(flags[name]);
}

// 沿用 src/server/config.ts 的 repoFromOrigin 邏輯。
function gitRepoFromOrigin(localPath) {
  let url;
  try {
    url = execFileSync("git", ["-C", localPath, "remote", "get-url", "origin"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return undefined;
  }
  const m = /github\.com[:/]([^/]+)\/(.+?)(?:\.git)?\/?$/.exec(url);
  return m ? `${m[1]}/${m[2]}` : undefined;
}

function probePort(port) {
  return new Promise((resolve) => {
    const s = createServer();
    s.once("error", () => resolve(false));
    s.listen(port, "127.0.0.1", () => s.close(() => resolve(true)));
  });
}

async function httpHealth(port) {
  const res = await fetch(`http://127.0.0.1:${port}/api/health`, { signal: AbortSignal.timeout(2000) });
  return res.text();
}

async function install(argv, deps) {
  const flags = parseFlags(argv);
  if (!flags.factory) throw new Fail(`缺 --factory\n${USAGE}`);
  const version = flags.version;
  if (!version || !VERSION_RE.test(version)) throw new Fail(`--version 必須是 <數字>.<數字>.<數字>\n${USAGE}`);
  const want = { port: portFlag(flags, "port"), annotate_port: portFlag(flags, "annotate-port") };
  if (want.port === undefined) delete want.port;
  if (want.annotate_port === undefined) delete want.annotate_port;

  const factory = (() => {
    try {
      return (deps.realpath ?? realpathSync)(flags.factory);
    } catch {
      throw new Fail(`找不到工廠路徑：${flags.factory}`);
    }
  })();
  if (!existsSync(join(factory, ".factory", "manifest.json"))) {
    throw new Fail(`${factory} 底下沒有 .factory/manifest.json。這不是一座工廠，或還沒建好。`);
  }
  const repo = flags.repo ?? deps.repoFromOrigin(factory);
  if (!repo) throw new Fail("從那座工廠的 origin 推不出 repo。請加 --repo <owner/name>。");
  if (!REPO_RE.test(repo)) throw new Fail(`--repo 必須是 <owner>/<name>，拿到 ${repo}`);
  // 發 release 的 repo（控制台的）。跟設定檔的 repo（這座工廠的）是兩件事。
  const from = flags.from;
  if (!from) throw new Fail(`缺 --from <owner/name>：發 release 的控制台 repo\n${USAGE}`);
  if (!REPO_RE.test(from)) throw new Fail(`--from 必須是 <owner>/<name>，拿到 ${from}`);

  const id = factoryId(factory);
  const base = dataBase(deps.env, deps.home);
  const root = rootOf(base, id);
  const configPath = join(root, "console.config.json");

  // 1. 已裝過：不動任何東西
  if (existsSync(configPath)) {
    throw new Fail(`這座工廠已經裝過（${root}）。不覆蓋設定。要改版本請用 update。`);
  }
  // 4. 挑埠或驗證指定的埠。在寫任何檔之前
  const ports = await pickPorts({ base, probe: deps.probe, want });

  // 2. 下載、核對。暫存放在系統暫存目錄，不進資料根目錄
  const scratch = mkdtempSync(join(deps.tmpDir, "console-install-"));
  const releaseDir = join(root, "releases", version);
  let createdRoot = !existsSync(root);
  const cleanup = () => {
    rmSync(releaseDir, { recursive: true, force: true });
    rmSync(`${releaseDir}.partial`, { recursive: true, force: true });
    rmSync(join(root, "current"), { force: true });
    if (createdRoot) rmSync(root, { recursive: true, force: true });
  };
  let step = "download";
  try {
    const { archive, sha256File } = download({ gh: deps.gh, repo: from, version, dest: scratch });
    step = "verify";
    verify(archive, sha256File);
    // 3. 解開、current 指過去
    step = "extract";
    extract(archive, releaseDir);
    switchCurrent(root, version);
  } catch (e) {
    cleanup();
    throw new Fail(`安裝失敗，步驟 ${step}：${e.message}。沒有留下任何服務或設定。`);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }

  // 5、6、7：寫設定、服務檔、版本
  const unitDir = join(deps.home, ".config", "systemd", "user");
  const name = unitName(id);
  try {
    writeFileSync(
      configPath,
      JSON.stringify({ local_path: factory, repo, port: ports.port, annotate_port: ports.annotate_port }, null, 2) + "\n",
    );
    mkdirSync(unitDir, { recursive: true });
    writeFileSync(join(unitDir, name), renderUnit({ id, root, nodePath: deps.nodePath, home: deps.home }));
    deps.systemctl(["--user", "daemon-reload"]);
    writeManifestVersion(factory, version);
  } catch (e) {
    rmSync(configPath, { force: true });
    rmSync(join(unitDir, name), { force: true });
    cleanup();
    throw new Fail(`安裝失敗：${e.message}。已清掉這一次寫的東西。`);
  }

  // 8. 印網址與埠、啟用指令。不自己啟用
  deps.log(`已安裝控制台 ${version}`);
  deps.log(`網址：http://127.0.0.1:${ports.port}`);
  deps.log(`埠：port ${ports.port}，annotate_port ${ports.annotate_port}`);
  deps.log("啟用（由你下）：");
  deps.log(`  systemctl --user enable --now ${name}`);
}

// update、rollback 共用：找到那座工廠已裝的根目錄與設定。沒裝過就失敗，什麼都不寫。
function installed(flags, deps) {
  if (!flags.factory) throw new Fail(`缺 --factory\n${USAGE}`);
  let factory;
  try {
    factory = (deps.realpath ?? realpathSync)(flags.factory);
  } catch {
    throw new Fail(`找不到工廠路徑：${flags.factory}`);
  }
  const id = factoryId(factory);
  const root = rootOf(dataBase(deps.env, deps.home), id);
  const configPath = join(root, "console.config.json");
  if (!existsSync(configPath)) throw new Fail(`這座工廠還沒裝過（找不到 ${configPath}）。請先用 install。`);
  let config;
  try {
    config = JSON.parse(readFileSync(configPath, "utf8"));
  } catch (e) {
    throw new Fail(`讀不了 console.config.json：${e.message}`);
  }
  const name = unitName(id);
  return { factory, root, config, restart: () => deps.systemctl(["--user", "restart", name]) };
}

async function update(argv, deps) {
  const flags = parseFlags(argv);
  const { factory, root, config, restart } = installed(flags, deps);

  // 下載來源是發 release 的控制台 repo：讀裝好那一版的 release.json，不讀 config.repo（那是工廠的）。
  let source;
  try {
    source = JSON.parse(readFileSync(join(root, "current", "release.json"), "utf8")).repo;
  } catch (e) {
    throw new Fail(`讀不了裝好那一版的 release.json：${e.message}`);
  }
  if (typeof source !== "string" || !REPO_RE.test(source)) {
    throw new Fail("裝好那一版的 release.json 沒有合法的 repo，不知道從哪裡下載。");
  }

  // 沒給版本：只列版本，不寫任何東西
  if (flags.version === undefined) {
    const out = deps.gh(["release", "list", "--repo", source]);
    deps.log(`可用的版本（${source}）：`);
    deps.log(String(out ?? "").trimEnd());
    deps.log("要更新請加 --version <版本>。");
    return;
  }
  const version = flags.version;
  if (!VERSION_RE.test(version)) throw new Fail(`--version 必須是 <數字>.<數字>.<數字>\n${USAGE}`);
  const current = linkVersion(root, "current");
  if (current === version) throw new Fail(`目前就是 ${version}，不用更新。`);
  const releaseDir = join(root, "releases", version);
  if (existsSync(releaseDir)) {
    throw new Fail(`releases/${version} 已經在了（它可能是 previous）。要回到它請用 rollback。`);
  }

  const scratch = mkdtempSync(join(deps.tmpDir, "console-update-"));
  let step = "download";
  try {
    const { archive, sha256File } = download({ gh: deps.gh, repo: source, version, dest: scratch });
    step = "verify";
    verify(archive, sha256File);
    step = "extract";
    extract(archive, releaseDir);
  } catch (e) {
    rmSync(releaseDir, { recursive: true, force: true });
    rmSync(`${releaseDir}.partial`, { recursive: true, force: true });
    throw new Fail(`更新失敗，步驟 ${step}：${e.message}。原本的版本（${current ?? "無"}）沒有動。`);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }

  const r = await swapTo({
    root,
    version,
    port: config.port,
    restart,
    health: deps.health,
    sleep: deps.sleep,
  });
  if (!r.ok) {
    rmSync(releaseDir, { recursive: true, force: true });
    throw new Fail(`更新失敗，步驟 health：${version} 重起後 ${HEALTH_MAX} 次檢查都沒回 ok。已切回 ${r.from} 並重起。`);
  }
  writeManifestVersion(factory, version);
  deps.log(`已更新：${r.from} → ${r.to}`);
  deps.log(`要退回請用：node cli.mjs rollback --factory ${factory}`);
}

async function rollback(argv, deps) {
  const flags = parseFlags(argv);
  const { factory, root, restart } = installed(flags, deps);
  const r = swapBack({ root, restart });
  if (!r) throw new Fail("沒有 previous 可以退回。什麼都沒動。");
  writeManifestVersion(factory, r.to);
  deps.log(`已退回：${r.from} → ${r.to}`);
  deps.log("再執行一次 rollback 會回到原本的版本（" + r.from + "）。");
}

export async function main(argv, deps) {
  const d = {
    gh: (args) => execFileSync("gh", args, { encoding: "utf8" }),
    systemctl: (args) => execFileSync("systemctl", args, { encoding: "utf8" }),
    probe: probePort,
    health: httpHealth,
    sleep: (ms) => new Promise((r) => setTimeout(r, ms)),
    env: process.env,
    home: process.env.HOME ?? "",
    nodePath: process.execPath,
    tmpDir: tmpdir(),
    repoFromOrigin: gitRepoFromOrigin,
    log: (s) => console.log(s),
    err: (s) => console.error(s),
    ...deps,
  };
  const [cmd, ...rest] = argv;
  try {
    if (cmd === "install") {
      await install(rest, d);
      return 0;
    }
    if (cmd === "update") {
      await update(rest, d);
      return 0;
    }
    if (cmd === "rollback") {
      await rollback(rest, d);
      return 0;
    }
    throw new Fail(`不認得的指令：${cmd ?? "（沒有）"}\n${USAGE}`);
  } catch (e) {
    d.err(e instanceof Fail ? e.message : `錯誤：${e.message}`);
    return 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
