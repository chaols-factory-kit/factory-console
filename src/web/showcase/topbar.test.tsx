// @vitest-environment jsdom
// 展示版頂端列：鈴鐺與版本對「不放進快照的資料」寫「展示版不提供」。
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Console } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";

vi.mock("./flag.ts", () => ({ SHOWCASE: true }));

const { Bell, IDLE_FEED } = await import("../notify/Bell.tsx");
const { RepoChip } = await import("../nav/RepoChip.tsx");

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

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };

async function mount(el: React.ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(<Providers forceColorScheme="light">{el}</Providers>);
  });
  return host;
}

describe("展示版頂端列", () => {
  it("鈴鐺打開、第一頁 404：寫「展示版不提供」，沒有讀取失敗與重試", async () => {
    const feed = { ...IDLE_FEED, tabs: { unread: { phase: "failed" as const, reason: "讀取失敗（404）" }, all: IDLE_FEED.tabs.all } };
    const host = await mount(<Bell feed={feed} />);
    await act(async () => host.querySelector<HTMLButtonElement>(".bell-button")!.click());
    const list = host.querySelector(".bell-list")!;
    expect(list.textContent).toContain("展示版不提供");
    expect(list.textContent).not.toContain("讀取失敗");
    expect(list.querySelector(".bell-retry")).toBeNull();
  });

  it("版本讀不到：寫「展示版不提供」，不是「版本未知」", async () => {
    const host = await mount(<RepoChip info={info} />);
    await act(async () => host.querySelector<HTMLButtonElement>(".repo-chip-button")!.click());
    const text = host.querySelector(".repo-popover-version")!.textContent;
    expect(text).toContain("展示版不提供");
    expect(text).not.toContain("版本未知");
  });
});
