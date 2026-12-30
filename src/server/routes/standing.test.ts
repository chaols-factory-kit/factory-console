import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createApp } from "../app.ts";
import { standingDirs } from "../main.ts";

const PORT = 4870;
const HOST = { Host: `127.0.0.1:${PORT}` };
const PATH = "/api/standing/runs";

let root: string;
let runningFile: string;
let traceDir: string;
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "standing-route-"));
  runningFile = join(root, "dispatch-running.json");
  traceDir = join(root, "traces");
  mkdirSync(traceDir);
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

function putRunning(data: unknown = { "437": { skill: "fac-implement", signature: "fac-ready", started: "2026-12-09T10:15:30Z" } }) {
  writeFileSync(runningFile, typeof data === "string" ? data : JSON.stringify(data));
}

function makeApp(over: { runningFile?: string; traceDir?: string } = {}) {
  return createApp({
    port: PORT,
    repo: "a/b",
    source: "github",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    standing: { runningFile: over.runningFile ?? runningFile, traceDir: over.traceDir ?? traceDir },
  });
}

function trace(name: string, task: number, skill: string, ms: number) {
  const start = 1_767_225_600_000n * 1_000_000n;
  const end = start + BigInt(ms) * 1_000_000n;
  const attr = (key: string, value: object) => ({ key, value });
  const doc = {
    resourceSpans: [
      {
        scopeSpans: [
          {
            spans: [
              {
                spanId: name,
                startTimeUnixNano: start.toString(),
                endTimeUnixNano: end.toString(),
                attributes: [
                  attr("fac.task", { intValue: String(task) }),
                  attr("fac.skill", { stringValue: skill }),
                  attr("fac.result", { stringValue: "success" }),
                ],
              },
            ],
          },
        ],
      },
    ],
  };
  writeFileSync(join(traceDir, `${name}.json`), JSON.stringify(doc));
}

const snapshot = (dir: string) =>
  readdirSync(dir)
    .sort()
    .map((n) => `${n}:${statSync(join(dir, n)).size}:${statSync(join(dir, n)).mtimeMs}`);

describe("GET /api/standing/runs", () => {
  it("回應有 ok、runs、typical 三欄，Cache-Control 是 no-store", async () => {
    putRunning();
    trace("a", 1, "fac-implement", 60_000);
    trace("b", 2, "fac-implement", 120_000);
    trace("c", 3, "fac-implement", 180_000);
    const res = await makeApp().request(PATH, { headers: HOST });
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({
      ok: true,
      runs: [{ task: 437, station: "實作", started_at: "2026-12-09T10:15:30.000Z" }],
      typical: { 實作: 120_000 },
      max: null,
    });
  });

  it("輪數不足的站不放 typical", async () => {
    trace("a", 1, "fac-implement", 60_000);
    trace("b", 2, "fac-implement", 120_000);
    const body = (await (await makeApp().request(PATH, { headers: HOST })).json()) as { typical: object };
    expect(body.typical).toEqual({});
  });

  it("dispatch-running.json 壞掉：ok false，runs 與 typical 為空", async () => {
    putRunning("{broken");
    trace("a", 1, "fac-implement", 60_000);
    trace("b", 2, "fac-implement", 120_000);
    trace("c", 3, "fac-implement", 180_000);
    const res = await makeApp().request(PATH, { headers: HOST });
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: false, runs: [], typical: {}, max: null });
  });

  it("dispatch-running.json 不在：沒有人在跑，ok true、runs 為空", async () => {
    const body = await (await makeApp().request(PATH, { headers: HOST })).json();
    expect(body).toEqual({ ok: true, runs: [], typical: {}, max: null });
  });

  it("動作紀錄目錄讀不到：runs 照回，typical 為空", async () => {
    putRunning();
    const body = (await (await makeApp({ traceDir: join(root, "nope") }).request(PATH, { headers: HOST })).json()) as {
      ok: boolean;
      runs: unknown[];
      typical: object;
    };
    expect(body.ok).toBe(true);
    expect(body.runs).toHaveLength(1);
    expect(body.typical).toEqual({});
  });

  it("沒有注入 standing：ok false", async () => {
    const app = createApp({ port: PORT, repo: "a/b", source: "github", hasCredential: () => false, webRoot: "/nonexistent" });
    const res = await app.request(PATH, { headers: HOST });
    expect(await res.json()).toEqual({ ok: false, runs: [], typical: {}, max: null });
  });

  it("query 字串一律忽略", async () => {
    putRunning();
    const a = await (await makeApp().request(PATH, { headers: HOST })).json();
    const b = await (await makeApp().request(`${PATH}?dir=/etc&task=1`, { headers: HOST })).json();
    expect(b).toEqual(a);
  });

  it("Host 不對回 403", async () => {
    const res = await makeApp().request(PATH, { headers: { Host: "evil.example" } });
    expect(res.status).toBe(403);
  });

  it("POST、PUT、DELETE 到同一條路徑得到 404 或 405", async () => {
    for (const method of ["POST", "PUT", "PATCH", "DELETE"]) {
      // 帶同源的 Origin，讓請求過得了 guard、真的走到路由。
      const res = await makeApp().request(PATH, {
        method,
        headers: { ...HOST, Origin: `http://127.0.0.1:${PORT}`, "Content-Type": "application/json" },
        body: "{}",
      });
      expect([404, 405]).toContain(res.status);
    }
  });

  it("請求後 dispatch-running.json 與動作紀錄目錄的檔案沒有變動", async () => {
    putRunning();
    trace("a", 1, "fac-implement", 60_000);
    const before = [snapshot(root), snapshot(traceDir)];
    const app = makeApp();
    await app.request(PATH, { headers: HOST });
    await app.request(PATH, { headers: HOST });
    expect([snapshot(root), snapshot(traceDir)]).toEqual(before);
  });
});

describe("快取", () => {
  it("動作紀錄沒變：連打兩次 typical 相同", async () => {
    putRunning();
    trace("a", 1, "fac-implement", 60_000);
    trace("b", 2, "fac-implement", 120_000);
    trace("c", 3, "fac-implement", 180_000);
    const app = makeApp();
    const a = (await (await app.request(PATH, { headers: HOST })).json()) as { typical: object };
    const b = (await (await app.request(PATH, { headers: HOST })).json()) as { typical: object };
    expect(b.typical).toEqual(a.typical);
    expect(a.typical).toEqual({ 實作: 120_000 });
  });

  it("動作紀錄變了：下一次反映", async () => {
    putRunning();
    trace("a", 1, "fac-implement", 60_000);
    trace("b", 2, "fac-implement", 120_000);
    trace("c", 3, "fac-implement", 180_000);
    const app = makeApp();
    await app.request(PATH, { headers: HOST });
    trace("d", 4, "fac-implement", 600_000);
    const b = (await (await app.request(PATH, { headers: HOST })).json()) as { typical: object };
    expect(b.typical).toEqual({ 實作: 150_000 });
  });

  it("改 dispatch-running.json 後再打，runs 反映；回應仍只有三欄", async () => {
    putRunning();
    const app = makeApp();
    await app.request(PATH, { headers: HOST });
    putRunning({ "9": { skill: "fac-review", signature: "fac-in-pr", started: "2026-12-09T11:00:00Z" } });
    const body = (await (await app.request(PATH, { headers: HOST })).json()) as { runs: { task: number }[] };
    expect(body.runs.map((r) => r.task)).toEqual([9]);
    expect(Object.keys(body).sort()).toEqual(["max", "ok", "runs", "typical"]);
  });
});

describe("standingDirs（main.ts 注入的路徑）", () => {
  it("seed 模式讀 seed/ 底下的 dispatch-running.json、traces、factory.json，不碰 .factory", () => {
    // 假的工廠路徑不叫 /factory：seed/factory.json 本身就含那幾個字。
    const d = standingDirs({ source: "seed", local_path: "/zz-local" }, "/console");
    expect(d).toEqual({
      runningFile: join("/console", "seed", "dispatch-running.json"),
      traceDir: join("/console", "seed", "traces"),
      configFile: join("/console", "seed", "factory.json"),
    });
    expect(JSON.stringify(d)).not.toContain(".factory");
    expect(JSON.stringify(d)).not.toContain("/zz-local");
  });
  it("github 模式讀 local_path 底下 .factory 的 dispatch-running.json 與 traces", () => {
    expect(standingDirs({ source: "github", local_path: "/factory" }, "/console")).toEqual({
      runningFile: join("/factory", ".factory", "dispatch-running.json"),
      traceDir: join("/factory", ".factory", "traces"),
      configFile: join("/factory", ".factory", "factory.json"),
    });
  });
});

describe("routes/standing.ts 原始碼", () => {
  const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "standing.ts"), "utf8");
  it("只註冊 GET", () => {
    expect(src).toMatch(/app\.get\(/);
    expect(src).not.toMatch(/app\.(post|put|patch|delete|all|on)\(/);
  });
});
