// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { LiveAgeCell } from "./LiveAgeCell.tsx";
import { LiveAgeProvider, type LiveAgeValue } from "./LiveAgeContext.tsx";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const T0 = "2026-01-01T03:20:00Z";
const plus = (secs: number): string => new Date(Date.parse(T0) + secs * 1000).toISOString();
const base: LiveAgeValue = { show: true, now: plus(4), serverNow: plus(4), lastOk: T0, reading: false, stale: null };

async function mount(value: LiveAgeValue | null): Promise<{ host: HTMLElement; set: (v: LiveAgeValue) => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const draw = async (v: LiveAgeValue | null): Promise<void> => {
    await act(async () => {
      root.render(v === null ? <LiveAgeCell /> : (
        <LiveAgeProvider value={v}>
          <LiveAgeCell />
        </LiveAgeProvider>
      ));
    });
  };
  await draw(value);
  return { host, set: draw };
}

const cell = (host: HTMLElement): HTMLElement | null => host.querySelector<HTMLElement>('[data-top="live-age"]');

describe("LiveAgeCell", () => {
  it("平常：寫 N 秒前更新，時間推進後文字跟著變，數字帶等寬數字的 class，aria-live 是 off", async () => {
    const { host, set } = await mount(base);
    expect(cell(host)!.textContent).toBe("4 秒前更新");
    expect(cell(host)!.querySelector(".live-age-num")).not.toBeNull();
    expect(cell(host)!.getAttribute("role")).toBe("status");
    expect(cell(host)!.getAttribute("aria-live")).toBe("off");
    await set({ ...base, now: plus(9) });
    expect(cell(host)!.textContent).toBe("9 秒前更新");
    await set({ ...base, now: plus(0) });
    expect(cell(host)!.textContent).toBe("0 秒前更新");
  });

  it("更新中：寫更新中…，有讀取圖示", async () => {
    const { host, set } = await mount(base);
    await set({ ...base, reading: true });
    expect(cell(host)!.textContent).toContain("更新中…");
    expect(cell(host)!.querySelector("svg")).not.toBeNull();
    expect(cell(host)!.getAttribute("aria-live")).toBe("polite");
  });

  it("失敗：警告，文字含資料停在 HH:MM；stale 與 reading 同時為真仍是警告；清掉後回平常", async () => {
    const { host, set } = await mount(base);
    const stale = { at: "2026-01-01T03:20:00Z", reason: "壞了" };
    await set({ ...base, stale });
    expect(cell(host)!.textContent).toMatch(/資料停在 \d\d:\d\d/);
    expect(cell(host)!.classList.contains("live-age-warn")).toBe(true);
    await set({ ...base, stale, reading: true });
    expect(cell(host)!.textContent).toMatch(/資料停在 \d\d:\d\d/);
    expect(cell(host)!.textContent).not.toContain("更新中");
    await set({ ...base, now: plus(1), lastOk: plus(1) });
    expect(cell(host)!.textContent).toBe("0 秒前更新");
  });

  it("show 為 false：整格不在 DOM", async () => {
    const { host, set } = await mount(base);
    await set({ ...base, show: false });
    expect(cell(host)).toBeNull();
  });

  it("沒有 Provider：不畫", async () => {
    const { host } = await mount(null);
    expect(cell(host)).toBeNull();
  });

  it("時間讀不懂：不畫", async () => {
    const { host, set } = await mount(base);
    await set({ ...base, now: "", lastOk: null });
    expect(cell(host)).toBeNull();
  });
});
