import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { parseRoute } from "../route.ts";
import { walkOf } from "./Walked.tsx";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const seedDir = join(ROOT, "seed");
const HOST = "127.0.0.1:4870";

const app = createApp({
  port: 4870,
  repo: "seed/example",
  source: "seed",
  hasCredential: () => false,
  webRoot: "/nonexistent",
  reader: createSeedSource(seedDir),
  line: {
    table: loadDispatchTable(ROOT),
    account: "seed-owner",
    dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir })),
    traces: () => ({ get: () => [] }),
  },
});
const get = (p: string) => app.request(p, { headers: { Host: HOST } });
const tasks = ((await (await get("/api/tasks")).json()) as { tasks: Task[] }).tasks;

// 舊的三分頁任務頁拿掉之後，掛在它上面的畫面測試跟著刪了。新的任務頁測試在 task/ 底下。
// 這裡只留不經過那一頁的：路由，以及走過的路的純函式與樣式。

describe("路由（R4.1、R4.2）", () => {
  it("#/task/107 是編號 107；不合法的編號是 null", () => {
    expect(parseRoute("#/task/107")).toEqual({ page: "task", number: 107, raw: "107", station: null });
    expect(parseRoute("#/task/abc")).toMatchObject({ page: "task", number: null, raw: "abc" });
    expect(parseRoute("#/task/0")).toMatchObject({ number: null });
    expect(parseRoute("#/task/-3")).toMatchObject({ number: null });
    expect(parseRoute("#/task/1.5")).toMatchObject({ number: null });
    expect(parseRoute("#/task/")).toMatchObject({ number: null });
  });
  it("首頁與規格頁的路由照舊", () => {
    expect(parseRoute("")).toEqual({ page: "home" });
    expect(parseRoute("#/specs")).toEqual({ page: "update-log" });
    expect(parseRoute("#/specs/alpha")).toEqual({ page: "spec", name: "alpha" });
  });
});

describe("走過的路（R6.7–R6.9）", () => {
  it("seed 的 #112 退回過兩輪：重複出現的站帶 again", () => {
    expect(walkOf(tasks.find((x) => x.number === 112)!.line).map((s) => s.station + (s.again ? "*" : ""))).toEqual([
      "入口", "分辨", "實作", "審查", "驗證", "實作*", "審查*", "驗證*", "實作*",
    ]);
  });
  // #100：副標與站框疊在一起。Mantine 的 List 把 li 的行高壓住，站框的邊框溢出蓋到副標。
  it("站框那一排與副標之間有間距，每個項目有自己的行高", () => {
    const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");
    const rule = (sel: string) => css.match(new RegExp(`(?:^|\\n)${sel.replace(/\./g, "\\.")}\\s*\\{([^}]*)\\}`))?.[1] ?? "";
    expect(rule(".walked")).toMatch(/margin-top:\s*(?!0\b)\S+/);
    expect(rule(".walked-item")).toMatch(/line-height:\s*(?!0\b)\S+/);
  });
  it("順序：入口在最前面", () => {
    for (const t of tasks) expect(walkOf(t.line)[0]?.station, `#${t.number}`).toBe("入口");
  });
});
