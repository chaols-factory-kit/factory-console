import { describe, expect, it, vi } from "vitest";
import { ContainersRemovedError, fetchContainers, sendAction } from "./api.ts";

describe("fetchContainers 展示版", () => {
  const reply = (status: number, body: unknown): typeof fetch =>
    (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

  it("404 加 {removed} 丟 ContainersRemovedError", async () => {
    await expect(fetchContainers(1, { fetch: reply(404, { removed: "展示版不提供" }) })).rejects.toBeInstanceOf(ContainersRemovedError);
  });
  it("404 但內容不是 removed，照舊丟 HTTP 404", async () => {
    const e = await fetchContainers(1, { fetch: reply(404, { error: "x" }) }).catch((x: unknown) => x);
    expect(e).not.toBeInstanceOf(ContainersRemovedError);
    expect((e as Error).message).toBe("HTTP 404");
  });
  it("500 帶 removed 也不算，照舊丟 HTTP 500", async () => {
    const e = await fetchContainers(1, { fetch: reply(500, { removed: "展示版不提供" }) }).catch((x: unknown) => x);
    expect(e).not.toBeInstanceOf(ContainersRemovedError);
    expect((e as Error).message).toBe("HTTP 500");
  });
});

function run(fetchImpl: typeof fetch) {
  const states: boolean[] = [];
  const p = sendAction("/api/tasks", { a: 1 }, { fetch: fetchImpl, onPending: (b) => states.push(b) });
  return { p, states };
}

describe("web/api.ts", () => {
  it("同源、JSON；送出中先亮後滅；成功回成功", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ ok: true, url: "u" }), { status: 200 }));
    const { p, states } = run(f as unknown as typeof fetch);
    expect(await p).toEqual({ ok: true, url: "u" });
    expect(states).toEqual([true, false]);
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/tasks");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
    expect(init.body).toBe('{"a":1}');
  });
  it("頁面網址有 seed-action 就原樣加到請求網址；認不得的值與沒帶都不加", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const urls = async (search: string, path = "/api/tasks") => {
      f.mockClear();
      await sendAction(path, {}, { fetch: f as never, search });
      return (f.mock.calls[0] as unknown as [string])[0];
    };
    expect(await urls("?seed-action=ok")).toBe("/api/tasks?seed-action=ok");
    expect(await urls("?a=1&seed-action=slow")).toBe("/api/tasks?seed-action=slow");
    expect(await urls("?seed-action=fail", "/api/tasks/1/gate?x=1")).toBe("/api/tasks/1/gate?x=1&seed-action=fail");
    expect(await urls("?seed-tasks=9132&seed-action=queued", "/api/pulls/9824/merge")).toBe("/api/pulls/9824/merge?seed-action=queued");
    expect(await urls("?seed-action=enqueued", "/api/pulls/9824/merge")).toBe("/api/pulls/9824/merge?seed-action=enqueued");
    expect(await urls("?seed-action=evil")).toBe("/api/tasks");
    expect(await urls("")).toBe("/api/tasks");
  });
  it("不是同源的路徑不送", async () => {
    const f = vi.fn();
    for (const url of ["https://evil.example/x", "//evil.example/x", "api/tasks"]) {
      const r = await sendAction(url, {}, { fetch: f as never });
      expect(r.ok).toBe(false);
    }
    expect(f).not.toHaveBeenCalled();
  });
  it("HTTP 500 回失敗，帶狀態碼與原文", async () => {
    const { p, states } = run((async () => new Response("內部錯誤", { status: 500 })) as typeof fetch);
    const r = await p;
    expect(r).toMatchObject({ ok: false, status: 500 });
    expect(r.ok === false && r.error).toContain("內部錯誤");
    expect(states).toEqual([true, false]);
  });
  it("HTTP 不是 2xx 卻說成功：當失敗", async () => {
    const { p } = run((async () => new Response(JSON.stringify({ ok: true }), { status: 502 })) as typeof fetch);
    expect(await p).toMatchObject({ ok: false, status: 502 });
  });
  it("伺服器回 ok:false 原樣交出", async () => {
    const body = JSON.stringify({ ok: false, status: 422, error: "原文" });
    const { p } = run((async () => new Response(body, { status: 200 })) as typeof fetch);
    expect(await p).toEqual({ ok: false, status: 422, error: "原文" });
  });
  it("網路斷掉回失敗，送出中會熄掉", async () => {
    const { p, states } = run((async () => {
      throw new TypeError("Failed to fetch");
    }) as typeof fetch);
    expect((await p).ok).toBe(false);
    expect(states).toEqual([true, false]);
  });
  it("回應不是 JSON 回失敗，即使狀態是 200", async () => {
    const { p } = run((async () => new Response("<html>", { status: 200 })) as typeof fetch);
    expect((await p).ok).toBe(false);
  });
  it("回應是 JSON 但不是結果的形狀也回失敗", async () => {
    const { p } = run((async () => new Response("{}", { status: 200 })) as typeof fetch);
    expect((await p).ok).toBe(false);
  });
});
