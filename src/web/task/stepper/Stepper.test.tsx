// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { RevealContext } from "./RevealContext.ts";
import { Stepper, type RoundSpec } from "./Stepper.tsx";
import { activeClockCount } from "./useNow.ts";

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
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
});

const icon = <i data-testid="cur-icon" />;

function step(key: string, title: string, state: "done" | "current" = "done", extra: object = {}) {
  return { key, title, state, icon, children: <p>內容-{key}</p>, ...extra };
}

const TWO_ROUNDS: RoundSpec[] = [
  { n: 1, steps: [step("queue", "待派工"), step("run", "執行紀錄"), step("ask", "問題")] },
  { n: 2, steps: [step("queue", "待派工"), step("run", "執行紀錄", "current")] },
];

async function mount(rounds: RoundSpec[]): Promise<{ host: HTMLElement; rerender: (r: RoundSpec[]) => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const rerender = async (r: RoundSpec[]): Promise<void> => {
    await act(async () => {
      root.render(
        <MantineProvider>
          <Stepper rounds={r} />
        </MantineProvider>,
      );
    });
  };
  await rerender(rounds);
  return { host, rerender };
}

const titles = (host: HTMLElement): string[] =>
  [...host.querySelectorAll("[data-stepper-title]")].map((e) => e.textContent ?? "");
const bodies = (host: HTMLElement): string[] =>
  [...host.querySelectorAll("[data-stepper-body]")].map((e) => e.textContent ?? "");
const titleBtn = (host: HTMLElement, i: number): HTMLElement =>
  host.querySelectorAll<HTMLElement>("[data-stepper-title]")[i];
async function click(el: HTMLElement): Promise<void> {
  await act(async () => {
    el.click();
  });
}

describe("Stepper 等了 N", () => {
  it("waited 有值畫「等了 2 小時 35 分」，放在 note 之後", async () => {
    const { host } = await mount([{ n: 1, steps: [step("run", "執行紀錄", "done", { time: { at: null, note: null, waited: 9_300_000 } })] }]);
    const w = host.querySelector("[data-stepper-wait]");
    expect(w?.textContent).toBe("等了 2 小時 35 分");
    expect(w?.previousElementSibling?.hasAttribute("data-stepper-note")).toBe(true);
  });

  it("沒有 waited 就沒有 data-stepper-wait", async () => {
    const { host } = await mount([{ n: 1, steps: [step("run", "執行紀錄", "done", { time: { at: null, note: null } })] }]);
    expect(host.querySelector("[data-stepper-wait]")).toBeNull();
  });
});

describe("Stepper", () => {
  it("輪與步驟照傳入順序由上往下，不排序", async () => {
    const { host } = await mount([
      { n: 2, steps: [step("z", "乙"), step("a", "甲")] },
      { n: 1, steps: [step("m", "丙", "current")] },
    ]);
    expect(titles(host)).toEqual(["乙", "甲", "丙"]);
    const seps = [...host.querySelectorAll("[data-stepper-round]")].map((e) => e.textContent);
    expect(seps).toEqual(["第 2 輪", "第 1 輪"]);
  });

  it("每一輪上面有「第 N 輪」，第 1 輪也有", async () => {
    const { host } = await mount(TWO_ROUNDS);
    const seps = [...host.querySelectorAll("[data-stepper-round]")].map((e) => e.textContent);
    expect(seps).toEqual(["第 1 輪", "第 2 輪"]);
    const first = host.querySelector(".stepper")?.firstElementChild?.firstElementChild;
    expect(first?.hasAttribute("data-stepper-round")).toBe(true);
  });

  it("標題只有固定字與箭頭", async () => {
    const { host } = await mount(TWO_ROUNDS);
    expect(titles(host)).toEqual(["待派工", "執行紀錄", "問題", "待派工", "執行紀錄"]);
    expect(titleBtn(host, 0).querySelector("[data-stepper-arrow]")).not.toBeNull();
  });

  it("預設只有最後一輪的最後一步展開", async () => {
    const { host } = await mount(TWO_ROUNDS);
    expect(bodies(host)).toEqual(["內容-run"]);
    const open = [...host.querySelectorAll("[data-stepper-title]")].map((e) => e.getAttribute("aria-expanded"));
    expect(open).toEqual(["false", "false", "false", "false", "true"]);
  });

  it("圓點：做完是打勾，目前是呼叫端傳的圖示", async () => {
    const { host } = await mount(TWO_ROUNDS);
    const dots = [...host.querySelectorAll("[data-stepper-dot]")];
    expect(dots.map((d) => d.getAttribute("data-state"))).toEqual(["done", "done", "done", "done", "current"]);
    expect(dots[0].querySelector("[data-testid=cur-icon]")).toBeNull();
    expect(dots[0].querySelector("svg")).not.toBeNull();
    expect(dots[4].querySelector("[data-testid=cur-icon]")).not.toBeNull();
  });

  it("點標題只切換那一步", async () => {
    const { host } = await mount(TWO_ROUNDS);
    await click(titleBtn(host, 0));
    expect(bodies(host)).toEqual(["內容-queue", "內容-run"]);
    await click(titleBtn(host, 4));
    expect(bodies(host)).toEqual(["內容-queue"]);
    await click(titleBtn(host, 0));
    expect(bodies(host)).toEqual([]);
  });

  it("不同輪的同名步驟各自獨立", async () => {
    const { host } = await mount(TWO_ROUNDS);
    await click(titleBtn(host, 1));
    expect(bodies(host)).toEqual(["內容-run", "內容-run"]);
    expect(titleBtn(host, 1).getAttribute("aria-expanded")).toBe("true");
    expect(titleBtn(host, 3).getAttribute("aria-expanded")).toBe("false");
  });

  it("最後一步的 key 變了就展開新的，廠主自己點開的不收合", async () => {
    const { host, rerender } = await mount(TWO_ROUNDS);
    await click(titleBtn(host, 0));
    await rerender([
      TWO_ROUNDS[0],
      { n: 2, steps: [step("queue", "待派工"), step("run", "執行紀錄"), step("route", "路線說明")] },
    ]);
    expect(bodies(host)).toEqual(["內容-queue", "內容-route"]);
  });

  it("資料更新而最後一步沒變，展開狀態不動", async () => {
    const { host, rerender } = await mount(TWO_ROUNDS);
    await click(titleBtn(host, 4));
    await rerender(TWO_ROUNDS.map((r) => ({ ...r })));
    expect(bodies(host)).toEqual([]);
  });

  it("defaultOpen 讓那一步預設也展開", async () => {
    const { host } = await mount([
      { n: 1, steps: [step("a", "甲", "done", { defaultOpen: true }), step("b", "乙", "current")] },
    ]);
    expect(bodies(host)).toEqual(["內容-a", "內容-b"]);
  });

  it("沒有輪時什麼都不畫", async () => {
    const { host } = await mount([]);
    expect(host.querySelector(".stepper")).toBeNull();
    expect(host.querySelector("[data-stepper-round]")).toBeNull();
    expect(host.querySelector("[data-stepper-title]")).toBeNull();
  });

  it("有輪但整輪沒有步驟時不畫步驟", async () => {
    const { host } = await mount([{ n: 1, steps: [] }]);
    expect(host.querySelectorAll("[data-stepper-title]").length).toBe(0);
  });
});

const T0 = new Date(2026, 11, 23, 12, 9, 0).getTime();
const times = (host: HTMLElement, sel: string): string[] =>
  [...host.querySelectorAll(sel)].map((e) => e.textContent ?? "");

describe("Stepper 時間", () => {
  it("每一步靠右有開始時間與經過多久", async () => {
    const { host } = await mount([
      {
        n: 1,
        steps: [
          step("queue", "待派工", "done", { time: { at: T0, note: { prefix: "", ms: 18_000 } } }),
          step("run", "執行紀錄", "done", { time: { at: null, note: null } }),
          step("ask", "決定", "done", { time: { at: T0, note: { prefix: "等了", ms: 23 * 60_000 + 4_000 } } }),
        ],
      },
    ]);
    expect(times(host, "[data-stepper-at]")).toEqual(["12-23 12:09", "", "12-23 12:09"]);
    expect(times(host, "[data-stepper-note]")).toEqual(["18 秒", "", "等了 23 分 4 秒"]);
  });

  it("標題按鈕只有固定字，時間不在標題裡", async () => {
    const { host } = await mount([
      { n: 1, steps: [step("queue", "待派工", "done", { time: { at: T0, note: { prefix: "", ms: 18_000 } } })] },
    ]);
    expect(titles(host)).toEqual(["待派工"]);
  });

  it("沒有 time 的步驟不畫時間格", async () => {
    const { host } = await mount(TWO_ROUNDS);
    expect(host.querySelector("[data-stepper-time]")).toBeNull();
  });

  it("輪的時間行：已結束與讀不到", async () => {
    const { host } = await mount([
      { n: 1, steps: [step("a", "甲")], time: { from: T0, to: T0 + 24 * 60_000 + 24_000, running: false } },
      { n: 2, steps: [step("a", "甲")], time: { from: null, to: null, running: true } },
    ]);
    const rows = host.querySelectorAll("[data-stepper-round]");
    expect(rows[0].querySelector("[data-stepper-round-time]")?.textContent).toContain("12-23 12:0912:33");
    expect(rows[0].querySelector("[data-stepper-round-time] svg")).not.toBeNull();
    expect(rows[0].querySelector("[data-stepper-round-time]")?.textContent).toContain("共 24 分 24 秒");
    expect(rows[1].querySelector("[data-stepper-round-time]")).toBeNull();
  });

  describe("時鐘", () => {
    beforeEach(() => {
      vi.useFakeTimers();
      vi.setSystemTime(T0 + 26 * 60_000);
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it("since 的 note 隨時鐘每秒更新", async () => {
      const { host } = await mount([
        { n: 1, steps: [step("a", "甲", "current", { time: { at: T0, note: { prefix: "等你", since: T0 } } })] },
      ]);
      expect(times(host, "[data-stepper-note]")).toEqual(["等你 26 分"]);
      await act(async () => {
        vi.advanceTimersByTime(60_000);
      });
      expect(times(host, "[data-stepper-note]")).toEqual(["等你 27 分"]);
    });

    it("沒有 since 就不起計時器", async () => {
      await mount([{ n: 1, steps: [step("a", "甲", "done", { time: { at: T0, note: { prefix: "", ms: 1000 } } })] }]);
      expect(activeClockCount()).toBe(0);
    });

    it("請求預算：時鐘跑一分鐘不帶來網路請求", async () => {
      const fetchSpy = vi.fn();
      const xhrOpen = vi.spyOn(XMLHttpRequest.prototype, "open");
      vi.stubGlobal("fetch", fetchSpy);
      await mount([
        { n: 1, steps: [step("a", "甲", "current", { time: { at: T0, note: { prefix: "等你", since: T0 } } })] },
      ]);
      await act(async () => {
        vi.advanceTimersByTime(60_000);
      });
      const BUDGET = 0;
      expect(fetchSpy.mock.calls.length).toBeLessThanOrEqual(BUDGET);
      expect(xhrOpen.mock.calls.length).toBeLessThanOrEqual(BUDGET);
      vi.unstubAllGlobals();
      xhrOpen.mockRestore();
    });
  });
});

describe("Stepper reveal", () => {
  const rounds = (): RoundSpec[] => [
    {
      n: 1,
      steps: [step("queue", "待派工"), step("ask", "決定", "done", { decisionKey: "d-0" })],
    },
    { n: 2, steps: [step("run", "執行紀錄", "current")] },
  ];

  async function mountR(reveal: string | null) {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    const render = async (r: string | null): Promise<void> => {
      await act(async () => {
        root.render(
          <MantineProvider>
            <Stepper rounds={rounds()} reveal={r} />
          </MantineProvider>,
        );
      });
    };
    await render(reveal);
    return { host, render };
  }

  it("reveal 指到收著的步驟（用 decisionKey）就展開", async () => {
    const { host } = await mountR("d-0");
    expect(bodies(host)).toEqual(["內容-ask", "內容-run"]);
  });

  it("也可以用輪號加步驟名", async () => {
    const { host } = await mountR("1-queue");
    expect(bodies(host)).toEqual(["內容-queue", "內容-run"]);
  });

  it("只展開一次：廠主收合之後同一個 reveal 不再展開", async () => {
    const { host, render } = await mountR("d-0");
    await click(titleBtn(host, 1));
    expect(bodies(host)).toEqual(["內容-run"]);
    await render("d-0");
    expect(bodies(host)).toEqual(["內容-run"]);
  });

  it("換一個 reveal 又會展開", async () => {
    const { host, render } = await mountR("d-0");
    await render("1-queue");
    expect(bodies(host)).toEqual(["內容-queue", "內容-ask", "內容-run"]);
  });

  it("找不到的 reveal 什麼都不做", async () => {
    const { host } = await mountR("nope");
    expect(bodies(host)).toEqual(["內容-run"]);
  });

  it("帶 decisionKey 的那一步，外層有 data-decision-key，右欄跳轉靠它找", async () => {
    const { host } = await mountR(null);
    const keyed = [...host.querySelectorAll("[data-decision-key]")];
    expect(keyed.map((e) => e.getAttribute("data-decision-key"))).toEqual(["d-0"]);
    expect(keyed[0]?.textContent).toContain("決定");
  });

  it("沒有 reveal 屬性時讀任務頁提供的 RevealContext", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(
        <MantineProvider>
          <RevealContext.Provider value="d-0">
            <Stepper rounds={rounds()} />
          </RevealContext.Provider>
        </MantineProvider>,
      );
    });
    expect(bodies(host)).toEqual(["內容-ask", "內容-run"]);
  });
});
