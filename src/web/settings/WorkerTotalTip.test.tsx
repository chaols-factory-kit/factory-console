// @vitest-environment jsdom
// 主機工人數旁的 info 圖示（specs/worker-total design 第 6 節 B2）。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanupTestRoots } from "../testRoots.ts";
import { mount, stubMatchMedia } from "./gateTestKit.tsx";
import { WorkerTotalTip } from "./WorkerTotalTip.tsx";

beforeAll(() => {
  stubMatchMedia();
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});
afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
});

const FIVE = "5 個裡固定留 1 個給分辨、上線、監控，其他 4 個給規格、實作、審查、驗證。";
const NONE = "固定留 1 個給分辨、上線、監控，其他給規格、實作、審查、驗證。";

const icon = (): HTMLButtonElement => document.querySelector<HTMLButtonElement>('button[aria-label="主機工人數的說明"]')!;
// 說明的進出場有 100 毫秒的淡入淡出，等它跑完再看。
const settle = (): Promise<void> => act(async () => new Promise((r) => setTimeout(r, 200)));
const shown = (): string | null => document.querySelector('[role="tooltip"]')?.textContent ?? null;

async function fire(target: EventTarget, event: Event): Promise<void> {
  await act(async () => {
    target.dispatchEvent(event);
  });
  await settle();
}
const enter = (): Promise<void> => fire(icon(), new MouseEvent("mouseover", { bubbles: true, relatedTarget: document.body }));
const leave = (): Promise<void> => fire(icon(), new MouseEvent("mouseout", { bubbles: true, relatedTarget: document.body }));
const tap = (): Promise<void> => fire(icon(), new MouseEvent("click", { bubbles: true }));
const pressOn = (target: EventTarget): Promise<void> => fire(target, new Event("pointerdown", { bubbles: true }));
async function focus(on: boolean): Promise<void> {
  await act(async () => {
    if (on) icon().focus();
    else icon().blur();
  });
  await settle();
}

describe("WorkerTotalTip", () => {
  it("是一顆 type=button、有讀螢幕名稱、裡面是圖示的鈕；平常不顯示說明", async () => {
    await mount(<WorkerTotalTip total={5} />);
    expect(icon().type).toBe("button");
    expect(icon().querySelector("svg")).not.toBeNull();
    expect(shown()).toBeNull();
  });

  it("滑上去顯示、移開收起", async () => {
    await mount(<WorkerTotalTip total={5} />);
    await enter();
    expect(shown()).toBe(FIVE);
    await leave();
    expect(shown()).toBeNull();
  });

  it("焦點移上來顯示、離開收起", async () => {
    await mount(<WorkerTotalTip total={5} />);
    await focus(true);
    expect(shown()).toBe(FIVE);
    await focus(false);
    expect(shown()).toBeNull();
  });

  it("點一下顯示，再點一次不收；按別處收起，按圖示自己不收", async () => {
    await mount(<WorkerTotalTip total={5} />);
    await tap();
    expect(shown()).toBe(FIVE);
    await tap();
    expect(shown()).toBe(FIVE);
    await pressOn(icon());
    expect(shown()).toBe(FIVE);
    await pressOn(document.body);
    expect(shown()).toBeNull();
  });

  it("觸控點開的：瀏覽器補送的「游標移開」不收，按別處才收；換回滑鼠照舊移開就收", async () => {
    await mount(<WorkerTotalTip total={5} />);
    const pointer = (type: string, pointerType: string): Event =>
      Object.defineProperty(new Event(type, { bubbles: true }), "pointerType", { value: pointerType });
    await fire(icon(), pointer("pointerdown", "touch"));
    await enter();
    await tap();
    await leave();
    expect(shown()).toBe(FIVE);
    await pressOn(document.body);
    expect(shown()).toBeNull();
    await fire(icon(), pointer("pointerover", "mouse"));
    await enter();
    expect(shown()).toBe(FIVE);
    await leave();
    expect(shown()).toBeNull();
  });

  it("沒有總數：不寫數字", async () => {
    await mount(<WorkerTotalTip total={null} />);
    await tap();
    expect(shown()).toBe(NONE);
  });

  it("說明畫在設定浮層（z-index 300）上面，掛在圖示外面", async () => {
    await mount(<WorkerTotalTip total={5} />);
    await tap();
    const tip = document.querySelector<HTMLElement>('[role="tooltip"]')!;
    expect(Number(tip.style.zIndex)).toBeGreaterThan(300);
    expect(icon().contains(tip)).toBe(false);
  });

  it("樣式照原稿：22×20 不撐高第一行；平常灰色，滑上、焦點、開著是正文色", () => {
    const css = readFileSync(join(import.meta.dirname, "WorkerTotalTip.module.css"), "utf8");
    const base = /(?:^|\n)\.btn\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(base).toMatch(/width: 22px;/);
    expect(base).toMatch(/height: 20px;/);
    expect(base).toMatch(/color: var\(--mantine-color-dimmed\);/);
    expect(css).toMatch(/\.btn:hover,\s*\.btn:focus-visible,\s*\.btn\[data-open\]\s*\{\s*color: var\(--mantine-color-text\);/);
  });
});
