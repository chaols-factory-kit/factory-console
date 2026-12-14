// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { LabelEvent, Station, StationView, Task } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { Timeline } from "./Timeline.tsx";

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
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

function view(station: Station, label_events: LabelEvent[]): StationView {
  return { station, visited: true, current: false, skill: `fac-${station}`, label_events, comments: [], dispatch: null, trace: null };
}

async function mount(stations: StationView[]): Promise<HTMLElement> {
  const task = { line: { stations } } as unknown as Task;
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <Timeline task={task} />
      </Providers>,
    );
  });
  return host;
}

describe("Timeline", () => {
  it("沒有任何標籤事件時仍寫原本的「沒有標籤事件」（不在表上），標題是「標籤紀錄」", async () => {
    const host = await mount([view("入口", [])]);
    expect(host.textContent).toContain("沒有標籤事件");
    expect(host.querySelector("section")?.getAttribute("aria-label")).toBe("標籤紀錄");
    expect(host.querySelectorAll("[data-row]").length).toBe(0);
  });
  it("列由舊到新，每一列有時間、站、誰、貼上或撕掉、標籤", async () => {
    const host = await mount([
      view("實作", [{ at: "2026-01-03T00:00:00Z", actor: "worker", action: "unlabeled", label: "fac-ready" }]),
      view("入口", [{ at: "2026-01-02T00:00:00Z", actor: "owner", action: "labeled", label: "fac-triage" }]),
    ]);
    const rows = [...host.querySelectorAll<HTMLElement>("[data-row]")];
    expect(rows.length).toBe(2);
    expect(rows[0]!.textContent).toContain("入口");
    expect(rows[0]!.textContent).toContain("owner");
    expect(rows[0]!.textContent).toContain("貼上");
    expect(rows[0]!.textContent).toContain("fac-triage");
    expect(rows[0]!.querySelector("time")).not.toBeNull();
    expect(rows[1]!.textContent).toContain("實作");
    expect(rows[1]!.textContent).toContain("撕掉");
    expect(rows[1]!.textContent).toContain("fac-ready");
  });
  it("每一列的站名前面有圖示，字不變", async () => {
    const host = await mount([view("入口", [{ at: "2026-01-02T00:00:00Z", actor: "owner", action: "labeled", label: "fac-triage" }])]);
    const name = host.querySelector("[data-row] .station-name")!;
    expect(name.firstElementChild!.tagName.toLowerCase()).toBe("svg");
    expect(name.textContent).toBe("入口");
  });
  it("沒有站別的那一列不畫圖示", async () => {
    const host = await mount([view("" as Station, [{ at: "2026-01-02T00:00:00Z", actor: "owner", action: "labeled", label: "fac-triage" }])]);
    expect(host.querySelectorAll("[data-row]").length).toBe(1);
    expect(host.querySelector("[data-row] .station-name")).toBeNull();
    expect(host.querySelector("[data-row] svg")).toBeNull();
  });
});
