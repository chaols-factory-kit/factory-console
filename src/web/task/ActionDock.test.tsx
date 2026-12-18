// @vitest-environment jsdom
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PullRequest, Task } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { ActionDock } from "./ActionDock.tsx";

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
const pull = (): PullRequest =>
  ({ number: 9, branch: "task/7", state: "open", ci: "success", head_sha: "bbbbbbb", risk_note: null, evidence: null, evidence_valid: false, impersonated_notes: [] }) as unknown as PullRequest;

const task = (box: string, label: string, over: Record<string, unknown> = {}): Task =>
  ({
    number: 7,
    title: "任務7",
    body: "",
    state: "open",
    status_labels: [label],
    kind_labels: ["fac-kind-feature"],
    severity: { level: "normal", labels: ["fac-sev-normal"], conflict: false },
    line: { stations: [], edges: [], current: "分辨", previous_state: "fac-ready", anomaly: false, anomaly_reasons: [], unknown_labels: [], waiting: [], waiting_items: [] },
    label_events: [],
    place: { box, state: "waiting" },
    pulls: [],
    decisions: [],
    ...over,
  }) as unknown as Task;

async function mount(t: Task): Promise<HTMLElement> {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ files: [] }), { status: 200 })));
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers>
        <ActionDock task={t} />
      </Providers>,
    );
  });
  return host;
}

const MOVED = ["退回上一個標籤", "改判狀態", "改判類型", "關掉", "送回分辨"];

describe("ActionDock 不再放其他動作", () => {
  for (const [box, label, over] of [
    ["審查關卡", "fac-in-pr", { pulls: [pull()] }],
    ["驗證關卡", "fac-in-pr", { pulls: [pull()] }],
    ["待補充", "fac-needs-info", {}],
    ["待裁決", "fac-needs-decision", {}],
    ["不處理", "fac-wont-do", {}],
  ] as const) {
    it(`${box}：底部列找不到搬走的動作`, async () => {
      const host = await mount(task(box, label, over));
      const names = [...host.querySelectorAll("button")].map((b) => b.textContent ?? "");
      expect(host.textContent ?? "").not.toContain("退回 fac-ready");
      // 待決定的「送回分辨（fac-triage）」是決定的選項，留在底部；搬走的是不處理框那個「送回分辨」。
      for (const w of MOVED) expect(names, w).not.toContain(w);
      expect(host.querySelector(".dock-more")).toBeNull();
      expect(host.querySelector('[data-block="other-actions"]')).toBeNull();
    });
  }

  it("審查沒有開著的 PR：文字不變", async () => {
    const host = await mount(task("審查關卡", "fac-in-pr"));
    expect(host.textContent).toContain("沒有開著的 PR");
  });

  it("驗證沒有證據：文字不變，不畫合併", async () => {
    const host = await mount(task("驗證關卡", "fac-in-pr", { pulls: [pull()] }));
    expect(host.textContent).toContain("PR #9：沒有證據，不能合併");
    expect([...host.querySelectorAll("button")].some((b) => b.textContent?.includes("合併"))).toBe(false);
  });

  it("分辨框仍有回答", async () => {
    const host = await mount(task("待補充", "fac-needs-info"));
    expect([...host.querySelectorAll("button")].map((b) => b.textContent)).toContain("送出回答");
  });
});
