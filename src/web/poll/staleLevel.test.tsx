// @vitest-environment jsdom
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { parseSeedStaleAfterMs } from "../../shared/poll.ts";
import { escalateAfterMs, STALE_ESCALATE_MS, staleLevel, useStaleLevel } from "./staleLevel.ts";
import type { Stale } from "./usePoll.ts";

const T0 = Date.parse("2026-01-01T03:20:00Z");
const AT = "2026-01-01T03:20:00Z";

describe("staleLevel", () => {
  it("剛好 5 分鐘是 medium，差 1 毫秒是 light", () => {
    expect(staleLevel(AT, T0 + STALE_ESCALATE_MS, STALE_ESCALATE_MS)).toBe("medium");
    expect(staleLevel(AT, T0 + STALE_ESCALATE_MS - 1, STALE_ESCALATE_MS)).toBe("light");
  });
  it("at 為空或解析不了是 light", () => {
    expect(staleLevel("", T0 + 10 * STALE_ESCALATE_MS, STALE_ESCALATE_MS)).toBe("light");
    expect(staleLevel("不是時間", T0 + 10 * STALE_ESCALATE_MS, STALE_ESCALATE_MS)).toBe("light");
  });
});

describe("seed-stale-after-ms", () => {
  it("seed 模式讀得到；GitHub 模式被忽略", () => {
    expect(parseSeedStaleAfterMs("?seed-stale-after-ms=3000")).toBe(3000);
    expect(escalateAfterMs("seed", "?seed-stale-after-ms=3000")).toBe(3000);
    expect(escalateAfterMs("github", "?seed-stale-after-ms=3000")).toBe(STALE_ESCALATE_MS);
  });
  it("沒給或範圍外用預設", () => {
    expect(escalateAfterMs("seed", "")).toBe(STALE_ESCALATE_MS);
    expect(escalateAfterMs("seed", "?seed-stale-after-ms=5")).toBe(STALE_ESCALATE_MS);
    expect(escalateAfterMs("seed", "?seed-stale-after-ms=abc")).toBe(STALE_ESCALATE_MS);
  });
});

describe("useStaleLevel", () => {
  let host: HTMLElement;
  let root: Root;
  let seen: ReturnType<typeof useStaleLevel> = null;
  let setSpy: ReturnType<typeof vi.spyOn>;
  let fetchSpy: ReturnType<typeof vi.fn>;

  function Probe({ stale, afterMs }: { stale: Stale | null; afterMs: number }): null {
    seen = useStaleLevel(stale, afterMs);
    return null;
  }
  const draw = (stale: Stale | null, afterMs = STALE_ESCALATE_MS): void => {
    act(() => root.render(<Probe stale={stale} afterMs={afterMs} />));
  };
  // React 與測試環境自己也會排很短的 timer；只數這一個 hook 排的（等待時間在 1 秒以上）。
  const hookTimers = (): number => setSpy.mock.calls.filter((c: unknown[]) => typeof c[1] === "number" && c[1] >= 1000).length;

  beforeEach(() => {
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    vi.useFakeTimers();
    vi.setSystemTime(T0);
    fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    setSpy = vi.spyOn(window, "setTimeout");
    host = document.createElement("div");
    document.body.append(host);
    root = createRoot(host);
    seen = null;
  });
  afterEach(() => {
    act(() => root.unmount());
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  it("stale 是 null 回 null，不排 timer", () => {
    draw(null);
    expect(seen).toBeNull();
    expect(hookTimers()).toBe(0);
  });

  it("假時鐘推進到 5 分鐘，light 升成 medium", () => {
    draw({ at: AT, reason: "x" });
    expect(seen).toBe("light");
    act(() => void vi.advanceTimersByTime(STALE_ESCALATE_MS - 1));
    expect(seen).toBe("light");
    act(() => void vi.advanceTimersByTime(1));
    expect(seen).toBe("medium");
  });

  it("at 已超過：第一次渲染就是 medium，不排 timer", () => {
    vi.setSystemTime(T0 + STALE_ESCALATE_MS + 1000);
    draw({ at: AT, reason: "x" });
    expect(seen).toBe("medium");
    expect(hookTimers()).toBe(0);
  });

  it("stale 變 null 後沒有殘留 timer", () => {
    draw({ at: AT, reason: "x" });
    expect(vi.getTimerCount()).toBeGreaterThan(0);
    draw(null);
    expect(seen).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("卸載清掉 timer", () => {
    draw({ at: AT, reason: "x" });
    act(() => root.unmount());
    expect(vi.getTimerCount()).toBe(0);
    root = createRoot(host);
  });

  it("stale.at 變了就清掉重排", () => {
    draw({ at: AT, reason: "x" });
    vi.setSystemTime(T0 + 60000);
    draw({ at: "2026-01-01T03:21:00Z", reason: "x" });
    expect(vi.getTimerCount()).toBe(1);
    act(() => void vi.advanceTimersByTime(STALE_ESCALATE_MS));
    expect(seen).toBe("medium");
  });

  it("請求預算：同一個 at 連續多次失敗，timer 只排一次、fetch 0 次", () => {
    draw({ at: AT, reason: "第 1 次" });
    for (let i = 2; i <= 6; i++) draw({ at: AT, reason: `第 ${i} 次` });
    expect(hookTimers()).toBeLessThanOrEqual(1);
    expect(vi.getTimerCount()).toBe(1);
    expect(fetchSpy).not.toHaveBeenCalled();
  });
});
