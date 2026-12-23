import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { pullFileAnchor, type PullDetail, type PullDetailResponse } from "../../shared/pull-detail.ts";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { createSeedSource } from "../source/seed.ts";
import type { ReadSource } from "../source/types.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const HOST = "127.0.0.1:4875";
// #2470 的 PR 編號。第 3 塊（實作站接上）再把任務與 PR 連起來。
const SEED_PULL_2470 = 211;

function build(counts?: Record<number, number>) {
  const inner = createSeedSource(join(ROOT, "seed"));
  const reader: ReadSource = {
    ...inner,
    getPullDetail: async (n) => {
      if (counts) counts[n] = (counts[n] ?? 0) + 1;
      return inner.getPullDetail(n);
    },
  };
  return createApp({
    port: 4875, repo: "seed/example", source: "seed", hasCredential: () => false, webRoot: "/nonexistent", reader,
    line: { table: loadDispatchTable(ROOT), account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
  });
}

async function detail(app: ReturnType<typeof build>, task: number, query = ""): Promise<PullDetailResponse> {
  const res = await app.request(`/api/tasks/${task}/pull-detail${query}`, { headers: { Host: HOST } });
  expect(res.status).toBe(200);
  return (await res.json()) as PullDetailResponse;
}
const ok = (r: PullDetailResponse, i = 0): PullDetail => {
  const p = r.pulls[i];
  if (!p || p.status !== "ok") throw new Error("應該是 ok");
  return p;
};

describe("seed 的 PR 細節：八種情況各有一筆", () => {
  const app = build();

  it("1 長說明，有表格與程式碼區塊", async () => {
    const d = ok(await detail(app, 107));
    expect(d.body).toContain("|---|---|");
    expect(d.body).toContain("```");
    expect(d.files.length).toBeGreaterThan(0);
  });

  it("2 說明空", async () => {
    expect(ok(await detail(app, 108)).body).toBe("");
  });

  it("3 沒改檔案", async () => {
    const d = ok(await detail(app, 110));
    expect(d.body).not.toBe("");
    expect(d.files).toEqual([]);
  });

  it("4 檔案 100 個以上與長路徑，anchor 是路徑的 SHA-256", async () => {
    const d = ok(await detail(app, 113));
    expect(d.files.length).toBeGreaterThanOrEqual(100);
    expect(d.files.some((f) => f.path.length > 80)).toBe(true);
    for (const f of d.files) expect(f.anchor).toBe(pullFileAnchor(f.path));
  });

  it("5 被要求修改而有內文", async () => {
    const d = ok(await detail(app, 111), 0);
    expect(d.change_request?.body).not.toBe("");
    expect(d.change_request?.body).toBeTruthy();
  });

  it("6 被要求修改而沒內文", async () => {
    const d = ok(await detail(app, 308));
    expect(d.change_request).not.toBeNull();
    expect(d.change_request?.body).toBe("");
  });

  it("7 一筆任務兩個 PR，新的在上", async () => {
    const r = await detail(app, 258);
    expect(r.pulls.map((p) => p.number)).toEqual([207, 206]);
  });

  it("8 一個 PR 讀不到（?seed-fail=pull-detail），另一個照常", async () => {
    const r = await detail(app, 258, "?seed-fail=pull-detail");
    expect(r.pulls[0]).toMatchObject({ number: 207, status: "unreadable" });
    expect(r.pulls[1]).toMatchObject({ number: 206, status: "ok" });
  });
});

describe("seed 的 round_notes", () => {
  it("#2470 的 PR 回兩則，由舊到新；沒有的 PR 回空陣列", async () => {
    const src = createSeedSource(join(ROOT, "seed"));
    const d = await src.getPullDetail(SEED_PULL_2470);
    if (d.status !== "ok") throw new Error("應該是 ok");
    expect(d.round_notes).toHaveLength(2);
    expect(Date.parse(d.round_notes[0]!.at)).toBeLessThan(Date.parse(d.round_notes[1]!.at));
    for (const n of d.round_notes) expect(n.body.split("\n")[0]).toMatch(/^#+ 這一輪改了什麼/);
    const other = await src.getPullDetail(201);
    expect(other).toMatchObject({ status: "ok", round_notes: [] });
  });
});

describe("請求預算", () => {
  it("兩個 PR 的任務，getPullDetail 各 1 次；沒人呼叫路由就是 0 次", async () => {
    const counts: Record<number, number> = {};
    const app = build(counts);
    // 任務頁平常用的輪詢與清單：不會碰 pull-detail。
    await app.request("/api/tasks", { headers: { Host: HOST } });
    await app.request("/api/tasks/258", { headers: { Host: HOST } });
    expect(counts).toEqual({});
    await detail(app, 258);
    expect(counts).toEqual({ 206: 1, 207: 1 });
  });
});

describe("contract.json 的預覽情境", () => {
  it("是合法 JSON，有一條 from 為 implement-pr-body-files 而 how 含 seed-fail=pull-detail", () => {
    const contract = JSON.parse(readFileSync(join(ROOT, ".factory", "contract.json"), "utf8")) as {
      preview: { scenarios: { name: string; how: string; from: string }[] };
    };
    const hit = contract.preview.scenarios.filter(
      (s) => s.from === "specs/implement-pr-body-files/" && s.how.includes("seed-fail=pull-detail"),
    );
    expect(hit).toHaveLength(1);
  });
});
