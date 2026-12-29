import { describe, expect, it, vi } from "vitest";
import { installSeedTasks } from "./seedTasks.ts";

const ORIGIN = "http://127.0.0.1:4870";

function setup(href: string) {
  const real = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response("ok"));
  const target = { fetch: real as unknown as typeof fetch };
  const page = { href };
  installSeedTasks({ target, page });
  // 最後一次真的送出去的網址。
  const sent = (): URL => {
    const input = real.mock.calls.at(-1)![0];
    return new URL(input instanceof Request ? input.url : String(input), ORIGIN);
  };
  return { real, target, page, sent };
}

describe("網頁帶上 seed-tasks 清單", () => {
  it("同源的 /api/ 請求接上同一個值", async () => {
    const { target, sent } = setup(`${ORIGIN}/?seed-tasks=9701,9702#/task/9701`);
    for (const input of ["/api/load", `${ORIGIN}/api/load`, new URL("/api/load", ORIGIN), new Request(`${ORIGIN}/api/load`)]) {
      await target.fetch(input);
      expect(sent().origin).toBe(ORIGIN);
      expect(sent().pathname).toBe("/api/load");
      expect(sent().searchParams.getAll("seed-tasks")).toEqual(["9701,9702"]);
    }
  });

  it("原有的查詢參數原樣留著", async () => {
    const { target, sent } = setup(`${ORIGIN}/?seed-tasks=9701`);
    await target.fetch("/api/poll?open=1,2&seed-fail=specs,traces");
    expect(sent().search).toBe("?open=1,2&seed-fail=specs,traces&seed-tasks=9701");
  });

  it("本來就帶了的不重複接", async () => {
    const { target, sent } = setup(`${ORIGIN}/?seed-tasks=9701`);
    await target.fetch("/api/load?seed-tasks=9701");
    expect(sent().searchParams.getAll("seed-tasks")).toEqual(["9701"]);
  });

  it("方法、內文與 signal 照傳", async () => {
    const { real, target } = setup(`${ORIGIN}/?seed-tasks=9701`);
    const init = { method: "POST", body: "{}", signal: new AbortController().signal };
    await target.fetch("/api/dispatch/run", init);
    expect(real.mock.calls[0]![1]).toBe(init);

    await target.fetch(new Request(`${ORIGIN}/api/tasks`, { method: "POST", body: '{"a":1}' }));
    const request = real.mock.calls[1]![0] as Request;
    expect(request.method).toBe("POST");
    expect(await request.text()).toBe('{"a":1}');
  });

  it("其他網址不動", async () => {
    const { real, target } = setup(`${ORIGIN}/?seed-tasks=9701`);
    const others = ["/assets/app.js", "/showcase/api/load", "https://example.com/api/load", "http://127.0.0.1:4871/api/load"];
    for (const input of others) {
      await target.fetch(input);
      expect(real.mock.calls.at(-1)![0]).toBe(input);
    }
  });

  it("只改 # 後面之後照樣接上", async () => {
    const { target, page, sent } = setup(`${ORIGIN}/?seed-tasks=9701#/task/9701`);
    page.href = `${ORIGIN}/?seed-tasks=9701#/`;
    await target.fetch("/api/tasks/9701/runs");
    expect(sent().searchParams.get("seed-tasks")).toBe("9701");
  });

  it("頁面網址沒帶時不包 fetch", () => {
    const { real, target } = setup(`${ORIGIN}/?seed-fail=specs#/task/9701`);
    expect(target.fetch).toBe(real);
  });

  it("seed-outer 一樣帶上", async () => {
    const { target, sent } = setup(`${ORIGIN}/?seed-outer=decide#/`);
    await target.fetch("/api/outer-loop");
    expect(sent().search).toBe("?seed-outer=decide");
  });

  it("兩個都有就兩個都帶，本來就帶了的那一個不重複接", async () => {
    const { target, sent } = setup(`${ORIGIN}/?seed-tasks=9701&seed-outer=done`);
    await target.fetch("/api/load?seed-outer=done");
    expect(sent().search).toBe("?seed-outer=done&seed-tasks=9701");
  });

  // 寫在 # 後面的不算：server 只認查詢參數。
  it("參數寫在 # 後面時不包 fetch", () => {
    const { real, target } = setup(`${ORIGIN}/#/task/9701?seed-tasks=9701`);
    expect(target.fetch).toBe(real);
  });
});
