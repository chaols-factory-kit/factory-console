import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { FactoryLogResponse, LedgerEntry } from "../../shared/factory-log.ts";
import { createApp } from "../app.ts";
import { ledgerEntries } from "../local/ledger-entries.ts";
import { factoryLogFile } from "../main.ts";
import { registerFactoryLogRoutes, type FactoryLogRouteOptions } from "./factory-log.ts";

const SEED_FILE = resolve("seed", "factory-log.md");

function tmpLog(content: string): string {
  const p = join(mkdtempSync(join(tmpdir(), "ledger-")), "factory-log.md");
  writeFileSync(p, content);
  return p;
}

function setup(o: Partial<FactoryLogRouteOptions> = {}) {
  const app = new Hono();
  registerFactoryLogRoutes(app, { source: "github", repo: "o/r", file: SEED_FILE, ...o });
  return app;
}

async function get(app: Hono, qs = ""): Promise<FactoryLogResponse> {
  const res = await app.request(`/api/factory-log${qs}`);
  expect(res.status).toBe(200);
  expect(res.headers.get("cache-control")).toBe("no-store");
  return (await res.json()) as FactoryLogResponse;
}

async function entries(app: Hono, qs = ""): Promise<LedgerEntry[]> {
  const body = await get(app, qs);
  if (!body.ok) throw new Error(body.reason);
  return body.entries;
}

const ROW = "## 帳\n| 2026-12-01 | skill | 訊號 | 改甲 |\n";

describe("GET /api/factory-log", () => {
  it("讀得到：回整理好的清單", async () => {
    const got = await entries(setup({ file: tmpLog(ROW) }));
    expect(got).toEqual(ledgerEntries(ROW, "o/r"));
    expect(got).toHaveLength(1);
  });

  it("沒有那兩節：空清單", async () => {
    expect(await get(setup({ file: tmpLog("# 帳本\n") }))).toEqual({ ok: true, entries: [] });
  });

  it("檔案變了就讀新的", async () => {
    const file = tmpLog(ROW);
    const app = setup({ file });
    expect(await entries(app)).toHaveLength(1);
    writeFileSync(file, `${ROW}| 2026-12-02 | skill | 訊號 | 改乙 |\n`);
    expect(await entries(app)).toHaveLength(2);
  });

  it("檔案不存在，或沒給路徑：找不到 docs/factory-log.md", async () => {
    const want = { ok: false, reason: "找不到 docs/factory-log.md" };
    expect(await get(setup({ file: "/nope/docs/factory-log.md" }))).toEqual(want);
    const app = new Hono();
    registerFactoryLogRoutes(app, { source: "github", repo: "o/r" });
    expect(await get(app)).toEqual(want);
  });

  it("其他讀取錯誤：只帶錯誤代號，不帶本機路徑", async () => {
    const dir = mkdtempSync(join(tmpdir(), "ledger-"));
    const body = await get(setup({ file: dir }));
    expect(body).toEqual({ ok: false, reason: "讀取失敗（EISDIR）" });
    expect(JSON.stringify(body)).not.toContain(dir);
  });

  it("預覽參數只有 seed 模式讀", async () => {
    const file = tmpLog(ROW);
    for (const qs of ["?seed-factory-log=empty", "?seed-factory-log=missing"]) {
      expect(await entries(setup({ file }), qs)).toHaveLength(1);
    }
    const seed = setup({ source: "seed", file });
    expect(await get(seed, "?seed-factory-log=empty")).toEqual({ ok: true, entries: [] });
    expect(await get(seed, "?seed-factory-log=missing")).toEqual({ ok: false, reason: "找不到 docs/factory-log.md" });
    expect(await entries(seed, "?seed-factory-log=別的")).toHaveLength(1);
  });

  it("帳本的路徑：seed 模式讀初始資料的，github 模式讀工廠的", () => {
    expect(factoryLogFile({ source: "seed", local_path: "/factory" }, "/root")).toBe(join("/root", "seed", "factory-log.md"));
    expect(factoryLogFile({ source: "github", local_path: "/factory" }, "/root")).toBe(
      join("/factory", "docs", "factory-log.md"),
    );
  });

  it("createApp 掛得到這一支", async () => {
    const app = createApp({
      port: 4870,
      repo: "o/r",
      source: "seed",
      hasCredential: () => false,
      webRoot: "/nope",
      factoryLogFile: SEED_FILE,
    });
    const res = await app.request("http://127.0.0.1:4870/api/factory-log", { headers: { host: "127.0.0.1:4870" } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, entries: ledgerEntries(readFileSync(SEED_FILE, "utf8"), "o/r") });
  });
});

describe("預覽的帳本 seed/factory-log.md", () => {
  const text = readFileSync(SEED_FILE, "utf8");
  const got = ledgerEntries(text, "o/r");
  const changes = got.filter((e) => e.kind === "change");

  it("併完升級超過 40 筆，「看更早的」按得到兩次", () => {
    expect(got.length).toBeGreaterThan(40);
  });

  it("有一次帶兩項的升級，一列在「帳」、一列在「補記」", () => {
    const upgrade = got.find((e) => e.kind === "upgrade" && e.items.length === 2);
    expect(upgrade).toBeDefined();
    const [, extra, ledger] = text.split(/^## (?:補記|帳)$/m);
    const key = /^upgrade-(.+)$/.exec(upgrade!.id)![1]!;
    expect(extra).toContain(`| ${key} |`);
    expect(ledger).toContain(`| ${key} |`);
  });

  it("有升級程式寫的四欄列：一列 2 項、一列超過 5 項，都排在前 20 筆", () => {
    const listed = text.split("\n").flatMap((line) => /^\| \S+ \| 升級 \| 腳手架 \S+ → (\S+) \| (\d+) 項：/.exec(line) ?? []);
    expect(listed.length).toBeGreaterThan(0);
    const first = got.slice(0, 20).filter((e) => e.kind === "upgrade");
    expect(first.some((e) => e.count === 2 && e.items.length === 2 && e.stations === null)).toBe(true);
    expect(first.some((e) => e.count > 5 && e.items.length === 5)).toBe(true);
  });

  it("有十欄的升級列：超過 5 項而每一項都列，排在前 20 筆", () => {
    const listed = text.split("\n").flatMap((line) => /^\| \S+ \| 升級 \| 腳手架 \S+ → (\S+) \| (\d+) 項：(?:[^|]*\|){7}$/.exec(line) ?? []);
    expect(listed.length).toBeGreaterThan(0);
    const first = got.slice(0, 20).filter((e) => e.kind === "upgrade");
    expect(first.some((e) => e.count > 5 && e.items.length === e.count && e.stations !== null)).toBe(true);
  });

  it("四欄列、十欄列、壞列各至少一列", () => {
    expect(got.some((e) => e.kind === "raw")).toBe(true);
    // 四欄列沒有影響哪一站也沒有原話；十欄列有。
    expect(changes.some((e) => e.why !== null && e.what !== null && e.stations === null && e.quote === null)).toBe(true);
    expect(changes.some((e) => e.stations !== null && e.quote !== null && e.links.length > 0)).toBe(true);
  });

  it("有一列的路徑與原話很長", () => {
    expect(changes.some((e) => (e.files?.length ?? 0) > 120 && (e.quote?.length ?? 0) > 120)).toBe(true);
  });

  it("有一列四個細節與影響哪一站都沒記，也沒有來源", () => {
    expect(
      changes.some(
        (e) =>
          e.title !== null &&
          e.why === null &&
          e.what === null &&
          e.quote === null &&
          e.files === null &&
          e.stations === null &&
          e.links.length === 0,
      ),
    ).toBe(true);
  });

  // 篩選要用的幾列。規則見 specs/outer-loop-filters/design.md 第 6 節 B1。排在前 20 筆之後，原本的前 20 筆才不會變。
  it("影響哪一站寫「七站」「全部」「驗證站」「對話」的各一列，排在前 20 筆之後", () => {
    for (const stations of ["七站", "全部", "驗證站", "對話"]) {
      const rows = changes.filter((e) => e.stations === stations);
      expect(rows, stations).toHaveLength(1);
      expect(got.indexOf(rows[0]!), stations).toBeGreaterThanOrEqual(20);
    }
  });

  it("有一列只有內容含某個英文詞（大小寫混寫）、標題不含，排在前 20 筆之後", () => {
    const has = (s: string | null) => (s ?? "").toLowerCase().includes("webkit");
    const hit = got.filter((e) => has(JSON.stringify(e)));
    expect(hit).toHaveLength(1);
    const row = changes.find((e) => e === hit[0])!;
    expect(has(row.title)).toBe(false);
    expect(row.what).toContain("WebKit");
    expect(got.indexOf(row)).toBeGreaterThanOrEqual(20);
  });

  it("有 \\| 與像網頁標籤的字", () => {
    expect(text).toContain("\\|");
    const words = changes.flatMap((e) => [e.title, e.why, e.what, e.quote]).join("\n");
    expect(words).toContain(" | ");
    expect(words).toMatch(/<[a-z]+>/);
  });
});
