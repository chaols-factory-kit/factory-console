import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, describe, expect, it, vi } from "vitest";
// @ts-expect-error 腳本是 .mjs，沒有型別宣告
import { realDeps, runOnce } from "../../scripts/auto-update/run.mjs";
import { HISTORY_SOURCES, type HistoryResponse } from "../shared/history.ts";
import { createApp } from "./app.ts";
import { loadDispatchTable } from "./line/table.ts";
import { createSeedSource } from "./source/seed.ts";
import type { ReadSource } from "./source/types.ts";

const ROOT = resolve(import.meta.dirname, "..", "..");
const seedDir = join(ROOT, "seed");
const PORT = 4870;
const HOST = `127.0.0.1:${PORT}`;
const table = loadDispatchTable(ROOT);
// 量到的是 33 次（開頁加三次重讀），留一點餘地。每一次都是讀 GitHub 的一次請求。
const BUDGET_READS = 36;

function make(reader?: ReadSource, onOctokitCall?: () => void) {
  return createApp({
    port: PORT,
    repo: "a/b",
    source: "seed",
    seedDir,
    hasCredential: () => false,
    webRoot: "/nonexistent",
    ...(onOctokitCall ? { onOctokitCall } : {}),
    ...(reader
      ? {
          reader,
          line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
        }
      : {}),
  });
}
const get = (app: ReturnType<typeof make>, path: string) => app.request(path, { headers: { Host: HOST } });

describe("GET /api/tasks/:number/history", () => {
  it("編號不合法回 400", async () => {
    const app = make(createSeedSource(seedDir));
    expect((await get(app, "/api/tasks/abc/history")).status).toBe(400);
    expect((await get(app, "/api/tasks/1.5/history")).status).toBe(400);
  });

  it("找不到回 404；沒有 reader 也是 404", async () => {
    expect((await get(make(createSeedSource(seedDir)), "/api/tasks/99999999/history")).status).toBe(404);
    expect((await get(make(), "/api/tasks/2381/history")).status).toBe(404);
  });

  it("請求過程只讀：沒有任何寫入的 GitHub 呼叫", async () => {
    const calls: string[] = [];
    const inner = createSeedSource(seedDir);
    const spy = new Proxy(inner, {
      get(t, k) {
        const v = (t as unknown as Record<string, unknown>)[k as string];
        if (typeof v !== "function") return v;
        return (...a: unknown[]) => (calls.push(String(k)), (v as (...x: unknown[]) => unknown).apply(t, a));
      },
    });
    let octokit = 0;
    const res = await get(make(spy, () => octokit++), "/api/tasks/2381/history");
    expect(res.status).toBe(200);
    expect(octokit).toBe(0);
    expect(calls.length).toBeGreaterThan(0);
    expect(calls.filter((c) => /^(get|list|read)/.test(c) === false)).toEqual([]);
    expect((await app405(make(createSeedSource(seedDir)))).status).not.toBe(200);
  });

  it("請求預算：開頁加三次重讀，讀來源的次數不超過上限；開頁沒有讀任何 job 的 log；跑完的 CI 的 job 只讀一次", async () => {
    const counts = new Map<string, number>();
    const inner = createSeedSource(seedDir);
    const spy = new Proxy(inner, {
      get(t, k) {
        const v = (t as unknown as Record<string, unknown>)[k as string];
        if (typeof v !== "function") return v;
        return (...a: unknown[]) => (counts.set(String(k), (counts.get(String(k)) ?? 0) + 1), (v as (...x: unknown[]) => unknown).apply(t, a));
      },
    });
    const app = make(spy);
    for (let i = 0; i < 4; i++) expect((await get(app, "/api/tasks/2381/history")).status).toBe(200);
    const total = [...counts.values()].reduce((a, b) => a + b, 0);
    // 寫死的上限：超過就是有人在 /history 裡多讀了東西。
    expect(total).toBeLessThanOrEqual(BUDGET_READS);
    expect(counts.get("getJobLog") ?? 0).toBe(0);
    // /history 不顯示「平常幾分鐘」，所以就算 PR 在佇列裡也不讀檢查用時。
    expect(counts.get("getMergeCheckDurations") ?? 0).toBe(0);
    expect(counts.get("listCiRuns")).toBe(4);
    expect(counts.get("listCiJobs")).toBe(1);
    expect(counts.get("listPullCommits")).toBe(4);
  });

  it("初始資料 #2381：六種來源都有（上線只讀本機狀態檔，預覽沒有）、新到舊、同一天超過 20 列、有失敗的一輪", async () => {
    const res = await get(make(createSeedSource(seedDir)), "/api/tasks/2381/history");
    const body = (await res.json()) as HistoryResponse;
    expect(body.failed).toEqual([]);
    // 「規格」併進決定列，靠 also 篩得到。
    for (const s of HISTORY_SOURCES.filter((x) => x !== "ship")) expect(body.entries.some((e) => e.source === s || e.also?.includes(s)), s).toBe(true);
    expect(body.entries.every((e) => e.parts.length > 0)).toBe(true);
    const times = body.entries.map((e) => Date.parse(e.at));
    expect(times).toEqual([...times].sort((a, b) => b - a));
    const perDay = new Map<string, number>();
    for (const e of body.entries) perDay.set(e.at.slice(0, 10), (perDay.get(e.at.slice(0, 10)) ?? 0) + 1);
    expect(Math.max(...perDay.values())).toBeGreaterThan(20);
    expect(body.entries.some((e) => e.source === "run" && e.text.includes("失敗"))).toBe(true);
    // 停手留言只進 dispatch，不在 status 重複。
    expect(body.entries.filter((e) => e.text.includes("autopilot 沒有合併"))).toEqual([]);
  });
});

describe("GET /api/tasks/:number/history 的預覽", () => {
  const read = async (app: ReturnType<typeof make>, path: string) => (await (await get(app, path)).json()) as HistoryResponse;
  const hrefs = (body: HistoryResponse) => body.entries.flatMap((e) => e.parts).flatMap((p) => (p.ref.kind === "github" ? [p.ref.href] : []));

  it("seed 模式用設定檔的 repo 名稱組任務、留言、PR 的連結", async () => {
    const all = hrefs(await read(make(createSeedSource(seedDir)), "/api/tasks/9983/history"));
    expect(all).toContain("https://github.com/a/b/issues/9983");
    expect(all).toContain("https://github.com/a/b/issues/9983#issuecomment-99830001");
    expect(all).toContain("https://github.com/a/b/pull/9898");
  });

  it("#9983：併起來的決定、進到某某站、合併只有一列、白話句子、省略的與失敗的 CI", async () => {
    const body = await read(make(createSeedSource(seedDir)), "/api/tasks/9983/history");
    expect(body.failed).toEqual([]);
    const texts = body.entries.map((e) => e.text);
    expect(texts).toEqual(
      expect.arrayContaining([
        "規格：代你核准需求",
        "審查：代你決定，看過程式檢查結果，可以往下走",
        "進到規格站",
        "排進實作站",
        "排進合併佇列",
        "合併進預設分支",
        "檢查通過",
        "檢查失敗",
        "略過 1 次、取消 1 次",
        "實作站第 2 輪，成功",
        "任務關掉",
      ]),
    );
    expect(texts.filter((t) => t === "合併進預設分支")).toHaveLength(1);
    // 因合併完成而移出的那一筆不另列；別的原因照列。
    expect(texts.filter((t) => t.includes("合併佇列"))).toEqual(["排進合併佇列", "移出合併佇列：FAILED_CHECKS", "排進合併佇列"]);
    expect(texts.filter((t) => /fac-station|##|^撕掉/.test(t))).toEqual([]);
    expect(body.entries.filter((e) => e.extra).map((e) => e.text).sort()).toEqual(["派工：實作站的工人做完了，過程中被擋了 3 次。", "略過 1 次、取消 1 次"].sort());
  });

  it("#9986：每一句都沒有代號；兩句收尾平常不列；情境檔登記這一筆", async () => {
    const body = await read(make(createSeedSource(seedDir)), "/api/tasks/9986/history");
    expect(body.failed).toEqual([]);
    const texts = body.entries.map((e) => e.text);
    expect(body.entries.flatMap((e) => [e.text, ...e.parts.map((p) => p.text)]).filter((t) => /fac-|##|\*\*|`/.test(t))).toEqual([]);
    expect(texts).toEqual(
      expect.arrayContaining([
        "分辨好了：功能，好撤銷 × 大範圍",
        "審查寫好了，有標出要看的地方",
        "審查寫好了，沒有要特別看的地方",
        "兩次畫面比對不一樣，驗證重跑一次",
        "跟別的改動衝突，退回實作",
        "派工：驗證站的工人結束了，但任務的狀態沒有變。它停下來了，要人看一眼。",
        "審查標出了要看的地方",
        "不再是「等看證據」",
        "實作站第 1 輪，沒有回報結果",
        "合併進預設分支",
      ]),
    );
    expect(body.entries.filter((e) => e.extra).map((e) => e.text)).toEqual([
      "收尾：規格做完了",
      "收尾：不用再看證據了",
      "派工：實作站的工人做完了，過程中被擋了 2 次。",
    ]);
    const row = JSON.parse(readFileSync(join(ROOT, ".factory", "scenarios", "3398-history-sentences.json"), "utf8")) as { name: string; tasks: number[] };
    expect(row.name).toBe("完整歷史：收合時的句子");
    expect(row.tasks).toEqual([9986]);
  });

  it("#9986：有一則全文帶表格、流程圖與廠主引用；有一列併兩則留言；情境檔登記這一筆", async () => {
    const body = await read(make(createSeedSource(seedDir)), "/api/tasks/9986/history");
    const bodies = body.entries.flatMap((e) => e.parts.flatMap((p) => (p.body === undefined ? [] : [p.body])));
    const long = bodies.find((b) => b.startsWith("## 待釐清問題"))!;
    expect(long).toContain("|---|");
    expect(long).toContain("```mermaid");
    expect(long).toMatch(/^> —— 廠主/m);
    expect(long).toContain("#9983");
    expect(long).toContain("<details>");
    expect(long).toMatch(/!\[[^\]]*\]\(https:/);
    expect(bodies.filter((b) => b.includes("fac-station"))).toEqual([]);
    expect(body.entries.filter((e) => e.parts.filter((p) => p.body !== undefined).length === 2).map((e) => e.text)).toEqual(["規格：代你核准需求"]);
    const row = JSON.parse(readFileSync(join(ROOT, ".factory", "scenarios", "3398-history-markdown.json"), "utf8")) as { name: string; tasks: number[] };
    expect(row.name).toBe("完整歷史：展開的留言排版");
    expect(row.tasks).toEqual([9986]);
  });

  it("#9984 一件都沒有", async () => {
    expect(await read(make(createSeedSource(seedDir)), "/api/tasks/9984/history")).toEqual({ entries: [], failed: [] });
  });

  it("?seed-fail=queue 回部分讀不到，其他照列", async () => {
    const body = await read(make(createSeedSource(seedDir)), "/api/tasks/9983/history?seed-fail=queue");
    expect(body.failed).toEqual([{ source: "pr", reason: "預覽模擬的佇列讀取失敗" }]);
    expect(body.entries.map((e) => e.text)).toContain("合併進預設分支");
    expect(body.entries.map((e) => e.text)).not.toContain("排進合併佇列");
  });

  it("?seed-fail=history 回 500", async () => {
    expect((await get(make(createSeedSource(seedDir)), "/api/tasks/9983/history?seed-fail=queue,history")).status).toBe(500);
  });

  it("?seed-history-slow= 晚回，最多 10000 毫秒；不是數字就不等", async () => {
    vi.useFakeTimers();
    try {
      const app = make(createSeedSource(seedDir));
      let status = 0;
      const done = Promise.resolve(get(app, "/api/tasks/9984/history?seed-history-slow=999999")).then((r) => (status = r.status));
      await vi.advanceTimersByTimeAsync(9_999);
      expect(status).toBe(0);
      await vi.advanceTimersByTimeAsync(1);
      await done;
      expect(status).toBe(200);
      expect((await get(app, "/api/tasks/9984/history?seed-history-slow=abc")).status).toBe(200);
    } finally {
      vi.useRealTimers();
    }
  });

  it("github 模式帶這些參數沒有作用，也不用設定的 repo 名稱組連結", async () => {
    const app = createApp({
      port: PORT,
      repo: "a/b",
      source: "github",
      reader: createSeedSource(seedDir),
      line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
      hasCredential: () => true,
      webRoot: "/nonexistent",
    });
    const res = await get(app, "/api/tasks/9983/history?seed-fail=queue,history&seed-history-slow=10000");
    expect(res.status).toBe(200);
    const body = (await res.json()) as HistoryResponse;
    expect(body.failed).toEqual([]);
    expect(hrefs(body).filter((h) => h.includes("/a/b/"))).toEqual([]);
  });
});

describe("GET /api/tasks/:number/history 的上線狀態檔", () => {
  const SHA = "986835cb".padEnd(40, "0");
  const made: string[] = [];
  afterAll(() => made.forEach((d) => rmSync(d, { recursive: true, force: true })));

  // 一座只有 .factory/ 的工廠目錄。github 模式才讀狀態檔。
  function factory() {
    const dir = mkdtempSync(join(tmpdir(), "history-deploy-"));
    made.push(dir);
    mkdirSync(join(dir, ".factory", "deploy"), { recursive: true });
    const app = createApp({
      port: PORT,
      repo: "a/b",
      source: "github",
      reader: createSeedSource(seedDir),
      line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
      runs: { runsDir: join(dir, ".factory", "runs"), traceDir: join(dir, ".factory", "traces") },
      hasCredential: () => true,
      webRoot: "/nonexistent",
    });
    const read = async () => (await (await get(app, "/api/tasks/2381/history")).json()) as HistoryResponse;
    return { dir, status: join(dir, ".factory", "deploy", "status.json"), read };
  }
  const ship = (body: HistoryResponse) => ({
    failed: body.failed.filter((f) => f.source === "ship"),
    entries: body.entries.filter((e) => e.source === "ship"),
  });

  // 狀態檔由更新程序自己寫：它改了欄位，這一條就紅。
  async function writeByUpdater(dir: string) {
    const config = { root: "/r", factory: dir };
    await runOnce({
      config,
      deps: {
        fs: {
          list: async () => [],
          readlink: async () => `/r/releases/${SHA}`,
          read: async () => null,
          remove: async () => {},
          writeStatus: realDeps(config).fs.writeStatus,
        },
        git: { worktreePrune: async () => {}, fetch: async () => {}, revParse: async () => `${SHA}\n` },
        now: () => new Date("2026-12-29T16:13:45.953Z"),
        log: () => {},
      },
    });
  }

  it("更新程序寫的狀態檔讀得到；看不出帶了哪幾筆任務，不列上線那一列", async () => {
    const f = factory();
    await writeByUpdater(f.dir);
    expect(JSON.parse(readFileSync(f.status, "utf8"))).toMatchObject({ commit: SHA, result: "ok" });
    expect(ship(await f.read())).toEqual({ failed: [], entries: [] });
  });

  it("沒有狀態檔：不寫讀不到，也沒有上線那一列", async () => {
    expect(ship(await factory().read())).toEqual({ failed: [], entries: [] });
  });

  it.each([
    ["不是 JSON", "{"],
    ["是 null", "null"],
    ["缺時間", JSON.stringify({ commit: SHA, result: "ok", tried: SHA })],
    ["缺結果", JSON.stringify({ commit: SHA, tried: SHA, at: "2026-12-29T16:13:45.953Z" })],
    ["缺版本", JSON.stringify({ result: "ok", tried: SHA, at: "2026-12-29T16:13:45.953Z" })],
  ])("狀態檔壞掉（%s）：寫出讀不到與原因", async (_, text) => {
    const f = factory();
    writeFileSync(f.status, text);
    expect(ship(await f.read())).toEqual({ failed: [{ source: "ship", reason: "上線狀態檔格式不對" }], entries: [] });
  });
});

function app405(app: ReturnType<typeof make>) {
  return app.request("/api/tasks/2381/history", { method: "POST", headers: { Host: HOST } });
}
