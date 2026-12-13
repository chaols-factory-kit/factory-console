import { afterEach, describe, expect, it } from "vitest";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { acquireLock, readState } from "./publish.mjs";
import { runOnce } from "./run.mjs";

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
function harness({ snapshot, publish, now = () => 1_000_000_000_000 } = {}) {
  const state = tmp();
  const site = join(tmp(), "site");
  mkdirSync(site, { recursive: true });
  writeFileSync(join(site, "index.html"), "x");
  let n = 0;
  const published = [];
  const opts = {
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
  return { opts, state, published, log };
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

  it("跑完放掉鎖", async () => {
    const h = harness();
    await runOnce(h.opts);
    expect(existsSync(join(h.state, "run.lock"))).toBe(false);
  });
});
