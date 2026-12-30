// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ageShort } from "../state/AgeBadge.tsx";
import { useClock } from "./clock.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

let perf = 0;
let root: Root | null = null;
let host: HTMLElement | null = null;
let seen = "";

beforeEach(() => {
  perf = 0;
  vi.useFakeTimers();
  vi.spyOn(performance, "now").mockImplementation(() => perf);
});

afterEach(() => {
  act(() => root?.unmount());
  host?.remove();
  root = null;
  vi.useRealTimers();
  vi.restoreAllMocks();
});

function Probe(p: { speed: number }): ReactNode {
  seen = useClock("2026-01-01T00:00:00.000Z", true, p.speed);
  return null;
}

function Frozen(p: { enabled: boolean }): ReactNode {
  seen = useClock(SERVER_NOW, p.enabled, 1);
  return null;
}

const SERVER_NOW = "2026-01-01T00:00:00.000Z";
const SINCE = "2025-12-31T23:59:30.000Z";

describe("展示版時鐘凍結", () => {
  it("重現：enabled 為真、往前 90 秒，ageShort 的字會變", () => {
    host = document.createElement("div");
    root = createRoot(host);
    act(() => root!.render(<Frozen enabled={true} />));
    const first = ageShort(seen, SINCE);
    perf = 90_000;
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(ageShort(seen, SINCE)).not.toBe(first);
  });

  it("enabled 為假：走過 90 秒，clockNow 仍等於 serverNow", () => {
    host = document.createElement("div");
    root = createRoot(host);
    act(() => root!.render(<Frozen enabled={false} />));
    perf = 90_000;
    act(() => {
      vi.advanceTimersByTime(90_000);
    });
    expect(seen).toBe(SERVER_NOW);
  });

  it("第一次對齊後讀出的字串等於 serverNow，即使 performance.now() 每次呼叫都會前進", () => {
    let calls = 0;
    vi.spyOn(performance, "now").mockImplementation(() => calls++ * 5);
    host = document.createElement("div");
    root = createRoot(host);
    act(() => root!.render(<Frozen enabled={false} />));
    expect(seen).toBe(SERVER_NOW);
  });
});

describe("指定幾毫秒換一次", () => {
  function Slow(p: { enabled: boolean }): ReactNode {
    seen = useClock(SERVER_NOW, p.enabled, 1, 60_000);
    return null;
  }

  it("60000：過 59 秒不換，滿 60 秒才換", () => {
    host = document.createElement("div");
    root = createRoot(host);
    act(() => root!.render(<Slow enabled={true} />));
    perf = 59_000;
    act(() => {
      vi.advanceTimersByTime(59_000);
    });
    expect(seen).toBe(SERVER_NOW);
    perf = 60_000;
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(seen).toBe("2026-01-01T00:01:00.000Z");
  });

  it("停著一陣子再打開：馬上是現在，不等下一次", () => {
    host = document.createElement("div");
    root = createRoot(host);
    act(() => root!.render(<Slow enabled={false} />));
    perf = 600_000;
    act(() => root!.render(<Slow enabled={true} />));
    expect(seen).toBe("2026-01-01T00:10:00.000Z");
  });
});

describe("useClock 的速度在 ready 之後才定", () => {
  it("先用 1 建好、之後變 60：之後過 60 秒，多 3600 秒", () => {
    host = document.createElement("div");
    root = createRoot(host);
    act(() => root!.render(<Probe speed={1} />));
    act(() => root!.render(<Probe speed={60} />));
    perf = 60_000;
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(seen).toBe("2026-01-01T01:00:00.000Z");
  });

  it("速度一直是 1：過 60 秒，多 60 秒", () => {
    host = document.createElement("div");
    root = createRoot(host);
    act(() => root!.render(<Probe speed={1} />));
    perf = 60_000;
    act(() => {
      vi.advanceTimersByTime(1000);
    });
    expect(seen).toBe("2026-01-01T00:01:00.000Z");
  });
});
