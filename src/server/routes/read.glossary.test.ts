import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { createSeedSource } from "../source/seed.ts";
import type { ReadSource } from "../source/types.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const PORT = 4873;
const HOST = `127.0.0.1:${PORT}`;
const table = loadDispatchTable(ROOT);

function make(source: "seed" | "github", glossaryDir: string = ROOT) {
  return createApp({
    port: PORT,
    repo: "a/b",
    source,
    hasCredential: () => false,
    webRoot: "/nonexistent",
    reader: createSeedSource(join(ROOT, "seed")) as ReadSource,
    glossaryDir,
    line: { table, account: "seed-owner", dispatchRecords: () => ({}), traces: () => ({ get: () => [] }) },
  });
}

async function get(app: ReturnType<typeof make>, query = ""): Promise<Record<string, unknown>> {
  const res = await app.request(`/api/glossary${query}`, { headers: { Host: HOST } });
  return (await res.json()) as Record<string, unknown>;
}

describe("合約宣告登記了關鍵詞順序固定的預覽情境", () => {
  it("scenarios 有一列 from 是 specs/tip-random-order/，how 含 seed-tip-order=fixed", () => {
    const contract = JSON.parse(readFileSync(join(ROOT, ".factory/contract.json"), "utf8")) as {
      preview: { scenarios: { name: string; how: string; from: string }[] };
    };
    const mine = contract.preview.scenarios.filter((s) => s.from === "specs/tip-random-order/");
    expect(mine).toHaveLength(1);
    expect(mine[0]!.how).toContain("seed-tip-order=fixed");
    // 詞只在讀取畫面上。預覽預設不放慢，要自己帶參數才停得住。
    expect(mine[0]!.how).toContain("seed-load-slow=3000");
  });
});

describe("GET /api/glossary 的 tip_order", () => {
  it("seed 模式帶 fixed：回應有 tip_order: fixed", async () => {
    const body = await get(make("seed"), "?seed-tip-order=fixed");
    expect(body.status).toBe("ok");
    expect(body.tip_order).toBe("fixed");
  });

  it("seed 模式帶別的值或沒帶：沒有 tip_order", async () => {
    expect("tip_order" in (await get(make("seed"), "?seed-tip-order=random"))).toBe(false);
    expect("tip_order" in (await get(make("seed"), "?seed-tip-order=FIXED"))).toBe(false);
    expect("tip_order" in (await get(make("seed")))).toBe(false);
  });

  it("github 模式帶 fixed 也沒有", async () => {
    expect("tip_order" in (await get(make("github"), "?seed-tip-order=fixed"))).toBe(false);
  });

  it("unreadable 沒有", async () => {
    const body = await get(make("seed", join(ROOT, "no-such-dir")), "?seed-tip-order=fixed");
    expect(body.status).toBe("unreadable");
    expect("tip_order" in body).toBe(false);
  });

  it("entries 的內容與順序不受參數影響", async () => {
    const plain = await get(make("seed"));
    const fixed = await get(make("seed"), "?seed-tip-order=fixed");
    expect(fixed.entries).toEqual(plain.entries);
    expect(fixed.missing).toEqual(plain.missing);
  });
});
