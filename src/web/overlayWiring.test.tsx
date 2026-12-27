// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Task } from "../shared/model.ts";
import { Home } from "./Home.tsx";
import { useHelp } from "./help/HelpProvider.tsx";
import { Bell, IDLE_FEED } from "./notify/Bell.tsx";
import { Providers } from "./Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "./testRoots.ts";
import { Lightbox } from "./updatelog/Lightbox.tsx";

let mobile = true;
const realMatchMedia = window.matchMedia;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

function setMobile(on: boolean): void {
  mobile = on;
  window.matchMedia = ((query: string) => ({
    // 控制台（639.98px）與光箱（640px）兩個查詢在手機上一起成立
    matches: mobile && /max-width: (639|640)/.test(query),
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
}

const settle = (): Promise<void> => act(async () => void (await new Promise((r) => setTimeout(r, 30))));

afterEach(async () => {
  expect(cleanupTestRoots()).toBe(0);
  await settle();
  document.body.innerHTML = "";
  window.history.replaceState(null, "");
  window.matchMedia = realMatchMedia;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function mount(node: ReactNode): Promise<HTMLElement> {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => void createTestRoot(host).render(node));
  return host;
}
const click = (el: Element): Promise<void> => act(async () => void (el as HTMLElement).click());

function OpenHelp(): ReactNode {
  const help = useHelp();
  return (
    <button type="button" id="open-help" onClick={(e) => help.open("實作", e.currentTarget)}>
      問
    </button>
  );
}

describe("說明視窗", () => {
  it("手機版：開著多一筆，回上一頁關掉，不再退第二次", async () => {
    setMobile(true);
    const push = vi.spyOn(window.history, "pushState");
    const back = vi.spyOn(window.history, "back");
    const host = await mount(
      <Providers>
        <OpenHelp />
      </Providers>,
    );
    await click(host.querySelector("#open-help")!);
    expect(push).toHaveBeenCalledTimes(1);
    expect(document.querySelector('[role="dialog"]')).not.toBeNull();
    // 回上一頁
    await act(async () => void window.history.back());
    await settle();
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    expect(back).toHaveBeenCalledTimes(1); // 只有測試自己那一次
    expect(document.activeElement).toBe(host.querySelector("#open-help"));
  });

  it("電腦版：不多留瀏覽紀錄", async () => {
    setMobile(false);
    const push = vi.spyOn(window.history, "pushState");
    const host = await mount(
      <Providers>
        <OpenHelp />
      </Providers>,
    );
    await click(host.querySelector("#open-help")!);
    expect(push).not.toHaveBeenCalled();
  });
});

describe("光箱", () => {
  const items = [{ kind: "image", name: "a.png", path: "a.png" }] as never;
  it("手機版：回上一頁走 onClose；電腦版不 push", async () => {
    setMobile(true);
    const onClose = vi.fn();
    await mount(
      <Providers>
        <Lightbox items={items} start={0} title="t" from={null} onClose={onClose} />
      </Providers>,
    );
    expect(window.history.state).toMatchObject({ overlay: 1 });
    await act(async () => void window.history.back());
    await settle();
    expect(onClose).toHaveBeenCalledTimes(1);
  });
  it("電腦版不多留紀錄", async () => {
    setMobile(false);
    const push = vi.spyOn(window.history, "pushState");
    await mount(
      <Providers>
        <Lightbox items={items} start={0} title="t" from={null} onClose={() => {}} />
      </Providers>,
    );
    expect(push).not.toHaveBeenCalled();
  });
});

describe("鈴鐺的通知視窗", () => {
  const bell = <Providers><Bell feed={IDLE_FEED} /></Providers>;
  const list = (): Element | null => document.querySelector('[role="dialog"][aria-label="通知清單"]');

  it("手機版：開著多一筆，回上一頁關掉，不再退第二次", async () => {
    setMobile(true);
    const push = vi.spyOn(window.history, "pushState");
    const back = vi.spyOn(window.history, "back");
    const host = await mount(bell);
    await click(host.querySelector('[aria-label="通知"]')!);
    expect(push).toHaveBeenCalledTimes(1);
    expect(list()).not.toBeNull();
    await act(async () => void window.history.back());
    await settle();
    expect(list()).toBeNull();
    expect(back).toHaveBeenCalledTimes(1);
  });

  it("手機版：叉叉關掉，不留多出來的紀錄", async () => {
    setMobile(true);
    const host = await mount(bell);
    await click(host.querySelector('[aria-label="通知"]')!);
    await click(host.querySelector('.bell-close')!);
    await settle();
    expect(list()).toBeNull();
    expect(window.history.state?.overlay).toBeUndefined();
  });

  it("電腦版：不多留瀏覽紀錄", async () => {
    setMobile(false);
    const push = vi.spyOn(window.history, "pushState");
    const host = await mount(bell);
    await click(host.querySelector('[aria-label="通知"]')!);
    expect(list()).not.toBeNull();
    expect(push).not.toHaveBeenCalled();
  });
});

const task = (n: number): Task =>
  ({
    number: n,
    title: `任務${n}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [] },
    label_events: [],
    place: { box: "實作", state: "running", since: null },
    pulls: [],
    severity: { level: "normal", labels: [], conflict: false },
  }) as unknown as Task;
const NOW = "2026-01-01T12:00:00Z";
const head = (host: HTMLElement): HTMLElement => host.querySelector<HTMLElement>('[data-box="實作"] .box-head')!;
// 抽屜掛在 body 底下，不在 host 裡。
const drawer = (_host: HTMLElement): HTMLElement | null => document.querySelector<HTMLElement>(".station-drawer");

describe("抽屜", () => {
  const home = (
    <Providers>
      <Home tasks={[task(1), task(2)]} now={NOW} />
    </Providers>
  );

  it("手機版：開、換站不多 push；回上一頁關掉；網址不變", async () => {
    setMobile(true);
    const url = window.location.href;
    const push = vi.spyOn(window.history, "pushState");
    const host = await mount(home);
    await click(head(host));
    expect(push).toHaveBeenCalledTimes(1);
    expect(window.history.state).toMatchObject({ overlay: 1, stationDrawer: { name: "實作" } });
    await click(host.querySelector<HTMLElement>('[data-box="審查關卡"] .box-head')!);
    expect(push).toHaveBeenCalledTimes(1);
    await act(async () => void window.history.back());
    await settle();
    expect(drawer(host)).toBeNull();
    expect(window.location.href).toBe(url);
    expect(window.history.state?.stationDrawer).toBeUndefined();
  });

  it("手機版：叉叉關掉，不留多出來的紀錄", async () => {
    setMobile(true);
    const host = await mount(home);
    await click(head(host));
    await click(drawer(host)!.querySelector('[aria-label="關閉"]')!);
    await settle();
    expect(drawer(host)).toBeNull();
    expect(window.history.state?.overlay).toBeUndefined();
  });

  it("手機版：從抽屜進任務頁再回來，抽屜開在同一站同一個捲動位置，不再 push；再回上一頁關掉", async () => {
    setMobile(true);
    // 回來時那一筆：有記號、有抽屜記憶
    window.history.pushState({ overlay: 1, stationDrawer: { name: "實作", scroll: 120 } }, "");
    const push = vi.spyOn(window.history, "pushState");
    const host = await mount(home);
    expect(drawer(host)!.getAttribute("aria-label")).toBe("實作");
    expect(push).not.toHaveBeenCalled();
    expect(window.history.state).toMatchObject({ overlay: 1, stationDrawer: { name: "實作", scroll: 120 } });
    // 前一筆是沒有記號的首頁：再回上一頁關掉抽屜
    await act(async () => void window.history.back());
    await settle();
    expect(drawer(host)).toBeNull();
  });

  it("電腦版：開關都不多留紀錄", async () => {
    setMobile(false);
    const push = vi.spyOn(window.history, "pushState");
    const host = await mount(home);
    await click(head(host));
    await click(head(host));
    expect(push).not.toHaveBeenCalled();
  });
});
