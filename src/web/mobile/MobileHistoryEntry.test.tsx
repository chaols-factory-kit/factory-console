// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { MantineProvider } from "@mantine/core";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { HistoryResponse } from "../../shared/history.ts";
import type { Task } from "../../shared/model.ts";
import { relationOf, type RelationsState } from "../relations/useRelations.ts";
import { SubtaskProvider } from "../relations/SubtaskContext.tsx";
import type { HistoryState } from "../task/history/useTaskHistory.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { formatTime } from "../time.ts";
import { MobileHistoryEntry } from "./MobileHistoryEntry.tsx";
import { MobileTask } from "./MobileTask.tsx";

// 手機任務頁最下面的「完整歷史」入口（specs/mobile-task-history 的 2.1）。

const LATEST = "2026-12-22T09:30:00Z";
const RESPONSE: HistoryResponse = {
  entries: [
    { at: LATEST, source: "pr", text: "開了 PR #9", parts: [{ at: LATEST, text: "opened", ref: { kind: "none" } }] },
    { at: "2026-12-22T09:00:00Z", source: "status", text: "任務開了", parts: [{ at: "2026-12-22T09:00:00Z", text: "opened", ref: { kind: "none" } }] },
  ],
  failed: [],
};

let urls: string[] = [];
const historyCalls = (): number => urls.filter((u) => u.includes("/history")).length;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});

beforeEach(() => {
  urls = [];
  window.scrollTo = vi.fn() as typeof window.scrollTo;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => (urls.push(url), { ok: true, status: 200, json: async () => RESPONSE })),
  );
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function mount(node: ReactNode) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const show = async (next: ReactNode): Promise<void> => {
    await act(async () => root.render(<MantineProvider>{next}</MantineProvider>));
  };
  await show(node);
  return { host, show };
}

const entry = async (history: HistoryState): Promise<HTMLElement> => (await mount(<MobileHistoryEntry number={12} history={history} />)).host;
const link = (host: HTMLElement): HTMLAnchorElement => host.querySelector<HTMLAnchorElement>("a[data-history-link]")!;
const loaded = (response: HistoryResponse): HistoryState => ({ phase: "loaded", response });

const mk = (number: number, over: Partial<Task> = {}): Task =>
  ({
    number,
    title: `任務${number}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [], waiting_items: [], stations: [], edges: [], current: null, previous_state: null, anomaly: false, anomaly_reasons: [], unknown_labels: [] },
    label_events: [],
    place: { box: "實作", state: "running", since: "2026-01-10T09:00:00Z" },
    pulls: [],
    severity: { level: "normal", labels: ["fac-sev-normal"], conflict: false },
    ...over,
  }) as Task;

function page(task: Task, history = false): ReactNode {
  const relations: RelationsState = {
    phase: "loaded",
    status: "ok",
    relations: { [task.number]: { status: "ok", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [] } },
  };
  return (
    <SubtaskProvider tasks={[task]} relations={relations}>
      <MobileTask
        tasks={[task]}
        number={task.number}
        raw={String(task.number)}
        history={history}
        failure={null}
        relations={relations}
        relation={relationOf(relations, task.number)}
        repo="acme/widgets"
        specs={[]}
        now="2026-01-10T09:30:00Z"
        onRetry={() => {}}
      />
    </SubtaskProvider>
  );
}

const wait = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

const recent = (host: HTMLElement): HTMLAnchorElement[] => [...host.querySelectorAll<HTMLAnchorElement>("a[data-history-recent]")];

// 列什麼、各種狀態寫什麼在 HistoryLink.test.tsx：電腦與手機是同一個元件。這裡只看手機的差別。
describe("手機的最近的歷史", () => {
  it("跟右欄同一個元件，連到手機歷史頁，能點的地方是手機的高度", async () => {
    const host = await entry(loaded(RESPONSE));
    expect(host.querySelector('[data-part="history-entry"] h3')?.textContent).toBe("最近的歷史");
    expect(recent(host).map((a) => a.querySelector("time")?.textContent)).toEqual([formatTime(LATEST).slice(5), formatTime("2026-12-22T09:00:00Z").slice(5)]);
    expect([...host.querySelectorAll("a")].map((a) => a.getAttribute("href"))).toEqual(Array(3).fill("#/m/task/12/history"));
    expect(link(host).textContent).toBe("看完整歷史（2）");
    expect(link(host).closest('[class*="touch"]')).not.toBeNull();
    expect(host.querySelector("button, form, input, textarea, select")).toBeNull();
    expect(host.textContent).not.toContain("2 件事");
  });
});

describe("手機任務頁上的入口", () => {
  it("在「決定」之後、是任務頁最後一塊", async () => {
    const { host } = await mount(page(mk(12)));
    const decisions = host.querySelector('details[data-section="decisions"]')!;
    expect(decisions.compareDocumentPosition(link(host)) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(host.querySelector(".m-task")!.lastElementChild!.contains(link(host))).toBe(true);
    expect(link(host).textContent).toBe("看完整歷史（2）");
  });

  it("點最近的一件：手機歷史頁展開並捲到那一件，歷史只讀 1 次", async () => {
    const full = { ...RESPONSE, entries: RESPONSE.entries.map((e) => ({ ...e, parts: [{ ...e.parts[0]!, body: `${e.text}的全文` }] })) };
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (urls.push(url), { ok: true, status: 200, json: async () => full })));
    const seen: string[] = [];
    const proto = HTMLElement.prototype as { scrollIntoView?: unknown };
    proto.scrollIntoView = function (this: HTMLElement) {
      seen.push(this.querySelector("[data-history-text]")?.textContent ?? "");
    };
    try {
      const task = mk(12);
      const { host, show } = await mount(page(task));
      await act(async () => {});
      await act(async () => void recent(host)[1]!.click());
      await show(page(task, true));
      expect([...host.querySelectorAll("[data-history-body]")].map((b) => b.textContent)).toEqual(["任務開了的全文"]);
      expect(seen).toContain("任務開了");
      expect(historyCalls()).toBe(1);
      // 回任務頁再按「看完整歷史」：不帶上一次指定的那一件。
      await show(page(task));
      await act(async () => void link(host).click());
      await show(page(task, true));
      expect(host.querySelectorAll("[data-history-body]")).toHaveLength(0);
    } finally {
      delete proto.scrollIntoView;
      window.location.hash = "";
    }
  });

  it("掛上走 60 秒 /history 剛好 1 次；切到歷史頁再回來仍是 1 次", async () => {
    vi.useFakeTimers();
    const task = mk(12);
    const { host, show } = await mount(page(task));
    await wait(60_000);
    expect(historyCalls()).toBe(1);
    expect(urls).toContain("/api/tasks/12/history");
    await show(page(task, true));
    expect(host.querySelector("h2")?.textContent).toBe("完整歷史");
    await show(page(task));
    await wait(60_000);
    expect(link(host).textContent).toBe("看完整歷史（2）");
    expect(historyCalls()).toBe(1);
  });

  it("標籤數變了才再讀一次", async () => {
    vi.useFakeTimers();
    const { show } = await mount(page(mk(12)));
    // 換了物件、三個數字沒變：不讀。
    await show(page(mk(12, { title: "改了標題" })));
    await wait(60_000);
    expect(historyCalls()).toBe(1);
    await show(page(mk(12, { label_events: [{}] as never })));
    await wait(60_000);
    expect(historyCalls()).toBe(2);
  });

  it("已關任務：完整版讀好才讀歷史，只讀 1 次", async () => {
    let finish: (r: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        urls.push(url);
        // 讀取畫面另外讀名詞表：只接住單筆讀取那一個。
        if (url.includes("/load")) return new Promise<Response>((r) => (finish = r));
        return Promise.resolve({ ok: true, status: 200, json: async () => RESPONSE });
      }),
    );
    const { host } = await mount(page(mk(12, { state: "closed", place: null, slim: true } as never)));
    expect(historyCalls()).toBe(0);
    await act(async () => finish(new Response(`${JSON.stringify({ type: "task", task: mk(12) })}\n`)));
    await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
    expect(historyCalls()).toBe(1);
    expect(link(host).textContent).toBe("看完整歷史（2）");
  });
});

describe("完整歷史入口的樣式與預覽情境", () => {
  const css = readFileSync(resolve(__dirname, "MobileHistoryEntry.module.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");

  it("跟「決定」之間一條細線，不用粗體", () => {
    expect(css).toMatch(/\.root\s*\{[^}]*border-top:\s*1px solid var\(--mantine-color-default-border\)/);
    expect(css).not.toContain("font-weight");
  });

  it("contract.json 有「手機任務頁：完整歷史入口」", () => {
    const contract = JSON.parse(readFileSync(resolve(__dirname, "../../../.factory/contract.json"), "utf8")) as { preview: { scenarios: { name: string; how: string; from: string }[] } };
    const scenario = contract.preview.scenarios.find((s) => s.name === "手機任務頁：完整歷史入口");
    expect(scenario?.how).toContain("#/m/task/2381");
    expect(scenario?.from).toBe("specs/mobile-task-history/");
  });
});
