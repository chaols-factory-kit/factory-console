// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { parseRoute } from "../route.ts";
import { pageOfRoute, sendPageOpen } from "./record.ts";

afterEach(() => vi.unstubAllGlobals());

// specs/page-opens/design.md 6.1 那張表，一列一種路由：網址、手機外殼記什麼、電腦外殼記什麼。
const TABLE: [string, string | null, string | null][] = [
  ["#/task/12", "waiting", "task"],
  ["#/m/task/12", "task", "line"],
  ["#/", "waiting", "line"],
  ["#/m/line", "line", "line"],
  ["#/m", "waiting", "line"],
  ["#/m/answer/12", "decide", "line"],
  ["#/m/review/12", "decide", "line"],
  ["#/m/verify/12", "decide", "line"],
  ["#/m/spec/demo", "decide", "line"],
  ["#/m/wont-do/12", "decide", "line"],
  ["#/done", "waiting", "done"],
  ["#/m/done", "done", "line"],
  ["#/update-log", "waiting", "update-log"],
  ["#/m/specs", "update-log", "line"],
  ["#/update-log/12", "waiting", "update-log-item"],
  ["#/m/specs/demo", "spec", "line"],
  ["#/usage", "waiting", "usage"],
  ["#/learn", "waiting", "learn"],
  ["#/m/learn", "learn", "line"],
  ["#/outer-loop-log", "waiting", "factory-log"],
  ["#/m/outer-loop-log", "factory-log", "line"],
  ["#/outer-loop", "waiting", "outer-loop"],
  ["#/m/outer-loop", "outer-loop", "line"],
  ["#/scaffold-diff", "waiting", "scaffold-diff"],
  ["#/m/scaffold-diff", "scaffold-diff", "line"],
  ["#/m/more", "more", "line"],
  ["#/m/new-task", "new-task", "line"],
  ["#/m/dispatch", "dispatch", "line"],
  ["#/m/page-opens", "page-opens", "line"],
  ["#/specs/demo", "waiting", null],
];

const kind = (hash: string, mobile: boolean): string | null => pageOfRoute(parseRoute(hash), mobile)?.kind ?? null;
const id = (hash: string, mobile = false): string | undefined => pageOfRoute(parseRoute(hash), mobile)?.id;

describe("pageOfRoute：照畫面實際畫的那一頁", () => {
  it.each(TABLE)("%s：手機 %s、電腦 %s", (hash, mobile, desktop) => {
    expect(kind(hash, true)).toBe(mobile);
    expect(kind(hash, false)).toBe(desktop);
  });

  it("換一筆就是另一個 id：任務頁、更新日誌內頁、規格頁、做決定的頁", () => {
    expect(id("#/task/1")).not.toBe(id("#/task/2"));
    expect(id("#/m/task/1", true)).not.toBe(id("#/m/task/2", true));
    expect(id("#/update-log/1")).not.toBe(id("#/update-log/2"));
    expect(id("#/m/specs/a", true)).not.toBe(id("#/m/specs/b", true));
    expect(id("#/m/answer/1", true)).not.toBe(id("#/m/answer/2", true));
    expect(id("#/m/answer/1", true)).not.toBe(id("#/m/review/1", true));
  });

  it("同一頁裡的站、執行紀錄、完整歷史、位置、課、篩選不進 id", () => {
    const task = id("#/task/1");
    for (const hash of ["#/task/1/spec", "#/task/1/run/2", "#/task/1/history", "#/task/1?focus=x"]) expect(id(hash)).toBe(task);
    expect(id("#/m/task/1/history", true)).toBe(id("#/m/task/1", true));
    expect(id("#/learn/gate")).toBe(id("#/learn"));
    expect(id("#/update-log?q=x")).toBe(id("#/update-log"));
  });
});

describe("sendPageOpen", () => {
  it("POST 兩個固定欄位，離開頁面也送得完", () => {
    const fetch = vi.fn(async () => new Response(null, { status: 204 }));
    vi.stubGlobal("fetch", fetch);
    sendPageOpen("mobile", "line");
    expect(fetch).toHaveBeenCalledWith("/api/page-open", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ device: "mobile", page: "line" }),
      keepalive: true,
    });
  });

  it("送失敗（拒絕或直接丟錯）都不往外丟", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new Error("斷線");
    });
    expect(() => sendPageOpen("desktop", "task")).not.toThrow();
    vi.stubGlobal("fetch", () => {
      throw new Error("直接丟");
    });
    expect(() => sendPageOpen("desktop", "task")).not.toThrow();
    await new Promise((r) => setTimeout(r, 0));
  });

  it("展示版不送", async () => {
    vi.resetModules();
    vi.doMock("../showcase/flag.ts", () => ({ SHOWCASE: true }));
    const fetch = vi.fn(async () => new Response(null));
    vi.stubGlobal("fetch", fetch);
    const showcase = await import("./record.ts");
    showcase.sendPageOpen("desktop", "task");
    expect(fetch).not.toHaveBeenCalled();
    vi.doUnmock("../showcase/flag.ts");
    vi.resetModules();
  });
});

describe("main.tsx", () => {
  it("把送出的函式交給 App：沒傳的話整個控制台都不記", () => {
    const src = readFileSync(join(import.meta.dirname, "..", "main.tsx"), "utf8");
    expect(src).toMatch(/import \{ sendPageOpen \} from "\.\/page-opens\/record\.ts";/);
    expect(src).toMatch(/<App recordOpen=\{sendPageOpen\} \/>/);
  });
});
