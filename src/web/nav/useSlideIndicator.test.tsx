// @vitest-environment jsdom
import { act, useRef } from "react";
import { createRoot, type Root } from "react-dom/client";
import { MantineProvider } from "@mantine/core";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MainNav } from "./NavBar.tsx";
import type { NavKey } from "./navModel.ts";
import { useSlideIndicator } from "./useSlideIndicator.ts";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

// jsdom 沒有版面：用寫死的 offset* 假值，依文字找那一格。
const BOXES: Record<string, [number, number, number, number]> = {
  產線: [4, 4, 60, 30],
  已完成: [148, 4, 70, 30],
  更新日誌: [220, 4, 90, 30],
  用量: [96, 40, 50, 30], // 換行到第二行
};
let reads = 0;
const proto = HTMLElement.prototype;
const saved = ["offsetLeft", "offsetTop", "offsetWidth", "offsetHeight"].map((k) => [k, Object.getOwnPropertyDescriptor(proto, k)] as const);

beforeEach(() => {
  reads = 0;
  window.matchMedia = ((q: string) => ({ matches: false, media: q, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) as unknown as typeof window.matchMedia;
  ["offsetLeft", "offsetTop", "offsetWidth", "offsetHeight"].forEach((k, i) => {
    Object.defineProperty(proto, k, {
      configurable: true,
      get(this: HTMLElement) {
        reads++;
        return BOXES[this.textContent ?? ""]?.[i] ?? 0;
      },
    });
  });
});
afterEach(() => {
  for (const [k, d] of saved) {
    if (d) Object.defineProperty(proto, k, d);
    else delete (proto as unknown as Record<string, unknown>)[k];
  }
  document.body.replaceChildren();
});

let root: Root;
const mount = async (el: React.ReactElement): Promise<HTMLElement> => {
  const host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  await act(async () => root.render(<MantineProvider>{el}</MantineProvider>));
  return host;
};
const rerender = (el: React.ReactElement) => act(async () => root.render(<MantineProvider>{el}</MantineProvider>));
const nav = (current: NavKey | null) => <MainNav current={current} />;
const ind = (host: HTMLElement) => host.querySelector<HTMLElement>(".nav-slide");
const v = (el: HTMLElement | null, name: string) => el?.style.getPropertyValue(name);

describe("useSlideIndicator（透過 MainNav）", () => {
  it("換 current 後 --ind-* 是新那一格的值", async () => {
    const host = await mount(nav("home"));
    expect([v(ind(host), "--ind-x"), v(ind(host), "--ind-y"), v(ind(host), "--ind-w"), v(ind(host), "--ind-h")]).toEqual(["4px", "4px", "60px", "30px"]);
    await rerender(nav("done"));
    expect([v(ind(host), "--ind-x"), v(ind(host), "--ind-w")]).toEqual(["148px", "70px"]);
  });

  it("current 為 null：標示不可見，變數留著；回來那一次 instant", async () => {
    const host = await mount(nav("home"));
    expect(ind(host)?.getAttribute("data-visible")).toBe("true");
    await rerender(nav(null));
    expect(ind(host)?.getAttribute("data-visible")).toBe("false");
    await rerender(nav("done"));
    expect(ind(host)?.getAttribute("data-visible")).toBe("true");
    expect(ind(host)?.hasAttribute("data-instant")).toBe(true);
  });

  it("第一次量到 instant；同一行內換格不 instant；換行 instant", async () => {
    const host = await mount(nav("home"));
    expect(ind(host)?.hasAttribute("data-instant")).toBe(true);
    await rerender(nav("done"));
    expect(ind(host)?.hasAttribute("data-instant")).toBe(false);
    await rerender(nav("usage"));
    expect(ind(host)?.hasAttribute("data-instant")).toBe(true);
    await rerender(nav("done"));
    expect(ind(host)?.hasAttribute("data-instant")).toBe(true);
    await rerender(nav("specs"));
    expect(ind(host)?.hasAttribute("data-instant")).toBe(false);
  });

  it("標示元素 aria-hidden、不是連結；aria-current 換頁當下就是新的，只有一格", async () => {
    const host = await mount(nav("home"));
    expect(ind(host)?.getAttribute("aria-hidden")).toBe("true");
    expect(ind(host)?.closest("a")).toBeNull();
    expect(host.querySelectorAll("a")).toHaveLength(5);
    await rerender(nav("done"));
    const cur = host.querySelectorAll('[aria-current="page"]');
    expect(cur).toHaveLength(1);
    expect(cur[0]?.textContent).toBe("已完成");
  });

  it("量到之後容器掛 data-slide=on；沒量到（current 一直是 null）時沒有標示元素與 data-slide", async () => {
    const host = await mount(nav(null));
    expect(host.querySelector(".main-nav")?.hasAttribute("data-slide")).toBe(false);
    expect(ind(host)).toBeNull();
    await rerender(nav("home"));
    expect(host.querySelector(".main-nav")?.getAttribute("data-slide")).toBe("on");
  });

  it("請求預算：相同 props 連續重畫 50 次，量位置的次數不增加", async () => {
    await mount(nav("done"));
    const before = reads;
    expect(before).toBeGreaterThan(0);
    for (let i = 0; i < 50; i++) await rerender(nav("done"));
    expect(reads).toBe(before);
  });
});

describe("useSlideIndicator（單獨）", () => {
  function Probe({ cur }: { cur: string | null }) {
    const ref = useRef<HTMLDivElement>(null);
    const s = useSlideIndicator(ref, cur, "");
    return (
      <div ref={ref}>
        <a aria-current={cur === "a" ? "page" : undefined}>產線</a>
        <output data-testid="o">{`${s.visible}|${s.instant}|${s.style === undefined}`}</output>
      </div>
    );
  }
  it("還沒量到時 style 為空、visible 為 false", async () => {
    const host = await mount(<Probe cur={null} />);
    expect(host.querySelector("output")?.textContent).toBe("false|false|true");
  });
});
