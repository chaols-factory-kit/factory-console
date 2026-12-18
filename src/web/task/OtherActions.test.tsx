// @vitest-environment jsdom
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { OtherActions } from "./OtherActions.tsx";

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

let root: Root;
const task = (box: string, label: string, over: Record<string, unknown> = {}): Task =>
  ({
    number: 7,
    title: "任務7",
    body: "",
    state: "open",
    status_labels: [label],
    kind_labels: ["fac-kind-feature"],
    severity: { level: "normal", labels: ["fac-sev-normal"], conflict: false },
    line: { stations: [], edges: [], current: "分辨", previous_state: null, anomaly: false, anomaly_reasons: [], unknown_labels: [], waiting: [], waiting_items: [] },
    label_events: [],
    place: { box, state: "waiting" },
    pulls: [],
    decisions: [],
    ...over,
  }) as unknown as Task;

async function mount(t: Task): Promise<{ host: HTMLElement; fetchMock: ReturnType<typeof vi.fn> }> {
  const fetchMock = vi.fn(async () => new Response("{}", { status: 200 }));
  vi.stubGlobal("fetch", fetchMock);
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers>
        <OtherActions task={t} />
      </Providers>,
    );
  });
  return { host, fetchMock };
}

const buttons = (host: HTMLElement): string[] => [...host.querySelectorAll("button")].map((b) => b.textContent ?? "");

describe("OtherActions", () => {
  it("待補充：改判狀態、改判類型；不畫回答", async () => {
    const { host } = await mount(task("待補充", "fac-needs-info"));
    const b = buttons(host);
    expect(b).toContain("改判狀態");
    expect(b).toContain("改判類型");
    expect(b).not.toContain("送出回答");
  });

  it("待裁決：只有改判類型，不畫待決定的按鈕", async () => {
    const { host } = await mount(task("待裁決", "fac-needs-decision"));
    const b = buttons(host);
    expect(b).toContain("改判類型");
    expect(b).not.toContain("改判狀態");
    expect(b.some((x) => x.includes("送回分辨（fac-triage）"))).toBe(false);
  });

  it("不處理：關掉、送回分辨", async () => {
    const { host } = await mount(task("不處理", "fac-wont-do"));
    const b = buttons(host);
    expect(b).toContain("關掉");
    expect(b).toContain("送回分辨");
  });

  it("有上一個標籤：退回上一個標籤，送到 step-back", async () => {
    const t = task("實作", "fac-in-pr", { line: { ...task("實作", "x").line, previous_state: "fac-ready" } });
    const { host, fetchMock } = await mount(t);
    const back = [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("退回"))!;
    expect(back.textContent).toContain("fac-ready");
    await act(async () => back.click());
    const call = fetchMock.mock.calls.at(0) as unknown as [string, RequestInit];
    expect(call[0]).toBe("/api/tasks/7/step-back");
    expect(JSON.parse(String(call[1].body))).toEqual({ from: "fac-in-pr", to: "fac-ready" });
  });

  it("其他的框、沒有上一個標籤：什麼按鈕都沒有", async () => {
    const { host } = await mount(task("審查關卡", "fac-in-pr"));
    expect(buttons(host)).toEqual([]);
  });

  it("任務已關：什麼都不畫", async () => {
    const { host } = await mount(task("待補充", "fac-needs-info", { state: "closed" }));
    expect(host.querySelector('[data-block="other-actions"]')).toBeNull();
  });

  it("render 時 fetch 次數是 0", async () => {
    const { fetchMock } = await mount(task("待補充", "fac-needs-info"));
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
