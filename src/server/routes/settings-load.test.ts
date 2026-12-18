import { Hono } from "hono";
import { describe, expect, it } from "vitest";
import type { GateSettings, PageLoadEvent } from "../../shared/model.ts";
import { readSettings } from "../settings/read.ts";
import type { ReadSource } from "../source/types.ts";
import { SIM_PAGE_FAIL } from "./stream-load.ts";
import { registerSettingsLoadRoutes } from "./settings-load.ts";

type Ev = PageLoadEvent<GateSettings>;

const GATES = JSON.stringify({
  gates: [{ id: "review", name: "審查：看風險說明" }],
  presets: [{ id: "engineer", label: "fac-gate-engineer", name: "工程師", gates: { review: "stop" } }],
});
const FACTORY = JSON.stringify({ dispatch: { parallel: 3, gates: { review: "stop" } } });

function reader(over: Partial<ReadSource> = {}): { r: ReadSource; reads: string[] } {
  const reads: string[] = [];
  const r = {
    async readDefaultBranchFile(path: string) {
      reads.push(path);
      return { content: path.endsWith("gates.json") ? GATES : FACTORY, sha: "s-" + path };
    },
    ...over,
  } as unknown as ReadSource;
  return { r, reads };
}

function appOf(rd: ReadSource | undefined, source?: "seed" | "github"): Hono {
  const app = new Hono();
  registerSettingsLoadRoutes(app, { reader: rd, source });
  return app;
}

async function events(app: Hono, qs = ""): Promise<Ev[]> {
  const res = await app.request(`/api/settings/load${qs}`);
  expect(res.headers.get("Content-Type")).toContain("application/x-ndjson");
  return (await res.text())
    .split("\n")
    .filter((l) => l !== "")
    .map((l) => JSON.parse(l) as Ev);
}

const results = (ev: Ev[]) => ev.filter((e): e is Extract<Ev, { type: "result" }> => e.type === "result");

describe("GET /api/settings/load", () => {
  it("gates、factory 同時開始、各自 done，結尾恰一行 result", async () => {
    const { r } = reader();
    const ev = await events(appOf(r));
    expect(ev.slice(0, 2)).toEqual([
      { type: "run", key: "gates" },
      { type: "run", key: "factory" },
    ]);
    expect(ev.filter((e) => e.type === "done")).toEqual([
      { type: "done", key: "gates", total: null },
      { type: "done", key: "factory", total: null },
    ]);
    expect(results(ev)).toHaveLength(1);
    expect(ev[ev.length - 1]?.type).toBe("result");
    expect(ev.some((e) => e.type === "fail")).toBe(false);
  });

  it("result.body 與原路由的 readSettings 逐欄相等", async () => {
    const { r } = reader();
    const ev = await events(appOf(r));
    expect(results(ev)[0]!.body).toEqual(await readSettings(r));
  });

  it("seed-factory 照原路由放行：seed 模式帶 variant 給來源，github 模式不看", async () => {
    const seen: (string | undefined)[] = [];
    const { r } = reader({
      async readDefaultBranchFile(path: string, variant?: string) {
        seen.push(variant);
        return { content: path.endsWith("gates.json") ? GATES : FACTORY, sha: "x" };
      },
    });
    await events(appOf(r, "seed"), "?seed-factory=custom");
    expect(seen).toEqual(["custom", "custom"]);
    seen.length = 0;
    await events(appOf(r, "github"), "?seed-factory=custom");
    expect(seen).toEqual([undefined, undefined]);
  });

  it("讀檔失敗不送 fail，result 帶與原路由相同的失敗結果", async () => {
    const { r } = reader({
      async readDefaultBranchFile() {
        throw Object.assign(new Error("Not Found"), { status: 404 });
      },
    });
    const ev = await events(appOf(r));
    expect(ev.some((e) => e.type === "fail")).toBe(false);
    const body = results(ev)[0]!.body;
    expect(body.status).toBe("unreadable");
    expect(body).toEqual(await readSettings(r));
  });

  it("沒有憑證、讀取來源不能讀設定：兩項各 done，result 帶原路由的文字", async () => {
    for (const rd of [undefined, {} as ReadSource]) {
      const ev = await events(appOf(rd));
      expect(ev.filter((e) => e.type === "done")).toHaveLength(2);
      expect(ev.some((e) => e.type === "fail")).toBe(false);
      expect(results(ev)[0]!.body).toEqual(await readSettings(rd));
    }
    expect(results(await events(appOf(undefined)))[0]!.body.error).toContain("沒有憑證，讀不到");
    expect(results(await events(appOf({} as ReadSource)))[0]!.body.error).toContain("讀不了設定");
  });

  it("seed-page-fail=gates 時 gates 送 fail，沒有 result", async () => {
    const { r } = reader();
    const ev = await events(appOf(r, "seed"), "?seed-page-fail=gates");
    expect(ev).toContainEqual({ type: "fail", key: "gates", reason: SIM_PAGE_FAIL });
    expect(results(ev)).toHaveLength(0);
  });

  it("seed-page-fail 在 github 模式不看", async () => {
    const { r } = reader();
    const ev = await events(appOf(r, "github"), "?seed-page-fail=gates");
    expect(ev.some((e) => e.type === "fail")).toBe(false);
    expect(results(ev)).toHaveLength(1);
  });

  it("請求預算：readDefaultBranchFile 至多兩次", async () => {
    const { r, reads } = reader();
    await events(appOf(r));
    expect(reads.length).toBeLessThanOrEqual(2);
    expect(reads.sort()).toEqual([".factory/factory.json", ".factory/gates.json"]);
  });
});
