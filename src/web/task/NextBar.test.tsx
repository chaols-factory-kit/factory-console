// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { HandlingCtx } from "../../shared/handling.ts";
import type { GateSettings, PullRequest, SpecFeature, Task } from "../../shared/model.ts";
import { WontDoActions } from "../actions/WontDo.tsx";
import { clearSentDecisions, reconcile } from "../actions/sentDecision.ts";
import { Providers } from "../Providers.tsx";
import { GateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { settings } from "../settings/gateTestKit.tsx";
import { ApprovalBar } from "../specs/ApprovalBar.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { ActionDock } from "./ActionDock.tsx";
import { DecisionQueueProvider } from "./DecisionQueueContext.tsx";
import { GO_GUARD_MS, NextBar } from "./NextBar.tsx";
import { SpecBar } from "./stations/SpecBar.tsx";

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
const pull = (evidence: boolean): PullRequest =>
  ({
    number: 9,
    branch: "task/7",
    state: "open",
    ci: "success",
    head_sha: "bbbbbbb",
    risk_note: null,
    evidence: evidence ? { body: "## 證據 — 9\n\n證據內文", at: "2026-01-10T09:30:00Z", commit: "bbbbbbb" } : null,
    evidence_valid: evidence,
    impersonated_notes: [],
  }) as unknown as PullRequest;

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
    place: { box, state: "waiting", since: SINCE },
    pulls: [],
    decisions: [],
    ...over,
  }) as unknown as Task;

// 待決定清單裡的親自決定：規格關卡的需求那一格是停（同 nextDecision.test）。
const handlingSettings = {
  status: "ok",
  gates: [],
  presets: [],
  cells: { requirements: "stop", design: "auto", tasks: "stop", review: "stop", verify: "auto" },
  reviewed_label: "fac-gate-reviewed",
} as unknown as GateSettings;
const ctx: HandlingCtx = { settings: handlingSettings, parent: () => null };
const owner = (number: number, title: string): Task =>
  ({
    number,
    title,
    state: "open",
    status_labels: [],
    gate_labels: [],
    place: { box: "規格關卡", state: "waiting", since: SINCE },
    severity: { level: null, labels: [], conflict: false },
    line: { waiting: [], waiting_items: [{ cell: "requirements" }] },
  }) as unknown as Task;
const QUEUE = [owner(101, "下一筆的標題"), owner(102, "再下一筆")];

let root: Root;
async function mount(node: ReactNode, queue: Task[] = QUEUE): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers>
        <GateSettingsContext.Provider value={settings()}>
          <DecisionQueueProvider value={{ queue, ctx, status: "ready" }}>{node}</DecisionQueueProvider>
        </GateSettingsContext.Provider>
      </Providers>,
    );
  });
  return host;
}

// 送出的那一步停在這裡，測試自己決定什麼時候回。
function deferredFetch(): { fetch: ReturnType<typeof vi.fn>; reply: (ok: boolean) => Promise<void> } {
  let resolve: (r: Response) => void = () => {};
  const f = vi.fn(
    () =>
      new Promise<Response>((r) => {
        resolve = r;
      }),
  );
  vi.stubGlobal("fetch", f);
  return {
    fetch: f,
    reply: async (ok) => {
      await act(async () => resolve(new Response(JSON.stringify(ok ? { ok: true } : { ok: false, error: "壞了" }), { status: 200 })));
    },
  };
}

const button = (host: HTMLElement, text: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === text);
const press = async (host: HTMLElement, text: string): Promise<void> => {
  const b = button(host, text);
  expect(b, `找不到「${text}」`).toBeDefined();
  await act(async () => b!.click());
};
const typeInto = async (ta: HTMLTextAreaElement, v: string): Promise<void> => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(ta, v);
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const bar = (host: HTMLElement): HTMLElement | null => host.querySelector('[data-block="next-bar"]');
const slot = (host: HTMLElement): HTMLElement => host.querySelector(".next-bar-slot")!;

function feature(): SpecFeature {
  return {
    name: "console",
    issue: 7,
    spec_json: {
      content: JSON.stringify({
        approvals: {
          requirements: { generated: true, approved: false },
          design: { generated: false, approved: false },
          tasks: { generated: false, approved: false },
        },
      }),
      sha: "SJ",
    },
    files: { "requirements.md": { content: "需求全文", sha: "R1" } },
  } as unknown as SpecFeature;
}

// 七種決定動作：核准、退回、看過了、合併、送出回答、送回分辨、判定不做。
const SEVEN: { name: string; run: (host: HTMLElement) => Promise<void>; node: () => ReactNode }[] = [
  {
    name: "核准（規格）",
    node: () => <SpecBar feature={feature()} onDone={() => {}} />,
    run: (h) => press(h, "核准"),
  },
  {
    name: "核准（規格功能頁）",
    node: () => <ApprovalBar feature={feature()} onDone={() => {}} />,
    run: (h) => press(h, "核准"),
  },
  {
    name: "退回",
    node: () => <ActionDock task={task("審查關卡", "fac-review-clean", { pulls: [pull(false)] })} />,
    run: async (h) => {
      await press(h, "退回");
      await typeInto(h.querySelector<HTMLTextAreaElement>('textarea[aria-label="退回原因"]')!, "不對");
      await press(h, "送出退回");
    },
  },
  {
    name: "看過了",
    node: () => <ActionDock task={task("審查關卡", "fac-review-clean", { pulls: [pull(false)] })} />,
    run: (h) => press(h, "看過了"),
  },
  {
    name: "合併",
    node: () => <ActionDock task={task("驗證關卡", "fac-evidence", { pulls: [pull(true)] })} />,
    run: (h) => press(h, "合併 PR #9"),
  },
  {
    name: "送出回答",
    node: () => <ActionDock task={task("待補充", "fac-needs-info")} />,
    run: async (h) => {
      await typeInto(h.querySelector<HTMLTextAreaElement>("textarea")!, "回答");
      await press(h, "送出回答");
    },
  },
  {
    name: "送回分辨",
    node: () => <ActionDock task={task("待裁決", "fac-needs-decision")} />,
    run: (h) => press(h, "送回分辨"),
  },
  {
    name: "判定不做",
    node: () => <ActionDock task={task("待裁決", "fac-needs-decision")} />,
    run: (h) => press(h, "判定不做"),
  },
  {
    name: "關掉（不處理）",
    node: () => (
      <NextBar task={{ number: 7 }}>
        <WontDoActions task={task("不處理", "fac-wont-do")} />
      </NextBar>
    ),
    run: (h) => press(h, "關掉"),
  },
];

describe("七種決定動作送出之後都出現同一條", () => {
  for (const s of SEVEN) {
    it(s.name, async () => {
      const d = deferredFetch();
      const host = await mount(s.node());
      expect(bar(host)).toBeNull();
      await s.run(host);
      expect(d.fetch).toHaveBeenCalled();
      const b = bar(host);
      expect(b, "沒有出現下一筆那一條").not.toBeNull();
      const text = b!.textContent ?? "";
      expect(text).toContain("已送出");
      expect(text).toContain("#101 下一筆的標題");
      expect(text).toContain("規格關卡，還有 2 筆等你決定");
      expect(button(b!, "決定下一筆") ?? b!.querySelector("a")).not.toBeNull();
      expect(button(b!, "留在這裡")).toBeDefined();
      // 原本的按鈕列藏起來，不卸掉
      expect(slot(host).hidden).toBe(true);
    });
  }
});

describe("成功、失敗", () => {
  const dock = (): ReactNode => <ActionDock task={task("審查關卡", "fac-review-clean", { pulls: [pull(false)] })} />;

  it("成功只換結果字，下一筆與按鈕不動", async () => {
    const d = deferredFetch();
    const host = await mount(dock());
    await press(host, "看過了");
    const before = bar(host)!.querySelector(".next-bar-info")!.textContent;
    await d.reply(true);
    const b = bar(host)!;
    expect(b.querySelector(".next-bar-done")!.textContent).toBe("已標記看過了");
    expect(b.querySelector(".next-bar-info")!.textContent).toBe(before);
    expect(b.querySelector("a")!.textContent).toBe("決定下一筆");
    expect(button(b, "留在這裡")).toBeDefined();
  });

  it("成功後同一份清單再重讀一輪，記錄還在（seenAt 是按下那一刻的值）", async () => {
    const d = deferredFetch();
    const host = await mount(dock());
    await press(host, "看過了");
    await d.reply(true);
    // 清單裡那一筆的 place 跟按下那一刻一樣：不放手
    const same = task("審查關卡", "fac-review-clean");
    await act(async () => reconcile([same]));
    await act(async () => reconcile([same]));
    expect(bar(host)).not.toBeNull();
  });

  it("失敗：條收掉，按鈕回來，可以再按", async () => {
    const d = deferredFetch();
    const host = await mount(dock());
    await press(host, "看過了");
    expect(bar(host)).not.toBeNull();
    await d.reply(false);
    expect(bar(host)).toBeNull();
    expect(slot(host).hidden).toBe(false);
    expect(button(host, "看過了")).toBeDefined();
    expect(button(host, "看過了")!.disabled).toBe(false);
  });

  it("成功而同一筆馬上又有東西要決定（place 變了）：換成它自己的按鈕", async () => {
    const d = deferredFetch();
    const host = await mount(dock());
    await press(host, "看過了");
    await d.reply(true);
    const again = task("審查關卡", "fac-review-clean", { place: { box: "審查關卡", state: "waiting", since: "2026-02-02T00:00:00Z" } });
    await act(async () => reconcile([again]));
    expect(bar(host)).toBeNull();
    expect(slot(host).hidden).toBe(false);
  });
});

describe("留在這裡", () => {
  it("收掉那一條；還沒有結果時按鈕列顯示已送出、不能再按", async () => {
    deferredFetch();
    const host = await mount(<ActionDock task={task("審查關卡", "fac-review-clean", { pulls: [pull(false)] })} />);
    await press(host, "看過了");
    await press(bar(host)!, "留在這裡");
    expect(bar(host)).toBeNull();
    expect(slot(host).hidden).toBe(false);
    const seen = [...host.querySelectorAll("button")].find((b) => (b.textContent ?? "").includes("已送出"));
    expect(seen, "按鈕列沒有顯示已送出").toBeDefined();
    expect(seen!.disabled).toBe(true);
  });
});

describe("連按兩下不跳", () => {
  it(`條掛上後 ${GO_GUARD_MS} 毫秒內「決定下一筆」不吃點擊，之後才吃`, async () => {
    let now = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    deferredFetch();
    const host = await mount(<ActionDock task={task("審查關卡", "fac-review-clean", { pulls: [pull(false)] })} />);
    await press(host, "看過了");
    const go = bar(host)!.querySelector<HTMLAnchorElement>("a")!;
    expect(go.getAttribute("href")).toBe("#/task/101");
    now += GO_GUARD_MS - 100;
    const early = new MouseEvent("click", { bubbles: true, cancelable: true });
    await act(async () => void go.dispatchEvent(early));
    expect(early.defaultPrevented).toBe(true);
    now += 200;
    const late = new MouseEvent("click", { bubbles: true, cancelable: true });
    await act(async () => void go.dispatchEvent(late));
    expect(late.defaultPrevented).toBe(false);
  });

  it("「決定下一筆」在右側，不是第一顆", async () => {
    deferredFetch();
    const host = await mount(<ActionDock task={task("審查關卡", "fac-review-clean", { pulls: [pull(false)] })} />);
    await press(host, "看過了");
    const css = readFileSync("src/web/styles.css", "utf8");
    expect(css).toMatch(/\.next-bar-btns\s*\{[^}]*margin-left:\s*auto/);
    expect(bar(host)!.lastElementChild!.className).toContain("next-bar-btns");
  });
});

describe("沒有下一筆", () => {
  it("只寫結果與「都決定完了」，沒有按鈕", async () => {
    deferredFetch();
    const host = await mount(<ActionDock task={task("審查關卡", "fac-review-clean", { pulls: [pull(false)] })} />, []);
    await press(host, "看過了");
    const b = bar(host)!;
    expect(b.textContent).toContain("已送出");
    expect(b.textContent).toContain("都決定完了");
    expect(b.querySelector("a")).toBeNull();
    expect(b.querySelector("button")).toBeNull();
  });

  it("剩下的全是不處理：也寫「都決定完了」", async () => {
    deferredFetch();
    const wont = { ...owner(103, "不處理的"), status_labels: ["fac-wont-do"] } as Task;
    const host = await mount(<ActionDock task={task("審查關卡", "fac-review-clean", { pulls: [pull(false)] })} />, [wont]);
    await press(host, "看過了");
    expect(bar(host)!.textContent).toContain("都決定完了");
  });

  it("剛送出的那幾筆不算下一筆", async () => {
    deferredFetch();
    const host = await mount(<ActionDock task={task("審查關卡", "fac-review-clean", { pulls: [pull(false)] })} />, [
      { ...owner(7, "自己"), place: { box: "審查關卡", state: "waiting", since: SINCE } } as Task,
      owner(101, "下一筆的標題"),
    ]);
    await press(host, "看過了");
    expect(bar(host)!.textContent).toContain("#101");
    expect(bar(host)!.textContent).not.toContain("#7 ");
    expect(bar(host)!.textContent).toContain("還有 1 筆");
  });
});

describe("寬度不夠", () => {
  it("樣式：窄的時候按鈕換到上面、字在下，與手機同一個排法", () => {
    const css = readFileSync("src/web/styles.css", "utf8");
    expect(css).toMatch(/@container \(max-width: \d+px\)\s*\{\s*\.next-bar-btns\s*\{[^}]*order:\s*-1[^}]*flex-basis:\s*100%/);
    expect(css).toMatch(/\.next-bar\s*\{[^}]*container-type:\s*inline-size/);
  });
});
