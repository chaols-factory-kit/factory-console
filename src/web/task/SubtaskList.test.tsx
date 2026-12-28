// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Relations, Task } from "../../shared/model.ts";
import type { RelationsState } from "../relations/useRelations.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { fakeViewport } from "../testViewport.ts";
import { SubtaskList } from "./SubtaskList.tsx";

const NOW = "2026-12-17T10:00:00Z";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  fakeViewport({ width: 1440, height: 800, coarse: false });
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

const rel = (over: Partial<Relations> = {}): Relations => ({
  status: "ok",
  parent: null,
  children: [],
  blocked_by: [],
  blocked_by_unlisted: [],
  blocks: [],
  mentioned_by: [],
  ...over,
});
const loaded = (relations: Record<number, Relations> = {}): RelationsState => ({ phase: "loaded", status: "ok", relations });

const open = (number: number, title: string): Task =>
  ({ number, title, state: "open", place: { box: "實作", state: "running", since: "2026-12-17T09:30:00Z" }, line: { current: null } }) as unknown as Task;
const closed = (number: number, title: string): Task =>
  ({ number, title, state: "closed", place: null, closed_at: "2026-12-17T09:00:00Z", line: { current: null } }) as unknown as Task;

async function mount(children: number[], tasks: Task[], relations: RelationsState | undefined): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<SubtaskList children={children} tasks={tasks} relations={relations} now={NOW} />);
  });
  return host;
}

describe("SubtaskList", () => {
  const tasks = [closed(11, "foo 第 1 塊：清單資料"), open(12, "foo 第 2 塊：畫面"), open(13, "foo 第 3 塊：收尾"), open(14, "沒有塊號")];
  const relations = loaded({ 13: rel({ blocked_by: [12] }) });

  it("一列一個子任務：標題、編號、第幾塊、站或已上線、時間，連結指到子任務", async () => {
    const host = await mount([13, 11, 12, 14, 99], tasks, relations);
    const rows = [...host.querySelectorAll('[data-part="subtask-row"]')];
    expect(rows.map((r) => r.querySelector("a")!.getAttribute("href"))).toEqual([
      "#/task/11",
      "#/task/12",
      "#/task/13",
      "#/task/14",
      "#/task/99",
    ]);
    expect(rows.map((r) => r.querySelector(".subtask-index")?.textContent)).toEqual(["1", "2", "3", "4", undefined]);
    expect(host.textContent).not.toMatch(/第 \d+ 塊|前一塊/);
    expect(host.querySelector(".subtask-block")).toBeNull();
    expect(rows[0]!.textContent).toContain("清單資料");
    expect(rows[0]!.textContent).toContain("#11");
    expect(rows[0]!.textContent).toContain("已上線");
    expect(rows[0]!.textContent).toContain("60 分鐘前");
    expect(rows[1]!.textContent).toContain("實作，在跑");
    expect(rows[1]!.textContent).toContain("30 分鐘前");
    expect(rows[2]!.textContent).toContain("等前一項");
    expect(rows[3]!.textContent).not.toContain("第");
    expect(rows[4]!.textContent).toBe("#99 讀不到");
  });

  it("標題旁寫已上線幾塊、共幾塊", async () => {
    const host = await mount([11, 12, 13, 14], tasks, relations);
    expect(host.querySelector("h3")!.textContent).toBe("子任務已上線 1／4");
  });

  it("同樣的輸入畫出同樣的內容（三站放同一份）", async () => {
    const a = await mount([11, 12, 13], tasks, relations);
    const htmlA = a.innerHTML;
    document.body.innerHTML = "";
    const b = await mount([11, 12, 13], tasks, relations);
    expect(b.innerHTML).toBe(htmlA);
  });

  it("讀取中、讀取失敗、沒有子任務各寫一句（不是分批圖）", async () => {
    expect((await mount([11], tasks, { phase: "loading" })).textContent).toContain("還在讀");
    document.body.innerHTML = "";
    expect((await mount([11], tasks, undefined)).textContent).toContain("還在讀");
    document.body.innerHTML = "";
    expect((await mount([11], tasks, { phase: "failed", reason: "壞了" })).textContent).toContain("讀取失敗：壞了");
    document.body.innerHTML = "";
    expect((await mount([], tasks, loaded())).textContent).toContain("還沒有子任務");
  });
});

const at = (number: number, title: string, box: string, state: "running" | "queued" | "waiting", since = "2026-12-17T09:30:00Z"): Task =>
  ({ number, title, state: "open", place: { box, state, since }, line: { current: null } }) as unknown as Task;

const rowsOf = (host: HTMLElement): number => host.querySelectorAll('[data-part="subtask-row"]').length;
const graphOf = (host: HTMLElement): Element | null => host.querySelector('[data-part="wave-graph"]');
const boxes = (host: HTMLElement): HTMLAnchorElement[] => [...host.querySelectorAll<HTMLAnchorElement>('[data-part="wave-box"]')];
const lines = (box: Element): (string | null)[] => [...box.children].map((c) => c.textContent);

// 六筆分三批，第 6 筆還要等別的功能的 #2897。
const six = [
  closed(31, "foo 子任務 1：甲"),
  closed(32, "foo 子任務 2：乙"),
  at(33, "foo 子任務 3：丙", "實作", "queued"),
  at(34, "foo 子任務 4：丁", "實作", "running"),
  at(35, "foo 子任務 5：戊", "驗證", "waiting"),
  at(36, "foo 子任務 6：己", "實作", "queued"),
  at(2897, "別的功能", "實作", "running"),
];
const sixNumbers = [31, 32, 33, 34, 35, 36];
const sixRelations: Record<number, Relations> = {
  31: rel(),
  32: rel(),
  33: rel(),
  34: rel({ blocked_by: [31, 32] }),
  35: rel({ blocked_by: [32] }),
  36: rel({ blocked_by: [34, 35], blocked_by_unlisted: [2897] }),
};

describe("SubtaskList：分批圖（specs/task-split-order/design.md 的 B2）", () => {
  it("兩筆以上而關係都讀到：畫分批圖取代清單，「已上線 N／M」照舊", async () => {
    const host = await mount(sixNumbers, six, loaded(sixRelations));
    expect(rowsOf(host)).toBe(0);
    expect(host.querySelector("h3")!.textContent).toBe("子任務已上線 2／6");
    const waves = [...host.querySelectorAll('[data-part="wave"]')];
    expect(waves.map((w) => w.querySelectorAll('[data-part="wave-box"]').length)).toEqual([3, 2, 1]);
  });

  it("框裡有 K. 名稱、任務編號、站、狀態、幾分鐘前與等誰；還在等的只寫編號加「等 …」", async () => {
    const host = await mount(sixNumbers, six, loaded(sixRelations));
    expect(boxes(host).map(lines)).toEqual([
      ["1. 甲", "#31　已上線　60 分鐘前"],
      ["2. 乙", "#32　已上線　60 分鐘前"],
      ["3. 丙", "#33　實作，排隊中　30 分鐘前"],
      ["4. 丁", "#34　實作，在跑　30 分鐘前", "等 1、2"],
      ["5. 戊", "#35　驗證，等你決定　30 分鐘前", "等 2"],
      ["6. 己", "#36", "等 4、5、#2897"],
    ]);
  });

  it("四種外框用 data-tone 分得出來，其他是一般外框", async () => {
    const host = await mount(sixNumbers, six, loaded(sixRelations));
    expect(boxes(host).map((b) => b.dataset.tone)).toEqual(["shipped", "shipped", "plain", "running", "waiting", "blocked"]);
  });

  it("電腦的框連到 #/task/<編號>，手機連到 #/m/task/<編號>", async () => {
    const desktop = await mount(sixNumbers, six, loaded(sixRelations));
    expect(boxes(desktop).map((b) => b.getAttribute("href"))).toEqual(sixNumbers.map((n) => `#/task/${n}`));
    document.body.innerHTML = "";
    fakeViewport({ width: 360, height: 800, coarse: false });
    const phone = await mount(sixNumbers, six, loaded(sixRelations));
    expect(boxes(phone).map((b) => b.getAttribute("href"))).toEqual(sixNumbers.map((n) => `#/m/task/${n}`));
  });

  it("讀不到的那一筆任務也畫一框，寫「#N 讀不到」", async () => {
    const host = await mount([31, 99], six, loaded({ 31: rel(), 99: rel({ blocked_by: [31] }) }));
    expect(boxes(host).map(lines)).toEqual([["1. 甲", "#31　已上線　60 分鐘前"], ["#99 讀不到", "等 1"]]);
    expect(boxes(host)[1]!.getAttribute("href")).toBe("#/task/99");
    expect(boxes(host)[1]!.dataset.tone).toBe("plain");
  });

  it("只有一筆：照原本的清單，不寫別的字", async () => {
    const host = await mount([31], six, loaded(sixRelations));
    expect(graphOf(host)).toBeNull();
    expect(rowsOf(host)).toBe(1);
    expect(host.querySelector('[data-part="subtask-note"]')).toBeNull();
  });

  it("有任何一筆的關係還在讀：清單，不寫字", async () => {
    const { 36: _gone, ...some } = sixRelations;
    const host = await mount(sixNumbers, six, loaded(some));
    expect(graphOf(host)).toBeNull();
    expect(rowsOf(host)).toBe(6);
    expect(host.querySelector('[data-part="subtask-note"]')).toBeNull();
  });

  it("有任何一筆的關係讀不到：清單，寫明讀不到", async () => {
    const host = await mount(sixNumbers, six, loaded({ ...sixRelations, 36: rel({ status: "unreadable" }) }));
    expect(graphOf(host)).toBeNull();
    expect(rowsOf(host)).toBe(6);
    expect(host.querySelector('[data-part="subtask-note"]')!.textContent).toBe("讀不到子任務的先後關係");
  });

  it("互相等：清單，寫明排不出來", async () => {
    const host = await mount([31, 32], six, loaded({ 31: rel({ blocked_by: [32] }), 32: rel({ blocked_by: [31] }) }));
    expect(graphOf(host)).toBeNull();
    expect(rowsOf(host)).toBe(2);
    expect(host.querySelector('[data-part="subtask-note"]')!.textContent).toBe("有幾筆互相等，排不出先後順序");
  });

  it("畫出有已關子任務的圖，時鐘走 60 秒，fetch 是 0 次", async () => {
    const doFetch = vi.fn();
    vi.stubGlobal("fetch", doFetch);
    vi.useFakeTimers();
    try {
      const host = await mount(sixNumbers, six, loaded(sixRelations));
      expect(graphOf(host)).not.toBeNull();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(60_000);
      });
      expect(doFetch).toHaveBeenCalledTimes(0);
    } finally {
      vi.useRealTimers();
      vi.unstubAllGlobals();
    }
  });
});
