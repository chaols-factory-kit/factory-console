// @vitest-environment jsdom
// 中欄的每一排按鈕送出之後原地換成那一條（specs/next-decision-all-sends/design.md 的 D，tasks.md 5.1）。
import { readFileSync } from "node:fs";
import { act, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PullRequest, Task } from "../../shared/model.ts";
import { clearSentDecisions } from "../actions/sentDecision.ts";
import { Providers } from "../Providers.tsx";
import { GateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { settings } from "../settings/gateTestKit.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { ActionDock } from "./ActionDock.tsx";
import { ReviewButtons } from "./stations/ReviewDecide.tsx";
import { Failed } from "./stations/Triage.tsx";
import { VerifyButtons } from "./stations/VerifyDecide.tsx";
import { RerunButton } from "./stopped/RerunButton.tsx";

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
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

afterEach(() => {
  cleanupTestRoots();
  clearSentDecisions();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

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
    gate_labels: [],
    severity: { level: "normal", labels: ["fac-sev-normal"], conflict: false },
    line: { stations: [], edges: [], current: "分辨", previous_state: "fac-ready", anomaly: false, anomaly_reasons: [], unknown_labels: [], waiting: [], waiting_items: [] },
    label_events: [],
    place: { box, state: "waiting", since: "2026-01-01T00:00:00Z" },
    pulls: [],
    decisions: [],
    ...over,
  }) as unknown as Task;

const review = task("審查關卡", "fac-review-clean", { pulls: [pull(false)] });
const verify = task("驗證關卡", "fac-evidence", { pulls: [pull(true)] });
const stopped = task("實作", "fac-ready");
const failed = task("分辨", "fac-triage");
const wontDo = task("不處理", "fac-wont-do");

let root: Root;
async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers>
        <GateSettingsContext.Provider value={settings()}>{node}</GateSettingsContext.Provider>
      </Providers>,
    );
  });
  return host;
}

// 送出停在這裡，測試自己決定什麼時候回。
function deferredFetch(): { reply: (ok: boolean) => Promise<void>; urls: string[] } {
  let resolve: (r: Response) => void = () => {};
  const urls: string[] = [];
  vi.stubGlobal("fetch", (input: unknown) => {
    urls.push(String(input));
    return new Promise<Response>((r) => {
      resolve = r;
    });
  });
  return {
    urls,
    reply: async (ok) => {
      await act(async () => resolve(new Response(JSON.stringify(ok ? { ok: true } : { ok: false, error: "壞了" }), { status: 200 })));
    },
  };
}

const button = (host: Element, text: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll("button")].find((b) => b.textContent!.trim() === text);
const press = async (host: Element, text: string): Promise<void> => {
  const b = button(host, text);
  expect(b, `找不到「${text}」`).toBeDefined();
  await act(async () => b!.click());
};
const reasonBox = (host: Element): HTMLTextAreaElement => host.querySelector<HTMLTextAreaElement>('textarea[aria-label="退回原因"]')!;
const typeReason = async (host: Element, v: string): Promise<void> => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(reasonBox(host), v);
    reasonBox(host).dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const sendBack = async (host: Element): Promise<void> => {
  await press(host, "退回");
  await typeReason(host, "不對");
  await press(host, "送出退回");
};
const bar = (host: Element): HTMLElement | null => host.querySelector('[data-block="next-bar"]');
const hidden = (el: Element): boolean => el.closest(".next-bar-slot[hidden]") !== null;
const buttonsShown = (host: Element): string[] =>
  [...host.querySelectorAll("button")].filter((b) => !hidden(b) && b.closest('[data-block="next-bar"]') === null).map((b) => b.textContent!.trim());

interface Row {
  name: string;
  node: () => ReactNode;
  run: (host: HTMLElement) => Promise<void>;
  // 按下去之前看得到、按下去之後要全部收掉的鈕
  buttons: string[];
  // 那一排不貼底（跟在內文後面）
  flow: boolean;
  path: string;
}

const ROWS: Row[] = [
  { name: "審查「看過了」", node: () => <ReviewButtons task={review} />, run: (h) => press(h, "看過了"), buttons: ["看過了", "退回"], flow: false, path: "/api/tasks/7/reviewed" },
  { name: "審查「退回」", node: () => <ReviewButtons task={review} />, run: sendBack, buttons: ["看過了", "退回"], flow: false, path: "/api/tasks/7/step-back" },
  { name: "驗證「合併」", node: () => <VerifyButtons task={verify} />, run: (h) => press(h, "合併 PR #9"), buttons: ["合併 PR #9", "退回"], flow: false, path: "/api/pulls/9/merge" },
  { name: "驗證「退回」", node: () => <VerifyButtons task={verify} />, run: sendBack, buttons: ["合併 PR #9", "退回"], flow: false, path: "/api/tasks/7/step-back" },
  { name: "停下來的「重新派工」", node: () => <RerunButton task={stopped} station="實作" />, run: (h) => press(h, "重新派工"), buttons: ["重新派工"], flow: true, path: "/api/tasks/7/rerun" },
  { name: "分辨站工人失敗「重新派工」", node: () => <Failed task={failed} row={null} />, run: (h) => press(h, "重新派工"), buttons: ["重新派工", "判定不做"], flow: true, path: "/api/tasks/7/rerun" },
  { name: "分辨站工人失敗「判定不做」", node: () => <Failed task={failed} row={null} />, run: (h) => press(h, "判定不做"), buttons: ["重新派工", "判定不做"], flow: true, path: "/api/tasks/7/status" },
  { name: "不處理的「關掉」", node: () => <ActionDock task={wontDo} />, run: (h) => press(h, "關掉"), buttons: ["關掉", "送回分辨"], flow: true, path: "/api/tasks/7/close" },
  { name: "不處理的「送回分辨」", node: () => <ActionDock task={wontDo} />, run: (h) => press(h, "送回分辨"), buttons: ["關掉", "送回分辨"], flow: true, path: "/api/tasks/7/retriage" },
];

describe("中欄的每一排按下去原地換成那一條", () => {
  for (const row of ROWS) {
    it(row.name, async () => {
      const d = deferredFetch();
      const host = await mount(row.node());
      expect(buttonsShown(host)).toEqual(expect.arrayContaining(row.buttons));
      await row.run(host);
      expect(d.urls.at(-1)).toBe(row.path);
      expect(host.querySelectorAll('[data-block="next-bar"]')).toHaveLength(1);
      expect(bar(host)!.textContent).toContain("已送出");
      expect(bar(host)!.dataset.flow).toBe(row.flow ? "true" : undefined);
      // 那一排按鈕全部收掉
      expect(buttonsShown(host).filter((b) => row.buttons.includes(b) || b === "送出退回")).toEqual([]);
    });

    it(`${row.name}：失敗時條收掉、按鈕回來`, async () => {
      const d = deferredFetch();
      const host = await mount(row.node());
      await row.run(host);
      expect(bar(host)).not.toBeNull();
      await d.reply(false);
      expect(bar(host)).toBeNull();
      expect(host.querySelector(".next-bar-slot[hidden]")).toBeNull();
      if (row.path.endsWith("/step-back")) {
        expect(reasonBox(host).value).toBe("不對");
        expect(button(host, "送出退回")!.disabled).toBe(false);
      } else {
        for (const b of row.buttons) expect(button(host, b)!.disabled, b).toBe(false);
      }
    });
  }
});

// 上線失敗的任務頁同時有兩排「重新派工」：停下來那一塊，與上線站「執行紀錄」那一步（需求 2.4）。
describe("上線失敗的兩排「重新派工」：只有按下去的那一排換成那一條", () => {
  const shipFailed = task("上線", "fac-ready");
  const STOPPED_ROW = '[data-part="rerun"]';
  const RUN_ROW = '[data-part="triage-buttons"]';
  const cases = [
    { name: "按停下來那一塊的「重新派工」", pressed: STOPPED_ROW, other: RUN_ROW, label: "重新派工" },
    { name: "按執行紀錄那一排的「重新派工」", pressed: RUN_ROW, other: STOPPED_ROW, label: "重新派工" },
    { name: "按執行紀錄那一排的「判定不做」", pressed: RUN_ROW, other: STOPPED_ROW, label: "判定不做" },
  ];
  for (const c of cases) {
    it(c.name, async () => {
      deferredFetch();
      const host = await mount(
        <>
          <RerunButton task={shipFailed} station="上線" />
          <Failed task={shipFailed} row={null} />
        </>,
      );
      await press(host.querySelector(c.pressed)!, c.label);
      expect(host.querySelectorAll('[data-block="next-bar"]')).toHaveLength(1);
      // 那一條在按的那一排的位置，那一排收掉；另一排照原樣看得到。
      expect(bar(host)!.nextElementSibling!.querySelector(c.pressed)).not.toBeNull();
      expect(hidden(host.querySelector(c.pressed)!)).toBe(true);
      expect(hidden(host.querySelector(c.other)!)).toBe(false);
    });
  }
});

describe("「送回分辨」失敗後理由還在", () => {
  it("寫過的理由照舊，而且看得到", async () => {
    const d = deferredFetch();
    const host = await mount(<ActionDock task={wontDo} />);
    const box = (): HTMLTextAreaElement => host.querySelector<HTMLTextAreaElement>('textarea[aria-label="送回分辨的理由"]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box(), "其實要做");
      box().dispatchEvent(new Event("input", { bubbles: true }));
    });
    await press(host, "送回分辨");
    await d.reply(false);
    expect(box().value).toBe("其實要做");
    expect(hidden(box())).toBe(false);
  });
});

describe("重新派工的兩行說明與失敗的紅字", () => {
  it("按鈕與兩行說明一起收", async () => {
    deferredFetch();
    const host = await mount(<RerunButton task={stopped} station="實作" />);
    await press(host, "重新派工");
    expect(hidden(host.querySelector('[data-part="rerun-note"]')!)).toBe(true);
  });

  it("失敗的紅字照舊在按鈕下面", async () => {
    const d = deferredFetch();
    const host = await mount(<RerunButton task={stopped} station="實作" />);
    await press(host, "重新派工");
    expect(bar(host)).not.toBeNull();
    await d.reply(false);
    const error = host.querySelector<HTMLElement>('[data-part="rerun-error"]')!;
    expect(error.textContent).toBe("壞了");
    expect(hidden(error)).toBe(false);
    expect(Boolean(button(host, "重新派工")!.compareDocumentPosition(error) & Node.DOCUMENT_POSITION_FOLLOWING)).toBe(true);
  });
});

describe("「留在這裡」之後剛按過的按鈕不能按", () => {
  const queued = task("規格關卡", "fac-needs-spec", { number: 101, title: "下一筆", line: { waiting: [], waiting_items: [{ cell: "requirements" }] } });
  const withNext = async (node: ReactNode): Promise<HTMLElement> => {
    const { DecisionQueueProvider } = await import("./DecisionQueueContext.tsx");
    const ctx = { settings: { status: "ok", gates: [], presets: [], cells: { requirements: "stop" }, reviewed_label: "" } as never, parent: () => null };
    return mount(<DecisionQueueProvider value={{ queue: [queued], ctx, status: "ready" }}>{node}</DecisionQueueProvider>);
  };
  const cases: { name: string; node: () => ReactNode; press: string; done: string }[] = [
    { name: "審查", node: () => <ReviewButtons task={review} />, press: "看過了", done: "已標記看過了" },
    { name: "驗證", node: () => <VerifyButtons task={verify} />, press: "合併 PR #9", done: "已送出合併 PR #9" },
  ];
  for (const c of cases) {
    it(c.name, async () => {
      const d = deferredFetch();
      const host = await withNext(c.node());
      await press(host, c.press);
      await d.reply(true);
      await press(bar(host)!, "留在這裡");
      expect(bar(host)).toBeNull();
      expect(button(host, c.done)!.disabled).toBe(true);
    });
  }
});

describe("寬度不夠時按鈕在上、字在下（驗收 1.13）", () => {
  // 一列要放得下：結果字、下一筆（最少 240）、兩顆按鈕（約 230）、兩個間距 24。
  // 門檻低於這個和，中欄在中間寬度時按鈕會自己換到字的下面。
  const threshold = (selector: string): number => {
    const css = readFileSync("src/web/styles.css", "utf8");
    const at = new RegExp(`@container \\(max-width: (\\d+)px\\)\\s*\\{\\s*${selector}\\s*\\{[^}]*order:\\s*-1`).exec(css);
    return Number(at?.[1]);
  };

  it("貼底的那一條：結果字最長約 190（合併），門檻不低於 690", () => {
    expect(threshold("\\.next-bar:not\\(\\[data-flow\\]\\) \\.next-bar-btns")).toBeGreaterThanOrEqual(690);
  });

  // 跟在內文後面的那一條往下長：放得下卻換成兩列的話，「決定下一筆」會落在剛按的那顆按鈕的位置。
  it("跟在內文後面的那一條：結果字短，放得下就不換行（門檻低於 630，1280 寬的中欄是一列）", () => {
    expect(threshold("\\.next-bar-btns")).toBeGreaterThanOrEqual(590);
    expect(threshold("\\.next-bar-btns")).toBeLessThan(630);
  });
});
