// @vitest-environment jsdom
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PullRequest, Task } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { GateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { settings } from "../settings/gateTestKit.tsx";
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

async function mountWithSettings(t: Task, f?: ReturnType<typeof vi.fn>): Promise<HTMLElement> {
  vi.stubGlobal("fetch", f ?? vi.fn(async () => new Response(JSON.stringify({ files: [] }), { status: 200 })));
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers>
        <GateSettingsContext.Provider value={settings()}>
          <ActionDock task={t} />
        </GateSettingsContext.Provider>
      </Providers>,
    );
  });
  return host;
}

const MOVED =["退回上一個標籤", "改判狀態", "改判類型", "關掉", "送回分辨"];

describe("ActionDock 不再放其他動作", () => {
  for (const [box, label, over] of [
    ["驗證關卡", "fac-in-pr", { pulls: [pull()] }],
    ["待補充", "fac-needs-info", {}],
    ["待裁決", "fac-needs-decision", {}],
    ["不處理", "fac-wont-do", {}],
  ] as const) {
    it(`${box}：底部列找不到搬走的動作`, async () => {
      const host = await mount(task(box, label, over));
      const names = [...host.querySelectorAll("button")].map((b) => b.textContent ?? "");
      expect(host.textContent ?? "").not.toContain("退回 fac-ready");
      // 待補充與待裁決的「送回分辨」是回答框下面三顆按鈕之一，留在底部；搬走的是不處理框那個「送回分辨」。
      const asks = box === "待補充" || box === "待裁決";
      for (const w of MOVED) if (!(asks && w === "送回分辨")) expect(names, w).not.toContain(w);
      expect(host.querySelector(".dock-more")).toBeNull();
      expect(host.querySelector('[data-block="other-actions"]')).toBeNull();
    });
  }

  it("審查沒有開著的 PR：文字不變", async () => {
    const host = await mount(task("審查關卡", "fac-in-pr"));
    expect(host.textContent).toContain("沒有開著的 PR");
  });

  it("審查等你決定：底部有看過了與退回，沒有送出評論", async () => {
    const host = await mountWithSettings(task("審查關卡", "fac-review-clean", { pulls: [pull()] }));
    const names = [...host.querySelectorAll("button")].map((b) => b.textContent ?? "");
    expect(names).toContain("看過了");
    expect(names).toContain("退回");
    expect(names).not.toContain("送出評論");
    expect(host.querySelector("pre.diff")).toBeNull();
  });

  it("審查已看過了：不再有看過了，退回還在", async () => {
    const host = await mountWithSettings(task("審查關卡", "fac-review-clean", { pulls: [pull()], gate_labels: ["fac-gate-reviewed"] }));
    const names = [...host.querySelectorAll("button")].map((b) => b.textContent ?? "");
    expect(names).not.toContain("看過了");
    expect(names).toContain("退回");
  });

  it("退回送既有的 step-back 事件", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const host = await mountWithSettings(task("審查關卡", "fac-review-clean", { pulls: [pull()] }), f);
    const back = [...host.querySelectorAll("button")].find((b) => b.textContent === "退回")!;
    await act(async () => back.click());
    // 按「退回」只是展開原因欄，還沒送
    expect(f.mock.calls.some((c) => String((c as unknown[])[0]).includes("/step-back"))).toBe(false);
    const ta = host.querySelector<HTMLTextAreaElement>('textarea[aria-label="退回原因"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(ta, "有一點不對");
      ta.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const send = [...host.querySelectorAll("button")].find((b) => b.textContent === "送出退回")!;
    await act(async () => send.click());
    const call = f.mock.calls.find((c) => String((c as unknown[])[0]).includes("/step-back"));
    expect(String((call as unknown[])[0])).toBe("/api/tasks/7/step-back");
  });

  it("審查退回：按了退回才有原因欄，原因進 body，去向是 fac-ready（#2216）", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 }));
    const host = await mountWithSettings(task("審查關卡", "fac-review-clean", { pulls: [pull()] }), f);
    expect(host.querySelector('textarea[aria-label="退回原因"]')).toBeNull();
    const back = [...host.querySelectorAll("button")].find((b) => b.textContent === "退回")!;
    await act(async () => back.click());
    const ta = host.querySelector<HTMLTextAreaElement>('textarea[aria-label="退回原因"]');
    expect(ta).not.toBeNull();
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(ta, "第二點不對");
      ta!.dispatchEvent(new Event("input", { bubbles: true }));
    });
    const send = [...host.querySelectorAll("button")].find((b) => (b.textContent ?? "").startsWith("送出退回"))!;
    await act(async () => send.click());
    const call = f.mock.calls.find((c) => String((c as unknown[])[0]).includes("/step-back")) as unknown[];
    const sent = JSON.parse(String((call[1] as { body: string }).body)) as { body?: string; to?: string };
    expect(sent.body ?? "").toContain("第二點不對");
    expect(sent.to).toBe("fac-ready");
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
