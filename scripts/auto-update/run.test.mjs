import { describe, expect, it } from "vitest";
import fsp from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { loadConfig, realDeps, runOnce } from "./run.mjs";

const ROOT = "/r";
const config = {
  root: ROOT,
  repo: `${ROOT}/repo`,
  service: "factory-console",
  healthUrl: "http://127.0.0.1:4870/api/health",
  healthTries: 30,
};
const LEAK = "LEAK-9f3a/secret/path";
const T0 = "2026-12-09T01:02:03.000Z";
const MIN = 60 * 1000;
const iso = (offsetMs) => new Date(Date.parse(T0) + offsetMs).toISOString();
const LAST_SWAPPED = `${ROOT}/state/last-swapped`;
const QUEUED = `${ROOT}/state/queued`;

// 記憶體裡的假世界：檔案、目錄、符號連結。
function makeWorld({ current = "aaa", main = "bbb", changed = ["src/app.ts"], files = {}, dirs = [] } = {}) {
  const w = {
    files: new Map(Object.entries(files)),
    dirs: new Set([ROOT, `${ROOT}/releases`, `${ROOT}/state`, ...dirs]),
    links: new Map(),
    calls: [],
    logs: [],
    fail: {},
    health: () => true,
    main,
    changed,
    ops: 0,
    throwAt: -1,
  };
  if (current) {
    w.dirs.add(`${ROOT}/releases/${current}`);
    w.dirs.add(`${ROOT}/releases/${current}/node_modules`);
    w.links.set(`${ROOT}/current`, `${ROOT}/releases/${current}`);
  }
  return w;
}

function descendants(w, p) {
  return [...w.dirs].filter((d) => d === p || d.startsWith(`${p}/`));
}

function makeDeps(w) {
  // 每一次依賴呼叫算一次操作；throwAt 指到的那一次丟例外。
  const op = (name, fn) => async (...args) => {
    w.ops += 1;
    w.calls.push(name);
    if (w.ops === w.throwAt) throw new Error(`boom ${LEAK}`);
    if (w.fail[name]) throw new Error(`${name} failed: ${LEAK}`);
    return fn(...args);
  };
  return {
    fs: {
      read: op("fs.read", (p) => w.files.get(p) ?? null),
      write: op("fs.write", (p, s) => void w.files.set(p, s)),
      readlink: op("fs.readlink", (p) => w.links.get(p) ?? null),
      list: op("fs.list", (p) =>
        [...w.dirs].filter((d) => d.startsWith(`${p}/`) && !d.slice(p.length + 1).includes("/")).map((d) => d.slice(p.length + 1)),
      ),
      remove: op("fs.remove", (p) => {
        for (const d of descendants(w, p)) w.dirs.delete(d);
        w.files.delete(p);
        w.links.delete(p);
      }),
      rename: op("fs.rename", (a, b) => {
        if (w.links.has(a)) {
          w.links.set(b, w.links.get(a));
          w.links.delete(a);
          return;
        }
        for (const d of descendants(w, a)) {
          w.dirs.delete(d);
          w.dirs.add(b + d.slice(a.length));
        }
      }),
      symlink: op("fs.symlink", (target, p) => void w.links.set(p, target)),
      copyDir: op("fs.copyDir", (a, b) => void w.dirs.add(b)),
    },
    git: {
      fetch: op("git.fetch", () => {}),
      revParse: op("git.revParse", () => w.main),
      diffNames: op("git.diffNames", () => w.changed),
      worktreeAdd: op("git.worktreeAdd", (dir) => void w.dirs.add(dir)),
      worktreeRemove: op("git.worktreeRemove", (dir) => {
        for (const d of descendants(w, dir)) w.dirs.delete(d);
      }),
      worktreePrune: op("git.worktreePrune", () => {}),
    },
    npm: {
      ci: op("npm.ci", (dir) => void w.dirs.add(`${dir}/node_modules`)),
      build: op("npm.build", (dir) => void w.dirs.add(`${dir}/dist`)),
      buildShowcase: op("npm.buildShowcase", (dir) => void w.dirs.add(`${dir}/dist/showcase`)),
    },
    showcase: { scan: op("showcase.scan", () => w.scanClean !== false) },
    systemctl: { restart: op("systemctl.restart", () => {}) },
    health: op("health", () => w.health()),
    sleep: async () => {
      w.calls.push("sleep");
    },
    now: () => new Date(w.nowMs ?? Date.parse(T0)),
    log: (line) => void w.logs.push(line),
  };
}

async function run(w) {
  return runOnce({ config, deps: makeDeps(w) });
}

const currentDir = (w) => w.links.get(`${ROOT}/current`);
const releases = (w) =>
  [...w.dirs].filter((d) => d.startsWith(`${ROOT}/releases/`) && !d.slice(`${ROOT}/releases/`.length).includes("/"));
const parse = (line) => {
  const [at, step, kind, ...rest] = line.split(" ");
  return { at, step, kind, rest };
};

describe("成功的一輪", () => {
  it("current 指向新目錄、last-seen 是 main、只留 current 與 previous", async () => {
    const w = makeWorld({ dirs: [`${ROOT}/releases/old1`, `${ROOT}/releases/old2`] });
    await run(w);
    expect(currentDir(w)).toBe(`${ROOT}/releases/bbb`);
    expect(w.files.get(`${ROOT}/state/last-seen`)).toBe("bbb");
    expect(w.files.get(`${ROOT}/state/previous`)).toBe(`${ROOT}/releases/aaa`);
    expect(releases(w).sort()).toEqual([`${ROOT}/releases/aaa`, `${ROOT}/releases/bbb`]);
    expect(w.calls.filter((c) => c === "systemctl.restart")).toHaveLength(1);
    expect(w.logs).toEqual([]);
  });

  it("lockfile 沒變：複製 node_modules，不跑 npm ci", async () => {
    const w = makeWorld();
    await run(w);
    expect(w.calls).toContain("fs.copyDir");
    expect(w.calls).not.toContain("npm.ci");
    expect(w.calls).toContain("npm.build");
  });

  it("lockfile 有變：在 build 之前跑 npm ci", async () => {
    const w = makeWorld({ changed: ["package-lock.json", "src/a.ts"] });
    await run(w);
    expect(w.calls).not.toContain("fs.copyDir");
    expect(w.calls.indexOf("npm.ci")).toBeLessThan(w.calls.indexOf("npm.build"));
  });
});

describe("展示版建置與掃描", () => {
  const showcaseDir = `${ROOT}/releases/bbb/dist/showcase`;
  const assertSwapped = (w) => {
    expect(currentDir(w)).toBe(`${ROOT}/releases/bbb`);
    expect(w.files.has(`${ROOT}/state/last-failed`)).toBe(false);
    expect(w.dirs.has(showcaseDir)).toBe(false);
    expect(w.calls).toContain("systemctl.restart");
    expect(w.calls).not.toContain("git.worktreeRemove");
  };

  it("順序：build → buildShowcase → scan → rename；乾淨就留著，沒有紀錄行", async () => {
    const w = makeWorld();
    await run(w);
    const i = (name) => w.calls.indexOf(name);
    expect(i("npm.build")).toBeLessThan(i("npm.buildShowcase"));
    expect(i("npm.buildShowcase")).toBeLessThan(i("showcase.scan"));
    expect(i("showcase.scan")).toBeLessThan(i("fs.rename"));
    expect(w.calls.filter((c) => c === "showcase.scan")).toHaveLength(1);
    expect(w.dirs.has(showcaseDir)).toBe(true);
    expect(w.logs).toEqual([]);
  });

  it("展示版建置失敗：多一行三欄紀錄，移除 dist/showcase，照樣換上去", async () => {
    const w = makeWorld();
    w.fail["npm.buildShowcase"] = true;
    w.dirs.add(`${ROOT}/releases/bbb.tmp/dist/showcase`);
    await run(w);
    expect(w.logs).toHaveLength(1);
    const { step, kind, rest } = parse(w.logs[0]);
    expect([step, kind, rest]).toEqual(["showcase", "showcase-build-failed", []]);
    expect(w.calls).not.toContain("showcase.scan");
    assertSwapped(w);
    expect(w.logs[0]).not.toContain(LEAK);
  });

  for (const [name, setup] of [
    ["掃描命中", (w) => void (w.scanClean = false)],
    ["掃描丟例外", (w) => void (w.fail["showcase.scan"] = true)],
  ]) {
    it(`${name}：多一行三欄紀錄，移除 dist/showcase，照樣換上去`, async () => {
      const w = makeWorld();
      setup(w);
      await run(w);
      expect(w.logs).toHaveLength(1);
      const { step, kind, rest } = parse(w.logs[0]);
      expect([step, kind, rest]).toEqual(["showcase", "showcase-scan-failed", []]);
      assertSwapped(w);
      expect(w.logs[0]).not.toContain(LEAK);
    });
  }

  it("展示版建置失敗：狀態檔結局仍是 ok", async () => {
    const w = makeWorld();
    w.fail["npm.buildShowcase"] = true;
    expect(status(await runS(w)).result).toBe("ok");
  });

  it("控制台 build 失敗：不叫 buildShowcase", async () => {
    const w = makeWorld();
    w.fail["npm.build"] = true;
    await run(w);
    expect(w.calls).not.toContain("npm.buildShowcase");
    expect(w.calls).not.toContain("showcase.scan");
  });
});

describe("showcase.scan 真實作", () => {
  const scanOf = async (files) => {
    const dir = await fsp.mkdtemp(path.join(os.tmpdir(), "showcase-scan-"));
    for (const [name, text] of Object.entries(files)) await fsp.writeFile(path.join(dir, name), text);
    try {
      return await realDeps(config).showcase.scan(dir);
    } finally {
      await fsp.rm(dir, { recursive: true, force: true });
    }
  };
  it("含 127.0.0.1 回 false", async () => {
    expect(await scanOf({ "index.html": "<a href='http://127.0.0.1:4870'>x</a>" })).toBe(false);
  });
  it("乾淨目錄回 true", async () => {
    expect(await scanOf({ "index.html": "<p>hello</p>" })).toBe(true);
  });
});

describe("不更新", () => {
  it("main 等於 running：不建置不重啟", async () => {
    const w = makeWorld({ main: "aaa" });
    await run(w);
    expect(w.calls).not.toContain("git.worktreeAdd");
    expect(w.calls).not.toContain("systemctl.restart");
  });

  it("last-failed 等於 main：不建置", async () => {
    const w = makeWorld({ files: { [`${ROOT}/state/last-failed`]: "bbb" } });
    await run(w);
    expect(w.calls).not.toContain("git.worktreeAdd");
    expect(w.calls).not.toContain("npm.build");
    expect(currentDir(w)).toBe(`${ROOT}/releases/aaa`);
  });

  it("只動 specs／docs：只記下 last-seen，不建置不重啟", async () => {
    const w = makeWorld({ changed: ["specs/x/design.md", "docs/a.md"] });
    await run(w);
    expect(w.files.get(`${ROOT}/state/last-seen`)).toBe("bbb");
    expect(w.calls).not.toContain("git.worktreeAdd");
    expect(w.calls).not.toContain("systemctl.restart");
  });

  it("current 不存在：不更新，紀錄 swap-failed", async () => {
    const w = makeWorld({ current: null });
    await run(w);
    expect(w.calls).not.toContain("git.worktreeAdd");
    expect(w.calls).not.toContain("systemctl.restart");
    expect(w.logs.map((l) => parse(l).kind)).toEqual(["swap-failed"]);
    expect(w.logs.map((l) => parse(l).step)).toEqual(["swap"]);
  });
});

describe("建置前失敗：current 不動、不重啟", () => {
  const cases = [
    { name: "fetch", fail: "git.fetch", step: "fetch", kind: "fetch-failed", writesFailed: false },
    { name: "checkout", fail: "git.worktreeAdd", step: "checkout", kind: "checkout-failed", writesFailed: true },
    { name: "install", fail: "fs.copyDir", step: "install", kind: "install-failed", writesFailed: true },
    { name: "install（npm ci）", fail: "npm.ci", step: "install", kind: "install-failed", writesFailed: true, changed: ["package-lock.json"] },
    { name: "build", fail: "npm.build", step: "build", kind: "build-failed", writesFailed: true },
  ];
  for (const c of cases) {
    it(c.name, async () => {
      const w = makeWorld(c.changed ? { changed: c.changed } : {});
      w.fail[c.fail] = true;
      await run(w);
      expect(currentDir(w)).toBe(`${ROOT}/releases/aaa`);
      expect(w.calls).not.toContain("systemctl.restart");
      expect(w.files.get(`${ROOT}/state/last-failed`)).toBe(c.writesFailed ? "bbb" : undefined);
      expect(w.logs.map((l) => [parse(l).step, parse(l).kind])).toEqual([[c.step, c.kind]]);
      expect(releases(w)).toEqual([`${ROOT}/releases/aaa`]);
    });
  }
});

describe("換上去之後沒起來", () => {
  it("健康檢查逾時：current 指回舊目錄，紀錄 rolled-back", async () => {
    const w = makeWorld();
    w.health = () => false;
    await run(w);
    expect(currentDir(w)).toBe(`${ROOT}/releases/aaa`);
    expect(w.files.get(`${ROOT}/state/last-failed`)).toBe("bbb");
    expect(w.calls.filter((c) => c === "systemctl.restart")).toHaveLength(2);
    expect(w.calls.filter((c) => c === "health")).toHaveLength(config.healthTries);
    expect(w.logs.map((l) => parse(l).kind)).toEqual(["health-failed", "rolled-back"]);
    expect(w.logs.map((l) => parse(l).step)).toEqual(["health", "rollback"]);
  });

  it("第一次重啟失敗：換回舊版並紀錄", async () => {
    const w = makeWorld();
    let n = 0;
    const deps = makeDeps(w);
    const restart = deps.systemctl.restart;
    deps.systemctl.restart = async () => {
      n += 1;
      if (n === 1) throw new Error(LEAK);
      return restart();
    };
    await runOnce({ config, deps });
    expect(currentDir(w)).toBe(`${ROOT}/releases/aaa`);
    expect(w.logs.map((l) => parse(l).kind)).toEqual(["restart-failed", "rolled-back"]);
  });

  it("換回也失敗：紀錄 rollback-failed 並停下來，不再試", async () => {
    const w = makeWorld();
    w.health = () => false;
    const deps = makeDeps(w);
    const restart = deps.systemctl.restart;
    let n = 0;
    deps.systemctl.restart = async () => {
      n += 1;
      if (n === 2) throw new Error(LEAK);
      return restart();
    };
    await runOnce({ config, deps });
    expect(n).toBe(2);
    expect(w.logs.map((l) => parse(l).kind)).toEqual(["health-failed", "rollback-failed"]);
    expect(w.logs.map((l) => parse(l).kind)).not.toContain("rolled-back");
  });
});

describe("打斷", () => {
  it("每一步之間丟例外，current 永遠指向存在的目錄", async () => {
    const total = (() => {
      const w = makeWorld();
      return run(w).then(() => w.ops);
    })();
    const n = await total;
    expect(n).toBeGreaterThan(10);
    for (let i = 1; i <= n; i += 1) {
      const w = makeWorld();
      w.throwAt = i;
      try {
        await run(w);
      } catch {
        // 被打斷，允許丟出來
      }
      const target = currentDir(w);
      expect(target, `第 ${i} 次操作丟例外`).toBeDefined();
      expect(w.dirs.has(target), `第 ${i} 次操作丟例外，${target} 不存在`).toBe(true);
    }
  });

  it("殘留的 .tmp 下一輪第 0 步清掉", async () => {
    const w = makeWorld({ main: "aaa", dirs: [`${ROOT}/releases/zzz.tmp`, `${ROOT}/releases/yyy.tmp/node_modules`] });
    await run(w);
    expect(releases(w).filter((d) => d.endsWith(".tmp"))).toEqual([]);
    expect(currentDir(w)).toBe(`${ROOT}/releases/aaa`);
  });
});

describe("紀錄格式", () => {
  it("每一行恰好三個欄位 at、step、kind，且 at 是 ISO 時間", async () => {
    const w = makeWorld();
    w.fail["npm.build"] = true;
    await run(w);
    expect(w.logs).toHaveLength(1);
    const line = w.logs[0];
    expect(line.split(" ")).toHaveLength(3);
    expect(parse(line).at).toBe("2026-12-09T01:02:03.000Z");
  });

  it("子程序輸出與例外訊息不進紀錄", async () => {
    for (const fail of ["git.fetch", "git.worktreeAdd", "fs.copyDir", "npm.build", "systemctl.restart"]) {
      const w = makeWorld();
      w.fail[fail] = true;
      await run(w);
      expect(w.logs.length).toBeGreaterThan(0);
      expect(w.logs.join("\n")).not.toContain("LEAK");
      expect(w.logs.join("\n")).not.toContain("secret");
      for (const l of w.logs) expect(l.split(" ")).toHaveLength(3);
    }
  });
});

const BUILD_CALLS = ["npm.ci", "npm.build", "git.worktreeAdd", "systemctl.restart"];

describe("換版間隔：last-swapped", () => {
  it("成功換版後寫 last-swapped（ISO 時間）", async () => {
    const w = makeWorld();
    await run(w);
    expect(w.files.get(LAST_SWAPPED)).toBe(T0);
  });

  it("建置失敗：last-swapped 內容不變", async () => {
    const w = makeWorld({ files: { [LAST_SWAPPED]: iso(-10 * MIN) } });
    w.fail["npm.build"] = true;
    await run(w);
    expect(w.files.get(LAST_SWAPPED)).toBe(iso(-10 * MIN));
  });

  it("換回：last-swapped 內容不變", async () => {
    const w = makeWorld({ files: { [LAST_SWAPPED]: iso(-10 * MIN) } });
    w.health = () => false;
    await run(w);
    expect(currentDir(w)).toBe(`${ROOT}/releases/aaa`);
    expect(w.files.get(LAST_SWAPPED)).toBe(iso(-10 * MIN));
  });

  it("失敗而且原本沒有 last-swapped：不會憑空出現", async () => {
    const w = makeWorld();
    w.health = () => false;
    await run(w);
    expect(w.files.has(LAST_SWAPPED)).toBe(false);
  });

  it("間隔內：不建置、不重啟", async () => {
    const w = makeWorld({ files: { [LAST_SWAPPED]: iso(-4 * MIN) } });
    await run(w);
    for (const c of BUILD_CALLS) expect(w.calls).not.toContain(c);
    expect(currentDir(w)).toBe(`${ROOT}/releases/aaa`);
    expect(w.logs).toEqual([]);
  });

  it("剛好 5 分鐘：更新", async () => {
    const w = makeWorld({ files: { [LAST_SWAPPED]: iso(-5 * MIN) } });
    await run(w);
    expect(currentDir(w)).toBe(`${ROOT}/releases/bbb`);
  });

  for (const [name, content] of [
    ["不存在", undefined],
    ["內容壞掉", "not a time"],
    ["空的", ""],
    ["時鐘倒退（未來的時間）", iso(10 * MIN)],
  ]) {
    it(`last-swapped ${name}：照常更新`, async () => {
      const w = makeWorld({ files: content === undefined ? {} : { [LAST_SWAPPED]: content } });
      await run(w);
      expect(currentDir(w)).toBe(`${ROOT}/releases/bbb`);
    });
  }
});

describe("換版間隔：queued", () => {
  it("wait：寫 queued，內容只有時間與 commit，不寫紀錄行", async () => {
    const w = makeWorld({ files: { [LAST_SWAPPED]: iso(-1 * MIN) } });
    await run(w);
    expect(w.files.get(QUEUED)).toBe(`${T0} bbb`);
    expect(w.files.get(QUEUED).split(" ")).toHaveLength(2);
    expect(w.logs).toEqual([]);
    expect(w.files.has(`${ROOT}/state/last-seen`)).toBe(false);
  });

  it("wait：同一個 commit 已有記號就不動", async () => {
    const early = iso(-2 * MIN);
    const w = makeWorld({ files: { [LAST_SWAPPED]: iso(-1 * MIN), [QUEUED]: `${early} bbb` } });
    await run(w);
    expect(w.files.get(QUEUED)).toBe(`${early} bbb`);
    expect(w.calls).not.toContain("fs.write");
  });

  it("wait：記號的 commit 不同就換成這一個", async () => {
    const w = makeWorld({ files: { [LAST_SWAPPED]: iso(-1 * MIN), [QUEUED]: `${iso(-2 * MIN)} zzz` } });
    await run(w);
    expect(w.files.get(QUEUED)).toBe(`${T0} bbb`);
  });

  it("update：記號被清掉", async () => {
    const w = makeWorld({ files: { [QUEUED]: `${iso(-9 * MIN)} bbb` } });
    await run(w);
    expect(w.files.has(QUEUED)).toBe(false);
    expect(currentDir(w)).toBe(`${ROOT}/releases/bbb`);
  });

  it("update 但建置失敗：記號仍已被清掉", async () => {
    const w = makeWorld({ files: { [QUEUED]: `${iso(-9 * MIN)} bbb` } });
    w.fail["npm.build"] = true;
    await run(w);
    expect(w.files.has(QUEUED)).toBe(false);
  });

  it("skip：記號被清掉", async () => {
    const w = makeWorld({ main: "aaa", files: { [QUEUED]: `${iso(-9 * MIN)} bbb` } });
    await run(w);
    expect(w.files.has(QUEUED)).toBe(false);
  });

  it("record（只動 docs）：記號被清掉，即使在間隔內", async () => {
    const w = makeWorld({
      changed: ["docs/a.md"],
      files: { [LAST_SWAPPED]: iso(-1 * MIN), [QUEUED]: `${iso(-9 * MIN)} bbb` },
    });
    await run(w);
    expect(w.files.has(QUEUED)).toBe(false);
    expect(w.files.get(`${ROOT}/state/last-seen`)).toBe("bbb");
  });

  it("間隔內只動 docs：不留記號", async () => {
    const w = makeWorld({ changed: ["specs/a.md"], files: { [LAST_SWAPPED]: iso(-1 * MIN) } });
    await run(w);
    expect(w.files.has(QUEUED)).toBe(false);
  });

  it("取 main 失敗：記號不動", async () => {
    const queued = `${iso(-9 * MIN)} bbb`;
    const w = makeWorld({ files: { [QUEUED]: queued } });
    w.fail["git.fetch"] = true;
    await run(w);
    expect(w.files.get(QUEUED)).toBe(queued);
  });

  it("記號不存在時清除不算錯", async () => {
    const w = makeWorld({ main: "aaa" });
    await expect(run(w)).resolves.toBeUndefined();
    expect(w.calls).toContain("fs.remove");
    expect(w.files.has(QUEUED)).toBe(false);
  });
});

describe("換版間隔：連續叫起與請求預算", () => {
  it("第一次換版，第二次 main 又前進：第二次是 wait，沒有建置", async () => {
    const w = makeWorld();
    await run(w);
    expect(currentDir(w)).toBe(`${ROOT}/releases/bbb`);
    w.main = "ccc";
    w.nowMs = Date.parse(T0) + 1 * MIN;
    w.calls.length = 0;
    await run(w);
    for (const c of BUILD_CALLS) expect(w.calls).not.toContain(c);
    expect(currentDir(w)).toBe(`${ROOT}/releases/bbb`);
    expect(w.files.get(QUEUED)).toBe(`${iso(1 * MIN)} ccc`);
  });

  it("間隔過了：只對當時的 main 換一次，並清掉記號", async () => {
    const w = makeWorld();
    await run(w);
    w.main = "ccc";
    w.nowMs = Date.parse(T0) + 1 * MIN;
    await run(w);
    w.main = "ddd";
    w.nowMs = Date.parse(T0) + 2 * MIN;
    await run(w);
    w.nowMs = Date.parse(T0) + 5 * MIN;
    w.calls.length = 0;
    await run(w);
    expect(currentDir(w)).toBe(`${ROOT}/releases/ddd`);
    expect(w.calls.filter((c) => c === "git.worktreeAdd")).toHaveLength(1);
    expect(w.files.has(QUEUED)).toBe(false);
  });

  it("請求預算：5 分鐘每分鐘一輪，main 已前進", async () => {
    const w = makeWorld({ files: { [LAST_SWAPPED]: T0 } });
    for (let i = 1; i <= 5; i += 1) {
      w.nowMs = Date.parse(T0) + i * MIN - 1;
      await run(w);
    }
    const count = (name) => w.calls.filter((c) => c === name).length;
    expect(count("git.fetch")).toBeLessThanOrEqual(5);
    for (const c of BUILD_CALLS) expect(count(c), c).toBe(0);
    expect(count("fs.write")).toBeLessThanOrEqual(1);
  });
});

describe("設定", () => {
  it("沒設環境變數用預設，並回報用了預設", () => {
    const { config: c, usedDefaults } = loadConfig({}, "/home/u");
    expect(c.root).toBe("/home/u/.local/share/factory-console");
    expect(c.repo).toBe("/home/u/.local/share/factory-console/repo");
    expect(c.service).toBe("factory-console");
    expect(c.healthUrl).toBe("http://127.0.0.1:4870/api/health");
    expect(usedDefaults.length).toBe(5);
  });

  it("有設就用設的", () => {
    const { config: c, usedDefaults } = loadConfig(
      {
        AUTO_UPDATE_ROOT: "/x",
        AUTO_UPDATE_REPO: "/y",
        AUTO_UPDATE_SERVICE: "svc",
        AUTO_UPDATE_HEALTH_URL: "http://h",
        AUTO_UPDATE_FACTORY: "/f",
      },
      "/home/u",
    );
    expect(c).toMatchObject({ root: "/x", repo: "/y", service: "svc", healthUrl: "http://h", factory: "/f" });
    expect(usedDefaults).toEqual([]);
  });

  it("AUTO_UPDATE_FACTORY 設了就拿到路徑", () => {
    const { config: c, usedDefaults } = loadConfig({ AUTO_UPDATE_FACTORY: "/home/u/factory" }, "/home/u");
    expect(c.factory).toBe("/home/u/factory");
    expect(usedDefaults).not.toContain("AUTO_UPDATE_FACTORY");
  });

  it("AUTO_UPDATE_FACTORY 沒設：factory 是 null，進 usedDefaults", () => {
    const { config: c, usedDefaults } = loadConfig({}, "/home/u");
    expect(c.factory).toBeNull();
    expect(usedDefaults).toContain("AUTO_UPDATE_FACTORY");
  });
});

// ---- 狀態檔 ----

const FACTORY = "/fac";
const sconfig = { ...config, factory: FACTORY };

// 在假依賴上加 writeStatus，記下每一次呼叫。
function statusDeps(w, { throws = false } = {}) {
  const deps = makeDeps(w);
  w.statusCalls = [];
  deps.fs.writeStatus = async (dir, json) => {
    w.statusCalls.push({ dir, json });
    if (throws) throw new Error(`status ${LEAK}`);
  };
  return deps;
}
async function runS(w, opts) {
  const deps = statusDeps(w, opts);
  await runOnce({ config: sconfig, deps });
  return w.statusCalls;
}
const last = (calls) => calls[calls.length - 1];
const status = (calls) => {
  expect(calls).toHaveLength(1);
  expect(calls[0].dir).toBe(FACTORY);
  return typeof calls[0].json === "string" ? JSON.parse(calls[0].json) : calls[0].json;
};

describe("狀態檔：每一個結局", () => {
  it("成功：ok，commit 與 tried 都是 main", async () => {
    const w = makeWorld();
    expect(status(await runS(w))).toEqual({ commit: "bbb", result: "ok", tried: "bbb", at: T0 });
  });

  it("重啟失敗換回：rolled_back，commit 是 running", async () => {
    const w = makeWorld();
    w.fail["systemctl.restart"] = false;
    const deps = statusDeps(w);
    const restart = deps.systemctl.restart;
    let n = 0;
    deps.systemctl.restart = async () => {
      n += 1;
      if (n === 1) throw new Error(LEAK);
      return restart();
    };
    await runOnce({ config: sconfig, deps });
    expect(status(w.statusCalls)).toEqual({ commit: "aaa", result: "rolled_back", tried: "bbb", at: T0 });
  });

  it("health 失敗換回：rolled_back", async () => {
    const w = makeWorld();
    w.health = () => false;
    expect(status(await runS(w))).toEqual({ commit: "aaa", result: "rolled_back", tried: "bbb", at: T0 });
  });

  for (const [name, fail, changed] of [
    ["checkout", "git.worktreeAdd"],
    ["install（複製）", "fs.copyDir"],
    ["install（npm ci）", "npm.ci", ["package-lock.json"]],
    ["build", "npm.build"],
  ]) {
    it(`${name} 失敗：failed`, async () => {
      const w = makeWorld(changed ? { changed } : {});
      w.fail[fail] = true;
      expect(status(await runS(w))).toEqual({ commit: "aaa", result: "failed", tried: "bbb", at: T0 });
    });
  }

  it("換 current 失敗：failed", async () => {
    const w = makeWorld();
    w.fail["fs.symlink"] = true;
    expect(status(await runS(w))).toEqual({ commit: "aaa", result: "failed", tried: "bbb", at: T0 });
  });

  it("up-to-date：ok，commit 是 running", async () => {
    const w = makeWorld({ main: "aaa" });
    expect(status(await runS(w))).toEqual({ commit: "aaa", result: "ok", tried: "aaa", at: T0 });
  });

  it("already-seen：ok，commit 是 running", async () => {
    const w = makeWorld({ files: { [`${ROOT}/state/last-seen`]: "bbb" } });
    expect(status(await runS(w))).toEqual({ commit: "aaa", result: "ok", tried: "bbb", at: T0 });
  });

  it("只動 specs／docs：ok，commit 是 running", async () => {
    const w = makeWorld({ changed: ["specs/x.md", "docs/a.md"] });
    expect(status(await runS(w))).toEqual({ commit: "aaa", result: "ok", tried: "bbb", at: T0 });
  });

  it("already-failed：failed", async () => {
    const w = makeWorld({ files: { [`${ROOT}/state/last-failed`]: "bbb" } });
    expect(status(await runS(w))).toEqual({ commit: "aaa", result: "failed", tried: "bbb", at: T0 });
  });

  it("at 是 now() 的 UTC ISO 8601，檔案只有四個欄位", async () => {
    const w = makeWorld();
    w.nowMs = Date.parse(T0) + 7 * MIN;
    const s = status(await runS(w));
    expect(s.at).toBe(iso(7 * MIN));
    expect(Object.keys(s).sort()).toEqual(["at", "commit", "result", "tried"]);
  });
});

describe("狀態檔：不寫的結局", () => {
  it("wait（換版間隔）", async () => {
    const w = makeWorld({ files: { [LAST_SWAPPED]: iso(-1 * MIN) } });
    expect(await runS(w)).toEqual([]);
  });

  it("取 main 失敗", async () => {
    const w = makeWorld();
    w.fail["git.fetch"] = true;
    expect(await runS(w)).toEqual([]);
  });

  it("沒有 current", async () => {
    const w = makeWorld({ current: null });
    expect(await runS(w)).toEqual([]);
  });

  it("換回失敗", async () => {
    const w = makeWorld();
    w.health = () => false;
    const deps = statusDeps(w);
    const restart = deps.systemctl.restart;
    let n = 0;
    deps.systemctl.restart = async () => {
      n += 1;
      if (n === 2) throw new Error(LEAK);
      return restart();
    };
    await runOnce({ config: sconfig, deps });
    expect(w.statusCalls).toEqual([]);
  });

  it("config.factory 是 null：完全不寫", async () => {
    for (const make of [() => makeWorld(), () => makeWorld({ main: "aaa" }), () => makeWorld({ files: { [`${ROOT}/state/last-failed`]: "bbb" } })]) {
      const w = make();
      const deps = statusDeps(w);
      await runOnce({ config: { ...config, factory: null }, deps });
      expect(w.statusCalls).toEqual([]);
    }
  });
});

describe("狀態檔：寫檔失敗不影響換版", () => {
  it("成功換版：結果與沒有 writeStatus 時相同", async () => {
    const a = makeWorld();
    await run(a);
    const b = makeWorld();
    await runS(b, { throws: true });
    expect(currentDir(b)).toBe(currentDir(a));
    expect(b.files.get(`${ROOT}/state/last-seen`)).toBe(a.files.get(`${ROOT}/state/last-seen`));
    expect(b.files.get(LAST_SWAPPED)).toBe(a.files.get(LAST_SWAPPED));
    expect(b.logs).toEqual(a.logs);
    expect(b.statusCalls).toHaveLength(1);
  });

  it("換回：結果與沒有 writeStatus 時相同", async () => {
    const a = makeWorld();
    a.health = () => false;
    await run(a);
    const b = makeWorld();
    b.health = () => false;
    await runS(b, { throws: true });
    expect(currentDir(b)).toBe(currentDir(a));
    expect(b.files.get(`${ROOT}/state/last-failed`)).toBe(a.files.get(`${ROOT}/state/last-failed`));
    expect(b.logs).toEqual(a.logs);
  });

  it("writeStatus 丟例外時 runOnce 不丟出來", async () => {
    const w = makeWorld({ main: "aaa" });
    await expect(runS(w, { throws: true })).resolves.toHaveLength(1);
  });

  it("deps.fs 沒有 writeStatus：照常換版", async () => {
    const w = makeWorld();
    await runOnce({ config: sconfig, deps: makeDeps(w) });
    expect(currentDir(w)).toBe(`${ROOT}/releases/bbb`);
  });
});

describe("狀態檔：請求預算", () => {
  it("每一種結局 writeStatus 最多一次，git.fetch 一次", async () => {
    const setups = [
      () => makeWorld(),
      () => makeWorld({ main: "aaa" }),
      () => makeWorld({ changed: ["docs/a.md"] }),
      () => {
        const w = makeWorld();
        w.health = () => false;
        return w;
      },
      () => {
        const w = makeWorld();
        w.fail["npm.build"] = true;
        return w;
      },
      () => makeWorld({ files: { [LAST_SWAPPED]: iso(-1 * MIN) } }),
    ];
    for (const make of setups) {
      const w = make();
      const calls = await runS(w);
      expect(calls.length).toBeLessThanOrEqual(1);
      expect(w.calls.filter((c) => c === "git.fetch")).toHaveLength(1);
      for (const c of calls) expect(c.dir).toBe(FACTORY);
    }
  });

  it("5 分鐘每分鐘一輪：writeStatus 次數不超過有寫的輪數，且都寫在工廠目錄", async () => {
    const w = makeWorld({ files: { [LAST_SWAPPED]: T0 } });
    const deps = statusDeps(w);
    for (let i = 1; i <= 5; i += 1) {
      w.nowMs = Date.parse(T0) + i * MIN - 1;
      await runOnce({ config: sconfig, deps });
    }
    expect(w.statusCalls).toHaveLength(0);
    expect(last(w.statusCalls)).toBeUndefined();
  });
});
