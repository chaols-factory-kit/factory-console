// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Quota } from "../../shared/model.ts";
import { initialLoad } from "../load/useLoad.ts";
import { LoadingScreen } from "../load/LoadingScreen.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { fetchQuota, hhmm, quotaUrl } from "./api.ts";
import { QuotaBanner } from "./QuotaBanner.tsx";
import { useQuota, useQuotaState } from "./useQuota.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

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
});

const RESET = "2026-12-10T03:16:00.000Z";
const low: Quota = { state: "low", remaining: 412, reset_at: RESET };
const out: Quota = { state: "out", remaining: 0, reset_at: RESET };

let host: HTMLDivElement;
beforeEach(() => {
  host = document.createElement("div");
  document.body.appendChild(host);
});
afterEach(() => {
  cleanupTestRoots();
  host.remove();
  vi.unstubAllGlobals();
});

function mount(node: ReactNode): void {
  const root = createTestRoot(host);
  act(() => root.render(<Providers>{node}</Providers>));
}

const json = (body: unknown): Response => new Response(JSON.stringify(body), { status: 200 });

describe("quotaUrl", () => {
  it("只放行 low、out", () => {
    expect(quotaUrl("")).toBe("/api/quota");
    expect(quotaUrl("?seed-quota=low")).toBe("/api/quota?seed-quota=low");
    expect(quotaUrl("?seed-quota=out&x=1")).toBe("/api/quota?seed-quota=out");
    expect(quotaUrl("?seed-quota=zzz")).toBe("/api/quota");
  });
});

describe("fetchQuota", () => {
  it("讀不到、讀不懂都回 null", async () => {
    expect(await fetchQuota({ fetch: (async () => new Response("x", { status: 500 })) as typeof fetch })).toBeNull();
    expect(await fetchQuota({ fetch: (async () => json({ quota: { state: "weird" } })) as typeof fetch })).toBeNull();
    expect(await fetchQuota({ fetch: (async () => { throw new Error("down"); }) as typeof fetch })).toBeNull();
  });
  it("seed-quota 傳給 /api/quota", async () => {
    let url = "";
    const f = (async (u: string) => {
      url = u;
      return json({ quota: out });
    }) as unknown as typeof fetch;
    expect(await fetchQuota({ fetch: f, search: "?seed-quota=out" })).toEqual(out);
    expect(url).toBe("/api/quota?seed-quota=out");
  });
});

describe("QuotaBanner", () => {
  it("low：橘色，剩幾次與重置時間", () => {
    mount(<QuotaBanner quota={low} />);
    const el = host.querySelector('[data-quota="low"]');
    expect(el?.textContent).toContain("額度剩 412 次");
    expect(el?.textContent).toContain(hhmm(RESET));
  });
  it("out：紅色，恢復時間與資料讀到的時間，絕對時間不寫還剩幾分鐘", () => {
    mount(
      <div>
        <QuotaBanner quota={out} readAt="2026-12-10T02:49:00.000Z" />
        <p id="task">任務資料仍在</p>
      </div>,
    );
    const el = host.querySelector('[data-quota="out"]');
    const text = el?.textContent ?? "";
    expect(text).toContain("額度用完");
    expect(text).toContain(`${hhmm(RESET)} 恢復`);
    expect(text).toContain(hhmm("2026-12-10T02:49:00.000Z"));
    expect(hhmm(RESET)).toMatch(/^\d{2}:\d{2}$/);
    expect(text).not.toMatch(/還剩|分鐘/);
    expect(host.querySelector("#task")).not.toBeNull();
  });
  it("主句與次要的字各在獨立元素；low 橘、out 紅，不用 Mantine Alert", () => {
    mount(<QuotaBanner quota={low} />);
    const l = host.querySelector('[data-quota="low"]')!;
    expect(l.classList.contains("banner-medium")).toBe(true);
    expect(l.querySelector(".banner-main")?.textContent).toBe("GitHub 額度剩 412 次");
    expect(l.querySelector(".banner-sub")?.textContent).toBe(`${hhmm(RESET)} 重置。派工與工人也用這份額度。`);
    expect(l.querySelector("svg.tabler-icon")).not.toBeNull();
    expect(l.querySelector(".mantine-Alert-root")).toBeNull();
  });
  it("out 用 banner-out 紅，主句次要分開", () => {
    mount(<QuotaBanner quota={out} readAt="2026-12-10T02:49:00.000Z" />);
    const o = host.querySelector('[data-quota="out"]')!;
    expect(o.classList.contains("banner-out")).toBe(true);
    expect(o.querySelector(".banner-main")?.textContent).toBe(`GitHub 額度用完，畫面停在 ${hhmm("2026-12-10T02:49:00.000Z")}`);
    expect(o.querySelector(".banner-sub")?.textContent).toBe(`${hhmm(RESET)} 恢復。`);
  });
  it("out 沒有讀到的時間：主句不寫畫面停在", () => {
    mount(<QuotaBanner quota={out} />);
    const o = host.querySelector('[data-quota="out"]')!;
    expect(o.querySelector(".banner-main")?.textContent).toBe("GitHub 額度用完");
  });
  it("null：渲染結果為空", () => {
    mount(<div id="wrap"><QuotaBanner quota={null} /></div>);
    expect(host.querySelector("#wrap")?.innerHTML).toBe("");
  });
});

describe("useQuota：跟著重讀", () => {
  function Probe({ tick }: { tick: number }): ReactNode {
    return <QuotaBanner quota={useQuota(true, tick)} />;
  }
  const flush = async (): Promise<void> => {
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
  };

  it("out 變 null 的下一次重讀，橫幅消失", async () => {
    const answers: (Quota | null)[] = [out, null];
    vi.stubGlobal("fetch", async () => json({ quota: answers.shift() ?? null }));
    const root = createTestRoot(host);
    act(() => root.render(<Providers><Probe tick={1} /></Providers>));
    await flush();
    expect(host.querySelector('[data-quota="out"]')).not.toBeNull();
    act(() => root.render(<Providers><Probe tick={2} /></Providers>));
    await flush();
    expect(host.querySelector("[data-quota]")).toBeNull();
  });
});

describe("useQuotaState：settled", () => {
  function Probe({ active, tick }: { active: boolean; tick: number }): ReactNode {
    const s = useQuotaState(active, tick);
    return <i id="s" data-settled={String(s.settled)} data-quota={s.quota?.state ?? "none"} />;
  }
  const flush = async (): Promise<void> => {
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
  };
  const settled = (): string | null | undefined => host.querySelector("#s")?.getAttribute("data-settled");

  it("還沒回是假；回有額度之後為真；換 tick 重讀仍為真", async () => {
    let release: (r: Response) => void = () => {};
    vi.stubGlobal("fetch", () => new Promise<Response>((r) => (release = r)));
    const root = createTestRoot(host);
    act(() => root.render(<Providers><Probe active tick={1} /></Providers>));
    await flush();
    expect(settled()).toBe("false");
    release(json({ quota: low }));
    await flush();
    expect(settled()).toBe("true");
    vi.stubGlobal("fetch", () => new Promise<Response>(() => {}));
    act(() => root.render(<Providers><Probe active tick={2} /></Providers>));
    await flush();
    expect(settled()).toBe("true");
  });

  it("重讀進行中（fetchNow 為假）額度留著，不發請求；回來之後照舊在", async () => {
    function Hold({ fetchNow, tick }: { fetchNow: boolean; tick: number }): ReactNode {
      return <QuotaBanner quota={useQuotaState(true, tick, fetchNow).quota} />;
    }
    const f = vi.fn(async () => json({ quota: out }));
    vi.stubGlobal("fetch", f);
    const root = createTestRoot(host);
    act(() => root.render(<Providers><Hold fetchNow tick={1} /></Providers>));
    await flush();
    expect(host.querySelector('[data-quota="out"]')).not.toBeNull();
    act(() => root.render(<Providers><Hold fetchNow={false} tick={2} /></Providers>));
    await flush();
    expect(host.querySelector('[data-quota="out"]')).not.toBeNull();
    expect(f).toHaveBeenCalledTimes(1);
    act(() => root.render(<Providers><Hold fetchNow tick={3} /></Providers>));
    await flush();
    expect(host.querySelector('[data-quota="out"]')).not.toBeNull();
  });

  it("回 null 也算結束", async () => {
    vi.stubGlobal("fetch", async () => json({ quota: null }));
    const root = createTestRoot(host);
    act(() => root.render(<Providers><Probe active tick={1} /></Providers>));
    await flush();
    expect(settled()).toBe("true");
  });

  it("拒絕也算結束", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new Error("boom");
    });
    const root = createTestRoot(host);
    act(() => root.render(<Providers><Probe active tick={1} /></Providers>));
    await flush();
    expect(settled()).toBe("true");
  });

  it("active 一直為假時維持假", async () => {
    const f = vi.fn(async () => json({ quota: low }));
    vi.stubGlobal("fetch", f);
    const root = createTestRoot(host);
    act(() => root.render(<Providers><Probe active={false} tick={1} /></Providers>));
    await flush();
    act(() => root.render(<Providers><Probe active={false} tick={2} /></Providers>));
    await flush();
    expect(settled()).toBe("false");
    expect(f).not.toHaveBeenCalled();
  });

  it("被 abort 不算結束", async () => {
    vi.stubGlobal("fetch", (_u: string, init?: RequestInit) =>
      new Promise<Response>((_r, rej) => init?.signal?.addEventListener("abort", () => rej(new Error("aborted")))),
    );
    const root = createTestRoot(host);
    act(() => root.render(<Providers><Probe active tick={1} /></Providers>));
    await flush();
    act(() => root.render(<Providers><Probe active={false} tick={1} /></Providers>));
    await flush();
    expect(settled()).toBe("false");
  });
});

describe("LoadingScreen：額度用完的標題", () => {
  const failed = { ...initialLoad(0), failed: true };
  const flush = async (): Promise<void> => {
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });
  };

  it("out：標題「GitHub 額度用完」，有 HH:MM 恢復時間，沒有「正在讀取工廠」", async () => {
    vi.stubGlobal("fetch", async () => json({ quota: out }));
    mount(<LoadingScreen state={failed} />);
    await flush();
    const h1 = host.querySelector("h1")?.textContent;
    expect(h1).toBe("GitHub 額度用完");
    expect(host.textContent).toContain(hhmm(RESET));
    expect(host.textContent).not.toContain("正在讀取工廠");
  });

  it("null：標題「讀取失敗」，原文照舊", async () => {
    vi.stubGlobal("fetch", async () => json({ quota: null }));
    const s = { ...failed, lines: failed.lines.map((l, i) => (i === 0 ? { ...l, state: "fail" as const, reason: "原文XYZ" } : l)) };
    mount(<LoadingScreen state={s} />);
    await flush();
    expect(host.querySelector("h1")?.textContent).toBe("讀取失敗");
    expect(host.textContent).toContain("原文XYZ");
  });

  it("沒失敗不問額度", async () => {
    const f = vi.fn(async (_url: string) => json({ quota: out }));
    vi.stubGlobal("fetch", f);
    mount(<LoadingScreen state={initialLoad(0)} />);
    await flush();
    expect(f.mock.calls.map((c) => c[0]).filter((u) => u.startsWith("/api/quota"))).toEqual([]);
    expect(host.querySelector("h1")?.textContent).toBe("正在讀取工廠");
  });
});
