// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import type { Card, CardItem } from "./cells.ts";
import { StatusCard } from "./StatusCard.tsx";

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
  cleanupTestRoots();
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

const item = (number: number, pill: string, mark: CardItem["mark"]): CardItem => ({
  number,
  title: `任務 ${number}`,
  pill,
  alert: false,
  href: `#/task/${number}`,
  ...(mark === undefined ? {} : { mark }),
});

const card = (items: CardItem[]): Card => ({
  key: "major",
  label: "重大與重要",
  count: items.length,
  items,
  failed: false,
  max: null,
  blocked: 0,
  blockedPending: false,
  queuedFree: 0,
});

async function view(items: CardItem[]): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.appendChild(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <StatusCard card={card(items)} />
      </Providers>,
    );
  });
  return host;
}

const pills = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>(".status-pill")];

describe("重大卡的膠囊圖示", () => {
  it("框名膠囊：圖示在字前面，字不變", async () => {
    const host = await view([item(1, "實作", { kind: "box", box: "實作" })]);
    const [pill] = pills(host);
    expect(pill.textContent).toBe("實作");
    const first = pill.firstElementChild as HTMLElement;
    expect(first.classList.contains("station-name")).toBe(true);
    expect(first.firstElementChild?.tagName.toLowerCase()).toBe("svg");
  });

  it("決定膠囊：含 waiting 圖示，字是「決定」", async () => {
    const host = await view([item(2, "決定", { kind: "decide" })]);
    const [pill] = pills(host);
    expect(pill.textContent).toBe("決定");
    expect(pill.querySelector("svg")).not.toBeNull();
    expect(pill.querySelector(".state-glyph")).not.toBeNull();
    const text = pill.querySelector(".station-name-text") as HTMLElement;
    expect(text.textContent).toBe("決定");
    const svg = pill.querySelector("svg") as SVGElement;
    expect(svg.compareDocumentPosition(text) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("「—」膠囊沒有圖示；沒有 mark 的項目照舊畫字", async () => {
    const host = await view([item(3, "—", null), item(4, "5分", undefined)]);
    const [dash, plain] = pills(host);
    expect(dash.textContent).toBe("—");
    expect(dash.querySelector("svg")).toBeNull();
    expect(plain.textContent).toBe("5分");
    expect(plain.querySelector("svg")).toBeNull();
  });
});
