// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { Stepper, type RoundSpec } from "./Stepper.tsx";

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
