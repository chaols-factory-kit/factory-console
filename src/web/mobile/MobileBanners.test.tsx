// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { readFileSync } from "node:fs";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { Home } from "../Home.tsx";
import type { Stale } from "../poll/usePoll.ts";
import { MobileBanners } from "./MobileBanners.tsx";
import { MobileLine } from "./MobileLine.tsx";

beforeAll(() => {
  window.matchMedia = ((query: string) => ({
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
  vi.restoreAllMocks();
});

function render(node: ReactNode): HTMLElement {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createTestRoot(host);
  act(() => root.render(<MantineProvider>{node}</MantineProvider>));
  return host;
}

const STALE: Stale = { at: "2026-01-10T12:00:00Z", reason: "壞了" };
const GAPS = [{ key: "specs", label: "規格檔案", reason: "讀不到" }] as never;

describe("MobileBanners", () => {
  it("有提示時，提示區跟下面的狀態卡之間有間隔；沒提示不佔位", () => {
    const css = readFileSync("src/web/mobile/mobile.css", "utf8");
    expect(css).toMatch(/\.m-banners:not\(:empty\)\s*\{[^}]*margin-bottom:\s*12px/);
    expect(css).toMatch(/\.m-banners:empty\s*\{[^}]*display:\s*none/);
  });

  it("重讀失敗出現橫幅，成功後消失", () => {
    const host = render(<MobileBanners stale={STALE} />);
    expect(host.textContent).toContain("不是最新");
    const ok = render(<MobileBanners stale={null} />);
    expect(ok.textContent).not.toContain("不是最新");
  });

  it("沒讀到的幾類與電腦版同文字", () => {
    const mobile = render(<MobileBanners gaps={GAPS} />);
    const desktop = render(<Home tasks={[]} gaps={GAPS} />);
    const text = mobile.querySelector(".m-banners")?.textContent ?? "";
    expect(text).not.toBe("");
    expect(desktop.textContent).toContain(text);
  });

  it("MobileLine 的橫幅容器只有一個", () => {
    const task = {
      number: 1,
      title: "t",
      body: "",
      state: "open",
      status_labels: [],
      kind_labels: [],
      line: { waiting: [], waiting_items: [], stations: [], edges: [] },
      label_events: [],
      place: { box: "實作", state: "running", since: "2026-01-10T09:00:00Z" },
      pulls: [],
      severity: { level: null, labels: [], conflict: false },
    } as never;
    const host = render(<MobileLine tasks={[task]} now="2026-01-10T12:00:00Z" repo="o/r" failure={null} banners={{ stale: STALE }} />);
    expect(host.querySelectorAll(".m-banners").length).toBe(1);
  });
});
