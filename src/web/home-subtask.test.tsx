// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Box, Relations, Task, TaskState } from "../shared/model.ts";
import type { CardItem, Card } from "./standing/cells.ts";
import { StatusCard } from "./standing/StatusCard.tsx";
import { WaitingList } from "./standing/WaitingList.tsx";
import { MapCard } from "./map/MapCard.tsx";
import { StationCard } from "./map/StationDrawer.tsx";
import { TaskLink } from "./map/StationList.tsx";
import { Providers } from "./Providers.tsx";
import { SubtaskProvider } from "./relations/SubtaskContext.tsx";
import type { RelationsState } from "./relations/useRelations.ts";
import { cleanupTestRoots, createTestRoot } from "./testRoots.ts";

const NOW = "2026-01-10T12:00:00Z";
const SINCE = "2026-01-08T12:00:00Z";
const FULL = "demo-feature 第 3 塊：首頁各處";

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

function task(number: number, title: string, box: Box = "審查關卡", state: TaskState = "waiting"): Task {
  return {
    number,
    title,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: ["看風險說明"], unknown_labels: [] },
    label_events: [],
    place: { box, state, since: SINCE },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  } as unknown as Task;
}

const rel = (parent: number | null): Relations => ({
  status: "ok",
  parent,
  children: [],
  blocked_by: [],
  blocked_by_unlisted: [],
  blocks: [],
  mentioned_by: [],
});

const parent = task(100, "主任務的全名");
const child = task(101, FULL);
const plain = task(102, "一般任務");
const tasks = [parent, child, plain];
const loaded: RelationsState = { phase: "loaded", status: "ok", relations: { 100: rel(null), 101: rel(100), 102: rel(null) } };
const loading: RelationsState = { phase: "loading" };

async function mount(node: React.ReactNode, relations: RelationsState): Promise<HTMLElement> {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <SubtaskProvider tasks={tasks} relations={relations}>
          {node}
        </SubtaskProvider>
      </Providers>,
    );
  });
  return host;
}

function ofIn(host: HTMLElement): Element | null {
  return host.querySelector(".of-parent");
}

describe("產線圖卡片", () => {
  it("子任務：編號那一行有 of #M、標題不含代號、aria-label 含原標題與主任務", async () => {
    const host = await mount(<MapCard task={child} now={NOW} />, loaded);
    const of = ofIn(host);
    expect(of?.textContent).toBe("of #100");
    expect(of?.closest("a")).toBe(host.querySelector("a.map-card"));
    expect(of?.tagName).toBe("SPAN");
    expect(host.querySelector(".mc-head")?.contains(of!)).toBe(true);
    expect(host.querySelector("[data-title]")?.textContent).toBe("首頁各處");
    const label = host.querySelector("a")!.getAttribute("aria-label")!;
    expect(label).toContain(FULL);
    expect(label).toContain("#100");
    expect(label).toContain("主任務的全名");
  });

  it("非子任務與關係 loading：原標題、沒有 of", async () => {
    const a = await mount(<MapCard task={plain} now={NOW} />, loaded);
    expect(ofIn(a)).toBeNull();
    expect(a.querySelector("[data-title]")?.textContent).toBe("一般任務");
    document.body.innerHTML = "";
    const b = await mount(<MapCard task={child} now={NOW} />, loading);
    expect(ofIn(b)).toBeNull();
    expect(b.querySelector("[data-title]")?.textContent).toBe(FULL);
    expect(b.querySelector("a")!.getAttribute("aria-label")).toContain(FULL);
    expect(b.querySelector("a")!.getAttribute("aria-label")).not.toContain("主任務");
  });

  it("在等的卡片：of #M 也不是連結", async () => {
    const view = { kind: "waiting", blockers: [{ number: 5, state: "running", via: "own" }] } as never;
    const host = await mount(<MapCard task={child} now={NOW} view={view} />, loaded);
    expect(ofIn(host)?.tagName).toBe("SPAN");
    expect(ofIn(host)?.closest("a")?.className).toBe("mc-main");
  });
});

describe("狀態卡", () => {
  const item = (n: number, title: string): CardItem => ({ number: n, title, pill: "2天", alert: false, href: `#/decide/${n}` });
  const card = (items: CardItem[]): Card =>
    ({ key: "waiting", label: "待決定", count: items.length, max: null, blocked: 0, blockedPending: false, failed: false, items }) as unknown as Card;

  it("子任務：of #M 在編號後、標題去代號、提示用原標題", async () => {
    const host = await mount(<StatusCard card={card([item(101, FULL)])} />, loaded);
    expect(ofIn(host)?.textContent).toBe("of #100");
    expect(ofIn(host)?.tagName).toBe("SPAN");
    expect(host.querySelector(".status-title")?.textContent).toBe("首頁各處");
  });

  it("非子任務與 loading：原標題", async () => {
    const a = await mount(<StatusCard card={card([item(102, "一般任務")])} />, loaded);
    expect(ofIn(a)).toBeNull();
    expect(a.querySelector(".status-title")?.textContent).toBe("一般任務");
    document.body.innerHTML = "";
    const b = await mount(<StatusCard card={card([item(101, FULL)])} />, loading);
    expect(ofIn(b)).toBeNull();
    expect(b.querySelector(".status-title")?.textContent).toBe(FULL);
  });
});

describe("待決定列表", () => {
  it("子任務：of #M 不是連結、標題去代號、提示帶原標題", async () => {
    const host = await mount(<WaitingList tasks={[child, plain]} now={NOW} />, loaded);
    const cards = host.querySelectorAll("[data-card]");
    const c = [...cards].find((el) => el.textContent?.includes("#101"))!;
    expect(c.querySelector(".of-parent")?.textContent).toBe("of #100");
    // 整張卡是 <a>，of #M 不是卡裡另一層連結。
    expect(c.querySelector(".of-parent")?.closest("a")).toBe(c);
    expect(c.querySelector("a")).toBeNull();
    expect(c.querySelector(".waiting-title")?.textContent).toBe("首頁各處");
    expect(c.getAttribute("title")).toContain(FULL);
    const p = [...cards].find((el) => el.textContent?.includes("#102"))!;
    expect(p.querySelector(".of-parent")).toBeNull();
    expect(p.querySelector(".waiting-title")?.textContent).toBe("一般任務");
  });

  it("關係 loading：原標題", async () => {
    const host = await mount(<WaitingList tasks={[child]} now={NOW} />, loading);
    expect(ofIn(host)).toBeNull();
    expect(host.querySelector(".waiting-title")?.textContent).toBe(FULL);
  });
});

describe("站的視窗與清單", () => {
  it("視窗的卡：of #M 在編號後、不是連結的內層、標題去代號", async () => {
    const host = await mount(<StationCard task={child} now={NOW} />, loaded);
    expect(host.querySelector(".sc-head .of-parent")?.textContent).toBe("of #100");
    expect(host.querySelector(".sc-title")?.textContent).toBe("首頁各處");
    const a = host.querySelector("a")!;
    expect(a.getAttribute("title") ?? a.getAttribute("aria-label")).toContain(FULL);
    expect(host.querySelectorAll("a").length).toBe(1);
  });

  it("清單的列：of #M 在編號後、標題去代號、title 帶原標題與主任務", async () => {
    const host = await mount(<TaskLink task={child} now={NOW} />, loaded);
    expect(host.querySelector(".of-parent")?.textContent).toBe("of #100");
    expect(host.querySelector(".task-title")?.textContent).toBe("首頁各處");
    const t = host.querySelector("a")!.getAttribute("title")!;
    expect(t).toContain(FULL);
    expect(t).toContain("#100");
    expect(host.querySelectorAll("a").length).toBe(1);
  });

  it("非子任務與 loading：照原標題", async () => {
    const a = await mount(<TaskLink task={plain} now={NOW} />, loaded);
    expect(ofIn(a)).toBeNull();
    expect(a.querySelector(".task-title")?.textContent).toBe("一般任務");
    document.body.innerHTML = "";
    const b = await mount(<StationCard task={child} now={NOW} />, loading);
    expect(ofIn(b)).toBeNull();
    expect(b.querySelector(".sc-title")?.textContent).toBe(FULL);
  });
});
