// @vitest-environment jsdom
import { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { STATIONS, type Task } from "../../shared/model.ts";
import { TestShell } from "../testing.tsx";
import { LineView } from "./LineView.tsx";
import { StationPanel } from "./StationPanel.tsx";

// 記下每一次交給 React Flow 的屬性，其餘照真的跑。
const seen: Record<string, unknown>[] = [];
vi.mock("@xyflow/react", async (orig) => {
  const real = await orig<typeof import("@xyflow/react")>();
  return {
    ...real,
    ReactFlow: (props: Record<string, unknown>) => {
      seen.push(props);
      return <real.ReactFlow {...(props as object)} />;
    },
  };
});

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
  // jsdom 沒有版面。React Flow 靠 ResizeObserver 與量測才會畫箭頭，所以在測試裡補假的：
  // 一觀察就回報一次，每個元素量出固定大小。產品程式碼不動。
  globalThis.ResizeObserver = class {
    constructor(private readonly cb: ResizeObserverCallback) {}
    observe(target: Element): void {
      queueMicrotask(() => this.cb([{ target } as ResizeObserverEntry], this as unknown as ResizeObserver));
    }
    unobserve(): void {}
    disconnect(): void {}
  };
  Object.defineProperty(HTMLElement.prototype, "offsetWidth", { configurable: true, get: () => 104 });
  Object.defineProperty(HTMLElement.prototype, "offsetHeight", { configurable: true, get: () => 40 });
  // React Flow 用它讀縮放。沒有縮放，所以是單位矩陣。
  (window as unknown as { DOMMatrixReadOnly: unknown }).DOMMatrixReadOnly = class {
    m22 = 1;
  };
  Element.prototype.getBoundingClientRect = () => new DOMRect(0, 0, 104, 40);
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  seen.length = 0;
});

const task = (number: number, visitedUpTo = 2): Task =>
  ({
    number,
    title: `任務 ${number}`,
    state: "open",
    status_labels: [],
    kind_labels: [],
    pulls: [],
    line: {
      stations: STATIONS.map((s, i) => ({
        station: s,
        visited: i <= visitedUpTo,
        current: i === visitedUpTo,
        skill: `fac-${s}`,
        label_events: [],
        comments: [],
        dispatch: null,
        trace: null,
      })),
      edges: [{ from: "分辨", to: "規格", count: 1, required: true }],
      current: STATIONS[visitedUpTo]!,
      previous_state: null,
      anomaly: false,
      anomaly_reasons: [],
      unknown_labels: [],
      waiting: [],
    },
  }) as unknown as Task;

async function mount(tasks: Task[], scheme: "light" | "dark" = "light"): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <TestShell forceColorScheme={scheme}>
        {tasks.map((t) => (
          <LineView key={t.number} task={t} />
        ))}
      </TestShell>,
    );
  });
  return host;
}

const box = (host: ParentNode, n: number, station: string): HTMLElement =>
  host.querySelector<HTMLElement>(`[data-task="${n}"] [data-station="${station}"]`)!;
const panels = (host: ParentNode, n: number): NodeListOf<Element> =>
  host.querySelectorAll(`[data-task="${n}"] .station-panel`);

describe("LineView：唯讀圖（R3.1）", () => {
  it("拖動、連線、平移、縮放全關；滾輪放行給頁面；沒有小地圖與縮放按鈕", async () => {
    const host = await mount([task(1)]);
    const p = seen.at(-1)!;
    expect(p.nodesDraggable).toBe(false);
    expect(p.nodesConnectable).toBe(false);
    expect(p.elementsSelectable).toBe(false);
    expect(p.panOnDrag).toBe(false);
    expect(p.panOnScroll).toBe(false);
    expect(p.zoomOnScroll).toBe(false);
    expect(p.zoomOnPinch).toBe(false);
    expect(p.zoomOnDoubleClick).toBe(false);
    expect(p.preventScrolling).toBe(false);
    expect((p.edges as { animated?: boolean }[]).some((e) => e.animated)).toBe(false);
    expect(host.querySelector(".react-flow__minimap")).toBeNull();
    expect(host.querySelector(".react-flow__controls")).toBeNull();
    // 七站七個按鈕，外層有固定高度的容器。
    expect(host.querySelectorAll("[data-station]")).toHaveLength(7);
    expect(host.querySelector(".line-flow")).not.toBeNull();
    // 執行時不插 <style>（CSP）。
    expect(document.querySelectorAll("style")).toHaveLength(0);
  });

  it("每個框都標成不可拖，模擬拖動後位置不變", async () => {
    const host = await mount([task(1)]);
    const nodes = seen.at(-1)!.nodes as { draggable: boolean; position: { x: number; y: number } }[];
    expect(nodes.every((n) => n.draggable === false)).toBe(true);
    const el = box(host, 1, "規格").closest<HTMLElement>(".react-flow__node")!;
    const before = el.style.transform;
    const dispatch = (type: string, x: number): void => {
      el.dispatchEvent(new MouseEvent(type, { bubbles: true, clientX: x, clientY: 80 }));
    };
    await act(async () => {
      dispatch("mousedown", 10);
      dispatch("mousemove", 200);
      dispatch("mouseup", 200);
    });
    expect(el.style.transform).toBe(before);
    expect(el.className).not.toContain("draggable");
  });

  it("色彩模式跟 Mantine 的亮暗同步", async () => {
    await mount([task(1)], "dark");
    expect(seen.at(-1)!.forceColorMode).toBe("dark");
    seen.length = 0;
    await mount([task(2)], "light");
    expect(seen.at(-1)!.forceColorMode).toBe("light");
  });
});

const withEdges = (n: number): Task => {
  const t = task(n);
  t.line.edges = [
    { from: "分辨", to: "規格", count: 2, required: true },
    { from: "規格", to: "實作", count: 0, required: true },
    { from: "實作", to: "審查", count: 1, required: true },
  ];
  return t;
};
const edge = (host: ParentNode, from: string, to: string): Element | null =>
  host.querySelector(`.edge[data-from="${from}"][data-to="${to}"]`);

describe("LineView：箭頭與灰色（R3.4、R3.5、R3.6）", () => {
  it("每個 PathEdge 畫出一條箭頭，帶線與箭頭頭", async () => {
    const host = await mount([withEdges(1)]);
    for (const [a, b] of [["分辨", "規格"], ["規格", "實作"], ["實作", "審查"]] as const) {
      const e = edge(host, a, b);
      expect(e, `${a}->${b}`).not.toBeNull();
      expect(e!.querySelector("path.edge-line")!.getAttribute("d")).toMatch(/^M/);
      expect(e!.querySelector("path.edge-head")).not.toBeNull();
    }
  });

  it("走過兩次的路看得到次數「2」，走一次與沒走的不標", async () => {
    const host = await mount([withEdges(1)]);
    expect(edge(host, "分辨", "規格")!.querySelector(".edge-count")!.textContent).toBe("2");
    expect(edge(host, "實作", "審查")!.querySelector(".edge-count")).toBeNull();
    expect(edge(host, "規格", "實作")!.querySelector(".edge-count")).toBeNull();
  });

  it("沒走的路與站是灰的：路帶 unwalked，站帶 unvisited", async () => {
    const host = await mount([withEdges(1)]);
    expect(edge(host, "規格", "實作")!.classList.contains("unwalked")).toBe(true);
    expect(edge(host, "規格", "實作")!.classList.contains("walked")).toBe(false);
    expect(edge(host, "分辨", "規格")!.classList.contains("walked")).toBe(true);
    // 預設走到第三站（實作）：前三站走過，後四站沒走。
    const done = STATIONS.slice(0, 3);
    for (const s of STATIONS.slice(3)) expect(box(host, 1, s).classList.contains("unvisited"), s).toBe(true);
    for (const s of done) expect(box(host, 1, s).classList.contains("unvisited"), s).toBe(false);
  });
});

describe("LineView：鍵盤展開（R3.8）", () => {
  for (const key of ["Enter", " "]) {
    it(`在框上按 ${key === " " ? "空白鍵" : key} 展開 StationPanel，再按一次收起`, async () => {
      const host = await mount([task(1)]);
      const b = box(host, 1, "分辨");
      b.focus();
      expect(document.activeElement).toBe(b);
      expect(panels(host, 1)).toHaveLength(0);
      // 按鈕的鍵盤啟動由瀏覽器轉成 click；jsdom 不會，所以照瀏覽器的行為送 keydown 後再送 click。
      const press = async (): Promise<void> => {
        await act(async () => {
          b.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
          b.click();
        });
      };
      await press();
      expect(panels(host, 1)).toHaveLength(1);
      expect(b.getAttribute("aria-pressed")).toBe("true");
      await press();
      expect(panels(host, 1)).toHaveLength(0);
      expect(b.getAttribute("aria-pressed")).toBe("false");
    });
  }
});

describe("LineView：點框展開（R3.8、R3.9）", () => {
  it("框是可聚焦的按鈕，帶 data-station", async () => {
    const host = await mount([task(1)]);
    const b = box(host, 1, "分辨");
    expect(b.tagName).toBe("BUTTON");
    expect(b.getAttribute("type")).toBe("button");
    expect(b.tabIndex).toBeGreaterThanOrEqual(0);
    expect(b.getAttribute("aria-pressed")).toBe("false");
  });

  it("點一下展開，再點收起；展開的內容與 StationPanel 單獨畫出來的一樣", async () => {
    const t = task(1);
    const host = await mount([t]);
    expect(panels(host, 1)).toHaveLength(0);
    await act(async () => box(host, 1, "分辨").click());
    expect(panels(host, 1)).toHaveLength(1);
    expect(box(host, 1, "分辨").getAttribute("aria-pressed")).toBe("true");
    const alone = renderToStaticMarkup(
      <TestShell>
        <StationPanel station={t.line.stations.find((s) => s.station === "分辨")!} pulls={t.pulls} task={t} />
      </TestShell>,
    );
    expect(panels(host, 1)[0]!.textContent).toBe(
      new DOMParser().parseFromString(alone, "text/html").querySelector(".station-panel")!.textContent,
    );
    await act(async () => box(host, 1, "分辨").click());
    expect(panels(host, 1)).toHaveLength(0);
  });

  it("點另一站換成那一站，不會兩個一起開", async () => {
    const host = await mount([task(1)]);
    await act(async () => box(host, 1, "分辨").click());
    await act(async () => box(host, 1, "規格").click());
    expect(panels(host, 1)).toHaveLength(1);
    expect(box(host, 1, "分辨").getAttribute("aria-pressed")).toBe("false");
    expect(box(host, 1, "規格").getAttribute("aria-pressed")).toBe("true");
  });

  it("一頁多筆任務：每筆一張圖，狀態互不影響", async () => {
    const host = await mount([task(1), task(2)]);
    expect(host.querySelectorAll(".react-flow")).toHaveLength(2);
    await act(async () => box(host, 1, "分辨").click());
    expect(panels(host, 1)).toHaveLength(1);
    expect(panels(host, 2)).toHaveLength(0);
    expect(box(host, 2, "分辨").getAttribute("aria-pressed")).toBe("false");
  });
});
