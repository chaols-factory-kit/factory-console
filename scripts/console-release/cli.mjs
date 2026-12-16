// 掛到別座工廠的控制台安裝工具。見 specs/console-release/design.md 6.3。
// 只用 Node 內建模組。外部動作（gh、systemctl、probe、家目錄、暫存目錄）由 deps 注入。
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { download, extract, verify } from "./fetch.mjs";
import { dataBase, factoryId, rootOf, switchCurrent } from "./layout.mjs";
import { writeManifestVersion } from "./manifest.mjs";
import { pickPorts } from "./ports.mjs";
import { renderUnit, unitName } from "./unit.mjs";

const VERSION_RE = /^\d+\.\d+\.\d+$/;
const REPO_RE = /^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/;
const USAGE = "用法：node cli.mjs install --factory <工廠路徑> --version <版本> [--port N] [--annotate-port N] [--repo <owner/name>]";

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
    const { archive, sha256File } = download({ gh: deps.gh, repo, version, dest: scratch });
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

export async function main(argv, deps) {
  const d = {
    gh: (args) => execFileSync("gh", args, { encoding: "utf8" }),
    systemctl: (args) => execFileSync("systemctl", args, { encoding: "utf8" }),
    probe: probePort,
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
    throw new Fail(`不認得的指令：${cmd ?? "（沒有）"}\n${USAGE}`);
  } catch (e) {
    d.err(e instanceof Fail ? e.message : `錯誤：${e.message}`);
    return 1;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  process.exitCode = await main(process.argv.slice(2));
}
