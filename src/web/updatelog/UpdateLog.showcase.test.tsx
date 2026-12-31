// @vitest-environment jsdom
// 展示版的更新日誌：沒有縮圖、燈箱、證據篩選，一列沒有動作。update-log-redesign 6.9。
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { UpdateLogItem } from "../../shared/update-log.ts";
import { setSnapshotTime } from "../showcase/snapshotTime.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { UpdateLog } from "./UpdateLog.tsx";
import { UpdateLogDetail } from "./UpdateLogDetail.tsx";
import { resetViewState } from "./viewState.ts";

vi.mock("../showcase/flag.ts", () => ({ SHOWCASE: true }));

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
  window.history.replaceState(null, "", "#/update-log");
  resetViewState();
  window.scrollTo = vi.fn() as unknown as typeof window.scrollTo;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const shipped = new Date(2026, 11, 15, 12).toISOString();
// 展示版快照的一則：沒有 evidence 欄位。
const snapshotItem = { issue: 7, title: "標題7", summary: "說明7", kind: "feature", shipped_at: shipped, spec: "a", minor: false, missing: false } as unknown as UpdateLogItem;

function stubApi(): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL) => {
      if (String(input) === "/api/update-log") return new Response(JSON.stringify({ items: [snapshotItem], built_at: shipped, refreshing: false, refresh_error: null }));
      return new Response("找不到", { status: 404 });
    }),
  );
}

async function mountHost(node: React.ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<TestShell>{node}</TestShell>);
  });
  return host;
}

describe("展示版的更新日誌", () => {
  it("快照沒有 evidence 也畫得出來：沒有縮圖格、沒有動作、沒有證據篩選", async () => {
    stubApi();
    const host = await mountHost(<UpdateLog />);
    const row = host.querySelector(".ul-row")!;
    expect(row.textContent).toContain("標題7");
    expect(row.querySelector(".ul-ms")).toBeNull();
    expect(row.querySelector(".ul-go")).toBeNull();
    expect(row.querySelector("a")).toBeNull();
    expect(host.querySelector('[aria-label="證據"]')).toBeNull();
    expect([...host.querySelectorAll("button")].some((b) => (b.textContent ?? "").startsWith("證據"))).toBe(false);
    expect(host.querySelector('[role="dialog"]')).toBeNull();
    const menus = host.querySelectorAll("button[aria-haspopup]");
    expect([...menus].map((m) => m.textContent)).toEqual(["類型", "等級"]);
  });

  it.each([false, true])("讀取中的占位塊沒有證據篩選、縮圖、按鈕（mobile=%s）", async (mobile) => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    const host = await mountHost(<UpdateLog mobile={mobile} />);
    expect([...host.querySelectorAll("button[aria-haspopup]")].map((m) => m.textContent)).toEqual(["類型", "等級"]);
    const row = host.querySelector('[data-loading="update-log"] .ul-row')!;
    expect([...row.querySelectorAll<HTMLElement>(".skel")].map((s) => s.style.width)).toEqual(["46px", mobile ? "85%" : "46%"]);
  });

  it("有同一張等級圖", async () => {
    stubApi();
    const host = await mountHost(<UpdateLog />);
    const chart = host.querySelector('section[aria-label="每段時間上線的等級"]')!;
    expect(chart).not.toBeNull();
    expect(chart.querySelectorAll("[data-row]")).toHaveLength(4);
  });

  it("「現在」是快照的時間，不是傳進來的、也不是 built_at", async () => {
    setSnapshotTime(new Date(2026, 11, 20, 12, 0).toISOString());
    try {
      stubApi();
      const host = await mountHost(<UpdateLog now={new Date(2027, 0, 5, 8).toISOString()} />);
      await act(async () => {
        [...host.querySelectorAll<HTMLButtonElement>('[role="group"][aria-label="時段"] button')].find((b) => b.textContent === "24 小時")!.click();
      });
      expect(host.querySelector('button[aria-label^="自訂時段"]')!.getAttribute("aria-label")).toBe("自訂時段，現在是 12/19 12:00 到 現在");
    } finally {
      setSnapshotTime(null);
    }
  });

  it("網址帶證據篩選也不套用，清單不會被濾空", async () => {
    stubApi();
    window.history.replaceState(null, "", "#/update-log?ev=image");
    const host = await mountHost(<UpdateLog />);
    expect(host.querySelectorAll(".ul-row")).toHaveLength(1);
  });

  it("網址帶等級篩選照樣套用", async () => {
    stubApi();
    window.history.replaceState(null, "", "#/update-log?sev=major");
    const host = await mountHost(<UpdateLog />);
    expect(host.querySelectorAll(".ul-row")).toHaveLength(0);
  });

  it("已上線的規格頁沒有縮圖", async () => {
    stubApi();
    const host = await mountHost(<UpdateLogDetail number={7} raw="7" />);
    expect(host.querySelector("h1")?.textContent).toBe("標題7");
    expect(host.querySelector(".ul-thumbs, .ul-ms, [data-thumbs]")).toBeNull();
  });
});
