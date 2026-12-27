import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { pendingGates } from "../shared/gate-notify.ts";
import { countByHandling } from "../shared/handling.ts";
import type { Task } from "../shared/model.ts";
import { waitingLine } from "../shared/waitingLine.ts";
import { createApp } from "./app.ts";
import { loadDispatchTable } from "./line/table.ts";
import { createLineContext } from "./main.ts";
import { createNotifyContext } from "./notify/context.ts";
import { deriveNotifications } from "./notify/derive.ts";
import { createSeedSource } from "./source/seed.ts";

// 預覽的 #9861 到 #9865（specs/no-screen-auto-mark/design.md 第 6 節 A 的表）。
// 與畫面用同一份判斷：任務走 API，設定與主任務走通知那一份 context。
const ROOT = resolve(import.meta.dirname, "..", "..");
const HOST = "127.0.0.1:4877";
const FIVE = [9861, 9862, 9863, 9864, 9865];
const NOW = "2026-12-04T12:00:00Z";

async function load() {
  const reader = createSeedSource(join(ROOT, "seed"));
  const app = createApp({
    port: 4877,
    repo: "a/b",
    source: "seed",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    reader,
    line: createLineContext({ source: "seed", local_path: ROOT }, ROOT),
  });
  const { tasks } = (await (await app.request("/api/tasks", { headers: { Host: HOST } })).json()) as { tasks: Task[] };
  const context = createNotifyContext(reader);
  const ctx = await context.handling(tasks, NOW);
  const parentOf = await context.parentOf(tasks, NOW);
  return { ctx, parentOf, five: tasks.filter((t) => FIVE.includes(t.number)) };
}

describe("預覽：沒有畫面的子任務，自動與親自", () => {
  it("五筆算出 3 筆自動、2 筆親自；分頁標題、鈴鐺、桌面通知同一個數字", async () => {
    const { ctx, parentOf, five } = await load();
    expect(five.map((t) => t.number).sort()).toEqual(FIVE);

    // 三個筆數。
    expect(countByHandling(five, ctx)).toEqual({ owner: 2, parked: 0, auto: 3 });
    // 分頁標題與桌面通知：都從 pendingGates 來。
    const gates = pendingGates(five, ctx);
    expect(gates.filter((g) => g.handling === "owner").map((g) => g.number)).toEqual([9864, 9865]);
    expect(gates.filter((g) => g.handling === "auto").map((g) => g.number)).toEqual([9861, 9862, 9863]);
    // 鈴鐺：自動的那幾筆不發「驗證」那一則。
    const bell = deriveNotifications({ tasks: five, now: NOW, table: loadDispatchTable(ROOT), parentOf, handling: ctx });
    expect(bell.filter((n) => n.to.type === "box" && n.to.box === "驗證關卡").map((n) => n.number).sort()).toEqual([9864, 9865]);
  });

  it("第三行：派工沒有給對得上的代號，卡片不寫第三行", async () => {
    const { five } = await load();
    for (const t of five.filter((x) => x.number <= 9863)) expect(waitingLine(t, "auto")).toBeNull();
  });
});
