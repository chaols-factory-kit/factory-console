// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import type { Card } from "./cells.ts";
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

const card = (owner: number): Card => ({
  key: "waiting",
  label: "待決定",
  count: owner + 2,
  items: [],
  failed: false,
  blocked: 0,
  blockedPending: false,
  queuedFree: 0,
  max: null,
  handling: { owner, parked: 1, auto: 1 },
});

async function view(owner: number): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.appendChild(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <StatusCard card={card(owner)} />
      </Providers>,
    );
  });
  return host;
}

describe("待決定卡：親自決定大於 0 時筆數變紫", () => {
  it("親自決定大於 0：大筆數與親自決定的數字帶 is-owner", async () => {
    const host = await view(2);
    expect(host.querySelector("[data-count]")?.classList.contains("is-owner")).toBe(true);
    expect(host.querySelector("[data-owner]")?.classList.contains("is-owner")).toBe(true);
  });

  it("親自決定是 0：都不帶，顏色照舊", async () => {
    const host = await view(0);
    expect(host.querySelector("[data-count]")?.classList.contains("is-owner")).toBe(false);
    expect(host.querySelector("[data-owner]")?.classList.contains("is-owner")).toBe(false);
  });
});
