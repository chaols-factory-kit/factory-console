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

const card = (max: number | null): Card => ({
  key: "running",
  label: "進行中",
  count: 3,
  items: [],
  failed: false,
  blocked: 0,
  blockedPending: false,
  queuedFree: 0,
  max,
});

async function view(max: number | null): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.appendChild(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <StatusCard card={card(max)} />
      </Providers>,
    );
  });
  return host;
}

describe("StatusCard 的 n/max（#641）", () => {
  it("有 max 寫成 n/max", async () => {
    const host = await view(5);
    expect(host.querySelector("[data-count]")?.textContent).toBe("3");
    expect(host.querySelector("[data-max]")?.textContent).toBe("/5");
  });

  it("max 是 null 只寫 n", async () => {
    const host = await view(null);
    expect(host.querySelector("[data-count]")?.textContent).toBe("3");
    expect(host.querySelector("[data-max]")).toBeNull();
  });
});
