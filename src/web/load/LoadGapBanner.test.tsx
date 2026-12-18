// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import { Home } from "../Home.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { LoadGapBanner } from "./LoadGapBanner.tsx";
import type { LoadGap } from "./gaps.ts";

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

const calls: string[] = [];
beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal("fetch", async (url: string) => {
    calls.push(String(url));
    return new Response("nope", { status: 500 });
  });
});
afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const specs: LoadGap = { key: "specs", name: "規格檔案", reason: "讀不了", effect: "可能少列「待核准規格」的任務" };
const traces: LoadGap = { key: "traces", name: "動作紀錄", reason: "<b>粗體</b>", effect: "任務走過哪幾站可能不完整" };

async function show(node: React.ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<Providers forceColorScheme="light">{node}</Providers>);
  });
  return host;
}
const btn = (h: HTMLElement): HTMLButtonElement => h.querySelector<HTMLButtonElement>("button[aria-expanded]")!;
const click = async (el: HTMLElement): Promise<void> => {
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
};
const gapRows = (h: HTMLElement): HTMLElement[] => [...h.querySelectorAll<HTMLElement>("[data-gap]")];

describe("LoadGapBanner", () => {
  it("gaps 空的：什麼都不畫", async () => {
    const host = await show(<LoadGapBanner gaps={[]} />);
    expect(host.querySelector(".load-gap")).toBeNull();
    expect(host.querySelector("button")).toBeNull();
  });

  it("預設收起：只有標題與類數，沒有任何一類的列", async () => {
    const host = await show(<LoadGapBanner gaps={[specs, traces]} />);
    expect(btn(host).getAttribute("aria-expanded")).toBe("false");
    expect(btn(host).textContent).toContain("有 2 類資料沒讀到規格檔案、動作紀錄");
    expect(btn(host).textContent).not.toContain("⚠");
    const icon = btn(host).querySelector("svg.tabler-icon")!;
    expect(icon.getAttribute("class")).toContain("tabler-icon-alert-circle");
    expect(icon.getAttribute("aria-hidden")).toBe("true");
    expect(gapRows(host)).toHaveLength(0);
    expect(host.textContent).not.toContain("讀不了");
  });

  it("主句與次要的字各在獨立元素，中級", async () => {
    const host = await show(<LoadGapBanner gaps={[specs, traces]} />);
    expect(host.querySelector(".load-gap")!.classList.contains("banner-medium")).toBe(true);
    expect(btn(host).querySelector(".banner-main")?.textContent).toBe("有 2 類資料沒讀到");
    expect(btn(host).querySelector(".banner-sub")?.textContent).toBe("規格檔案、動作紀錄");
  });

  it("展開鈕的圖示：aria-expanded 為 false 與 true 時方向不同", async () => {
    const host = await show(<LoadGapBanner gaps={[specs]} />);
    const chev = () => btn(host).querySelector<HTMLElement>(".chev")!;
    expect(chev().querySelector("svg.tabler-icon-chevron-right")).not.toBeNull();
    expect(chev().getAttribute("data-open")).toBe("false");
    await click(btn(host));
    expect(btn(host).getAttribute("aria-expanded")).toBe("true");
    expect(chev().getAttribute("data-open")).toBe("true");
  });

  it("展開後每一類一行：名稱、原因、影響；再按收起", async () => {
    const host = await show(<LoadGapBanner gaps={[specs, traces]} />);
    await click(btn(host));
    expect(btn(host).getAttribute("aria-expanded")).toBe("true");
    const rows = gapRows(host);
    expect(rows.map((r) => r.getAttribute("data-gap"))).toEqual(["specs", "traces"]);
    expect(rows[0]!.textContent).toContain("規格檔案");
    expect(rows[0]!.textContent).toContain("讀不了");
    expect(rows[0]!.textContent).toContain("可能少列「待核准規格」的任務");
    expect(rows[1]!.textContent).toContain("任務走過哪幾站可能不完整");
    await click(btn(host));
    expect(gapRows(host)).toHaveLength(0);
  });

  it("原因帶 <b> 字樣：畫出來是文字，沒有 b 元素", async () => {
    const host = await show(<LoadGapBanner gaps={[traces]} />);
    await click(btn(host));
    expect(host.querySelector("b")).toBeNull();
    expect(host.querySelector(".gap-why")!.textContent).toBe("<b>粗體</b>");
  });

  it("只有一顆按鈕；展開收合不呼叫 fetch", async () => {
    const host = await show(<LoadGapBanner gaps={[specs, traces]} />);
    await click(btn(host));
    await click(btn(host));
    expect(host.querySelectorAll("button")).toHaveLength(1);
    expect(btn(host).getAttribute("type")).toBe("button");
    expect(calls).toEqual([]);
  });

  it("gaps 變多之後展開狀態保留", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    const render = async (gaps: LoadGap[]): Promise<void> => {
      await act(async () => {
        root.render(
          <Providers forceColorScheme="light">
            <LoadGapBanner gaps={gaps} />
          </Providers>,
        );
      });
    };
    await render([specs]);
    await click(btn(host));
    await render([specs, traces]);
    expect(btn(host).getAttribute("aria-expanded")).toBe("true");
    expect(gapRows(host)).toHaveLength(2);
    expect(btn(host).textContent).toContain("有 2 類");
  });
});

describe("Home 的標示", () => {
  const tasks: Task[] = [];

  it("沒傳 gaps 或空的：首頁沒有標示", async () => {
    expect((await show(<Home tasks={tasks} />)).querySelector(".load-gap")).toBeNull();
    document.body.innerHTML = "";
    expect((await show(<Home tasks={tasks} gaps={[]} />)).querySelector(".load-gap")).toBeNull();
  });

  it("有失敗：標示是第一個子項，在「等廠主」之前，首頁內容區不再有規格連結", async () => {
    const host = await show(<Home tasks={tasks} gaps={[specs]} />);
    const gap = host.querySelector(".load-gap")!;
    const waiting = host.querySelector("#waiting")!;
    expect(host.querySelector('a[href="#/specs"]')).toBeNull();
    expect(gap.compareDocumentPosition(waiting) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(gap.previousElementSibling).toBeNull();
  });
});

describe("Home 的「可能少算」標記", () => {
  const tasks: Task[] = [];
  const mark = (h: HTMLElement): Element | null => h.querySelector("#waiting .count-warn");

  it("specs 失敗：「等廠主」旁有標記，筆數與沒失敗時相同，其他數字與產線圖都在", async () => {
    const plain = await show(<Home tasks={tasks} />);
    const plainRow = plain.querySelector("#waiting .map-stats-row")!.textContent;
    const plainMap = plain.querySelector(".pipeline-map, [data-box]") !== null;
    document.body.innerHTML = "";
    const host = await show(<Home tasks={tasks} gaps={[specs]} />);
    expect(mark(host)?.textContent).toBe("可能少算");
    expect(host.querySelector("#waiting .map-stats-row")!.textContent!.replace("可能少算", "")).toBe(plainRow);
    expect(host.querySelectorAll("#waiting .map-stats-row > [data-cell]")).toHaveLength(4);
    expect(plainMap).toBe(host.querySelector(".pipeline-map, [data-box]") !== null);
  });

  it("標記在「等廠主」那一格裡，不在其他兩格", async () => {
    const host = await show(<Home tasks={tasks} gaps={[specs, traces]} />);
    const cells = [...host.querySelectorAll("#waiting .map-stats-row > [data-cell]")];
    expect(cells[0]!.querySelector(".count-warn")).not.toBeNull();
    expect(cells[1]!.querySelector(".count-warn")).toBeNull();
    expect(cells[2]!.querySelector(".count-warn")).toBeNull();
  });

  it("只有 traces 失敗：沒有標記", async () => {
    expect(mark(await show(<Home tasks={tasks} gaps={[traces]} />))).toBeNull();
  });

  it("沒有失敗：沒有標記", async () => {
    expect(mark(await show(<Home tasks={tasks} gaps={[]} />))).toBeNull();
  });
});
