import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { RelationsResponse, Task } from "../shared/model.ts";
import { blockerState, waitingOn } from "../shared/waiting-on.ts";
import { createApp } from "./app.ts";
import { createLineContext } from "./main.ts";
import { createSeedSource } from "./source/seed.ts";

// station-drawer-card 子任務 1：預覽初始資料要造出抽屜裡原本走不到的三種說明。
// 與畫面用同一份判斷：任務清單與關係走 API，再交給 waitingOn。
const ROOT = resolve(import.meta.dirname, "..", "..");
const HOST = "127.0.0.1:4876";

const SPAWNING = 9880;
const MERGING = 9883;
const CHILDREN = 9885;

async function load() {
  const app = createApp({
    port: 4876,
    repo: "a/b",
    source: "seed",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    reader: createSeedSource(join(ROOT, "seed")),
    line: createLineContext({ source: "seed", local_path: ROOT }, ROOT),
  });
  const get = (path: string) => app.request(path, { headers: { Host: HOST } });
  const { tasks } = (await (await get("/api/tasks")).json()) as { tasks: Task[] };
  const rel = (await (await get("/api/relations")).json()) as RelationsResponse;
  const input = { phase: "loaded" as const, status: rel.status, relations: rel.relations };
  const by = (n: number): Task => {
    const t = tasks.find((x) => x.number === n);
    if (t === undefined) throw new Error(`seed 沒有 #${n}`);
    return t;
  };
  const viewOf = (n: number) => waitingOn(by(n), input, tasks);
  const stateOf = (n: number) => blockerState(n, input, tasks).state;
  return { by, viewOf, stateOf };
}

describe("seed 的 station-drawer-card 情境", () => {
  it("#9880 在規格框，在等規格站補開子任務 2/5", async () => {
    const { by, viewOf } = await load();
    expect(by(SPAWNING).place?.box).toBe("規格");
    expect(viewOf(SPAWNING)).toEqual({ kind: "spawning", got: 2, blocks: 5 });
  });

  it("#9883 在規格框，子任務都關了、在等合併", async () => {
    const { by, viewOf } = await load();
    expect(by(MERGING).place?.box).toBe("規格");
    expect(viewOf(MERGING)).toEqual({ kind: "merging" });
  });

  it("#9885 在規格框，四筆開著的子任務：列三筆、另 1 筆，四筆狀態各不同", async () => {
    const { by, viewOf, stateOf } = await load();
    expect(by(CHILDREN).place?.box).toBe("規格");
    const view = viewOf(CHILDREN);
    expect(view.kind).toBe("children");
    if (view.kind !== "children") return;
    expect(view.open.map((c) => c.number)).toEqual([9886, 9887, 9888]);
    expect(view.more).toBe(1);
    expect([9886, 9887, 9888, 9889].map(stateOf)).toEqual(["running", "waiting", "holding", "queued"]);
  });

  // 規格框在驗證站的寬度只畫得下兩張。沒分級的排在最後，卡會收進「＋N 筆」，拍不到。
  it("三筆主任務帶等級，排得到規格框的前面", async () => {
    const { by } = await load();
    expect([SPAWNING, MERGING, CHILDREN].map((n) => by(n).severity.level)).toEqual(["normal", "normal", "normal"]);
  });

  // design「要看的／開哪一站、看哪一筆」那張表：情境寫的站要跟資料落在的框一樣。
  it("情境裡指名的任務落在情境寫的那一框", async () => {
    const { by } = await load();
    const table: [number, string][] = [
      [109, "審查關卡"], [9200, "實作"], [1303, "規格"], [263, "待裁決"], [262, "待裁決"], [310, "待裁決"],
      [9714, "實作"], [302, "實作"], [811, "規格"], [812, "實作"], [108, "驗證"], [260, "異常"],
    ];
    expect(table.map(([n]) => [n, by(n).place?.box])).toEqual(table);
  });
});

describe("contract.json：station-drawer-card 的預覽情境", () => {
  it("有一條「站的抽屜：每一種說明」，how 寫到每一筆任務與每一個網址參數", () => {
    const contract = JSON.parse(readFileSync(join(ROOT, ".factory", "contract.json"), "utf8")) as { preview: { scenarios: { name: string; how: string; from: string }[] } };
    const mine = contract.preview.scenarios.filter((s) => s.from === "specs/station-drawer-card/");
    expect(mine.map((s) => s.name)).toEqual(["站的抽屜：每一種說明"]);
    const how = mine[0]!.how;
    const wanted = [
      "#109", "#9200", "#1303", "#263", "#262", "#310", "#9714", "#302", "#9880", "#9883", "#9885", "#811", "#812", "#108", "#260",
      "?seed-fail=relations", "?seed-relations-slow=4000", "?seed-queue-slow=30000&seed-poll-ms=60000",
    ];
    expect(wanted.filter((w) => !how.includes(w))).toEqual([]);
  });
});
