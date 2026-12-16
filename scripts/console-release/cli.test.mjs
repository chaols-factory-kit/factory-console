import { afterEach, describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { main } from "./cli.mjs";

const dirs = [];
function tmp() {
  const d = mkdtempSync(join(tmpdir(), "cli-"));
  dirs.push(d);
  return realpathSync(d);
}
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true });
});

// 假的發行檔：dist/server/main.js 一個檔
function fakeRelease(version, { tamper = false, corrupt = false } = {}) {
  const d = tmp();
  const src = join(d, "src");
  mkdirSync(join(src, "dist", "server"), { recursive: true });
  writeFileSync(join(src, "dist", "server", "main.js"), "console.log(1)");
  writeFileSync(join(src, "release.json"), JSON.stringify({ version, repo: "c/console", node: null }) + "\n");
  const name = `factory-console-${version}.tgz`;
  const archive = join(d, name);
  if (corrupt) writeFileSync(archive, "不是 tar");
  else execFileSync("tar", ["-czf", archive, "-C", src, "."]);
  const hash = createHash("sha256").update(readFileSync(archive)).digest("hex");
  writeFileSync(`${archive}.sha256`, `${tamper ? "0".repeat(64) : hash}  ${name}\n`);
  return { archive, name };
}

// 假 gh：release download 把準備好的檔案複製到 --dir
function fakeGh(rel, calls) {
  return (args) => {
    calls.push(args);
    if (args[0] === "release" && args[1] === "download") {
      const dir = args[args.indexOf("--dir") + 1];
      mkdirSync(dir, { recursive: true });
      copyFileSync(rel.archive, join(dir, rel.name));
      copyFileSync(`${rel.archive}.sha256`, join(dir, `${rel.name}.sha256`));
    }
    return "";
  };
}

function setup({ user = "alice-zq91", tamper = false, version = "1.0.0" } = {}) {
  const home = join(tmp(), "homes", user);
  mkdirSync(home, { recursive: true });
  const factory = join(tmp(), "orca");
  mkdirSync(join(factory, ".factory"), { recursive: true });
  writeFileSync(join(factory, ".factory", "manifest.json"), JSON.stringify({ name: "f" }, null, 2) + "\n");
  const calls = [];
  const sysCalls = [];
  const out = [];
  const errs = [];
  const healthCalls = { n: 0, ok: true };
  const deps = {
    health: async () => {
      healthCalls.n++;
      if (!healthCalls.ok) throw new Error("down");
      return "ok";
    },
    sleep: async () => {},
    gh: fakeGh(fakeRelease(version, { tamper }), calls),
    systemctl: (args) => {
      sysCalls.push(args);
      return "";
    },
    probe: async () => true,
    env: {},
    home,
    nodePath: join(home, ".nvm", "bin", "node"),
    tmpDir: tmp(),
    repoFromOrigin: () => "o/r",
    log: (s) => out.push(s),
    err: (s) => errs.push(s),
  };
  const base = join(home, ".local", "share");
  return { deps, home, factory, calls, sysCalls, out, errs, base, user, version, healthCalls };
}

function installArgs(s, extra = []) {
  return ["install", "--factory", s.factory, "--version", s.version, "--from", "c/console", ...extra];
}
function files(dir) {
  if (!existsSync(dir)) return [];
  return readdirSync(dir, { recursive: true }).map(String);
}

describe("install", () => {
  it("成功：埠 4880/4881、config、服務檔、manifest、輸出網址與啟用指令", async () => {
    const s = setup();
    const code = await main(installArgs(s), s.deps);
    expect(code).toBe(0);
    const root = join(s.base, readdirSync(s.base)[0]);
    const cfg = JSON.parse(readFileSync(join(root, "console.config.json"), "utf8"));
    expect(cfg).toEqual({ local_path: s.factory, repo: "o/r", port: 4880, annotate_port: 4881 });
    expect(existsSync(join(root, "releases", "1.0.0", "dist", "server", "main.js"))).toBe(true);
    expect(existsSync(join(root, "current", "dist", "server", "main.js"))).toBe(true);
    const unitDir = join(s.home, ".config", "systemd", "user");
    const [unitFile] = readdirSync(unitDir);
    expect(unitFile).toMatch(/^factory-console-orca-[0-9a-f]{6}\.service$/);
    expect(s.sysCalls).toEqual([["--user", "daemon-reload"]]);
    expect(JSON.parse(readFileSync(join(s.factory, ".factory", "manifest.json"), "utf8")).console.version).toBe("1.0.0");
    const text = s.out.join("\n");
    expect(text).toContain("http://127.0.0.1:4880");
    expect(text).toContain("4881");
    expect(text).toContain(`systemctl --user enable --now ${unitFile}`);
  });

  it("不自己啟用服務", async () => {
    const s = setup();
    await main(installArgs(s), s.deps);
    expect(s.sysCalls.flat().join(" ")).not.toMatch(/enable|start|restart/);
  });

  it("本地路徑 local_path 不含 releases", async () => {
    const s = setup();
    await main(installArgs(s), s.deps);
    const root = join(s.base, readdirSync(s.base)[0]);
    expect(JSON.parse(readFileSync(join(root, "console.config.json"), "utf8")).local_path).not.toContain("releases");
  });

  it("雜湊對不上：沒有 releases/<版本>、沒有服務檔、沒有 config", async () => {
    const s = setup({ tamper: true });
    const code = await main(installArgs(s), s.deps);
    expect(code).not.toBe(0);
    expect(s.errs.join("\n")).toMatch(/verify|雜湊/);
    const all = [...files(s.base), ...files(join(s.home, ".config"))];
    expect(all.some((f) => f.includes("releases"))).toBe(false);
    expect(all.some((f) => f.endsWith(".service"))).toBe(false);
    expect(all.some((f) => f.endsWith("console.config.json"))).toBe(false);
    expect(readFileSync(join(s.factory, ".factory", "manifest.json"), "utf8")).not.toContain("console");
    expect(s.sysCalls).toEqual([]);
  });

  it("第二次 install：config 內容與修改時間不變，並說明用 update", async () => {
    const s = setup();
    await main(installArgs(s), s.deps);
    const root = join(s.base, readdirSync(s.base)[0]);
    const cfgPath = join(root, "console.config.json");
    const old = new Date("2020-01-01T00:00:00Z");
    utimesSync(cfgPath, old, old);
    const before = readFileSync(cfgPath, "utf8");
    s.out.length = 0;
    s.sysCalls.length = 0;
    s.calls.length = 0;
    const code = await main(installArgs(s), s.deps);
    expect(code).not.toBe(0);
    expect(readFileSync(cfgPath, "utf8")).toBe(before);
    expect(statSync(cfgPath).mtimeMs).toBe(old.getTime());
    expect([...s.out, ...s.errs].join("\n")).toContain("update");
    expect(s.calls).toEqual([]);
    expect(s.sysCalls).toEqual([]);
  });

  it("兩個不同的家目錄與使用者名稱：輸出不含任何一方的字串", async () => {
    const a = setup({ user: "alice-zq91" });
    const b = setup({ user: "bob-xk27" });
    await main(installArgs(a), a.deps);
    await main(installArgs(b), b.deps);
    for (const s of [a, b]) {
      const root = join(s.base, readdirSync(s.base)[0]);
      const cfg = readFileSync(join(root, "console.config.json"), "utf8");
      const unitDir = join(s.home, ".config", "systemd", "user");
      const unit = readFileSync(join(unitDir, readdirSync(unitDir)[0]), "utf8");
      for (const t of [cfg, unit]) {
        for (const who of [a, b]) {
          expect(t).not.toContain(who.user);
          expect(t).not.toContain(who.home);
        }
      }
      expect(unit).not.toMatch(/^User=/m);
    }
  });

  it("指定的埠撞了別份設定：在寫任何檔之前失敗", async () => {
    const s = setup();
    mkdirSync(join(s.base, "factory-console-other-111111"), { recursive: true });
    writeFileSync(
      join(s.base, "factory-console-other-111111", "console.config.json"),
      JSON.stringify({ port: 5000, annotate_port: 5001 }),
    );
    const code = await main(installArgs(s, ["--port", "5000", "--annotate-port", "5100"]), s.deps);
    expect(code).not.toBe(0);
    expect(s.calls).toEqual([]);
    expect(readdirSync(s.base)).toEqual(["factory-console-other-111111"]);
    expect(existsSync(join(s.home, ".config"))).toBe(false);
  });

  it("沒給 --repo 且推不出來：失敗，什麼都不寫", async () => {
    const s = setup();
    s.deps.repoFromOrigin = () => undefined;
    const code = await main(installArgs(s), s.deps);
    expect(code).not.toBe(0);
    expect(s.errs.join("\n")).toContain("--repo");
    expect(existsSync(s.base)).toBe(false);
  });

  it("下載從 --from，設定檔的 repo 是工廠的 repo，兩者分開", async () => {
    const s = setup();
    await main(installArgs(s), s.deps);
    const download = s.calls.find((c) => c[0] === "release" && c[1] === "download");
    expect(download[download.indexOf("--repo") + 1]).toBe("c/console");
    const root = join(s.base, readdirSync(s.base)[0]);
    expect(JSON.parse(readFileSync(join(root, "console.config.json"), "utf8")).repo).toBe("o/r");
  });

  it("--repo 照舊只管設定檔，不影響下載來源", async () => {
    const s = setup();
    await main(installArgs(s, ["--repo", "x/factory"]), s.deps);
    const download = s.calls.find((c) => c[0] === "release" && c[1] === "download");
    expect(download[download.indexOf("--repo") + 1]).toBe("c/console");
    const root = join(s.base, readdirSync(s.base)[0]);
    expect(JSON.parse(readFileSync(join(root, "console.config.json"), "utf8")).repo).toBe("x/factory");
  });

  it("沒給 --from：失敗，什麼都不做", async () => {
    const s = setup();
    const code = await main(["install", "--factory", s.factory, "--version", s.version], s.deps);
    expect(code).not.toBe(0);
    expect(s.errs.join("\n")).toContain("--from");
    expect(s.calls).toEqual([]);
    expect(existsSync(s.base)).toBe(false);
  });

  it("--from 格式不對：失敗，什麼都不做", async () => {
    const s = setup();
    const code = await main(installArgs(s, ["--from", "不是repo"]), s.deps);
    expect(code).not.toBe(0);
    expect(s.calls).toEqual([]);
  });

  it("版本格式不對：失敗，什麼都不做", async () => {
    const s = setup();
    const code = await main(["install", "--factory", s.factory, "--version", "../x"], s.deps);
    expect(code).not.toBe(0);
    expect(s.calls).toEqual([]);
  });

  it("沒有 manifest.json 的工廠：失敗，服務與 config 不留下", async () => {
    const s = setup();
    rmSync(join(s.factory, ".factory", "manifest.json"));
    const code = await main(installArgs(s), s.deps);
    expect(code).not.toBe(0);
    expect(s.calls).toEqual([]);
    expect(existsSync(s.base)).toBe(false);
  });

  it("不認得的子指令：說明用法", async () => {
    const s = setup();
    expect(await main(["幹嘛"], s.deps)).not.toBe(0);
  });

  it("install 不打 health", async () => {
    const s = setup();
    await main(installArgs(s), s.deps);
    expect(s.healthCalls.n).toBe(0);
  });
});

// 已裝好 1.0.0 的狀態。之後的 gh 換成給定的新版本。
async function installed(opts = {}) {
  const s = setup();
  await main(installArgs(s), s.deps);
  const root = join(s.base, readdirSync(s.base)[0]);
  const cfgPath = join(root, "console.config.json");
  const sha = () => createHash("sha256").update(readFileSync(cfgPath)).digest("hex");
  s.calls.length = 0;
  s.sysCalls.length = 0;
  s.out.length = 0;
  s.healthCalls.n = 0;
  const rel = fakeRelease("1.1.0", opts);
  s.deps.gh = fakeGh(rel, s.calls);
  const manifest = () => JSON.parse(readFileSync(join(s.factory, ".factory", "manifest.json"), "utf8")).console.version;
  return { ...s, root, cfgPath, sha, manifest };
}
const updateArgs = (s, extra = []) => ["update", "--factory", s.factory, ...extra];
const rollbackArgs = (s) => ["rollback", "--factory", s.factory];
const link = (root, n) => readlinkSync(join(root, n));

describe("update", () => {
  it("沒給版本：只列版本，沒有任何寫入", async () => {
    const s = await installed();
    const before = files(s.base).sort();
    const code = await main(updateArgs(s), s.deps);
    expect(code).toBe(0);
    expect(s.calls).toEqual([["release", "list", "--repo", "c/console"]]);
    expect(s.sysCalls).toEqual([]);
    expect(files(s.base).sort()).toEqual(before);
    expect(s.manifest()).toBe("1.0.0");
  });

  it("下載來源是裝好那一版 release.json 的 repo，不是 config.repo", async () => {
    const s = await installed();
    await main(updateArgs(s, ["--version", "1.1.0"]), s.deps);
    const download = s.calls.find((c) => c[0] === "release" && c[1] === "download");
    expect(download[download.indexOf("--repo") + 1]).toBe("c/console");
  });

  it("裝好的那一版沒有 release.json：失敗，原版本不動", async () => {
    const s = await installed();
    rmSync(join(s.root, "current", "release.json"));
    const code = await main(updateArgs(s, ["--version", "1.1.0"]), s.deps);
    expect(code).not.toBe(0);
    expect(s.errs.join("\n")).toContain("release.json");
    expect(s.calls).toEqual([]);
    expect(s.manifest()).toBe("1.0.0");
  });

  it("成功：current/previous、console.version、config 位元組不變、health 至多 30 次", async () => {
    const s = await installed();
    const before = s.sha();
    const code = await main(updateArgs(s, ["--version", "1.1.0"]), s.deps);
    expect(code).toBe(0);
    expect(link(s.root, "current")).toBe(join("releases", "1.1.0"));
    expect(link(s.root, "previous")).toBe(join("releases", "1.0.0"));
    expect(s.manifest()).toBe("1.1.0");
    expect(s.sha()).toBe(before);
    expect(s.healthCalls.n).toBeGreaterThan(0);
    expect(s.healthCalls.n).toBeLessThanOrEqual(30);
    expect(s.sysCalls).toEqual([["--user", "restart", expect.stringMatching(/^factory-console-orca-[0-9a-f]{6}\.service$/)]]);
  });

  it("health 一直失敗：切回舊版、console.version 不變、新目錄不留、health ≤ 30", async () => {
    const s = await installed();
    s.healthCalls.ok = false;
    const code = await main(updateArgs(s, ["--version", "1.1.0"]), s.deps);
    expect(code).not.toBe(0);
    expect(s.errs.join("\n")).toContain("health");
    expect(link(s.root, "current")).toBe(join("releases", "1.0.0"));
    expect(existsSync(join(s.root, "previous"))).toBe(false);
    expect(existsSync(join(s.root, "releases", "1.1.0"))).toBe(false);
    expect(s.manifest()).toBe("1.0.0");
    expect(s.healthCalls.n).toBeLessThanOrEqual(30);
  });

  it("下載失敗：說明 download，current 不變，不留新目錄", async () => {
    const s = await installed();
    s.deps.gh = () => {
      throw new Error("no network");
    };
    const code = await main(updateArgs(s, ["--version", "1.1.0"]), s.deps);
    expect(code).not.toBe(0);
    expect(s.errs.join("\n")).toContain("download");
    expect(link(s.root, "current")).toBe(join("releases", "1.0.0"));
    expect(readdirSync(join(s.root, "releases"))).toEqual(["1.0.0"]);
    expect(s.sysCalls).toEqual([]);
  });

  it("核對失敗：說明 verify，current 不變，不留新目錄", async () => {
    const s = await installed({ tamper: true });
    const code = await main(updateArgs(s, ["--version", "1.1.0"]), s.deps);
    expect(code).not.toBe(0);
    expect(s.errs.join("\n")).toContain("verify");
    expect(link(s.root, "current")).toBe(join("releases", "1.0.0"));
    expect(readdirSync(join(s.root, "releases"))).toEqual(["1.0.0"]);
    expect(s.sysCalls).toEqual([]);
  });

  it("解開失敗：說明 extract，current 不變，不留新目錄", async () => {
    const s = await installed({ corrupt: true });
    const code = await main(updateArgs(s, ["--version", "1.1.0"]), s.deps);
    expect(code).not.toBe(0);
    expect(s.errs.join("\n")).toContain("extract");
    expect(link(s.root, "current")).toBe(join("releases", "1.0.0"));
    expect(readdirSync(join(s.root, "releases"))).toEqual(["1.0.0"]);
    expect(s.sysCalls).toEqual([]);
  });

  it("沒裝過：失敗，什麼都不寫", async () => {
    const s = setup();
    const code = await main(updateArgs(s, ["--version", "1.1.0"]), s.deps);
    expect(code).not.toBe(0);
    expect(s.errs.join("\n")).toContain("install");
    expect(s.calls).toEqual([]);
    expect(existsSync(s.base)).toBe(false);
  });

  it("版本跟現在一樣：失敗，不下載", async () => {
    const s = await installed();
    const code = await main(updateArgs(s, ["--version", "1.0.0"]), s.deps);
    expect(code).not.toBe(0);
    expect(s.calls).toEqual([]);
  });
});

describe("rollback", () => {
  it("沒有 previous：說明並結束，沒有任何寫入、不重起", async () => {
    const s = await installed();
    const before = files(s.base).sort();
    const code = await main(rollbackArgs(s), s.deps);
    expect(code).not.toBe(0);
    expect(s.errs.join("\n")).toContain("previous");
    expect(files(s.base).sort()).toEqual(before);
    expect(s.sysCalls).toEqual([]);
    expect(s.manifest()).toBe("1.0.0");
  });

  it("有 previous：互換、重起、console.version 回舊版、gh 0 次、health 0 次", async () => {
    const s = await installed();
    await main(updateArgs(s, ["--version", "1.1.0"]), s.deps);
    s.calls.length = 0;
    s.sysCalls.length = 0;
    s.healthCalls.n = 0;
    const before = s.sha();
    const code = await main(rollbackArgs(s), s.deps);
    expect(code).toBe(0);
    expect(s.calls).toEqual([]);
    expect(s.healthCalls.n).toBe(0);
    expect(s.sysCalls.length).toBe(1);
    expect(link(s.root, "current")).toBe(join("releases", "1.0.0"));
    expect(link(s.root, "previous")).toBe(join("releases", "1.1.0"));
    expect(s.manifest()).toBe("1.0.0");
    expect(s.sha()).toBe(before);
    // 連續退回兩次回到原版本
    await main(rollbackArgs(s), s.deps);
    expect(s.manifest()).toBe("1.1.0");
  });
});
