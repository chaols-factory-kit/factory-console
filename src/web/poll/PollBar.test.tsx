// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { PollBar } from "./PollBar.tsx";
import type { PollStatus } from "./usePoll.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.resetModules();
  vi.doUnmock("../showcase/flag.ts");
});

type Root = ReturnType<typeof createTestRoot>;

async function mount(status: PollStatus, intervalMs = 10000): Promise<{ host: HTMLElement; root: Root }> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => root.render(<PollBar status={status} intervalMs={intervalMs} />));
  return { host, root };
}

const fill = (host: HTMLElement): HTMLElement | null => host.querySelector<HTMLElement>(".poll-bar-fill");

function setVisibility(state: "visible" | "hidden"): void {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
}

describe("PollBar（倒數進度條）", () => {
  it("fresh：填色元素的動畫時間等於 intervalMs，沒有停住的標記", async () => {
    const { host } = await mount("fresh", 2000);
    const f = fill(host)!;
    expect(f.style.animationDuration).toBe("2000ms");
    expect(f.classList.contains("is-empty")).toBe(false);
    expect(f.classList.contains("is-paused")).toBe(false);
  });

  it("reading：停在空，沒有動畫", async () => {
    const { host } = await mount("reading");
    const f = fill(host)!;
    expect(f.classList.contains("is-empty")).toBe(true);
    expect(f.style.animationDuration).toBe("");
  });

  it("reading → fresh：換成新的元素，從頭倒數", async () => {
    const { host, root } = await mount("fresh");
    await act(async () => root.render(<PollBar status="reading" intervalMs={10000} />));
    const waiting = fill(host)!;
    await act(async () => root.render(<PollBar status="fresh" intervalMs={10000} />));
    const after = fill(host)!;
    expect(after).not.toBe(waiting);
    expect(after.classList.contains("is-empty")).toBe(false);
  });

  it("reading → stale：照成功一樣換新元素", async () => {
    const { host, root } = await mount("reading");
    const waiting = fill(host)!;
    await act(async () => root.render(<PollBar status="stale" intervalMs={10000} />));
    expect(fill(host)).not.toBe(waiting);
    expect(fill(host)!.style.animationDuration).toBe("10000ms");
  });

  it("fresh 沒變、重新渲染：元素不換，動畫不重跑", async () => {
    const { host, root } = await mount("fresh");
    const before = fill(host)!;
    await act(async () => root.render(<PollBar status="fresh" intervalMs={10000} />));
    expect(fill(host)).toBe(before);
  });

  it("intervalMs 變了：元素重掛", async () => {
    const { host, root } = await mount("fresh", 10000);
    const before = fill(host)!;
    await act(async () => root.render(<PollBar status="fresh" intervalMs={500} />));
    expect(fill(host)).not.toBe(before);
    expect(fill(host)!.style.animationDuration).toBe("500ms");
  });

  it("off：不畫", async () => {
    const { host } = await mount("off");
    expect(host.querySelector(".poll-bar")).toBeNull();
    expect(host.innerHTML).toBe("");
  });

  it("aria-hidden，而且沒有文字", async () => {
    const { host } = await mount("fresh");
    const bar = host.querySelector(".poll-bar")!;
    expect(bar.getAttribute("aria-hidden")).toBe("true");
    expect(bar.textContent).toBe("");
  });

  it("分頁在背景：暫停；回到前景：繼續", async () => {
    setVisibility("hidden");
    try {
      const { host } = await mount("fresh");
      expect(fill(host)!.classList.contains("is-paused")).toBe(true);
      setVisibility("visible");
      await act(async () => void document.dispatchEvent(new Event("visibilitychange")));
      expect(fill(host)!.classList.contains("is-paused")).toBe(false);
    } finally {
      setVisibility("visible");
    }
  });

  it("展示版：不畫", async () => {
    vi.resetModules();
    vi.doMock("../showcase/flag.ts", () => ({ SHOWCASE: true }));
    const mod = await import("./PollBar.tsx");
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => createTestRoot(host).render(<mod.PollBar status="fresh" intervalMs={10000} />));
    expect(host.innerHTML).toBe("");
  });
});

describe("styles.css：倒數進度條", () => {
  const css = readFileSync(resolve(import.meta.dirname, "../styles.css"), "utf8");

  it("減少動態：.poll-bar 是 display: none，而且那一條不是檔裡第一條 prefers-reduced-motion", () => {
    const media = [...css.matchAll(/@media \(prefers-reduced-motion: reduce\) \{[\s\S]*?\n\}/g)];
    const idx = media.findIndex((m) => /\.poll-bar\s*\{[^}]*display:\s*none/.test(m[0]));
    expect(idx).toBeGreaterThan(0);
  });

  it("顏色用主題變數，不寫死色碼", () => {
    const rules = [...css.matchAll(/\.poll-bar[\w-]*\s*\{[^}]*\}/g)].map((m) => m[0]).join("\n");
    expect(rules).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    expect(rules).toContain("var(--mantine-");
  });
});
