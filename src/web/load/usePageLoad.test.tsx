// @vitest-environment jsdom
import { act, createElement, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { LoadKey, PageLoadEvent } from "../../shared/model.ts";
import { usePageLoad, type PageLoad } from "./usePageLoad.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

const roots: { root: Root; el: HTMLElement }[] = [];
let last: PageLoad<string>;
const KEYS: LoadKey[] = ["gates", "factory"];

function Probe(p: { url: string | null }): ReactNode {
  last = usePageLoad<string>(p.url, KEYS);
  return null;
}

// 一條可以手動送事件的串流。
function pipe(): { send: (e: PageLoadEvent<string>) => void; end: () => void; res: Response } {
  const enc = new TextEncoder();
  let ctl!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => (ctl = c) });
  return {
    send: (e) => ctl.enqueue(enc.encode(`${JSON.stringify(e)}\n`)),
    end: () => ctl.close(),
    res: new Response(body),
  };
}

const flush = async (): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
};
const tick = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

async function mount(url: string | null): Promise<(url: string | null) => Promise<void>> {
  const el = document.createElement("div");
  document.body.appendChild(el);
  const root = createRoot(el);
  roots.push({ root, el });
  await act(async () => root.render(createElement(Probe, { url })));
  return async (u) => {
    await act(async () => root.render(createElement(Probe, { url: u })));
  };
}

let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(() => {
  vi.useFakeTimers();
  fetchMock = vi.fn();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  for (const r of roots.splice(0)) {
    act(() => r.root.unmount());
    r.el.remove();
  }
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("usePageLoad", () => {
  it("1 秒內讀完，visible 一直是假；讀完後計時器被清掉", async () => {
    const p = pipe();
    fetchMock.mockResolvedValue(p.res);
    await mount("/api/x/load");
    await flush();
    expect(last.status).toBe("loading");
    expect(last.visible).toBe(false);
    p.send({ type: "run", key: "gates" });
    await tick(500);
    expect(last.visible).toBe(false);
    p.send({ type: "result", body: "內容" });
    await tick(10);
    expect(last.status).toBe("ready");
    expect(last.body).toBe("內容");
    expect(last.visible).toBe(false);
    expect(vi.getTimerCount()).toBe(0);
    await tick(2000);
    expect(last.visible).toBe(false);
  });

  it("超過 1 秒 visible 變真，進度來自事件", async () => {
    const p = pipe();
    fetchMock.mockResolvedValue(p.res);
    await mount("/api/x/load");
    await flush();
    p.send({ type: "run", key: "gates" });
    p.send({ type: "run", key: "factory" });
    p.send({ type: "done", key: "gates", total: null });
    await tick(999);
    expect(last.visible).toBe(false);
    await tick(2);
    expect(last.visible).toBe(true);
    expect(last.load?.lines.map((l) => l.state)).toEqual(["done", "run"]);
    expect(last.load?.lines.map((l) => l.key)).toEqual(KEYS);
  });

  it("失敗時 visible 立刻為真、LoadState.failed 為真、原因是原文", async () => {
    const p = pipe();
    fetchMock.mockResolvedValue(p.res);
    await mount("/api/x/load");
    await flush();
    p.send({ type: "run", key: "factory" });
    p.send({ type: "fail", key: "factory", reason: "預覽模擬的讀取失敗" });
    await tick(10);
    expect(last.status).toBe("failed");
    expect(last.visible).toBe(true);
    expect(last.reason).toBe("預覽模擬的讀取失敗");
    expect(last.load?.failed).toBe(true);
    expect(last.load?.lines.find((l) => l.key === "factory")?.reason).toBe("預覽模擬的讀取失敗");
    expect(vi.getTimerCount()).toBe(0);
  });

  it("http-fail 當成失敗", async () => {
    fetchMock.mockResolvedValue(new Response("壞", { status: 500 }));
    await mount("/api/x/load");
    await flush();
    expect(last.status).toBe("failed");
    expect(last.reason).toBe("讀取失敗：500 壞");
    expect(last.visible).toBe(true);
    expect(last.load?.failed).toBe(true);
    expect(last.load?.lines.some((l) => l.state === "fail")).toBe(true);
  });

  it("斷線當成失敗；已經收尾的不理", async () => {
    const p = pipe();
    fetchMock.mockResolvedValue(p.res);
    await mount("/api/x/load");
    await flush();
    p.send({ type: "run", key: "gates" });
    p.end();
    await tick(10);
    expect(last.status).toBe("failed");
    expect(last.reason).toContain("連線中斷");

    const q = pipe();
    fetchMock.mockResolvedValue(q.res);
    await mount("/api/y/load");
    await flush();
    q.send({ type: "result", body: "好" });
    q.end();
    await tick(10);
    expect(last.status).toBe("ready");
  });

  it("not-found 的狀態", async () => {
    const p = pipe();
    fetchMock.mockResolvedValue(p.res);
    await mount("/api/x/load");
    await flush();
    p.send({ type: "not-found" });
    await tick(10);
    expect(last.status).toBe("not-found");
    expect(last.visible).toBe(false);
    expect(last.reason).toBeNull();
  });

  it("retry 後回到 loading，秒數從 0 起算", async () => {
    const p = pipe();
    fetchMock.mockResolvedValueOnce(p.res);
    await mount("/api/x/load");
    await flush();
    p.send({ type: "fail", key: "gates", reason: "壞" });
    await tick(3000);
    expect(last.status).toBe("failed");
    const first = last.load!.startedAt;
    const again = pipe();
    fetchMock.mockResolvedValueOnce(again.res);
    await act(async () => last.retry());
    await flush();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(last.status).toBe("loading");
    expect(last.reason).toBeNull();
    expect(last.visible).toBe(false);
    expect(last.load!.startedAt).toBeGreaterThanOrEqual(first + 3000);
    expect(last.load!.failed).toBe(false);
  });

  it("離開時請求被中止，計時器清掉", async () => {
    const p = pipe();
    let signal: AbortSignal | undefined;
    fetchMock.mockImplementation((_u: string, init?: RequestInit) => {
      signal = init?.signal ?? undefined;
      return Promise.resolve(p.res);
    });
    await mount("/api/x/load");
    await flush();
    expect(signal?.aborted).toBe(false);
    const r = roots.pop()!;
    act(() => r.root.unmount());
    r.el.remove();
    expect(signal?.aborted).toBe(true);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("url 是 null 時不發請求", async () => {
    await mount(null);
    await flush();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(last.status).toBe("idle");
    expect(last.visible).toBe(false);
    expect(last.load).toBeNull();
  });
});
