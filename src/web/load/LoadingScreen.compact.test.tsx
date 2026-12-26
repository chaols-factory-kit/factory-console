// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { LoadKey } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { LoadingScreen } from "./LoadingScreen.tsx";
import { TEXT } from "./Details.tsx";
import { initialLoad, LOAD_KEYS, reduceLoad, type LoadAction, type LoadState } from "./useLoad.ts";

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
});

beforeEach(() => {
  vi.stubGlobal("fetch", async () => new Response("nope", { status: 500 }));
});
afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const KEYS: LoadKey[] = ["gates", "factory"];
const apply = (keys: LoadKey[], actions: LoadAction[]): LoadState =>
  actions.reduce((s, a) => reduceLoad(s, a, 1000), initialLoad(0, keys));

async function show(state: LoadState, props: { compact?: boolean; title?: string; only?: LoadKey[] }): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <LoadingScreen state={state} {...props} />
      </Providers>,
    );
  });
  return host;
}

describe("initialLoad 帶 keys", () => {
  it("不帶 keys 是首頁那八項", () => {
    expect(initialLoad(5).lines.map((l) => l.key)).toEqual(LOAD_KEYS);
    expect(initialLoad(5).lines).toHaveLength(8);
  });
  it("帶兩項時 lines 恰為那兩行", () => {
    expect(initialLoad(5, ["gates", "factory"]).lines.map((l) => l.key)).toEqual(["gates", "factory"]);
  });
  it("TEXT 對每一個 LoadKey 都有名稱與說明", () => {
    const all: LoadKey[] = [...LOAD_KEYS, "gates", "factory", "weekly"];
    for (const k of all) {
      expect(TEXT[k].name).not.toBe("");
      expect(TEXT[k].sub).not.toBe("");
    }
    expect(TEXT.weekly.name).toBe("每週三題");
  });
});

describe("LoadingScreen compact", () => {
  it("沒有品牌字與 repo，詳細只有一個清單、沒有「不擋進入」，有進度條、百分比、秒數、正在讀的一行", async () => {
    const s = apply(KEYS, [{ type: "run", key: "gates" }, { type: "done", key: "gates", total: null }, { type: "run", key: "factory" }]);
    const host = await show(s, { compact: true });
    expect(host.querySelector(".loading-screen.compact")).not.toBeNull();
    expect(host.querySelector(".brand")).toBeNull();
    expect(host.querySelector(".repo")).toBeNull();
    expect(host.querySelector(".progress")).not.toBeNull();
    expect(host.textContent).toMatch(/50%/);
    expect(host.textContent).toMatch(/\d+\.\d 秒/);
    expect(host.querySelector(".now")?.textContent).toContain("工廠設定");
    const toggle = host.querySelector<HTMLElement>("button[aria-expanded]")!;
    expect(toggle.textContent).toContain("1／2");
    await act(async () => {
      toggle.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(host.querySelectorAll("[data-group]")).toHaveLength(1);
    expect(host.querySelector(".grp")).toBeNull();
    expect(host.querySelectorAll("[data-key]")).toHaveLength(2);
    expect(host.textContent).not.toContain("不擋進入");
    expect(host.textContent).toContain("關卡設定");
  });

  it("title 生效；不給時沿用「正在讀取工廠」", async () => {
    const host = await show(initialLoad(0, KEYS), { compact: true, title: "正在讀取設定" });
    expect(host.querySelector("h1")?.textContent).toBe("正在讀取設定");
    const host2 = await show(initialLoad(0, KEYS), { compact: true });
    expect(host2.querySelectorAll("h1")[0]?.textContent).toBe("正在讀取工廠");
  });

  it("失敗時照首頁的失敗樣子標出那一項與原文，標題不受 title 影響", async () => {
    const s = apply(KEYS, [{ type: "run", key: "factory" }, { type: "fail", key: "factory", reason: "預覽模擬的讀取失敗" }]);
    const host = await show({ ...s, failed: true }, { compact: true, title: "正在讀取設定" });
    expect(host.querySelector("h1")?.textContent).toBe("讀取失敗");
    expect(host.querySelector(".failed-state")).not.toBeNull();
    expect(host.querySelector("[data-key=factory].fail")).not.toBeNull();
    expect(host.querySelector("[data-key=factory] .why")?.textContent).toBe("預覽模擬的讀取失敗");
  });

  it("不給 compact：輸出與以前一樣（有品牌字、repo、兩組、不擋進入）", async () => {
    const host = await show(initialLoad(0), {});
    expect(host.querySelector(".loading-screen.compact")).toBeNull();
    expect(host.querySelector(".brand")?.textContent).toBe("factory-console");
    expect(host.querySelector(".repo")).not.toBeNull();
    expect(host.querySelector("h1")?.textContent).toBe("正在讀取工廠");
    const toggle = host.querySelector<HTMLElement>("button[aria-expanded]")!;
    await act(async () => {
      toggle.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(host.querySelectorAll("[data-group]")).toHaveLength(2);
    expect(host.textContent).toContain("不擋進入");
  });
});
