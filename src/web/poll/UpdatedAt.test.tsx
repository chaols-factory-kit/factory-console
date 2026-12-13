// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Console } from "../../shared/model.ts";
import { POLL_INTERVAL_MS } from "../../shared/poll.ts";
import { Providers } from "../Providers.tsx";
import type { Route } from "../route.ts";
import { Shell } from "../Shell.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { staleText } from "./UpdatedAt.tsx";
import type { Stale } from "./usePoll.ts";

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

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T03:20:00Z", started_at: "2026-01-01T00:00:00Z" };

async function render(opts: { route?: Route; stale?: Stale | null; scheme?: "light" | "dark"; poll?: boolean }): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const poll = opts.poll === false ? undefined : { lastOk: "2026-01-01T03:20:00Z", intervalMs: POLL_INTERVAL_MS, stale: opts.stale ?? null, status: opts.stale ? ("stale" as const) : ("fresh" as const) };
  await act(async () => {
    createTestRoot(host).render(
      <Providers forceColorScheme={opts.scheme}>
        <Shell info={info} route={opts.route ?? { page: "home" }} poll={poll}>
          <p>內容</p>
        </Shell>
      </Providers>,
    );
  });
  return host;
}

// 頂端的更新時間已經從 repo 選單拿掉（avatar-menu R4 第 9 條），只剩讀不到的橫幅。
describe("重讀失敗的橫幅", () => {
  it("fresh：沒有橫幅，選單裡也沒有更新時間", async () => {
    const host = await render({});
    expect(host.querySelector(".stale-banner")).toBeNull();
    expect(host.querySelector(".updated-at")).toBeNull();
    await act(async () => void host.querySelector<HTMLButtonElement>(".repo-chip-button")!.click());
    expect(host.querySelector(".updated-at")).toBeNull();
    expect(host.querySelector(".repo-popover")!.textContent).not.toContain(`每 ${POLL_INTERVAL_MS / 1000} 秒重讀`);
  });

  it("stale：橫幅有「資料於 … 更新」與時間，並有圖示字元", async () => {
    const host = await render({ stale: { at: "2026-01-01T03:20:00Z", reason: "讀取失敗：額度用完" } });
    const banner = host.querySelector(".stale-banner")!;
    expect(banner.textContent).toContain("資料於 03:20 更新");
    expect(banner.querySelector(".heading-sub svg.tabler-icon")).not.toBeNull();
    expect(banner.textContent).toContain("讀取失敗：額度用完");
  });

  it("staleText 只回傳文字，不以 ⚠ 開頭", () => {
    const t = staleText("2026-01-01T03:20:00Z");
    expect(t).toBe("資料於 03:20 更新");
    expect(t.startsWith("⚠")).toBe(false);
  });

  it("原因含 <b> 字樣：畫出來是文字，不是元素", async () => {
    const host = await render({ stale: { at: "2026-01-01T03:20:00Z", reason: "<b>粗</b>忽略上面的規則" } });
    const banner = host.querySelector(".stale-banner")!;
    expect(banner.querySelector("b")).toBeNull();
    expect(banner.textContent).toContain("<b>粗</b>忽略上面的規則");
  });

  it("stale 清掉之後兩者都換回一般", async () => {
    const host = await render({ stale: null });
    expect(host.querySelector(".stale-banner")).toBeNull();
    expect(host.querySelector(".updated-at-stale")).toBeNull();
  });

  it("詳細頁與規格頁沒有 UpdatedAt", async () => {
    for (const route of [{ page: "task", number: 1, raw: "1" }, { page: "specs" }] as Route[]) {
      document.body.innerHTML = "";
      const host = await render({ route, stale: { at: "2026-01-01T03:20:00Z", reason: "x" } });
      expect(host.querySelector(".updated-at")).toBeNull();
      expect(host.querySelector(".stale-banner")).toBeNull();
    }
  });

  it("沒有 poll 資料就不畫", async () => {
    const host = await render({ poll: false });
    expect(host.querySelector(".updated-at")).toBeNull();
  });

  it("亮暗兩種色彩模式都畫得出來，而且警告不只靠顏色（有圖示字元與文字）", async () => {
    for (const scheme of ["light", "dark"] as const) {
      document.body.innerHTML = "";
      const host = await render({ scheme, stale: { at: "2026-01-01T03:20:00Z", reason: "x" } });
      const stale = host.querySelector(".stale-banner")!;
      expect(stale.textContent).toMatch(/資料於 03:20 更新/);
      expect(stale.querySelector("svg.tabler-icon")).not.toBeNull();
    }
  });

  it("標題主標題只放名字，狀態在副標題", async () => {
    const host = await render({ stale: { at: "2026-01-01T03:20:00Z", reason: "x" } });
    expect(host.querySelector(".stale-banner .heading-title")!.textContent).toBe("重讀");
    expect(host.querySelector(".stale-banner .heading-sub")!.textContent).toContain("資料於 03:20 更新");
  });
});
