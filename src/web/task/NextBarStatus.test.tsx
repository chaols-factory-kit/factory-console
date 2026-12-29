// @vitest-environment jsdom
// 清單狀態（specs/next-decision-all-sends/tasks.md 4.1）：正在找、讀不到、真的沒有，三種分開。
import { act, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { HandlingCtx } from "../../shared/handling.ts";
import type { GateSettings, PullRequest, Task } from "../../shared/model.ts";
import { clearSentDecisions } from "../actions/sentDecision.ts";
import { Providers } from "../Providers.tsx";
import { GateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { settings } from "../settings/gateTestKit.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { ActionDock } from "./ActionDock.tsx";
import { DecisionQueueProvider, useDecisionQueue, type DecisionQueueValue } from "./DecisionQueueContext.tsx";
import { GO_GUARD_MS } from "./NextBar.tsx";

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
  clearSentDecisions();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

const SINCE = "2026-01-01T00:00:00Z";
const pull = { number: 9, branch: "task/7", state: "open", ci: "success", head_sha: "bbbbbbb", risk_note: null, evidence: null, evidence_valid: false, impersonated_notes: [] } as unknown as PullRequest;
const TASK = {
  number: 7,
  title: "任務7",
  body: "",
  state: "open",
  status_labels: ["fac-review-clean"],
  kind_labels: ["fac-kind-feature"],
  severity: { level: "normal", labels: ["fac-sev-normal"], conflict: false },
  line: { stations: [], edges: [], current: "分辨", previous_state: "fac-ready", anomaly: false, anomaly_reasons: [], unknown_labels: [], waiting: [], waiting_items: [] },
  label_events: [],
  place: { box: "審查關卡", state: "waiting", since: SINCE },
  pulls: [pull],
  decisions: [],
} as unknown as Task;

const ctx: HandlingCtx = {
  settings: { status: "ok", gates: [], presets: [], cells: { requirements: "stop" }, reviewed_label: "fac-gate-reviewed" } as unknown as GateSettings,
  parent: () => null,
};
const NEXT = {
  number: 101,
  title: "下一筆的標題",
  state: "open",
  status_labels: [],
  gate_labels: [],
  place: { box: "規格關卡", state: "waiting", since: SINCE },
  severity: { level: null, labels: [], conflict: false },
  line: { waiting: [], waiting_items: [{ cell: "requirements" }] },
} as unknown as Task;

const value = (status: DecisionQueueValue["status"], queue: Task[] = [NEXT]): DecisionQueueValue => ({ queue, ctx, status });

let root: Root;
const tree = (v: DecisionQueueValue, node: ReactNode): ReactNode => (
  <Providers>
    <GateSettingsContext.Provider value={settings()}>
      <DecisionQueueProvider value={v}>{node}</DecisionQueueProvider>
    </GateSettingsContext.Provider>
  </Providers>
);

async function mount(v: DecisionQueueValue): Promise<{ host: HTMLElement; set: (next: DecisionQueueValue) => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  const set = async (next: DecisionQueueValue): Promise<void> => {
    await act(async () => root.render(tree(next, <ActionDock task={TASK} />)));
  };
  await set(v);
  return { host, set };
}

// 送出停在這裡，測試自己決定什麼時候回。
function deferredFetch(): () => Promise<void> {
  let resolve: (r: Response) => void = () => {};
  vi.stubGlobal(
    "fetch",
    vi.fn(
      () =>
        new Promise<Response>((r) => {
          resolve = r;
        }),
    ),
  );
  return async () => {
    await act(async () => resolve(new Response(JSON.stringify({ ok: true }), { status: 200 })));
  };
}

const button = (host: HTMLElement, text: string): HTMLButtonElement | undefined => [...host.querySelectorAll("button")].find((b) => b.textContent === text);
const press = async (host: HTMLElement, text: string): Promise<void> => {
  const b = button(host, text);
  expect(b, `找不到「${text}」`).toBeDefined();
  await act(async () => b!.click());
};
const bar = (host: HTMLElement): HTMLElement | null => host.querySelector('[data-block="next-bar"]');
const controls = (el: HTMLElement): string[] => [...el.querySelectorAll("a, button")].map((e) => e.textContent ?? "");

describe("四種畫面", () => {
  it("loading：結果字與「正在找下一筆」，只有「留在這裡」", async () => {
    const reply = deferredFetch();
    // 清單裡已經有候選也不寫它：資料還沒讀完，不知道挑得對不對
    const { host } = await mount(value("loading"));
    await press(host, "看過了");
    expect(bar(host)!.textContent).toBe("已送出正在找下一筆留在這裡");
    expect(controls(bar(host)!)).toEqual(["留在這裡"]);
    await reply();
    expect(bar(host)!.textContent).toBe("已標記看過了正在找下一筆留在這裡");
  });

  it("failed：寫「讀不到下一筆」，不寫「都決定完了」，只有「留在這裡」", async () => {
    deferredFetch();
    const { host } = await mount(value("failed", []));
    await press(host, "看過了");
    expect(bar(host)!.textContent).toBe("已送出讀不到下一筆留在這裡");
    expect(controls(bar(host)!)).toEqual(["留在這裡"]);
  });

  it("ready 有下一筆：下一筆、「決定下一筆」、「留在這裡」", async () => {
    deferredFetch();
    const { host } = await mount(value("ready"));
    await press(host, "看過了");
    expect(bar(host)!.textContent).toContain("#101 下一筆的標題");
    expect(controls(bar(host)!)).toEqual(["決定下一筆", "留在這裡"]);
  });

  it("ready 沒有下一筆：只有這一種寫「都決定完了」，沒有按鈕", async () => {
    deferredFetch();
    const { host } = await mount(value("ready", []));
    await press(host, "看過了");
    expect(bar(host)!.textContent).toBe("已送出都決定完了");
    expect(controls(bar(host)!)).toEqual([]);
  });

  it("沒有 provider 是 ready", async () => {
    let seen: DecisionQueueValue | undefined;
    function Probe(): ReactNode {
      seen = useDecisionQueue();
      return null;
    }
    const host = document.createElement("div");
    document.body.append(host);
    root = createTestRoot(host);
    await act(async () => root.render(<Probe />));
    expect(seen!.status).toBe("ready");
  });
});

describe("loading 之後讀完", () => {
  it("同一條換成下一筆與「決定下一筆」", async () => {
    deferredFetch();
    const { host, set } = await mount(value("loading", []));
    await press(host, "看過了");
    await set(value("ready"));
    expect(bar(host)!.textContent).toContain("#101 下一筆的標題");
    expect(controls(bar(host)!)).toEqual(["決定下一筆", "留在這裡"]);
  });

  it(`「決定下一筆」晚出現：出現後 ${GO_GUARD_MS} 毫秒內不吃點擊`, async () => {
    let now = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    deferredFetch();
    const { host, set } = await mount(value("loading", []));
    await press(host, "看過了");
    now += GO_GUARD_MS * 10;
    await set(value("ready"));
    const click = async (): Promise<boolean> => {
      const e = new MouseEvent("click", { bubbles: true, cancelable: true });
      await act(async () => void bar(host)!.querySelector("a")!.dispatchEvent(e));
      return e.defaultPrevented;
    };
    now += GO_GUARD_MS - 100;
    expect(await click()).toBe(true);
    now += 200;
    expect(await click()).toBe(false);
  });

  it("loading 時按「留在這裡」：條收掉，按鈕列回來", async () => {
    deferredFetch();
    const { host } = await mount(value("loading"));
    await press(host, "看過了");
    await press(bar(host)!, "留在這裡");
    expect(bar(host)).toBeNull();
    expect(host.querySelector<HTMLElement>(".next-bar-slot")!.hidden).toBe(false);
  });
});
