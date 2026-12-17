// @vitest-environment jsdom
import { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { MantineProvider } from "@mantine/core";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Box, Relations, Station, Task, TaskState } from "../../shared/model.ts";
import type { Blocker } from "../../shared/waiting-on.ts";
import { Providers } from "../Providers.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MapCard } from "./MapCard.tsx";
import { PipelineMap } from "./PipelineMap.tsx";

const NOW = "2026-12-09T12:00:00Z";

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
  cleanupTestRoots();
  document.body.innerHTML = "";
});

function task(
  number: number,
  box: Box,
  state: TaskState,
  extra: { title?: string; station?: boolean; from?: Station | "來源不明" | null; closed?: boolean } = {},
): Task {
  return {
    number,
    title: extra.title ?? `任務 ${number}`,
    body: "",
    state: extra.closed ? "closed" : "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [] },
    label_events: [],
    place: extra.closed
      ? null
      : { box, state, since: null, blocker_station: extra.station ?? true, stopped_from: extra.from ?? null },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  } as unknown as Task;
}
const rel = (blocked_by: number[]): Relations => ({
  status: "ok",
  parent: null,
  children: [],
  blocked_by,
  blocked_by_unlisted: [],
  blocks: [],
  mentioned_by: [],
});
const loaded = (relations: Record<number, Relations>): RelationsState => ({ phase: "loaded", status: "ok", relations });
const blockers = (...ns: number[]): Blocker[] => ns.map((number) => ({ number, via: "self", box: "實作", state: "queued", waitingFor: [] }));

function html(node: React.ReactNode): HTMLElement {
  const host = document.createElement("div");
  host.innerHTML = renderToStaticMarkup(
    <MantineProvider withCssVariables={false} withGlobalClasses={false}>
      {node}
    </MantineProvider>,
  );
  return host;
}

// jsdom 沒有排版。框內寬由測試給定：量到 width 就是 width。
function stubInnerWidth(width: number): void {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      constructor(private readonly cb: ResizeObserverCallback) {}
      observe(target: Element): void {
        this.cb([{ target, contentRect: { width } } as unknown as ResizeObserverEntry], this as unknown as ResizeObserver);
      }
      unobserve(): void {}
      disconnect(): void {}
    },
  );
}

describe("MapCard：等待中", () => {
  const t = task(10, "實作", "queued");
  it("有圖示與「等待中 #N」文字，擋住者編號連到那一筆的畫面", () => {
    const host = html(<MapCard task={t} now={NOW} view={{ kind: "waiting", blockers: blockers(7, 8) }} relations={loaded({})} />);
    expect(host.querySelector('[data-block="waiting"]')?.textContent).toContain("等待 #7 #8");
    expect(host.querySelector('[role="img"][aria-label="等待中"]')).not.toBeNull();
    const hrefs = [...host.querySelectorAll('[data-block="waiting"] a')].map((a) => a.getAttribute("href"));
    expect(hrefs).toEqual(["#/task/7", "#/task/8"]);
  });
  it("卡片本身仍連到這一筆，而且連結不巢狀", () => {
    const host = html(<MapCard task={t} now={NOW} view={{ kind: "waiting", blockers: blockers(7) }} relations={loaded({})} />);
    expect(host.querySelector("a a")).toBeNull();
    expect(host.querySelector('a[href="#/task/10"]')).not.toBeNull();
  });
  it("擋住者六個：列出前三個，其餘收成「＋3」，全部編號在 title", () => {
    const host = html(<MapCard task={t} now={NOW} view={{ kind: "waiting", blockers: blockers(1, 2, 3, 4, 5, 6) }} relations={loaded({})} />);
    const line = host.querySelector('[data-block="waiting"]')!;
    expect(line.textContent).toContain("＋3");
    expect(line.textContent).toContain("#3");
    expect(line.textContent).not.toContain("#4");
    expect(line.querySelector("[data-more]")?.getAttribute("title")).toBe("#4 待派工 #5 待派工 #6 待派工");
  });
  it("擋住者不在清單裡（box 是 null）照樣寫編號", () => {
    const host = html(<MapCard task={t} now={NOW} view={{ kind: "waiting", blockers: [{ number: 99, via: "self", box: null, state: "unlinked", waitingFor: [] }] }} relations={loaded({})} />);
    expect(host.querySelector('[data-block="waiting"]')?.textContent).toContain("#99");
  });
  it("標題含 <b> 顯示為字面，不長出標籤", () => {
    const evil = task(11, "實作", "queued", { title: "<b>粗</b><img src=x>" });
    const host = html(<MapCard task={evil} now={NOW} view={{ kind: "waiting", blockers: blockers(7) }} relations={loaded({})} />);
    expect(host.querySelector("[data-title]")?.textContent).toBe("<b>粗</b><img src=x>");
    expect(host.querySelector("b")).toBeNull();
    expect(host.querySelector("img")).toBeNull();
  });
  it("不知道、還沒讀、失敗、沒有憑證：各有對應的字", () => {
    const text = (view: Parameters<typeof MapCard>[0]["view"], relations: RelationsState): string =>
      html(<MapCard task={t} now={NOW} view={view} relations={relations} />).textContent ?? "";
    expect(text({ kind: "pending" }, { phase: "loading" })).not.toContain("關聯讀取");
    expect(html(<MapCard task={t} now={NOW} view={{ kind: "pending" }} relations={{ phase: "loading" }} />).querySelector('[data-block="pending"] [role="status"] .skel')).not.toBeNull();
    expect(text({ kind: "unknown", reason: "x" }, { phase: "failed", reason: "x" })).toContain("關聯讀取失敗");
    expect(text({ kind: "unknown", reason: "x" }, { phase: "loaded", status: "no-credential", relations: {} })).toContain(
      "關聯讀取失敗",
    );
    expect(text({ kind: "unknown", reason: "x" }, loaded({}))).toContain("關聯讀取失敗");
  });
  it("free 與沒給 view：不多任何一行", () => {
    expect(html(<MapCard task={t} now={NOW} view={{ kind: "free" }} relations={loaded({})} />).querySelector("[data-block]")).toBeNull();
    expect(html(<MapCard task={t} now={NOW} />).querySelector("[data-block]")).toBeNull();
  });
});

describe("MapCard：待裁決的來源", () => {
  it("來源上線：多一行「來源：上線站」", () => {
    const t = task(20, "待裁決", "waiting", { from: "上線" });
    expect(html(<MapCard task={t} now={NOW} />).querySelector("[data-source]")?.textContent).toBe("來源：上線站");
  });
  it("來源不明：寫「來源不明」，不留空", () => {
    const t = task(21, "待裁決", "waiting", { from: "來源不明" });
    expect(html(<MapCard task={t} now={NOW} />).querySelector("[data-source]")?.textContent).toBe("來源不明");
  });
  it("待開工：只寫「待開工」，不管 stopped_from", () => {
    for (const from of ["上線", "來源不明", null] as const) {
      const t = { ...task(23, "待裁決", "waiting", { from }), status_labels: ["fac-needs-decision"], body: "先放著，等廠主說開始。" } as Task;
      expect(html(<MapCard task={t} now={NOW} />).querySelector("[data-source]")?.textContent).toBe("待開工");
    }
  });
  it("不在待裁決框的卡片沒有來源那一行", () => {
    expect(html(<MapCard task={task(22, "實作", "running")} now={NOW} />).querySelector("[data-source]")).toBeNull();
  });
  it("關係讀不到時來源照樣顯示（來源不靠關係）", () => {
    const t = task(20, "待裁決", "waiting", { from: "分辨" });
    const host = html(<MapCard task={t} now={NOW} relations={{ phase: "failed", reason: "x" }} />);
    expect(host.querySelector("[data-source]")?.textContent).toBe("來源：分辨站");
  });
});

describe("PipelineMap：框標題與來源", () => {
  const base = [
    task(1, "實作", "queued"),
    task(2, "實作", "queued"),
    task(3, "實作", "queued"),
    task(4, "實作", "queued"),
    task(5, "實作", "queued"),
  ];
  const rels = loaded({ 1: rel([]), 2: rel([]), 3: rel([9]), 4: rel([9]), 5: rel([9]) });

  async function mount(tasks: Task[], relations: RelationsState): Promise<HTMLElement> {
    stubInnerWidth(400); // 一排 3 張、兩排 6 張，這幾筆都放得下
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(
        <Providers>
          <PipelineMap tasks={tasks} now={NOW} onPick={() => {}} relations={relations} />
        </Providers>,
      );
    });
    return host;
  }
  const box = (host: HTMLElement, name: string): HTMLElement => host.querySelector(`[data-box="${name}"]`)!;

  it("標題是「待派工 2 ・等待中 3」，等待中的卡片有圖示與文字", async () => {
    const host = await mount(base, rels);
    expect(box(host, "實作").querySelector(".box-count")?.textContent).toBe("待派工 2 ・等待中 3");
    const waiting = box(host, "實作").querySelectorAll('[data-block="waiting"]');
    expect(waiting.length).toBeGreaterThan(0);
    expect(box(host, "實作").querySelector('[aria-label="等待中"]')).not.toBeNull();
  });
  it("沒有等待中的框：沒有等待中的筆數與圖示", async () => {
    const host = await mount(base.slice(0, 2), rels);
    const b = box(host, "實作");
    expect(b.querySelector(".box-count")?.textContent).not.toContain("等待中");
    expect(b.querySelector('[aria-label="等待中"]')).toBeNull();
    expect(b.querySelector("[data-block]")).toBeNull();
  });
  it("待派工排在前、等待中排在後", async () => {
    const mixed = [task(1, "實作", "queued"), task(2, "實作", "queued"), task(3, "實作", "queued")];
    const host = await mount(mixed, loaded({ 1: rel([9]), 2: rel([]), 3: rel([]) }));
    const order = [...box(host, "實作").querySelectorAll(".map-card .mc-no")].map((e) => e.textContent);
    expect(order).toEqual(["#2", "#3", "#1"]);
  });
  it("空的、一筆、很多筆都能畫", async () => {
    await mount([], rels);
    await mount([task(1, "實作", "queued")], loaded({ 1: rel([]) }));
    const many = Array.from({ length: 20 }, (_, i) => task(100 + i, "實作", "queued"));
    const host = await mount(many, loaded(Object.fromEntries(many.map((t) => [t.number, rel([9])]))));
    expect(box(host, "實作").querySelector(".box-count")?.textContent).toBe("待派工 0 ・等待中 20");
  });
  it("關係還沒讀：標題不把它們算成待派工或等待中", async () => {
    const host = await mount(base, { phase: "loading" });
    expect(box(host, "實作").querySelector(".box-count")?.textContent).toBe("5 筆");
    expect(box(host, "實作").textContent).not.toContain("關聯讀取中");
    expect(box(host, "實作").querySelector('[data-block="pending"] .skel')).not.toBeNull();
  });
  it("來源上線：待裁決框有它的卡片與來源，其他框沒有重複的卡，哪裡都找不到「停在這裡」", async () => {
    const ts = [task(40, "待裁決", "waiting", { from: "上線" }), task(41, "待裁決", "waiting", { from: "來源不明" })];
    const host = await mount(ts, loaded({}));
    expect(host.textContent).not.toContain("停在這裡");
    expect(box(host, "待裁決").querySelector('a[href="#/task/40"]')).not.toBeNull();
    expect(host.querySelectorAll('.map-card[href="#/task/40"]').length).toBe(1);
    expect(box(host, "上線").querySelector(".map-card")).toBeNull();
    expect(box(host, "待裁決").textContent).toContain("來源：上線站");
    expect(box(host, "待裁決").textContent).toContain("來源不明");
  });
  it("關係讀不到時，來源照樣顯示", async () => {
    const ts = [task(40, "待裁決", "waiting", { from: "上線" })];
    const host = await mount(ts, { phase: "failed", reason: "x" });
    expect(box(host, "待裁決").textContent).toContain("來源：上線站");
  });
  it("產線圖沒有標題與問號按鈕，三條帶是帶名加副標", async () => {
    const host = await mount(base, rels);
    expect(host.querySelector(".heading-sub")).toBeNull();
    expect(host.querySelector(".help-button")).toBeNull();
    expect([...host.querySelectorAll(".band-name")].map((e) => e.textContent)).toEqual(["待核准", "產線", "暫停"]);
    expect([...host.querySelectorAll(".band-sub")].map((e) => e.textContent)).toEqual(["0 筆", "5 筆", "0 筆"]);
  });
});
