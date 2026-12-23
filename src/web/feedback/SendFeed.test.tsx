// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { useSend } from "../actions/common.tsx";
import { OK_MS, orderRows, reduceFeed, SendFeedProvider, useSendFeed, type SendEntry } from "./SendFeed.tsx";
import { RowLockProvider } from "./useRowLock.ts";

const entry = (id: number, actionKey: string, status: SendEntry["status"] = "sent"): SendEntry => ({
  id,
  task: 1,
  actionKey,
  label: "核准",
  status,
  at: id,
});

describe("reduceFeed", () => {
  it("失敗排最上面，其餘新的在上，sent 不進卡", () => {
    let s: SendEntry[] = [];
    s = reduceFeed(s, { type: "begin", entry: entry(1, "a") });
    s = reduceFeed(s, { type: "begin", entry: entry(2, "b") });
    s = reduceFeed(s, { type: "begin", entry: entry(3, "c") });
    s = reduceFeed(s, { type: "settle", id: 1, ok: false, reason: "壞了" });
    s = reduceFeed(s, { type: "settle", id: 2, ok: true });
    expect(orderRows(s).map((e) => e.id)).toEqual([1, 2]);
  });

  it("同一個 actionKey 的新失敗取代舊的", () => {
    let s: SendEntry[] = [];
    s = reduceFeed(s, { type: "begin", entry: entry(1, "a") });
    s = reduceFeed(s, { type: "settle", id: 1, ok: false, reason: "x" });
    s = reduceFeed(s, { type: "begin", entry: entry(2, "a") });
    expect(s.map((e) => e.id)).toEqual([2]);
  });

  it("dismiss 只移一列", () => {
    let s: SendEntry[] = [entry(1, "a", "fail"), entry(2, "b", "fail")];
    s = reduceFeed(s, { type: "remove", id: 1 });
    expect(s.map((e) => e.id)).toEqual([2]);
  });
});

let root: Root | null = null;
beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

function Btn({ name, group = "g" }: { name: string; group?: string }): ReactNode {
  const { pending, locked, send } = useSend(() => {}, { task: 1, actionKey: `1:${name}`, label: name, group });
  return (
    <button id={name} disabled={locked} onClick={() => void send("/api/x", {})}>
      {pending ? "✓ 已送出" : name}
    </button>
  );
}

function Rows(): ReactNode {
  const feed = useSendFeed();
  return <output id="rows">{feed.rows().map((e) => `${e.status}:${e.actionKey}`).join(",")}</output>;
}

function mount(): void {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  act(() => {
    root?.render(
      <SendFeedProvider>
        <RowLockProvider>
          <Btn name="a" />
          <Btn name="b" />
          <Rows />
        </RowLockProvider>
      </SendFeedProvider>,
    );
  });
}

const text = (id: string): string => document.getElementById(id)?.textContent ?? "";
const click = (id: string): void => {
  act(() => {
    (document.getElementById(id) as HTMLButtonElement).click();
  });
};

function deferredFetch(): { fetch: ReturnType<typeof vi.fn>; reply: (ok: boolean) => Promise<void> } {
  let resolve: (r: Response) => void = () => {};
  const f = vi.fn(() => new Promise<Response>((r) => (resolve = r)));
  return {
    fetch: f,
    reply: async (ok) => {
      await act(async () => {
        resolve(new Response(JSON.stringify(ok ? { ok: true } : { ok: false, error: "壞了" }), { status: 200 }));
      });
    },
  };
}

describe("useSend 帶 meta", () => {
  it("按下去同一個 tick 是已送出，同組其他按鈕 disabled，結果回來之前沒有結果字樣", async () => {
    const d = deferredFetch();
    vi.stubGlobal("fetch", d.fetch);
    mount();
    click("a");
    expect(text("a")).toBe("✓ 已送出");
    expect((document.getElementById("b") as HTMLButtonElement).disabled).toBe(true);
    expect((document.getElementById("a") as HTMLButtonElement).disabled).toBe(false);
    expect(text("a")).not.toContain("已核准");
    expect(text("rows")).toBe("");
    await d.reply(true);
  });

  it("失敗後回到可按，失敗列在紀錄裡", async () => {
    const d = deferredFetch();
    vi.stubGlobal("fetch", d.fetch);
    mount();
    click("a");
    await d.reply(false);
    expect(text("a")).toBe("a");
    expect((document.getElementById("b") as HTMLButtonElement).disabled).toBe(false);
    expect(text("rows")).toBe("fail:1:a");
  });

  it("成功列 5 秒後移除；一次成功動作只打一次請求", async () => {
    vi.useFakeTimers();
    const d = deferredFetch();
    vi.stubGlobal("fetch", d.fetch);
    mount();
    click("a");
    await d.reply(true);
    expect(text("rows")).toBe("ok:1:a");
    await act(async () => {
      vi.advanceTimersByTime(OK_MS);
    });
    expect(text("rows")).toBe("");
    expect(d.fetch).toHaveBeenCalledTimes(1);
  });
});

describe("useSend 沒給 meta", () => {
  it("行為跟以前一樣：不登記、不鎖", async () => {
    const d = deferredFetch();
    vi.stubGlobal("fetch", d.fetch);
    function Plain(): ReactNode {
      const { error, send } = useSend(() => {});
      return <button id="p" onClick={() => void send("/api/x", {})}>{error ?? "p"}</button>;
    }
    const host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    act(() => {
      root?.render(
        <SendFeedProvider>
          <Plain />
          <Rows />
        </SendFeedProvider>,
      );
    });
    click("p");
    await d.reply(false);
    expect(text("p")).toBe("壞了");
    expect(text("rows")).toBe("");
  });
});
