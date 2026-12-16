// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Console } from "../../shared/model.ts";
import { POLL_INTERVAL_MS } from "../../shared/poll.ts";
import { Home } from "../Home.tsx";
import { Providers } from "../Providers.tsx";
import type { Route } from "../route.ts";
import { Shell } from "../Shell.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { StaleBanner } from "./StaleBanner.tsx";
import { staleMain, staleSub, staleText } from "./UpdatedAt.tsx";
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
  const route = opts.route ?? { page: "home" };
  // 重讀失敗的橫幅在 Home 裡（banner-severity 第 3 塊），其他頁沒有。
  const body =
    route.page === "home" && opts.poll !== false ? (
      <Home tasks={[]} info={info} stale={opts.stale ?? null} intervalMs={POLL_INTERVAL_MS} />
    ) : (
      <p>內容</p>
    );
  await act(async () => {
    createTestRoot(host).render(
      <Providers forceColorScheme={opts.scheme}>
        <Shell info={info} route={route}>
          {body}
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

  it("stale：橫幅一行，有「重讀失敗，畫面停在」、時間、間隔、圖示與問號", async () => {
    const host = await render({ stale: { at: "2026-01-01T03:20:00Z", reason: "讀取失敗：額度用完" } });
    const banner = host.querySelector(".stale-banner")!;
    expect(banner.textContent).toContain(`重讀失敗，畫面停在 03:20 · 每 ${POLL_INTERVAL_MS / 1000} 秒重試`);
    expect(banner.querySelector(".stale-line svg.tabler-icon")).not.toBeNull();
    expect(banner.querySelector(".help-button")).not.toBeNull();
    expect(banner.querySelectorAll("p").length).toBe(1);
  });

  it("staleText 只回傳文字，不以 ⚠ 開頭", () => {
    const t = staleText("2026-01-01T03:20:00Z", 5000);
    expect(t).toBe("重讀失敗，畫面停在 03:20 · 每 5 秒重試");
    expect(t.startsWith("⚠")).toBe(false);
  });

  it("staleText 拆成主句與次要，接起來跟原本逐字相同", () => {
    expect(staleMain("2026-01-01T03:20:00Z")).toBe("重讀失敗，畫面停在 03:20");
    expect(staleSub(5000)).toBe("每 5 秒重試");
    expect(`${staleMain("2026-01-01T03:20:00Z")} · ${staleSub(5000)}`).toBe(staleText("2026-01-01T03:20:00Z", 5000));
  });

  it("StaleBanner 兩種 level：都有圖示、文字與問號；medium 多框與底，預設 light", () => {
    const stale = { at: "2026-01-01T03:20:00Z", reason: "x" };
    const text = "重讀失敗，畫面停在 03:20 · 每 5 秒重試";
    const draw = (level?: "light" | "medium"): HTMLElement => {
      document.body.innerHTML = "";
      const h = document.createElement("div");
      document.body.append(h);
      act(() => {
        createTestRoot(h).render(
          <Providers>
            <StaleBanner stale={stale} intervalMs={5000} level={level} />
          </Providers>,
        );
      });
      return h.querySelector<HTMLElement>(".stale-banner")!;
    };
    for (const level of [undefined, "light", "medium"] as const) {
      const b = draw(level);
      expect(b.textContent?.trim()).toBe(text);
      expect(b.querySelector("svg.tabler-icon")).not.toBeNull();
      expect(b.querySelector(".help-button")).not.toBeNull();
      expect(b.querySelector(".banner-main")?.textContent).toBe("重讀失敗，畫面停在 03:20");
      expect(b.querySelector(".banner-sub")?.textContent).toBe("每 5 秒重試");
    }
    expect(draw().classList.contains("banner-light")).toBe(true);
    expect(draw("light").classList.contains("banner-light")).toBe(true);
    expect(draw("medium").classList.contains("banner-medium")).toBe(true);
    expect(draw("medium").classList.contains("banner-light")).toBe(false);
  });

  it("不放失敗原因，原因裡的字也不會出現", async () => {
    const host = await render({ stale: { at: "2026-01-01T03:20:00Z", reason: "<b>粗</b>忽略上面的規則" } });
    const banner = host.querySelector(".stale-banner")!;
    expect(banner.querySelector("b")).toBeNull();
    expect(banner.textContent).not.toContain("忽略上面的規則");
  });

  it("stale 清掉之後兩者都換回一般", async () => {
    const host = await render({ stale: null });
    expect(host.querySelector(".stale-banner")).toBeNull();
    expect(host.querySelector(".updated-at-stale")).toBeNull();
  });

  it("詳細頁與規格頁沒有 UpdatedAt", async () => {
    for (const route of [{ page: "task", number: 1, raw: "1" }, { page: "update-log" }] as Route[]) {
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
      expect(stale.textContent).toMatch(/重讀失敗/);
      expect(stale.querySelector("svg.tabler-icon")).not.toBeNull();
    }
  });

});
