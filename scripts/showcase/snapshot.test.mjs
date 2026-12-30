import { afterEach, describe, expect, it } from "vitest";
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync, mkdirSync } from "node:fs";
import { EventEmitter } from "node:events";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { readSeedIssues } from "../../src/server/source/seed-data.ts";
import { createApp } from "../../src/server/app.ts";
import { createDispatchRunner } from "../../src/server/dispatch/run.ts";
import { readSeedNow } from "../../src/server/local/now.ts";
import {
  buildReader,
  createLineContext,
  factoryLogFile,
  haltFiles,
  machineFiles,
  outerDir,
  reportsDirs,
  standingDirs,
  usageDirs,
} from "../../src/server/main.ts";
import { createConsoleApp } from "../../src/server/scoped-app.ts";
import { scanDir } from "../check-secrets.mjs";
import { FIXED_PATHS, isDenied, reasonFor, SECRET_PATTERN, FIELD_PATTERNS } from "./allowlist.mjs";
import { filterValue, REMOVED } from "./filter.mjs";
import { runSnapshot, takeSnapshot, writeSnapshot, sameContent, fileNameFor, stableSha256, STABLE_SKIP } from "./snapshot.mjs";
import { scanSnapshot, describeHits } from "./scan.mjs";
import { buildSeedSnapshot, checkSeed, freePort, makeCtx } from "./seed-snapshot.mjs";

const dirs = [];
function tmp() {
  const d = mkdtempSync(join(tmpdir(), "showcase-"));
  dirs.push(d);
  return d;
}
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true });
});

const CTX = { home: "/home/alice", user: "alice", factory: "/home/alice/orca/factory-console" };
const BASE = "http://127.0.0.1:4870";
// 固定的現在時間與一筆剛關掉的時間（窗口內）。
const NOW = Date.parse("2026-12-13T12:00:00.000Z");
const clock = () => NOW;
const RECENT = "2026-12-13T06:00:00.000Z";

// 假的控制台：每支 API 回一個預設內容。calls 記每一次請求。
function fakeConsole({ tasks = [{ number: 1, state: "open" }], specs = [{ name: "alpha" }], override = {}, fail = {} } = {}) {
  const calls = [];
  const body = {
    "/api/tasks": { tasks },
    "/api/specs": { specs },
    ...Object.fromEntries(specs.map((s) => [`/api/specs/${s.name}`, { name: s.name }])),
    ...override,
  };
  const fetch = async (url, init = {}) => {
    const u = new URL(url);
    calls.push({ host: u.hostname, method: init.method ?? "GET", path: u.pathname, headers: init.headers ?? {} });
    const status = fail[u.pathname];
    if (status) return new Response("boom", { status });
    const b = body[u.pathname] ?? { ok: true, path: u.pathname };
    const etag = `"${u.pathname}-v1"`;
    if (init.headers?.["If-None-Match"] === etag) return new Response(null, { status: 304 });
    return new Response(JSON.stringify(b), { status: 200, headers: { "content-type": "application/json", etag } });
  };
  return { fetch, calls };
}

describe("allowlist", () => {
  it("證據、diff、health 不收，每一項有理由；settings 收", () => {
    for (const p of ["/api/pulls/3/evidence/a.png", "/api/pulls/3/diff", "/api/health"]) {
      expect(isDenied(p)).toBe(true);
      expect(reasonFor(p)).toMatch(/\S/);
    }
    expect(isDenied("/api/settings")).toBe(false);
    expect(FIXED_PATHS).toContain("/api/settings");
    expect(isDenied("/api/load")).toBe(false);
  });

  it("固定清單裡沒有被拒的路徑，也沒有 POST 的路徑", () => {
    for (const p of FIXED_PATHS) {
      expect(isDenied(p)).toBe(false);
    }
    expect(FIXED_PATHS).toContain("/api/dispatch");
    expect(FIXED_PATHS).toContain("/api/usage");
  });

  it("機密樣式與 check-secrets 的 PATTERN 認同一組字串", () => {
    const d = tmp();
    for (const s of ["ghp_abc123", "gho_abc123", "ghu_abc123", "ghs_abc123", "ghr_abc123", "github_pat_abc123", "plain text"]) {
      writeFileSync(join(d, "f.txt"), s);
      expect(SECRET_PATTERN.test(s)).toBe(scanDir(d).length > 0);
      SECRET_PATTERN.lastIndex = 0;
    }
    expect(FIELD_PATTERNS.length).toBeGreaterThan(1);
  });
});

describe("filter", () => {
  it("路徑改成 <home>、<factory>、<worktree>，帳號改成 <user>", () => {
    const { value } = filterValue(
      {
        a: "/home/alice/orca/factory-console/.worktrees/task-9/src/x.ts",
        b: "/home/alice/orca/factory-console/docs/a.md",
        c: "/home/alice/.config/x",
        d: "owner alice did it",
        e: "/home/bob/other",
      },
      "/api/x",
      CTX,
    );
    expect(value.a).toBe("<worktree>/src/x.ts");
    expect(value.b).toBe("<factory>/docs/a.md");
    expect(value.c).toBe("<home>/.config/x");
    expect(value.d).toBe("owner <user> did it");
    expect(value.e).toBe("<home>/other");
    expect(JSON.stringify(value)).not.toContain("/home/alice");
  });

  it("本機位址改成 <local>", () => {
    const { value } = filterValue({ u: "see http://127.0.0.1:4870/api/x and localhost:3000" }, "/api/x", CTX);
    expect(value.u).toBe("see <local>/api/x and <local>");
  });

  it("ghp_ 開頭的欄位整個換成 Removed，並列在 removed", () => {
    const { value, removed } = filterValue({ ok: "fine", log: { lines: [{ text: "token ghp_abcDEF0123456789 here" }] } }, "/api/tasks/5/containers", CTX);
    expect(value.ok).toBe("fine");
    expect(value.log.lines[0].text).toEqual(REMOVED);
    expect(removed).toEqual(["/api/tasks/5/containers#log.lines[0].text"]);
    expect(JSON.stringify(value)).not.toContain("ghp_");
  });

  it("Authorization 標頭、Bearer、私鑰也被換掉", () => {
    const { value, removed } = filterValue(
      { a: "Authorization: token abc", b: "Bearer abcdefghijklmnopqrstuvwxyz0123", c: "-----BEGIN RSA PRIVATE KEY-----", d: "ok" },
      "/api/x",
      CTX,
    );
    expect(value.a).toEqual(REMOVED);
    expect(value.b).toEqual(REMOVED);
    expect(value.c).toEqual(REMOVED);
    expect(value.d).toBe("ok");
    expect(removed).toHaveLength(3);
  });

  it("不是字串的欄位原樣放行", () => {
    const { value, removed } = filterValue({ n: 3, b: true, z: null, arr: [1, 2] }, "/api/x", CTX);
    expect(value).toEqual({ n: 3, b: true, z: null, arr: [1, 2] });
    expect(removed).toEqual([]);
  });
});

describe("takeSnapshot", () => {
  it("只對 127.0.0.1 發 GET，不呼叫被拒的路徑", async () => {
    const c = fakeConsole();
    await takeSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX });
    expect(c.calls.length).toBeGreaterThan(10);
    for (const call of c.calls) {
      expect(call.host).toBe("127.0.0.1");
      expect(call.method).toBe("GET");
      expect(isDenied(call.path)).toBe(false);
    }
  });

  it("目標主機不是 127.0.0.1 就中止，一個請求也不發", async () => {
    const c = fakeConsole();
    await expect(takeSnapshot({ base: "http://example.com:4870", fetch: c.fetch, ctx: CTX })).rejects.toThrow(/127\.0\.0\.1/);
    await expect(takeSnapshot({ base: "http://localhost:4870", fetch: c.fetch, ctx: CTX })).rejects.toThrow();
    expect(c.calls).toHaveLength(0);
  });

  it("外迴圈任務不進快照：清單、load、poll 都拿掉", async () => {
    // 展示版沒有外迴圈頁，留著的話卡片點下去到不了任何地方。
    const tasks = [
      { number: 1, state: "open" },
      { number: 9, state: "open", outer: { waiting: "decide", count: 2 } },
    ];
    const c = fakeConsole({
      tasks,
      override: { "/api/load": [{ type: "ready", tasks }], "/api/poll": { tasks } },
    });
    const r = await takeSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX, clock });
    expect([...r.files.keys()]).not.toContain("/api/tasks/9");
    expect(r.files.get("/api/load")[0].tasks.map((t) => t.number)).toEqual([1]);
    expect(r.files.get("/api/poll").tasks.map((t) => t.number)).toEqual([1]);
  });

  it("任務詳情從 /api/tasks 拆出，不逐筆讀；規格各自一支", async () => {
    const c = fakeConsole({ tasks: [{ number: 1, state: "open" }, { number: 2, state: "closed", closed_at: RECENT }], specs: [{ name: "a" }, { name: "b" }] });
    const r = await takeSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX, clock });
    const paths = [...r.files.keys()];
    expect(paths).toContain("/api/tasks/1");
    expect(paths).toContain("/api/tasks/2");
    expect(paths.filter((p) => /\/containers$/.test(p))).toEqual([]);
    expect(paths).not.toContain("/api/version");
    expect(paths).not.toContain("/api/notifications?tab=all");
    expect(c.calls.filter((x) => x.path === "/api/tasks")).toHaveLength(1);
    expect(c.calls.filter((x) => /^\/api\/tasks\/\d+/.test(x.path))).toEqual([]);
    expect(c.calls.filter((x) => /^\/api\/(notifications|version)/.test(x.path))).toEqual([]);
    expect(paths).toContain("/api/specs/a");
    expect(paths).toContain("/api/specs/b");
    expect(paths).toContain("/api/settings");
  });

  it("更新日誌放行：快照含 /api/update-log，欄位掃機密樣式", async () => {
    expect(FIXED_PATHS).toContain("/api/update-log");
    expect(isDenied("/api/update-log")).toBe(false);
    const items = [
      { issue: 1, title: "乾淨的標題", summary: "說明", kind: "feature", shipped_at: RECENT, spec: "a", minor: false, missing: false },
      { issue: 2, title: "ghp_abcDEF0123456789 這是機密", summary: "", kind: "bug", shipped_at: RECENT, spec: null, minor: true, missing: false },
    ];
    const c = fakeConsole({ override: { "/api/update-log": { items } } });
    const r = await takeSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX, clock });
    const body = r.files.get("/api/update-log");
    expect(body.items).toHaveLength(2);
    expect(body.items[0].title).toBe("乾淨的標題");
    expect(body.items[1].title).toEqual(REMOVED);
    expect(r.removed).toContain("/api/update-log#items[1].title");
  });

  it("更新日誌的快照丟掉 evidence，證據路由仍在拒絕清單", async () => {
    const ev = [{ pull: 7, path: "abc1234/shots/a.png", kind: "image", name: "a.png" }];
    const items = [{ issue: 1, title: "標題", summary: "說明", kind: "feature", shipped_at: RECENT, spec: "a", minor: false, missing: false, evidence: ev }];
    const c = fakeConsole({ override: { "/api/update-log": { items, built_at: RECENT } } });
    const r = await takeSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX, clock });
    const body = r.files.get("/api/update-log");
    expect(body.items).toHaveLength(1);
    expect(body.items[0]).not.toHaveProperty("evidence");
    expect(body.items[0].title).toBe("標題");
    expect(body.built_at).toBe(RECENT);
    expect(isDenied("/api/pulls/7/evidence/abc1234/shots/a.png")).toBe(true);
  });

  it("帳本的字不進快照：每週結論的帳本清單清空，不讀 /api/factory-log", async () => {
    const word = "帳本裡的廠主原話";
    const changes = {
      kind: "changes",
      label: "這兩週工廠改了什麼",
      log: [{ date: "2026-12-10", title: word }],
      commits: [{ sha: "abc1234", at: RECENT }],
    };
    const weekly = {
      better: {
        ok: true,
        steps: [
          { key: "enough", trace: { kind: "tasks", label: "做完的任務", rows: [{ task: 1, value: "本週做完" }] } },
          { key: "changes", seen: [{ t: "兩週內帳本 " }, { t: "1 列", num: true }], trace: changes },
        ],
      },
      focus: { ok: false },
    };
    const c = fakeConsole({ override: { "/api/usage/weekly": weekly } });
    const out = join(tmp(), "out");
    const r = await runSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX, outDir: out, clock });
    const text = readFileSync(join(out, "api", r.manifest.files["/api/usage/weekly"].file), "utf8");
    expect(text).not.toContain(word);
    const steps = JSON.parse(text).better.steps;
    expect(steps[1].trace).toEqual({ ...changes, log: [] });
    // 列數的句子與別的清單照舊。
    expect(steps[1].seen).toEqual(weekly.better.steps[1].seen);
    expect(steps[0]).toEqual(weekly.better.steps[0]);
    // 304 沿用的是沒改過的原文，下一輪照樣清得掉。
    const again = await takeSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX, clock, cache: r.cache });
    expect(JSON.stringify(again.files.get("/api/usage/weekly"))).not.toContain(word);
    expect(c.calls.map((x) => x.path)).not.toContain("/api/factory-log");
    expect(FIXED_PATHS).not.toContain("/api/factory-log");
    expect(r.manifest.files["/api/factory-log"]).toBeUndefined();
  });

  it("/api/usage 拿掉主機即時的 CPU、記憶體（multi-machine 3.3），其他欄位照舊", async () => {
    const usage = { machine: { ok: true, cpu: { now: 37 }, memory: { percent: 25 } }, cooldown: { ok: true, minutes_left: 0 } };
    const c = fakeConsole({ override: { "/api/usage": usage } });
    const out = join(tmp(), "out");
    await runSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX, outDir: out, clock });
    const written = JSON.parse(readFileSync(join(out, "api", "usage.json"), "utf8"));
    expect(written).toEqual({ cooldown: { ok: true, minutes_left: 0 } });
  });

  it("輔機的過去留在展示版（machine-history 6.2、6.3），沒有機器名稱與位址，/api/usage 的即時數字照舊拿掉", async () => {
    const dir = tmp();
    const put = (name, text) => {
      writeFileSync(join(dir, name), text);
      return join(dir, name);
    };
    const row = (at, o) => JSON.stringify({ at, name: "zz-host", ...o }) + "\n";
    const app = createApp({
      port: 4870,
      repo: "a/b",
      source: "github",
      hasCredential: () => false,
      webRoot: join(dir, "nonexistent"),
      now: () => "2026-12-04T12:00:00Z",
      usage: {
        runningFile: put("dispatch-running.json", "{}"),
        outcomeFile: put("dispatch-outcome.json", "{}"),
        traceDir: join(dir, "traces"),
        configFile: put("factory.json", JSON.stringify({ dispatch: { machines: [{ name: "zz-host", ssh: "zz-ssh@192.168.0.9", slots: 4 }] } })),
        machinesFile: put(
          "dispatch-machines.jsonl",
          row("2026-12-04T11:00:00Z", { reachable: true, cpu_percent: 39, memory_used: 31, memory_total: 100 }) +
            row("2026-12-04T11:01:00Z", { reachable: false, reason: "192.168.0.9" }) +
            row("2026-12-04T11:05:00Z", { reachable: true, cpu_percent: 41, memory_used: 32, memory_total: 100 }),
        ),
      },
    });
    const c = fakeConsole({ override: { "/api/usage": { machine: { cpu: { now: 37 } }, cooldown: { ok: true } } } });
    const fetch = async (url, init) =>
      new URL(url).pathname === "/api/usage/timeline"
        ? app.request("/api/usage/timeline", { headers: { Host: "127.0.0.1:4870" } })
        : c.fetch(url, init);
    const out = join(tmp(), "out");
    const r = await runSnapshot({ base: BASE, fetch, ctx: CTX, outDir: out, clock });
    const read = (p) => readFileSync(join(out, "api", r.manifest.files[p].file), "utf8");
    const text = read("/api/usage/timeline");
    expect(text).not.toContain("zz-");
    expect(text).not.toContain("192.168");
    const [helper] = JSON.parse(text).machine.helpers;
    expect(helper.label).toBe("輔機");
    expect(helper.points.map((p) => p.cpu)).toContain(41);
    expect(helper.outages).toEqual([{ from: "2026-12-04T11:01:00.000Z", to: "2026-12-04T11:05:00.000Z", end: "recovered" }]);
    expect(JSON.parse(read("/api/usage"))).toEqual({ cooldown: { ok: true } });
  });

  describe("機器（multi-machine 1.4）", () => {
    // 走真的 /api/machines：讀三個帶機器名稱、ssh 與位址的檔案。
    async function snapshotOf(machines) {
      const dir = tmp();
      const put = (name, value) => {
        writeFileSync(join(dir, name), JSON.stringify(value));
        return join(dir, name);
      };
      const app = createApp({
        port: 4870,
        repo: "a/b",
        source: "github",
        hasCredential: () => false,
        webRoot: join(dir, "nonexistent"),
        now: () => "2026-12-04T12:00:00Z",
        machineFiles: {
          configFile: put("factory.json", { dispatch: { parallel: 4, machines } }),
          statusFile: put("dispatch-machines.json", {
            asked: "2026-12-04T11:59:30Z",
            machines: [
              { name: "zz-host", reachable: true, cpu_percent: 39, memory_total: 100, memory_used: 31, reason: "192.168.0.9" },
            ],
          }),
          runningFile: put("dispatch-running.json", {}),
        },
      });
      const c = fakeConsole();
      const fetch = async (url, init) =>
        new URL(url).pathname === "/api/machines"
          ? app.request("/api/machines", { headers: { Host: "127.0.0.1:4870" } })
          : c.fetch(url, init);
      const out = join(tmp(), "out");
      await runSnapshot({ base: BASE, fetch, ctx: CTX, outDir: out, clock });
      return readFileSync(join(out, "api", "machines.json"), "utf8");
    }

    it("收 /api/machines，沒有機器名稱與位址，每一列的 cpu、memory 是 null", async () => {
      expect(FIXED_PATHS).toContain("/api/machines");
      expect(isDenied("/api/machines")).toBe(false);
      const text = await snapshotOf([{ name: "zz-host", ssh: "zz-ssh", slots: 4 }]);
      expect(text).not.toContain("zz-");
      expect(text).not.toContain("192.168");
      const { machines } = JSON.parse(text);
      expect(machines.map((m) => [m.label, m.cpu, m.memory])).toEqual([
        ["主機", null, null],
        ["輔機", null, null],
      ]);
      // 其他欄位照舊。
      expect(machines[1]).toMatchObject({ state: "ok", slots: 4, running: 0 });
    });

    it("沒有輔機時是空清單", async () => {
      expect(JSON.parse(await snapshotOf([]))).toEqual({ machines: [], tasks: [] });
    });
  });

  describe("位址（machine-address 1.3）", () => {
    const ROOT = join(import.meta.dirname, "..", "..");
    const FAKE = [
      ...new Set(
        ["default", "fail", "fail-main", "long"].flatMap((name) =>
          Object.values(JSON.parse(readFileSync(join(ROOT, "seed", "addresses", `${name}.json`), "utf8")).addresses).filter((v) => v !== null),
        ),
      ),
    ];

    // 預覽那一份控制台，同程序：建快照的腳本讀的就是它。
    function seedConsole() {
      const config = { source: "seed", local_path: ROOT };
      const seedDir = join(ROOT, "seed");
      const now = readSeedNow(seedDir);
      const { reader, scopedReader } = buildReader({ source: "seed", seedDir, seedDelayMs: 0, owner: "a", repo: "b", now: () => 0 });
      const app = createConsoleApp({
        port: 4870,
        repo: "a/b",
        source: "seed",
        hasCredential: () => false,
        webRoot: join(ROOT, "nonexistent"),
        reader,
        scopedReader,
        seedDir,
        glossaryDir: ROOT,
        now: () => now,
        startedAt: now,
        line: createLineContext(config, ROOT, null),
        standing: standingDirs(config, ROOT),
        machineFiles: machineFiles(config, ROOT),
        haltFiles: haltFiles(config, ROOT),
        usage: usageDirs(config, ROOT),
        reports: reportsDirs(config, ROOT),
        factoryLogFile: factoryLogFile(config, ROOT),
        outerDir: outerDir(config, ROOT),
        dispatch: createDispatchRunner({ source: "seed", localPath: ROOT }),
      });
      const get = (path, headers = {}) => app.request(path, { headers: { ...headers, Host: "127.0.0.1:4870" } });
      return { get, now };
    }

    it("不收 /api/machines/addresses，寫明理由", () => {
      expect(isDenied("/api/machines/addresses")).toBe(true);
      expect(isDenied("/api/machines/addresses?seed-address=long")).toBe(true);
      expect(reasonFor("/api/machines/addresses")).toMatch(/位址/);
      expect(FIXED_PATHS).not.toContain("/api/machines/addresses");
    });

    it("整份快照的任何檔案都沒有那幾個假位址", async () => {
      const { get, now } = seedConsole();
      // 先確認這個預覽真的答得出假位址，下面的「找不到」才算數。
      expect(await (await get("/api/machines/addresses?seed-address=long")).text()).toContain("255.255.255.255");
      expect(FAKE.length).toBeGreaterThan(3);
      const fetch = async (url, init) => {
        const u = new URL(url);
        return get(`${u.pathname}${u.search}`, init.headers);
      };
      const out = join(tmp(), "out");
      const r = await runSnapshot({ base: BASE, fetch, ctx: CTX, outDir: out, clock: () => Date.parse(now) });
      expect(r.status).toBe("changed");
      const hits = readdirSync(join(out, "api")).flatMap((file) => {
        const text = readFileSync(join(out, "api", file), "utf8");
        return FAKE.filter((address) => text.includes(address)).map((address) => `${file}：${address}`);
      });
      expect(hits).toEqual([]);
    }, 60_000);
  });

  describe("設定", () => {
    const settings = {
      status: "ok",
      error: null,
      gates: { spec: true },
      presets: [{ id: "a" }],
      cells: { normal: "auto" },
      preset: "a",
      parallel: 2,
      helpers: [{ label: "輔機", slots: 4 }],
      legacy: false,
      saveable: true,
      always_stop: ["x"],
      reviewed_label: "fac-gate-reviewed",
      factory_sha: "abc123",
      surprise: "多塞的欄位",
    };

    it("只留白名單欄位，沒有 factory_sha 與未知欄位，寫出 api/settings.json", async () => {
      const c = fakeConsole({ override: { "/api/settings": settings } });
      const out = join(tmp(), "out");
      const r = await runSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX, outDir: out });
      expect(r.manifest.files["/api/settings"].file).toBe("settings.json");
      const text = readFileSync(join(out, "api", "settings.json"), "utf8");
      expect(text).not.toContain("factory_sha");
      expect(text).not.toContain("surprise");
      const v = JSON.parse(text);
      expect(v.parallel).toBe(2);
      expect(v.reviewed_label).toBe("fac-gate-reviewed");
      expect(Object.keys(v).sort()).toEqual(
        ["status", "error", "gates", "presets", "cells", "preset", "parallel", "helpers", "legacy", "saveable", "always_stop", "reviewed_label"].sort(),
      );
    });

    it("status 不是 ok 時 error 只剩固定字", async () => {
      const c = fakeConsole({
        override: { "/api/settings": { ...settings, status: "unreadable", error: "讀不到 /home/alice/x/factory.json：404" } },
      });
      const r = await takeSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX });
      expect(r.files.get("/api/settings").error).toBe("設定讀不到");
      expect(r.files.get("/api/settings").status).toBe("unreadable");
    });

    it("設定裡塞 ghp_ 字串，那個欄位變成 Removed", async () => {
      const c = fakeConsole({ override: { "/api/settings": { ...settings, preset: "ghp_abcDEF0123456789" } } });
      const r = await takeSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX });
      expect(r.files.get("/api/settings").preset).toEqual(REMOVED);
      expect(r.removed).toContain("/api/settings#preset");
    });
  });

  it("帶 If-None-Match，收到 304 沿用上次的內容", async () => {
    const c = fakeConsole();
    const first = await takeSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX });
    c.calls.length = 0;
    const second = await takeSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX, cache: first.cache });
    expect(c.calls.every((x) => x.headers["If-None-Match"])).toBe(true);
    expect([...second.files.keys()].sort()).toEqual([...first.files.keys()].sort());
    expect(second.files.get("/api/tasks/1")).toEqual(first.files.get("/api/tasks/1"));
  });

  it("一支回 500 就整輪丟錯", async () => {
    const c = fakeConsole({ fail: { "/api/usage": 500 } });
    await expect(takeSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX })).rejects.toThrow(/\/api\/usage/);
  });

  it("/api/load 一行一個事件：每行過濾，寫回同樣的格式", async () => {
    const c = fakeConsole();
    const inner = c.fetch;
    const fetch = async (url, init) => {
      if (new URL(url).pathname === "/api/load") {
        const lines = [{ type: "run", key: "a" }, { type: "done", note: "ghp_abcDEF0123456789", path: "/home/alice/x" }];
        return new Response(lines.map((l) => JSON.stringify(l)).join("\n") + "\n", { status: 200 });
      }
      return inner(url, init);
    };
    const out = join(tmp(), "out");
    const r = await runSnapshot({ base: BASE, fetch, ctx: CTX, outDir: out });
    expect(r.status).toBe("changed");
    expect(r.manifest.removed).toContain("/api/load#[1].note");
    const text = readFileSync(join(out, "api", r.manifest.files["/api/load"].file), "utf8");
    const rows = text.split("\n").map((l) => JSON.parse(l));
    expect(rows).toHaveLength(2);
    expect(rows[1].note).toEqual(REMOVED);
    expect(rows[1].path).toBe("<home>/x");
  });

  it("不是 JSON 也丟錯", async () => {
    const fetch = async () => new Response("<html>", { status: 200 });
    await expect(takeSnapshot({ base: BASE, fetch, ctx: CTX })).rejects.toThrow();
  });

  it("請求數不隨任務數增加，且不超過寫死的上限（19 + 規格數；19 是固定路徑數，含 /api/update-log、/api/machines）", async () => {
    const specs = Array.from({ length: 6 }, (_, i) => ({ name: `s${i}` }));
    const counts = [];
    for (const N of [3, 300]) {
      const tasks = Array.from({ length: N }, (_, i) => ({ number: i + 1, state: i < 8 ? "open" : "closed" }));
      const c = fakeConsole({ tasks, specs });
      const r = await takeSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX });
      expect(r.requests).toBe(c.calls.length);
      expect(c.calls.length).toBeLessThanOrEqual(19 + specs.length);
      counts.push(c.calls.length);
    }
    expect(counts[0]).toBe(counts[1]);
  });

  it("缺 number 的任務丟 SnapshotError，輸出目錄沒被寫", async () => {
    const c = fakeConsole({ tasks: [{ number: 1, state: "open" }, { title: "no number", state: "open" }] });
    const out = join(tmp(), "out");
    await expect(runSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX, outDir: out })).rejects.toThrow(/任務編號/);
    expect(existsSync(out)).toBe(false);
  });

  it("已關掉與一般任務的檔都帶 line；沒有 line 的任務不報錯", async () => {
    const line = { stations: [{ id: "intake" }, { id: "spec" }], edges: [{ from: "intake", to: "spec" }] };
    const tasks = [
      { number: 1, state: "open", line },
      { number: 2, state: "closed", closed_at: RECENT, line },
      { number: 3, state: "closed", closed_at: RECENT },
    ];
    const c = fakeConsole({ tasks });
    const r = await takeSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX, clock });
    for (const n of [1, 2]) {
      expect(r.files.get(`/api/tasks/${n}`).line.stations).toEqual(line.stations);
      expect(r.files.get(`/api/tasks/${n}`).line.edges).toEqual(line.edges);
    }
    expect(r.files.get("/api/tasks/3").line).toBeUndefined();
  });

  it("窗口：差 24 小時在、差 24 小時加 1 秒不在、沒有 closed_at 不在、開著的都在", async () => {
    const at = (ms) => new Date(NOW - ms).toISOString();
    const H24 = 24 * 60 * 60 * 1000;
    const line = { stations: [{ id: "intake", trace: [{ tool: "Read" }] }], edges: [{ from: "intake", to: "spec" }] };
    const tasks = [
      { number: 1, state: "open", line },
      { number: 2, state: "closed", closed_at: at(H24), line },
      { number: 3, state: "closed", closed_at: at(H24 + 1000), line },
      { number: 4, state: "closed" },
      { number: 5, state: "closed", closed_at: "不是時間" },
    ];
    const c = fakeConsole({ tasks });
    const out = join(tmp(), "out");
    const r = await runSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX, outDir: out, clock });
    const keys = Object.keys(r.manifest.files);
    expect(keys).toContain("/api/tasks/1");
    expect(keys).toContain("/api/tasks/2");
    for (const n of [3, 4, 5]) expect(keys).not.toContain(`/api/tasks/${n}`);
    expect(existsSync(join(out, "api", fileNameFor("/api/tasks/3")))).toBe(false);
    for (const n of [1, 2]) {
      const t = JSON.parse(readFileSync(join(out, "api", r.manifest.files[`/api/tasks/${n}`].file), "utf8"));
      expect(t.line.stations).toEqual(line.stations);
      expect(t.line.edges).toEqual(line.edges);
    }
  });

  it("沒有編號的那一筆在窗口外也擋下來", async () => {
    const c = fakeConsole({ tasks: [{ number: 1, state: "open" }, { state: "closed", closed_at: "2020-01-01T00:00:00Z" }] });
    await expect(takeSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX, clock })).rejects.toThrow(/任務編號/);
  });

  it("沒有任何任務：輸出仍是合法快照，沒有 tasks~ 檔也沒有 tasks.json", async () => {
    const c = fakeConsole({ tasks: [] });
    const out = join(tmp(), "out");
    const r = await runSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX, outDir: out, clock });
    expect(r.status).toBe("changed");
    expect(readdirSync(join(out, "api")).filter((f) => f.startsWith("tasks"))).toEqual([]);
    expect(existsSync(join(out, "manifest.json"))).toBe(true);
  });

  it("load、poll 的任務清單只留窗口內的編號，其他欄位與 relations 不動", async () => {
    const tasks = [
      { number: 1, state: "open" },
      { number: 2, state: "closed", closed_at: "2020-01-01T00:00:00Z" },
    ];
    const relations = { body: { 1: [2], 2: [1] } };
    const c = fakeConsole({
      tasks,
      override: {
        "/api/poll": { now: "x", tasks: [{ number: 1 }, { number: 2 }], gone: [], gaps: [] },
        "/api/relations": relations,
      },
    });
    const inner = c.fetch;
    const evs = [
      { type: "run", key: "tasks" },
      { type: "ready", info: { repo: "r" }, tasks: [{ number: 1 }, { number: 2 }] },
      { type: "relations", body: relations.body },
    ];
    const fetch = async (url, init) =>
      new URL(url).pathname === "/api/load"
        ? new Response(evs.map((e) => JSON.stringify(e)).join("\n") + "\n", { status: 200 })
        : inner(url, init);
    const r = await takeSnapshot({ base: BASE, fetch, ctx: CTX, clock });
    const load = r.files.get("/api/load");
    expect(load[1].tasks).toEqual([{ number: 1 }]);
    expect(load[1].info).toEqual({ repo: "r" });
    expect(load[2].body).toEqual(relations.body);
    const poll = r.files.get("/api/poll");
    expect(poll.tasks).toEqual([{ number: 1 }]);
    expect(poll.now).toBe("x");
    expect(r.files.get("/api/relations")).toEqual(relations);
  });

  it("/api/tasks 讀了但不寫出，而且只讀一次", async () => {
    const c = fakeConsole({ tasks: [{ number: 1, state: "open" }] });
    const out = join(tmp(), "out");
    const r = await runSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX, outDir: out, clock });
    expect(r.manifest.files["/api/tasks"]).toBeUndefined();
    expect(existsSync(join(out, "api", "tasks.json"))).toBe(false);
    expect(c.calls.filter((x) => x.path === "/api/tasks")).toHaveLength(1);
  });

  it("manifest.files 有每筆任務的鍵、檔名同 fileNameFor，沒有容器、通知、版本的鍵", async () => {
    const c = fakeConsole({ tasks: [{ number: 1, state: "open" }, { number: 2, state: "closed", closed_at: RECENT }] });
    const out = join(tmp(), "out");
    const r = await runSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX, outDir: out, clock });
    const keys = Object.keys(r.manifest.files);
    for (const n of [1, 2]) expect(r.manifest.files[`/api/tasks/${n}`].file).toBe(fileNameFor(`/api/tasks/${n}`));
    expect(keys.filter((k) => /containers|notifications|version/.test(k))).toEqual([]);
  });

  it("六支用量與額度都被讀；其中一支回 500 整輪中止", async () => {
    const paths = ["/api/usage", "/api/usage/reports", "/api/usage/timeline", "/api/usage/weekly", "/api/usage/where", "/api/quota"];
    const ok = fakeConsole();
    await takeSnapshot({ base: BASE, fetch: ok.fetch, ctx: CTX });
    for (const p of paths) expect(ok.calls.map((x) => x.path)).toContain(p);
    for (const p of paths) {
      const c = fakeConsole({ fail: { [p]: 500 } });
      await expect(takeSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX })).rejects.toThrow();
    }
  });

  it("拆出的任務檔與用量檔塞 ghp_ 字串，被欄位級掃描換成 Removed", async () => {
    const secret = "ghp_abcDEF0123456789";
    const c = fakeConsole({
      tasks: [{ number: 1, state: "open", body: `x ${secret}` }],
      override: { "/api/usage": { note: `y ${secret}` } },
    });
    const out = join(tmp(), "out");
    const r = await runSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX, outDir: out });
    expect(r.manifest.removed).toContain("/api/tasks/1#body");
    expect(r.manifest.removed).toContain("/api/usage#note");
    for (const p of ["/api/tasks/1", "/api/usage"]) {
      expect(readFileSync(join(out, "api", r.manifest.files[p].file), "utf8")).not.toContain("ghp_");
    }
  });
});

describe("writeSnapshot 與 runSnapshot", () => {
  it("寫出 manifest 與每支 API 一個檔，sha256 對得上", async () => {
    const c = fakeConsole();
    const r = await takeSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX });
    const out = join(tmp(), "out");
    const manifest = writeSnapshot(r, out, { now: () => "2026-12-12T00:00:00.000Z" });
    const onDisk = JSON.parse(readFileSync(join(out, "manifest.json"), "utf8"));
    expect(onDisk).toEqual(manifest);
    expect(onDisk.version).toBe(1);
    expect(onDisk.generated_at).toBe("2026-12-12T00:00:00.000Z");
    const entry = onDisk.files["/api/tasks/1"];
    expect(existsSync(join(out, "api", entry.file))).toBe(true);
    expect(entry.file).not.toContain("/");
    expect(entry.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(readdirSync(join(out, "api")).length).toBe(Object.keys(onDisk.files).length);
  });

  it("一支 API 回 500 時輸出目錄沒有被寫入", async () => {
    const c = fakeConsole({ fail: { "/api/quota": 500 } });
    const out = join(tmp(), "out");
    await expect(runSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX, outDir: out })).rejects.toThrow();
    expect(existsSync(out)).toBe(false);

    // 已經有上一份的時候，上一份原封不動。
    mkdirSync(out);
    writeFileSync(join(out, "keep.txt"), "old");
    await expect(runSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX, outDir: out })).rejects.toThrow();
    expect(readFileSync(join(out, "keep.txt"), "utf8")).toBe("old");
  });

  it("兩輪相同輸入，第二輪回報沒變；generated_at 不參與", async () => {
    const c = fakeConsole();
    const out = join(tmp(), "out");
    const first = await runSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX, outDir: out, now: () => "2026-12-12T00:00:00.000Z" });
    expect(first.status).toBe("changed");
    const second = await runSnapshot({
      base: BASE,
      fetch: c.fetch,
      ctx: CTX,
      outDir: out,
      previous: first.manifest,
      cache: first.cache,
      now: () => "2026-12-12T00:15:00.000Z",
    });
    expect(second.status).toBe("unchanged");
    expect(second.manifest.generated_at).not.toBe(first.manifest.generated_at);
    expect(sameContent(first.manifest, second.manifest)).toBe(true);
  });

  it("內容變了就回報 changed", async () => {
    const a = fakeConsole();
    const out = join(tmp(), "out");
    const first = await runSnapshot({ base: BASE, fetch: a.fetch, ctx: CTX, outDir: out });
    const b = fakeConsole({ override: { "/api/quota": { v: 2 } } });
    const second = await runSnapshot({ base: BASE, fetch: b.fetch, ctx: CTX, outDir: out, previous: first.manifest });
    expect(second.status).toBe("changed");
  });

  it("欄位級過濾：塞 ghp_ 的欄位被換掉並列在 manifest.removed", async () => {
    const c = fakeConsole({ tasks: [{ number: 1, state: "open", body: "secret ghp_abcDEF0123456789" }] });
    const out = join(tmp(), "out");
    const r = await runSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX, outDir: out });
    expect(r.status).toBe("changed");
    expect(r.manifest.removed).toEqual(["/api/tasks/1#body"]);
    const file = readFileSync(join(out, "api", r.manifest.files["/api/tasks/1"].file), "utf8");
    expect(JSON.parse(file).body).toEqual(REMOVED);
  });

  it("整份掃描命中時回傳失敗，輸出目錄被清掉，日誌文字不含命中的字串", async () => {
    // 欄位名稱不被欄位級過濾看到，只剩整份掃描這道網。
    const secret = "ghp_abcDEF0123456789";
    const c = fakeConsole({ override: { "/api/quota": { [secret]: 1 } } });
    const out = join(tmp(), "out");
    const r = await runSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX, outDir: out });
    expect(r.status).toBe("scan-hit");
    expect(r.log.join("\n")).not.toContain(secret);
    expect(r.log.join("\n")).toContain("ghp_");
    expect(existsSync(out)).toBe(false);
  });

  it("首頁讀的檔（load、poll 與窗口內的任務檔）小於寫死的上限", async () => {
    // 以 seed/ 的任務數與內文當規模：每一筆任務放進 load、poll、tasks。已關掉的給剛關掉的時間，都在窗口內。
    const seed = readSeedIssues("seed");
    const tasks = seed.map((i) => ({
      number: i.number,
      title: i.title,
      body: i.body ?? "",
      state: i.state,
      ...(i.state === "closed" ? { closed_at: RECENT } : {}),
      status_labels: i.labels,
    }));
    const c = fakeConsole({ tasks, override: {
      "/api/load": { tasks: tasks.map((t) => ({ number: t.number, title: t.title })) },
      "/api/poll": { tasks: tasks.map((t) => ({ number: t.number, status_labels: t.status_labels })) },
    } });
    const out = join(tmp(), "out");
    const r = await runSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX, outDir: out, clock });
    const LIMIT = 1_000_000; // 首頁讀的檔合計 1 MB。
    let total = 0;
    for (const p of ["/api/load", "/api/poll"]) {
      total += readFileSync(join(out, "api", r.manifest.files[p].file)).length;
    }
    expect(r.manifest.files["/api/tasks"]).toBeUndefined();
    expect(total).toBeLessThan(LIMIT);
  });
});

describe("穩定比對", () => {
  const T1 = "2026-12-13T12:00:00.000Z";
  const T2 = "2026-12-13T12:15:00.000Z";
  const usage = (o = {}) => ({ machine: { cpu: 1 }, quota: { graphql: { as_of: T1, remaining: 10 } }, ...o });
  const base = (o = {}) => ({
    "/api/console": { now: T1, stations: [1] },
    "/api/poll": { now: T1, tasks: [{ number: 1, status_labels: ["fac-ready"] }] },
    "/api/usage": usage(),
    "/api/usage/timeline": { points: [{ machine: { cpu: 1 } }] },
    ...o,
  });
  async function round(override, previous, cache) {
    const c = fakeConsole({ override });
    const out = join(tmp(), "out");
    const r = await runSnapshot({ base: BASE, fetch: c.fetch, ctx: CTX, outDir: out, previous, cache, clock });
    return { r, out, c };
  }

  it("跳過清單只有一處，穩定雜湊用它", () => {
    expect(STABLE_SKIP.topLevel["/api/usage"]).toEqual(["machine"]);
    expect(stableSha256("/api/x", { now: T1 })).toBe(stableSha256("/api/x", { now: T2 }));
  });

  it("只有 now、as_of、/api/usage 的 machine 不同：穩定雜湊相同", () => {
    expect(stableSha256("/api/console", { now: T1, a: 1 })).toBe(stableSha256("/api/console", { now: T2, a: 1 }));
    expect(stableSha256("/api/usage", usage())).toBe(
      stableSha256("/api/usage", usage({ machine: { cpu: 9 }, quota: { graphql: { as_of: T2, remaining: 10 } } })),
    );
    expect(stableSha256("/api/load", [{ now: T1, a: 1 }, { b: 2 }], true)).toBe(stableSha256("/api/load", [{ now: T2, a: 1 }, { b: 2 }], true));
  });

  it("now 不是時間字串時不跳過；timeline 的 machine 不跳過", () => {
    expect(stableSha256("/api/x", { now: 1 })).not.toBe(stableSha256("/api/x", { now: 2 }));
    expect(stableSha256("/api/x", { now: "abc" })).not.toBe(stableSha256("/api/x", { now: "abd" }));
    expect(stableSha256("/api/usage/timeline", { machine: 1 })).not.toBe(stableSha256("/api/usage/timeline", { machine: 2 }));
  });

  it("兩輪只有被跳過的欄位不同：unchanged，檔案仍帶當下的值", async () => {
    const a = await round(base());
    const b = await round(
      base({
        "/api/console": { now: T2, stations: [1] },
        "/api/poll": { now: T2, tasks: [{ number: 1, status_labels: ["fac-ready"] }] },
        "/api/usage": usage({ machine: { cpu: 50 }, quota: { graphql: { as_of: T2, remaining: 10 } } }),
      }),
      a.r.manifest,
    );
    expect(b.r.status).toBe("unchanged");
    const file = readFileSync(join(b.out, "api", b.r.manifest.files["/api/console"].file), "utf8");
    expect(JSON.parse(file).now).toBe(T2);
    expect(b.r.manifest.files["/api/console"].sha256).not.toBe(a.r.manifest.files["/api/console"].sha256);
  });

  it("真的資料變了回 changed，含與跳過欄位同時變", async () => {
    const a = await round(base());
    const cases = [
      { "/api/poll": { now: T1, tasks: [{ number: 1, status_labels: ["fac-in-pr"] }] } },
      { "/api/usage": usage({ quota: { graphql: { as_of: T1, remaining: 9 } } }) },
      { "/api/usage/timeline": { points: [{ machine: { cpu: 2 } }] } },
      { "/api/poll": { now: T2, tasks: [] } },
    ];
    for (const o of cases) {
      const b = await round(base(o), a.r.manifest);
      expect(b.r.status).toBe("changed");
    }
  });

  it("任務移出窗口回 changed", async () => {
    const open = { number: 1, state: "closed", closed_at: RECENT };
    const a = await round({});
    const withTask = fakeConsole({ tasks: [open] });
    const out1 = join(tmp(), "out");
    const first = await runSnapshot({ base: BASE, fetch: withTask.fetch, ctx: CTX, outDir: out1, clock });
    const later = () => NOW + 25 * 60 * 60 * 1000;
    const second = await runSnapshot({ base: BASE, fetch: withTask.fetch, ctx: CTX, outDir: join(tmp(), "out"), previous: first.manifest, clock: later });
    expect(a.r.status).toBe("changed");
    expect(second.status).toBe("changed");
  });

  it("舊格式的 previous（沒有 stable_sha256）回 changed；空檔案集合兩邊相同", async () => {
    const a = await round(base());
    const old = JSON.parse(JSON.stringify(a.r.manifest));
    for (const e of Object.values(old.files)) delete e.stable_sha256;
    const b = await round(base(), old);
    expect(b.r.status).toBe("changed");
    expect(sameContent({ files: {} }, { files: {} })).toBe(true);
  });

  it("沒變的輪植入機密仍回 scan-hit", async () => {
    const a = await round(base());
    const b = await round(base({ "/api/quota": { ["ghp_abcDEF0123456789"]: 1 } }), a.r.manifest);
    expect(b.r.status).toBe("scan-hit");
  });

  it("請求數與沒有 previous 時相同", async () => {
    const a = await round(base());
    const b = await round(base(), a.r.manifest);
    expect(b.c.calls.length).toBe(a.c.calls.length);
  });
});

describe("樣本快照腳本", () => {
  // 在一個空埠上起假的 HTTP 伺服器，/api/console 回指定的 source。
  async function fakeServer(source) {
    const srv = createServer((req, res) => {
      res.setHeader("content-type", "application/json");
      const bodies = { "/api/console": { source }, "/api/tasks": { tasks: [] }, "/api/specs": { specs: [] } };
      res.end(JSON.stringify(bodies[req.url] ?? {}));
    });
    await new Promise((r) => srv.listen(0, "127.0.0.1", r));
    servers.push(srv);
    return srv.address().port;
  }
  const servers = [];
  afterEach(async () => {
    while (servers.length) await new Promise((r) => servers.pop().close(r));
  });
  const idle = () => {
    const child = new EventEmitter();
    child.exited = false;
    child.kill = () => {};
    return child;
  };

  it("freePort 回一個現在沒人用的埠，而且不是 4870", async () => {
    const p = await freePort();
    expect(p).not.toBe(4870);
    const s = createServer();
    await new Promise((r) => s.listen(p, "127.0.0.1", r));
    await new Promise((r) => s.close(r));
  });

  it("/api/console 回的 source 不是 seed 時失敗，而且不寫輸出目錄", async () => {
    const port = await fakeServer("github");
    const out = join(tmp(), "out");
    await expect(buildSeedSnapshot({ port, outDir: out, spawnConsole: idle, timeoutMs: 2000 })).rejects.toThrow(/不是 seed 控制台/);
    expect(existsSync(out)).toBe(false);
  });

  it("埠被占用而 seed 控制台自己結束時失敗，而且不寫輸出目錄", async () => {
    const out = join(tmp(), "out");
    const dead = () => {
      const child = idle();
      child.exited = true;
      return child;
    };
    const port = await freePort();
    await expect(buildSeedSnapshot({ port, outDir: out, spawnConsole: dead, timeoutMs: 2000 })).rejects.toThrow(/起不來/);
    expect(existsSync(out)).toBe(false);
  });

  it("userInfo 丟錯時：退回 USER，再沒有就略過帳號，home 照樣在", () => {
    const boom = () => {
      throw new Error("uv_os_get_passwd returned ENOENT");
    };
    expect(makeCtx({ getUserInfo: boom, env: { USER: "ci" } }).user).toBe("ci");
    const bare = makeCtx({ getUserInfo: boom, env: {} });
    expect(bare.user).toBeUndefined();
    expect(bare.home).toMatch(/\S/);
  });

  it("userInfo 丟錯時，腳本照樣能跑完並寫出快照", async () => {
    const port = await fakeServer("seed");
    const out = join(tmp(), "out");
    const ctx = makeCtx({
      getUserInfo: () => {
        throw new Error("ENOENT");
      },
      env: {},
    });
    const r = await buildSeedSnapshot({ port, outDir: out, spawnConsole: idle, timeoutMs: 2000, ctx });
    expect(r.status).toBe("changed");
    expect(existsSync(join(out, "manifest.json"))).toBe(true);
  });

  it("checkSeed：seed 通過，連不上回 null", async () => {
    const port = await fakeServer("seed");
    expect((await checkSeed(`http://127.0.0.1:${port}`)).source).toBe("seed");
    expect(await checkSeed(`http://127.0.0.1:${await freePort()}`)).toBeNull();
  });
});

describe("scan", () => {
  it("乾淨的目錄 ok", () => {
    const d = tmp();
    writeFileSync(join(d, "a.json"), "{}");
    expect(scanSnapshot(d).ok).toBe(true);
  });

  it("本機位址命中：ok 為 false，日誌只寫種類與檔", () => {
    for (const planted of ["http://127.0.0.1:4870/api", "http://localhost:4870", "/home/someone/x"]) {
      const d = tmp();
      writeFileSync(join(d, "a.json"), JSON.stringify({ n: planted }));
      const r = scanSnapshot(d);
      expect(r.ok).toBe(false);
      const text = describeHits(r.hits, d).join("\n");
      expect(text).toContain("位址掃描命中");
      expect(text).toContain("a.json");
      expect(text).not.toContain("someone");
      expect(text).not.toContain("4870");
    }
  });

  it('例外只吃 `"localhost" or empty` 那一句；過濾後的 <local> 不誤判', () => {
    const d = tmp();
    writeFileSync(join(d, "a.js"), 'throw new TypeError(\'host must be "localhost" or empty\'); var p="<local>/x"');
    expect(scanSnapshot(d).ok).toBe(true);
  });

  it("命中時 ok 為 false，只描述前綴與相對路徑", () => {
    const d = tmp();
    mkdirSync(join(d, "api"));
    writeFileSync(join(d, "api", "a.json"), '{"x":"ghp_abcDEF0123456789"}');
    const r = scanSnapshot(d);
    expect(r.ok).toBe(false);
    const text = describeHits(r.hits, d).join("\n");
    expect(text).toContain("ghp_");
    expect(text).toContain("api/a.json");
    expect(text).not.toContain("abcDEF");
  });
});
