import { afterEach, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { acquireLock, readState } from "./publish.mjs";
import { runOnce, shouldFail } from "./run.mjs";

const dirs = [];
function tmp() {
  const d = mkdtempSync(join(tmpdir(), "run-"));
  dirs.push(d);
  return d;
}
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true });
});

const TOKEN = "github_pat_TESTTOKEN0123456789";
const HOUR = 3_600_000;

// 假的一輪：snapshot 回 changed（manifest 帶 sha），publish 記次數。
function harness({ snapshot, publish, fetchImpl, now = () => 1_000_000_000_000 } = {}) {
  const state = tmp();
  const site = join(tmp(), "site");
  mkdirSync(site, { recursive: true });
  writeFileSync(join(site, "index.html"), "x");
  let n = 0;
  const published = [];
  const fetched = [];
  const opts = {
    fetchImpl:
      fetchImpl ??
      (async (url) => {
        fetched.push(url);
        return { status: 200, arrayBuffer: async () => new TextEncoder().encode("<html>").buffer };
      }),
    stateDir: state,
    siteDir: site,
    remote: "https://github.com/o/factory-console-snapshot.git",
    tokenFile: "/nonexistent/token",
    ctx: {},
    now,
    snapshot:
      snapshot ??
      (async () => {
        n += 1;
        return { status: "changed", manifest: { files: { "/api/x": { file: "x.json", sha256: `v${n}` } } }, requests: 1, cache: new Map() };
      }),
    publish:
      publish ??
      (async (a) => {
        published.push(a);
        return { ok: true };
      }),
  };
  const log = () => (existsSync(join(state, "run.log")) ? readFileSync(join(state, "run.log"), "utf8") : "");
  return { opts, state, published, log, fetched };
}

describe("runOnce", () => {
  it("變了就推一次，狀態檔記下時間與 manifest", async () => {
    const h = harness();
    const r = await runOnce(h.opts);
    expect(r.status).toBe("published");
    expect(h.published).toHaveLength(1);
    const st = readState(join(h.state, "last.json"));
    expect(st.pushes).toEqual([1_000_000_000_000]);
    expect(st.manifest.files["/api/x"].sha256).toBe("v1");
  });

  it("內容沒變不推", async () => {
    const h = harness({ snapshot: async () => ({ status: "unchanged", manifest: { files: {} }, requests: 1, cache: new Map() }) });
    const r = await runOnce(h.opts);
    expect(r.status).toBe("unchanged");
    expect(h.published).toHaveLength(0);
  });

  it("傳給快照的 previous 是狀態檔裡上次推出去的 manifest", async () => {
    let seen;
    const h = harness({
      snapshot: async (a) => {
        seen = a.previous;
        return { status: "unchanged", manifest: { files: {} }, requests: 1, cache: new Map() };
      },
    });
    writeFileSync(join(h.state, "last.json"), JSON.stringify({ manifest: { files: { a: { file: "a", sha256: "1" } } }, pushes: [] }));
    await runOnce(h.opts);
    expect(seen.files.a.sha256).toBe("1");
  });

  it("假時鐘：一小時內推 8 次，第 9 次被跳過；一小時後又能推", async () => {
    let t = 1_000_000_000_000;
    const h = harness({ now: () => t });
    for (let i = 0; i < 8; i++) {
      t += 60_000;
      expect((await runOnce(h.opts)).status).toBe("published");
    }
    t += 60_000;
    const r = await runOnce(h.opts);
    expect(r.status).toBe("rate-limited");
    expect(h.published).toHaveLength(8);
    expect(h.log()).toMatch(/跳過.*8/);
    t += HOUR;
    expect((await runOnce(h.opts)).status).toBe("published");
    expect(h.published).toHaveLength(9);
  });

  it("上一輪還沒結束，這一輪跳過，什麼都不做", async () => {
    const h = harness();
    const held = acquireLock(join(h.state, "run.lock"));
    const r = await runOnce(h.opts);
    expect(r.status).toBe("busy");
    expect(h.published).toHaveLength(0);
    held.release();
  });

  it("推送失敗：狀態檔不變，日誌只有種類", async () => {
    const h = harness({ publish: async () => ({ ok: false, kind: "auth" }) });
    writeFileSync(join(h.state, "last.json"), JSON.stringify({ pushes: [5], manifest: { files: {} } }));
    const before = readFileSync(join(h.state, "last.json"), "utf8");
    const r = await runOnce(h.opts);
    expect(r.status).toBe("push-failed");
    expect(readFileSync(join(h.state, "last.json"), "utf8")).toBe(before);
    expect(h.log()).toMatch(/auth/);
  });

  it("掃描命中：publish 沒被呼叫，狀態檔不動，日誌是前綴與檔，不含命中的字串", async () => {
    const h = harness({
      snapshot: async () => ({ status: "scan-hit", log: ["機密掃描命中，前綴 ghp_，檔 api/a.json"], requests: 1, cache: new Map() }),
    });
    const r = await runOnce(h.opts);
    expect(r.status).toBe("scan-hit");
    expect(h.published).toHaveLength(0);
    expect(existsSync(join(h.state, "last.json"))).toBe(false);
    expect(h.log()).toContain("前綴 ghp_");
    expect(h.log()).not.toContain(TOKEN);
  });

  for (const planted of ["/home/someone/x", "http://localhost:4870"]) {
    it(`siteDir 裡有 ${planted}：真的 publish 不推，狀態檔不變，日誌只寫種類與檔`, async () => {
      let pushed = 0;
      const real = (await import("./publish.mjs")).publishSnapshot;
      const h = harness({
        publish: (a) =>
          real({
            ...a,
            tokenFile: join(h.state, "token"),
            exec: () => {
              pushed += 1;
              return "";
            },
          }),
      });
      writeFileSync(join(h.state, "token"), `${TOKEN}\n`);
      writeFileSync(join(h.opts.siteDir, "app.js"), `var p="${planted}"`);
      writeFileSync(join(h.state, "last.json"), JSON.stringify({ pushes: [5], manifest: { files: {} } }));
      const before = readFileSync(join(h.state, "last.json"), "utf8");
      const r = await runOnce({ ...h.opts, snapshotDir: undefined, snapshot: async (a) => {
        mkdirSync(a.outDir, { recursive: true });
        writeFileSync(join(a.outDir, "manifest.json"), "{}");
        return { status: "changed", manifest: { files: { "/api/x": { file: "x.json", sha256: "v1" } } }, requests: 1, cache: new Map() };
      } });
      expect(r.status).toBe("scan-hit");
      expect(pushed).toBe(0);
      expect(readFileSync(join(h.state, "last.json"), "utf8")).toBe(before);
      expect(h.log()).toContain("位址掃描命中");
      expect(h.log()).toContain("app.js");
      expect(h.log()).not.toContain(planted);
    });
  }

  it("siteDir 裡有 ghp_：真的 publish 不推，狀態檔不變，日誌不含命中的字串", async () => {
    const SECRET = "ghp_abcDEF0123456789";
    let pushed = 0;
    const real = (await import("./publish.mjs")).publishSnapshot;
    const h = harness({
      publish: (a) =>
        real({
          ...a,
          tokenFile: join(h.state, "token"),
          exec: () => {
            pushed += 1;
            return "";
          },
        }),
    });
    writeFileSync(join(h.state, "token"), `${TOKEN}\n`);
    writeFileSync(join(h.opts.siteDir, "app.js"), `var t="${SECRET}"`);
    writeFileSync(join(h.state, "last.json"), JSON.stringify({ pushes: [5], manifest: { files: {} } }));
    const before = readFileSync(join(h.state, "last.json"), "utf8");
    const r = await runOnce({ ...h.opts, snapshotDir: undefined, snapshot: async (a) => {
      mkdirSync(a.outDir, { recursive: true });
      writeFileSync(join(a.outDir, "manifest.json"), "{}");
      return { status: "changed", manifest: { files: { "/api/x": { file: "x.json", sha256: "v1" } } }, requests: 1, cache: new Map() };
    } });
    expect(r.status).toBe("scan-hit");
    expect(pushed).toBe(0);
    expect(readFileSync(join(h.state, "last.json"), "utf8")).toBe(before);
    expect(h.log()).toContain("前綴 ghp_");
    expect(h.log()).toContain("app.js");
    expect(h.log()).not.toContain(SECRET);
  });

  it("讀取失敗：不發布，狀態檔不動", async () => {
    const h = harness({
      snapshot: async () => {
        throw new Error("/api/tasks 回 500");
      },
    });
    const r = await runOnce(h.opts);
    expect(r.status).toBe("snapshot-failed");
    expect(h.published).toHaveLength(0);
    expect(existsSync(join(h.state, "last.json"))).toBe(false);
    expect(h.log()).toContain("/api/tasks 回 500");
  });

  it("前端還沒建好（沒有 index.html）就不推", async () => {
    const h = harness();
    rmSync(join(h.opts.siteDir, "index.html"));
    const r = await runOnce(h.opts);
    expect(r.status).toBe("no-site");
    expect(h.published).toHaveLength(0);
  });

  describe("線上檢查", () => {
    const LIVE = "https://o.github.io/factory-console-snapshot/";
    const blankFetch = (calls) => async (url) => {
      calls.push(url);
      return { status: 200, arrayBuffer: async () => new ArrayBuffer(0) };
    };
    const unchangedSnap = async () => ({ status: "unchanged", manifest: { files: {} }, requests: 1, cache: new Map() });

    it("unchanged 那一輪恰好檢查 1 次，網址是推出的那一個", async () => {
      const h = harness({ snapshot: unchangedSnap });
      const r = await runOnce(h.opts);
      expect(r.status).toBe("unchanged");
      expect(h.fetched).toEqual([LIVE]);
      expect(r.live.state).toBe("ok");
    });

    it("published 那一輪恰好檢查 1 次", async () => {
      const h = harness();
      const r = await runOnce(h.opts);
      expect(r.status).toBe("published");
      expect(h.fetched).toEqual([LIVE]);
    });

    it("rate-limited、push-failed、no-site、snapshot-failed、scan-hit 也各檢查 1 次", async () => {
      const st = { status: "scan-hit", log: [], requests: 1, cache: new Map() };
      const cases = [
        harness({ publish: async () => ({ ok: false, kind: "auth" }) }),
        harness({ snapshot: async () => { throw new Error("x"); } }),
        harness({ snapshot: async () => st }),
      ];
      const lim = harness();
      writeFileSync(join(lim.state, "last.json"), JSON.stringify({ pushes: Array(8).fill(lim.opts.now()), manifest: { files: {} } }));
      cases.push(lim);
      const nos = harness();
      rmSync(join(nos.opts.siteDir, "index.html"));
      cases.push(nos);
      for (const h of cases) {
        await runOnce(h.opts);
        expect(h.fetched).toEqual([LIVE]);
      }
    });

    it("busy 不檢查", async () => {
      const h = harness();
      const held = acquireLock(join(h.state, "run.lock"));
      const r = await runOnce(h.opts);
      held.release();
      expect(r.status).toBe("busy");
      expect(h.fetched).toHaveLength(0);
      expect(r.live).toBeUndefined();
    });

    it("空白：回傳 live blank，寫日誌，publish 沒因此被呼叫，結束碼判失敗", async () => {
      const calls = [];
      const h = harness({ snapshot: unchangedSnap, fetchImpl: blankFetch(calls) });
      const r = await runOnce(h.opts);
      expect(r.status).toBe("unchanged");
      expect(r.live.state).toBe("blank");
      expect(h.published).toHaveLength(0);
      expect(h.log()).toContain("線上 index.html 是空的（0 位元組）");
      expect(shouldFail(r)).toBe(true);
    });

    it("檢查失敗：status 不變、結束碼不失敗", async () => {
      const h = harness({ fetchImpl: async () => { throw new TypeError("down"); } });
      const r = await runOnce(h.opts);
      expect(r.status).toBe("published");
      expect(r.live).toEqual({ state: "check-failed", kind: "network" });
      expect(shouldFail(r)).toBe(false);
      expect(h.log()).toContain("線上檢查失敗 network");
    });

    it("檢查丟例外：轉成 check-failed，原結果不變", async () => {
      const h = harness({ fetchImpl: () => { throw new Error("sync boom"); } });
      const r = await runOnce(h.opts);
      expect(r.status).toBe("published");
      expect(r.live.state).toBe("check-failed");
    });

    it("snapshot 的請求數與沒加檢查時相同；請求總數有上限", async () => {
      let seenCtx;
      const h = harness({ snapshot: async (a) => { seenCtx = a; return { status: "unchanged", manifest: { files: {} }, requests: 1, cache: new Map() }; } });
      await runOnce(h.opts);
      expect(Object.keys(seenCtx).sort()).toEqual(["base", "ctx", "outDir", "previous"]);
      expect(h.fetched.length).toBeLessThanOrEqual(1);
    });

    it("last.json 不因檢查結果而變", async () => {
      const a = harness();
      const b = harness({ fetchImpl: blankFetch([]) });
      await runOnce(a.opts);
      await runOnce(b.opts);
      expect(readFileSync(join(b.state, "last.json"), "utf8")).toBe(readFileSync(join(a.state, "last.json"), "utf8"));
    });
  });

  it("shouldFail：原本的失敗狀態照舊，blank 失敗，ok 與 check-failed 不失敗", () => {
    for (const status of ["snapshot-failed", "scan-hit", "push-failed", "no-site"]) expect(shouldFail({ status, live: { state: "ok" } })).toBe(true);
    for (const status of ["unchanged", "published", "rate-limited", "busy"]) expect(shouldFail({ status, live: { state: "ok" } })).toBe(false);
    expect(shouldFail({ status: "unchanged", live: { state: "blank" } })).toBe(true);
    expect(shouldFail({ status: "unchanged", live: { state: "check-failed", kind: "http" } })).toBe(false);
  });

  it("跑完放掉鎖", async () => {
    const h = harness();
    await runOnce(h.opts);
    expect(existsSync(join(h.state, "run.lock"))).toBe(false);
  });
});
