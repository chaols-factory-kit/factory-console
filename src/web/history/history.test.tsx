// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Relations } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { History } from "./History.tsx";
import { ThreadTable } from "./ThreadTable.tsx";
import type { SourceTask } from "./threads.ts";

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
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const at = (day: number) => `2026-03-${String(day).padStart(2, "0")}T08:00:00Z`;
const task = (
  number: number,
  o: {
    title?: string;
    state?: "open" | "closed";
    body?: string;
    day?: number;
    kind?: string;
    level?: "major" | "important" | "notice" | "normal";
  } = {},
): SourceTask => ({
  number,
  title: o.title ?? `範例：任務 ${number}`,
  body: o.body ?? "",
  state: o.state ?? "closed",
  kind_labels: o.kind === undefined ? [] : [`fac-kind-${o.kind}`],
  severity: o.level === undefined ? { level: null, labels: [], conflict: false } : { level: o.level, labels: [`fac-sev-${o.level}`], conflict: false },
  ...(o.day === undefined ? {} : { closed_at: at(o.day) }),
});
const rel = (parent: number | null): Relations => ({
  status: "ok",
  parent,
  children: [],
  blocked_by: [],
  blocked_by_unlisted: [],
  blocks: [],
  mentioned_by: [],
});
const loaded = (parents: Record<number, number>, all: SourceTask[]): RelationsState => ({
  phase: "loaded",
  status: "ok",
  relations: Object.fromEntries(all.map((t) => [t.number, rel(parents[t.number] ?? null)])),
});

// 五條脈絡，由新到舊：C(40) A(10) E(60) B(30) D(51)
const SECRET = "內文裡的任意字SECRET";
const TASKS: SourceTask[] = [
  task(10, { day: 5, kind: "bug" }),
  task(11, { title: "範例：讀 span", day: 4 }),
  task(12, { title: "範例：缺值是 null 不是 0", day: 3, kind: "bug" }),
  task(20, { day: 8, kind: "feature", body: `衍生自 #10\n${SECRET}` }),
  task(30, { day: 2, kind: "feature" }),
  task(40, { day: 10, kind: "chore", body: "衍生自 #99" }),
  task(99, { state: "open" }),
  task(50, { state: "open" }),
  task(51, { day: 1, kind: "feature" }),
  task(60, { title: "範例：含 <b>粗</b> 的標題", day: 6, kind: "copy" }),
];
const PARENTS = { 11: 10, 12: 10, 51: 50 };
const RELATIONS = loaded(PARENTS, TASKS);

async function mount(tasks: SourceTask[] = TASKS, relations: RelationsState = RELATIONS): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <History tasks={tasks} relations={relations} />
      </Providers>,
    );
  });
  return host;
}

const detailsList = (host: HTMLElement): HTMLDetailsElement[] => [...host.querySelectorAll("details")];
const detailsOf = (host: HTMLElement, n: number): HTMLDetailsElement => {
  const d = detailsList(host).find((x) => x.querySelector(`a[href="#/task/${n}"]`));
  if (!d) throw new Error(`找不到含 #${n} 的脈絡`);
  return d;
};
const aside = (host: HTMLElement): HTMLElement => host.querySelector("aside")!;

async function click(el: Element): Promise<void> {
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}
async function type(host: HTMLElement, value: string): Promise<void> {
  const input = host.querySelector<HTMLInputElement>('input[type="search"]')!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
  });
}
async function pick(host: HTMLElement, value: string): Promise<void> {
  const select = host.querySelector<HTMLSelectElement>("select")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!.call(select, value);
    select.dispatchEvent(new Event("change", { bubbles: true }));
  });
}

describe("脈絡表與時間線欄", () => {
  it("每條脈絡一個 details，初始只有最新的一條 open", async () => {
    const host = await mount();
    const all = detailsList(host);
    expect(all).toHaveLength(5);
    expect(all.filter((d) => d.open)).toHaveLength(1);
    expect(all[0]!.open).toBe(true);
    expect(all[0]!.querySelector('a[href="#/task/40"]')).not.toBeNull();
  });

  it("標題列：幾筆主任務、幾筆子任務、日期範圍（本地日期）", async () => {
    const host = await mount();
    const s = detailsOf(host, 10).querySelector("summary")!.textContent!;
    expect(s).toContain("2 筆主任務");
    expect(s).toContain("2 筆子任務");
    expect(s).toContain("2026-03-03");
    expect(s).toContain("2026-03-08");
  });

  it("收起來的列顯示起點主單的編號與標題", async () => {
    const host = await mount();
    for (const d of detailsList(host)) {
      const s = d.querySelector("summary")!.textContent!;
      expect(s).toMatch(/#\d+ 範例：/);
    }
    const s = detailsOf(host, 10).querySelector("summary")!.textContent!;
    expect(s).toContain("#10 範例：任務 10");
  });

  it("entries 為空：只顯示原本的字，沒有 #undefined", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    const th = { id: 1, entries: [], masters: 0, children_count: 0, first: null, last: null };
    await act(async () => {
      root.render(
        <Providers forceColorScheme="light">
          <ThreadTable threads={[th]} query="" isOpen={() => false} onPick={() => {}} />
        </Providers>,
      );
    });
    const s = host.querySelector("summary")!.textContent!;
    expect(s).toContain("0 筆主任務");
    expect(s).toContain("0 筆子任務");
    expect(s).not.toContain("張主單");
    expect(s).not.toContain("張子單");
    expect(s).not.toContain("undefined");
    expect(s).not.toContain("#");
  });

  it("沒有日期的脈絡寫「—」", async () => {
    const tasks = [task(1)];
    const host = await mount(tasks, loaded({}, tasks));
    expect(detailsList(host)[0]!.querySelector("summary")!.textContent).toContain("—");
  });

  it("點另一條的 summary：它的 open 切換，時間線欄換成那一條", async () => {
    const host = await mount();
    const a = detailsOf(host, 10);
    expect(a.open).toBe(false);
    expect(aside(host).textContent).toContain("#40");
    await click(a.querySelector("summary")!);
    expect(detailsOf(host, 10).open).toBe(true);
    expect(aside(host).textContent).toContain("#10");
    expect(aside(host).textContent).toContain("#20");
    expect(aside(host).textContent).not.toContain("#40");
    await click(detailsOf(host, 10).querySelector("summary")!);
    expect(detailsOf(host, 10).open).toBe(false);
    expect(aside(host).textContent).toContain("#10");
  });

  it("每一列（主單與子單）都有等級標示，列的順序與沒有等級時一樣", async () => {
    const tasks = [
      task(10, { day: 5, level: "major" }),
      task(11, { day: 4, level: "normal" }),
      task(12, { day: 3 }),
      task(30, { day: 2, level: "important" }),
    ];
    const host = await mount(tasks, loaded({ 11: 10, 12: 10 }, tasks));
    const rows = [...host.querySelectorAll("tbody tr")];
    expect(rows).toHaveLength(4);
    for (const r of rows) expect(r.querySelector(".sev"), r.textContent ?? "").not.toBeNull();
    expect(rows.map((r) => r.querySelector("a")?.textContent)).toEqual(["#10", "#11", "#12", "#30"]);
    expect(rows[0]!.querySelector(".sev")?.textContent).toContain("重大");
    expect(rows[2]!.querySelector(".sev")?.textContent).toContain("還沒分級");
  });

  it("編號是 #/task/N 的連結，主單與子單都是", async () => {
    const host = await mount();
    for (const n of [10, 11, 12, 20, 30, 40, 51, 60]) {
      expect(host.querySelector(`a[href="#/task/${n}"]`), `#${n}`).not.toBeNull();
    }
  });

  it("子單縮排；沒有子單的主單沒有縮排與「筆子任務」", async () => {
    const host = await mount();
    expect(detailsOf(host, 10).querySelectorAll(".history-child")).toHaveLength(2);
    const b = detailsOf(host, 30);
    expect(b.querySelector(".history-child")).toBeNull();
    const row = b.querySelector("tbody tr")!;
    expect(row.textContent).not.toContain("筆子任務");
  });

  it("脈絡表不畫「來自」標記，欄位位置留著；起點的子任務標「主任務 #P 還開著」", async () => {
    const host = await mount();
    expect(host.querySelector(".history-threads")!.textContent).not.toContain("來自");
    expect(host.querySelector(".history-threads")!.textContent).not.toContain("不在這一頁");
    expect(detailsOf(host, 10).querySelector("tbody tr .history-derived")).not.toBeNull();
    expect(detailsOf(host, 51).textContent).toContain("主任務 #50 還開著");
  });

  it("為什麼：固定句型，只含編號與標題，內文的字不出現在畫面", async () => {
    const host = await mount();
    await click(detailsOf(host, 10).querySelector("summary")!);
    const t = aside(host).textContent!;
    expect(t).toContain("起點");
    expect(t).toContain("來自 #10（範例：任務 10）");
    expect(host.textContent).not.toContain("SECRET");
    expect(host.textContent).not.toContain(SECRET);
    // 來源不在這一頁那條
    await click(detailsOf(host, 40).querySelector("summary")!);
    expect(aside(host).textContent).toContain("來自 #99，不在這一頁");
  });

  it("時間線欄依關閉時間舊到新列主單", async () => {
    const host = await mount();
    await click(detailsOf(host, 10).querySelector("summary")!);
    const nums = [...aside(host).querySelectorAll("a")].map((a) => a.textContent);
    expect(nums.indexOf("#10")).toBeLessThan(nums.indexOf("#20"));
  });

  it("衍生環在這裡斷開的句型", async () => {
    const tasks = [
      task(1, { day: 1, body: "衍生自 #2" }),
      task(2, { day: 2, body: "衍生自 #1" }),
    ];
    const host = await mount(tasks, loaded({}, tasks));
    expect(aside(host).textContent).toContain("但形成環，在這裡斷開");
  });

  it("empty：一行字，沒有 table", async () => {
    const tasks = [task(1, { state: "open" })];
    const host = await mount(tasks, loaded({}, tasks));
    expect(host.textContent).toContain("還沒有任務");
    expect(host.querySelector("table")).toBeNull();
  });

  it("flat：平的已關閉清單，沒有 table、沒有 details，關係提示由外框畫、頁面不寫", async () => {
    const tasks = [task(1, { day: 1 }), task(2, { day: 2 }), task(3, { state: "open" })];
    const failed = await mount(tasks, { phase: "failed", reason: "壞了" });
    expect(failed.textContent).not.toContain("關係讀不到");
    expect(failed.querySelector("table")).toBeNull();
    expect(failed.querySelector("details")).toBeNull();
    expect(failed.querySelector('a[href="#/task/1"]')).not.toBeNull();
    expect(failed.querySelector('a[href="#/task/2"]')).not.toBeNull();
    expect(failed.querySelector('a[href="#/task/3"]')).toBeNull();
    const noCred = await mount(tasks, { phase: "loaded", status: "no-credential", relations: {} });
    expect(noCred.textContent).not.toContain("沒有憑證，讀不到關係");
    expect(noCred.querySelector("table")).toBeNull();
  });

  it("新檔案的原始碼沒有 button、fetch、localStorage", () => {
    for (const f of ["History.tsx", "ThreadTable.tsx", "Context.tsx", "Mark.tsx", "FilterChips.tsx"]) {
      const src = readFileSync(join(import.meta.dirname, f), "utf8");
      // 唯一的按鈕是 FilterChips 那三顆沒有資料的鈕，它沒有點擊處理。
      if (f === "FilterChips.tsx") expect(src, f).not.toContain("onClick");
      else expect(src, f).not.toMatch(/<(button|Button)/);
      expect(src, f).not.toContain("fetch");
      expect(src, f).not.toContain("localStorage");
    }
  });

  it("畫面上只有三顆沒有資料的篩選鈕是 button", async () => {
    const host = await mount();
    expect([...host.querySelectorAll("button:not(.help-button)")].map((b) => b.textContent)).toEqual([
      "近 30 天還沒有資料",
      "只看重大還沒有資料",
      "退回過還沒有資料",
    ]);
  });
});

describe("版面：標題列、篩選列、脈絡表、右欄", () => {
  it("四塊都在：標題列與搜尋、篩選列、脈絡表、右欄", async () => {
    const host = await mount();
    expect(host.querySelector("h1")!.textContent).toBe("已完成");
    expect(host.querySelector(".history-head")!.textContent).toContain("8 筆，5 條任務串");
    expect(host.querySelector(".history-head input[type=search]")).not.toBeNull();
    expect(host.querySelector(".history-filters")).not.toBeNull();
    expect(host.querySelector(".history-threads table")).not.toBeNull();
    expect(aside(host).getAttribute("aria-label")).toBe("時間線");
  });

  it("脈絡表欄：任務、類型、經過、PR、關閉", async () => {
    const host = await mount();
    const ths = [...detailsOf(host, 10).querySelectorAll("th")].map((th) => th.textContent);
    expect(ths).toEqual(["任務", "類型", "經過", "PR", "關閉"]);
  });

  it("經過與 PR 取自 line 與 pulls；回頭次數取自表外的邊；對不到寫「還沒有資料」", async () => {
    const withLine = {
      ...task(10, { day: 5 }),
      line: {
        stations: [{ visited: true }, { visited: true }, { visited: false }],
        edges: [
          { count: 1, required: true },
          { count: 2, required: false },
        ],
      },
      pulls: [{ number: 140 }],
    } as unknown as SourceTask;
    const bare = task(30, { day: 2 });
    const tasks = [withLine, bare];
    const host = await mount(tasks, loaded({}, tasks));
    const rowOf = (n: number) => host.querySelector(`a[href="#/task/${n}"]`)!.closest("tr")!;
    expect(rowOf(10).textContent).toContain("2 站");
    expect(rowOf(10).querySelector(".history-back svg.tabler-icon-arrow-back-up")).not.toBeNull();
    expect(rowOf(10).querySelector(".history-back")!.textContent).toContain("2");
    expect(rowOf(10).textContent).not.toContain("↩");
    expect(rowOf(10).textContent).toContain("#140");
    expect(rowOf(30).textContent).toContain("還沒有資料");
    expect(rowOf(30).querySelector("svg.tabler-icon-arrow-back-up")).toBeNull();
  });

  it("三顆沒有資料的篩選鈕：點了不改清單、不打 API", async () => {
    const spy = vi.fn(() => {
      throw new Error("不該呼叫 fetch");
    });
    vi.stubGlobal("fetch", spy);
    const host = await mount();
    const before = host.querySelector(".history-list")!.innerHTML;
    for (const b of host.querySelectorAll(".history-filters button")) await click(b);
    expect(host.querySelector(".history-list")!.innerHTML).toBe(before);
    expect(spy).not.toHaveBeenCalled();
  });

  it("沒有「載入更多」", async () => {
    const host = await mount();
    expect(host.textContent).not.toContain("載入更多");
  });

  it("沒有任何關掉的任務：標題列還在，畫空的狀態，沒有篩選鈕", async () => {
    const tasks = [task(1, { state: "open" })];
    const host = await mount(tasks, loaded({}, tasks));
    expect(host.querySelector("h1")!.textContent).toBe("已完成");
    expect(host.textContent).toContain("還沒有任務");
    expect(host.querySelector("button:not(.help-button)")).toBeNull();
  });
});

describe("搜尋與類型篩選", () => {
  it("輸入標題的一段字：只剩命中的與保留的，命中的字在 mark 裡，脈絡 open", async () => {
    const host = await mount();
    await type(host, "缺值");
    const all = detailsList(host);
    expect(all).toHaveLength(1);
    expect(all[0]!.open).toBe(true);
    expect([...host.querySelectorAll("mark")].map((m) => m.textContent)).toEqual(["缺值"]);
    // 命中的是子單 12：它的主單 10 在，且淡一點
    expect(host.querySelector('a[href="#/task/12"]')).not.toBeNull();
    expect(host.querySelector('a[href="#/task/10"]')).not.toBeNull();
    expect(host.querySelector('a[href="#/task/11"]')).toBeNull();
    const master = host.querySelector('a[href="#/task/10"]')!.closest("tr")!;
    expect(master.className).toContain("history-kept");
    expect(host.querySelector('a[href="#/task/12"]')!.closest("tr")!.className).not.toContain("history-kept");
  });

  it("輸入帶 <b> 的字：畫面上是字面文字不是元素", async () => {
    const host = await mount();
    await type(host, "<b>");
    expect(host.querySelector("b")).toBeNull();
    expect([...host.querySelectorAll("mark")].map((m) => m.textContent)).toEqual(["<b>"]);
    expect(host.textContent).toContain("含 <b>粗</b> 的標題");
  });

  it("選一個類型：只剩那個類型加保留", async () => {
    const host = await mount();
    await pick(host, "bug");
    expect(detailsList(host)).toHaveLength(1);
    expect(host.querySelector('a[href="#/task/10"]')).not.toBeNull();
    expect(host.querySelector('a[href="#/task/12"]')).not.toBeNull();
    expect(host.querySelector('a[href="#/task/11"]')).toBeNull();
    expect(host.querySelector('a[href="#/task/30"]')).toBeNull();
  });

  it("下拉：全部加四個類型", async () => {
    const host = await mount();
    const opts = [...host.querySelectorAll("select option")].map((o) => o.textContent);
    expect(opts).toEqual(["全部", "功能", "修錯", "文案", "雜務"]);
  });

  it("選「功能」之後，篩選用的值仍是 feature，選項值沒換字", async () => {
    const host = await mount();
    const select = host.querySelector<HTMLSelectElement>("select")!;
    expect([...select.options].map((o) => o.value)).toEqual(["", "feature", "bug", "copy", "chore"]);
    const feature = [...select.options].find((o) => o.textContent === "功能")!;
    await pick(host, feature.value);
    expect(select.value).toBe("feature");
    expect(detailsList(host).length).toBeGreaterThan(0);
    expect(host.querySelector('a[href="#/task/30"]')).not.toBeNull();
    expect(host.querySelector('a[href="#/task/60"]')).toBeNull();
  });

  it("表格的類型欄顯示中文，不顯示英文值", async () => {
    const host = await mount();
    const t = host.querySelector(".history-threads")!.textContent!;
    expect(t).toContain("修錯");
    expect(t).not.toMatch(/\b(feature|bug|copy|chore)\b/);
  });

  it("沒有命中：一行字，沒有 table，時間線欄也是", async () => {
    const host = await mount();
    await type(host, "zzzz不存在");
    expect(host.textContent).toContain("沒有符合的任務");
    expect(host.querySelector("table")).toBeNull();
    expect(aside(host).textContent).toContain("沒有符合的任務");
  });

  it("被選的脈絡被篩掉：時間線欄改畫篩出來的第一條，完整的那條", async () => {
    const host = await mount();
    expect(aside(host).textContent).toContain("#40");
    await type(host, "缺值");
    expect(aside(host).textContent).toContain("#10");
    expect(aside(host).textContent).toContain("#20");
    expect(aside(host).textContent).not.toContain("#40");
  });

  it("搜尋時自己收合的狀態不動；清掉之後與一開始一模一樣", async () => {
    const host = await mount();
    // 自己收合最新那一條（同時選它）
    await click(detailsList(host)[0]!.querySelector("summary")!);
    expect(detailsList(host)[0]!.open).toBe(false);
    const before = host.innerHTML;
    await type(host, "缺值");
    expect(detailsList(host).every((d) => d.open)).toBe(true);
    await type(host, "");
    expect(detailsList(host)[0]!.open).toBe(false);
    expect(host.innerHTML).toBe(before);
    await pick(host, "bug");
    await pick(host, "");
    expect(host.innerHTML).toBe(before);
  });

  it("整段過程 fetch 一次都沒被呼叫", async () => {
    const spy = vi.fn(() => {
      throw new Error("不該呼叫 fetch");
    });
    vi.stubGlobal("fetch", spy);
    const host = await mount();
    await type(host, "缺值");
    await pick(host, "bug");
    await click(detailsList(host)[0]!.querySelector("summary")!);
    await type(host, "");
    await pick(host, "");
    expect(spy).not.toHaveBeenCalled();
  });
});
