// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

// Tooltip 的 label 平常只在 hover 時才出現。換成把 label 寫進屬性的版本，才看得到。
vi.mock("@mantine/core", async (orig) => {
  const mod = await orig<typeof import("@mantine/core")>();
  return {
    ...mod,
    Tooltip: ({ label, children }: { label: string; children: unknown }) => (
      <span data-tip-label={label}>{children as never}</span>
    ),
  };
});
import type { QueueEvent, QueueTrail as Trail } from "../../shared/queue.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { QueueTrailView, REASON_MAX, TRAIL_SHOWN } from "./QueueTrail.tsx";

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
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

const at = (i: number): string => new Date(Date.UTC(2026, 11, 1, 0, i)).toISOString();
const events = (n: number, over: Partial<QueueEvent> = {}): QueueEvent[] =>
  Array.from({ length: n }, (_, i) => ({
    at: at(i),
    kind: i % 2 === 0 ? "enqueued" : "removed",
    reason: i % 2 === 0 ? null : `原因${i}`,
    ci_url: null,
    ...(i % 2 === 1 ? over : {}),
  }));
const ok = (evs: QueueEvent[]): Trail => ({
  status: "ok",
  events: evs,
  enqueued: evs.filter((e) => e.kind === "enqueued").length,
  removed: evs.filter((e) => e.kind === "removed").length,
});

async function mount(trail: Trail): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <MantineProvider>
        <QueueTrailView trail={trail} />
      </MantineProvider>,
    );
  });
  return host;
}
const rows = (host: HTMLElement): number => host.querySelectorAll("li.queue-row").length;

describe("QueueTrailView", () => {
  it("0 筆：寫還沒進過合併佇列，不留空白", async () => {
    const host = await mount(ok([]));
    expect(host.textContent).toContain("還沒進過合併佇列");
    expect(rows(host)).toBe(0);
  });

  it("1 筆：一列，沒有展開鈕", async () => {
    const host = await mount(ok(events(1)));
    expect(rows(host)).toBe(1);
    expect(host.textContent).not.toContain("展開全部");
  });

  it("剛好 6 筆：全列，沒有展開鈕", async () => {
    const host = await mount(ok(events(TRAIL_SHOWN)));
    expect(rows(host)).toBe(TRAIL_SHOWN);
    expect(host.textContent).not.toContain("展開全部");
  });

  it("22 筆：預設 6 列加總數，按展開後 22 列；最近的在前面", async () => {
    const host = await mount(ok(events(22)));
    expect(rows(host)).toBe(6);
    expect(host.textContent).toContain("共 22 筆");
    // 最後一筆（第 21 筆，被移出，原因21）排第一。
    expect(host.querySelector("li.queue-row")?.textContent).toContain("原因21");
    const button = [...host.querySelectorAll("button")].find((b) => b.textContent === "展開全部");
    expect(button).toBeDefined();
    await act(async () => {
      button?.click();
    });
    expect(rows(host)).toBe(22);
    expect(host.textContent).not.toContain("展開全部");
  });

  it("原因 300 字：截斷，Tooltip 有全文", async () => {
    const long = "長".repeat(300);
    const host = await mount(ok(events(2, { reason: long })));
    const cut = host.querySelector(".queue-reason-cut");
    expect(cut?.textContent).toBe(`${"長".repeat(REASON_MAX)}…`);
    expect(host.querySelector("[data-tip-label]")?.getAttribute("data-tip-label")).toBe(long);
    expect(host.textContent).not.toContain(long);
  });

  it("failed_checks 有 ci_url 才連；null 只寫原因", async () => {
    const withUrl = await mount(ok(events(2, { reason: "FAILED_CHECKS", ci_url: "https://ci/9" })));
    const a = withUrl.querySelector("a");
    expect(a?.getAttribute("href")).toBe("https://ci/9");
    expect(withUrl.textContent).toContain("FAILED_CHECKS");
    document.body.innerHTML = "";
    const without = await mount(ok(events(2, { reason: "FAILED_CHECKS", ci_url: null })));
    expect(without.querySelector("a")).toBeNull();
    expect(without.textContent).toContain("FAILED_CHECKS");
  });

  it("unreadable：寫讀取失敗與原因，不是空狀態", async () => {
    const host = await mount({ status: "unreadable", reason: "GraphQL 回 403" });
    expect(host.textContent).toContain("讀取失敗");
    expect(host.textContent).toContain("GraphQL 回 403");
    expect(host.textContent).not.toContain("還沒進過合併佇列");
  });
});
