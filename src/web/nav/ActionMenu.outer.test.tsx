// @vitest-environment jsdom
// 動作選單與手機更多頁的「啟動外迴圈」「工廠外迴圈」。specs/outer-loop-page 子任務 7.1。
import { readFileSync } from "node:fs";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { useDispatch } from "../dispatch/DispatchButton.tsx";
import { WithFeed } from "../feedback/WithFeed.tsx";
import { MobileMore } from "../mobile/MobileMore.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { ActionMenu } from "./ActionMenu.tsx";

beforeAll(() => {
  window.matchMedia ??= ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

beforeEach(() => {
  window.history.replaceState(null, "", "/#/");
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

const LAST = "2026-12-23T04:00:00Z";
const WITH_LAST = "上次 12-23，到期會自動跑";

interface Fx {
  read: () => Response | Promise<Response>;
  start: () => Response;
}

const json = (body: unknown, status = 200): Response => new Response(JSON.stringify(body), { status });
const view = (last_started: string | null, can_start: boolean) => () => json({ ok: true, view: { last_started, can_start } });

function stubFetch(over: Partial<Fx> = {}): { calls: string[]; posts: () => string[]; reads: () => number; fx: Fx } {
  const fx: Fx = { read: view(LAST, true), start: () => json({ ok: true }), ...over };
  const calls: string[] = [];
  vi.stubGlobal("fetch", async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    calls.push(`${init?.method ?? "GET"} ${url}`);
    if (url === "/api/outer-loop") return fx.read();
    if (url === "/api/outer-loop/start") return fx.start();
    if (url === "/api/dispatch") return json({ running: false, jobs: [], others: [], stderr: "" });
    return new Response("nope", { status: 500 });
  });
  return {
    calls,
    fx,
    posts: () => calls.filter((c) => c.startsWith("POST ")),
    reads: () => calls.filter((c) => c === "GET /api/outer-loop").length,
  };
}

function Desktop(): ReactNode {
  const dispatch = useDispatch();
  return <ActionMenu dispatch={dispatch} />;
}

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers forceColorScheme="light">
        <WithFeed>{node}</WithFeed>
      </Providers>,
    );
  });
  await act(async () => {});
  return host;
}

const click = async (el: Element | null | undefined): Promise<void> => {
  expect(el, "要點的東西不在畫面上").toBeTruthy();
  await act(async () => {
    (el as HTMLElement).click();
  });
  await act(async () => {});
};

const trigger = (): HTMLButtonElement => document.querySelector<HTMLButtonElement>('button[aria-haspopup="menu"]')!;
const items = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')];
const nameOf = (el: Element): string => el.querySelector("[data-name]")?.textContent ?? el.textContent ?? "";
const noteOf = (el: Element): string | null => el.querySelector("small")?.textContent ?? null;

// 兩個地方長得不一樣，用同一組測試。open 回傳找那兩項的方法。
const places = [
  {
    where: "電腦選單",
    open: async () => {
      await mount(<Desktop />);
      await click(trigger());
      return (name: string): HTMLElement | undefined => items().find((i) => nameOf(i) === name);
    },
  },
  {
    where: "手機更多頁",
    open: async () => {
      const host = await mount(<MobileMore />);
      return (name: string): HTMLElement | undefined => [...host.querySelectorAll<HTMLElement>(".m-more-item > a, .m-more-item > button")].find((i) => nameOf(i) === name);
    },
  },
];

describe.each(places)("$where的外迴圈兩項", ({ open }) => {
  it("上次跑過：小字寫日期與「到期會自動跑」，可以按，只讀一次", async () => {
    const s = stubFetch();
    const item = await open();
    expect(noteOf(item("啟動外迴圈")!)).toBe(WITH_LAST);
    expect(item("啟動外迴圈")!.getAttribute("aria-disabled")).not.toBe("true");
    expect(item("工廠外迴圈"), "有「工廠外迴圈」").toBeDefined();
    expect(s.reads()).toBe(1);
    expect(s.posts()).toEqual([]);
  });

  it("從來沒跑過：小字寫「還沒跑過」", async () => {
    stubFetch({ read: view(null, true) });
    const item = await open();
    expect(noteOf(item("啟動外迴圈")!)).toBe("還沒跑過");
  });

  it("上一次還沒收掉：不能按，按了不送", async () => {
    const s = stubFetch({ read: view(LAST, false) });
    const item = await open();
    expect(item("啟動外迴圈")!.getAttribute("aria-disabled")).toBe("true");
    await click(item("啟動外迴圈"));
    expect(s.posts()).toEqual([]);
    expect(window.location.hash).not.toContain("outer-loop");
  });

  it.each([
    ["讀取回失敗", () => json({ ok: false, reason: "任務清單讀不到" }), "讀不到外迴圈：任務清單讀不到"],
    ["路由回錯誤", () => new Response("壞了", { status: 500 }), "讀不到外迴圈：HTTP 500"],
  ])("%s：寫原因，不能按", async (_name, read, want) => {
    const s = stubFetch({ read });
    const item = await open();
    expect(noteOf(item("啟動外迴圈")!)).toBe(want);
    expect(item("啟動外迴圈")!.getAttribute("aria-disabled")).toBe("true");
    await click(item("啟動外迴圈"));
    expect(s.posts()).toEqual([]);
  });

  it("還沒讀到：不能按", async () => {
    const s = stubFetch({ read: () => new Promise<Response>(() => {}) });
    const item = await open();
    expect(item("啟動外迴圈")!.getAttribute("aria-disabled")).toBe("true");
    await click(item("啟動外迴圈"));
    expect(s.posts()).toEqual([]);
  });

  it("按「工廠外迴圈」不送任何事件", async () => {
    const s = stubFetch();
    const item = await open();
    await click(item("工廠外迴圈"));
    expect(s.posts()).toEqual([]);
  });
});

describe("送出啟動", () => {
  it.each([
    ["電腦選單", "#/outer-loop", places[0]!.open],
    ["手機更多頁", "#/m/outer-loop", places[1]!.open],
  ])("%s：送一次，成功後打開外迴圈頁", async (_where, hash, open) => {
    const s = stubFetch();
    const item = await open();
    await click(item("啟動外迴圈"));
    expect(s.posts()).toEqual(["POST /api/outer-loop/start"]);
    expect(window.location.hash).toBe(hash);
  });

  it.each(places)("$where：失敗寫原因，不打開外迴圈頁", async ({ open }) => {
    stubFetch({ start: () => json({ ok: false, error: "已經在跑" }, 500) });
    const item = await open();
    await click(item("啟動外迴圈"));
    expect(document.body.textContent).toContain("已經在跑");
    expect(window.location.hash).not.toContain("outer-loop");
  });

  it("手機連按兩下只送一次", async () => {
    let done: (r: Response) => void = () => {};
    const s = stubFetch({ start: () => new Promise<Response>((r) => (done = r)) as unknown as Response });
    const item = await places[1]!.open();
    await click(item("啟動外迴圈"));
    await click(item("啟動外迴圈"));
    expect(s.posts()).toHaveLength(1);
    await act(async () => done(json({ ok: true })));
  });

  it("電腦：送出中再打開選單，不能按第二次", async () => {
    let done: (r: Response) => void = () => {};
    const s = stubFetch({ start: () => new Promise<Response>((r) => (done = r)) as unknown as Response });
    const item = await places[0]!.open();
    await click(item("啟動外迴圈"));
    await click(trigger());
    expect(item("啟動外迴圈")!.getAttribute("aria-disabled")).toBe("true");
    await click(item("啟動外迴圈"));
    expect(s.posts()).toHaveLength(1);
    await act(async () => done(json({ ok: true })));
  });
});

describe("電腦選單", () => {
  it("「工廠外迴圈」打開這一頁、收起選單", async () => {
    stubFetch();
    const item = await places[0]!.open();
    await click(item("工廠外迴圈"));
    expect(window.location.hash).toBe("#/outer-loop");
    expect(items()).toHaveLength(0);
  });

  it("四項依序：跑派工、新任務、啟動外迴圈、工廠外迴圈，各有圖示", async () => {
    stubFetch();
    await places[0]!.open();
    expect(items().map(nameOf)).toEqual(["跑派工", "新任務", "啟動外迴圈", "工廠外迴圈"]);
    for (const i of items()) expect(i.querySelector("svg"), nameOf(i)).not.toBeNull();
  });

  it("鍵盤走得到、Enter 啟動", async () => {
    const s = stubFetch();
    await places[0]!.open();
    const key = async (el: Element, k: string): Promise<void> => {
      await act(async () => {
        el.dispatchEvent(new KeyboardEvent("keydown", { key: k, bubbles: true, cancelable: true }));
      });
      await act(async () => {});
    };
    await key(items()[0]!, "End");
    await key(items()[3]!, "ArrowUp");
    expect(document.activeElement).toBe(items()[2]);
    await key(items()[2]!, "Enter");
    expect(s.posts()).toEqual(["POST /api/outer-loop/start"]);
  });

  it("每打開一次讀一次；收起時不讀", async () => {
    const s = stubFetch();
    await mount(<Desktop />);
    expect(s.reads()).toBe(0);
    await click(trigger());
    await click(trigger());
    expect(s.reads()).toBe(1);
    await click(trigger());
    expect(s.reads()).toBe(2);
  });
});

describe("手機更多頁的樣式", () => {
  // 手機外殼的 `.m-shell button` 把按鈕的交叉軸置中；這一列是直排，權重不夠的話名稱與小字會置中。
  it("啟動外迴圈那一列靠左，選擇器蓋得過手機外殼的按鈕", () => {
    const css = readFileSync("src/web/mobile/mobile.css", "utf8");
    expect(css).toMatch(/^\.m-more \.m-more-outer\s*\{[^}]*align-items:\s*flex-start/m);
  });
});

describe("手機更多頁停在隔壁窗格時", () => {
  // 左右滑的隔壁窗格先掛好但看不到，不算打開。
  it("不讀，也不能按；打開了才讀", async () => {
    const s = stubFetch();
    const host = await mount(<MobileMore open={false} />);
    expect(s.reads()).toBe(0);
    expect(host.querySelector("button.m-more-outer")?.getAttribute("aria-disabled")).toBe("true");
  });
});
