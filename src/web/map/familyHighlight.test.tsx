// @vitest-environment jsdom
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Box, Relations, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import type { RelationsInput } from "../../shared/waiting-on.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { PipelineMap } from "./PipelineMap.tsx";

const NOW = "2026-01-10T12:00:00Z";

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
  vi.restoreAllMocks();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

function task(number: number, box: Box): Task {
  return {
    number,
    title: `任務 ${number}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [] },
    label_events: [],
    place: { box, state: "queued", since: null },
    pulls: [],
    severity: deriveSeverity([]),
  } as unknown as Task;
}

function rel(parent: number | null, children: number[] = []): Relations {
  return { status: "ok", parent, children, blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [] } as unknown as Relations;
}

function loaded(relations: Record<number, Relations>): RelationsInput {
  return { phase: "loaded", status: "ok", relations };
}

// 10 是主任務；11、12、13 是它的子任務，散在三個框；20 沒有關係；30 的主任務 99 已關、不在圖上。
function scene(): { tasks: Task[]; relations: Record<number, Relations> } {
  return {
    tasks: [task(10, "規格"), task(11, "實作"), task(12, "審查"), task(13, "驗證"), task(20, "監控"), task(30, "分辨")],
    relations: {
      10: rel(null, [11, 12, 13]),
      11: rel(10),
      12: rel(10),
      13: rel(10),
      20: rel(null),
      30: rel(99),
    },
  };
}

let root: Root | null = null;
let host: HTMLElement;

async function mount(tasks: Task[], relations: Record<number, Relations>): Promise<void> {
  host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await draw(tasks, relations);
}

async function draw(tasks: Task[], relations: Record<number, Relations>): Promise<void> {
  await act(async () => {
    root!.render(
      <Providers>
        <PipelineMap tasks={tasks} now={NOW} onPick={() => {}} relations={loaded(relations)} />
      </Providers>,
    );
  });
}

const cardOf = (n: number): HTMLElement => {
  const el = [...host.querySelectorAll<HTMLElement>(".map-card")].find((c) => c.querySelector(`a[href$="/${n}"], a[href$="=${n}"]`) !== null || c.getAttribute("href")?.endsWith(`/${n}`));
  if (el === undefined) throw new Error(`找不到 #${n} 的卡片`);
  return el;
};
const btnOf = (n: number): HTMLButtonElement => host.querySelector<HTMLButtonElement>(`button.fam-btn[aria-label="標出 #${n} 的家族"]`)!;
const click = async (el: Element): Promise<void> => {
  await act(async () => {
    (el as HTMLElement).click();
  });
};
const markOf = (n: number): string | null => cardOf(n).querySelector(".fam-mark")?.textContent ?? null;
const dimmed = (n: number): boolean => cardOf(n).classList.contains("fam-dim");

describe("標出家族（card-family-highlight 3.2）", () => {
  it("只有有關係的卡片有 icon", async () => {
    const s = scene();
    await mount(s.tasks, s.relations);
    for (const n of [10, 11, 12, 13, 30]) expect(btnOf(n), `#${n}`).not.toBeNull();
    expect(btnOf(20)).toBeNull();
  });

  it("點主任務：子任務標「子」、其他變淡、點的那張不標也不淡、icon 按下", async () => {
    const s = scene();
    await mount(s.tasks, s.relations);
    await click(btnOf(10));
    expect([11, 12, 13].map(markOf)).toEqual(["子", "子", "子"]);
    expect(markOf(10)).toBeNull();
    expect([10, 11, 12, 13].map(dimmed)).toEqual([false, false, false, false]);
    expect([20, 30].map(dimmed)).toEqual([true, true]);
    expect(btnOf(10).getAttribute("aria-pressed")).toBe("true");
  });

  it("點子任務：主任務標「父」、其他子任務標「兄」", async () => {
    const s = scene();
    await mount(s.tasks, s.relations);
    await click(btnOf(11));
    expect(markOf(10)).toBe("父");
    expect([12, 13].map(markOf)).toEqual(["兄", "兄"]);
    expect(dimmed(20)).toBe(true);
  });

  it("點空白處、點卡片本身都取消", async () => {
    const s = scene();
    await mount(s.tasks, s.relations);
    await click(btnOf(10));
    await click(document.body);
    expect(host.querySelector(".fam-dim")).toBeNull();
    expect(host.querySelector(".fam-mark")).toBeNull();
    await click(btnOf(10));
    expect(host.querySelector(".fam-dim")).not.toBeNull();
    await click(cardOf(20));
    expect(host.querySelector(".fam-dim")).toBeNull();
  });

  it("再點同一個取消；點另一個換一家", async () => {
    const s = scene();
    await mount(s.tasks, s.relations);
    await click(btnOf(10));
    await click(btnOf(10));
    expect(host.querySelector(".fam-dim")).toBeNull();
    await click(btnOf(10));
    await click(btnOf(11));
    expect(btnOf(11).getAttribute("aria-pressed")).toBe("true");
    expect(btnOf(10).getAttribute("aria-pressed")).toBe("false");
    expect(markOf(10)).toBe("父");
  });

  it("重讀後被點的那筆沒關係了就取消", async () => {
    const s = scene();
    await mount(s.tasks, s.relations);
    await click(btnOf(11));
    await draw(s.tasks, { ...s.relations, 11: rel(null) });
    expect(host.querySelector(".fam-dim")).toBeNull();
    expect(host.querySelector(".fam-mark")).toBeNull();
    // 之後不會自己又標出來
    await draw(s.tasks, s.relations);
    expect(host.querySelector(".fam-dim")).toBeNull();
  });

  it("被點的那筆不在圖上了就取消", async () => {
    const s = scene();
    await mount(s.tasks, s.relations);
    await click(btnOf(11));
    await draw(s.tasks.filter((t) => t.number !== 11), s.relations);
    expect(host.querySelector(".fam-dim")).toBeNull();
  });

  it("搬框後標記與變淡還在", async () => {
    const s = scene();
    await mount(s.tasks, s.relations);
    await click(btnOf(10));
    await draw(s.tasks.map((t) => (t.number === 12 ? task(12, "上線") : t.number === 20 ? task(20, "分辨") : t)), s.relations);
    expect(markOf(12)).toBe("子");
    expect(cardOf(12).closest("[data-box]")!.getAttribute("data-box")).toBe("上線");
    expect(dimmed(20)).toBe(true);
  });

  it("家族成員不在圖上：圖上有的照標，沒有任何提示文字", async () => {
    const s = scene();
    await mount(s.tasks, s.relations);
    const before = host.textContent;
    await click(btnOf(30));
    expect(dimmed(10)).toBe(true);
    expect(dimmed(30)).toBe(false);
    expect(host.querySelector(".fam-mark")).toBeNull();
    expect(host.textContent).toBe(before);
  });

  it("變淡的卡片仍是連結", async () => {
    const s = scene();
    await mount(s.tasks, s.relations);
    await click(btnOf(10));
    expect(cardOf(20).querySelector("a") ?? cardOf(20)).not.toBeNull();
    expect(cardOf(20).tagName === "A" || cardOf(20).querySelector("a") !== null).toBe(true);
  });

  it("document 的 click 監聽：標出時掛、取消與卸載時拆，沒有多的", async () => {
    const adds = vi.spyOn(document, "addEventListener");
    const removes = vi.spyOn(document, "removeEventListener");
    const clicks = (spy: typeof adds): number => spy.mock.calls.filter((c) => c[0] === "click").length;
    const s = scene();
    await mount(s.tasks, s.relations);
    expect(clicks(adds)).toBe(0);
    await click(btnOf(10));
    expect(clicks(adds) - clicks(removes)).toBe(1);
    await click(btnOf(11));
    expect(clicks(adds) - clicks(removes)).toBe(1);
    await click(document.body);
    expect(clicks(adds) - clicks(removes)).toBe(0);
    await click(btnOf(10));
    expect(clicks(adds) - clicks(removes)).toBe(1);
    await act(async () => root!.unmount());
    root = null;
    expect(clicks(adds) - clicks(removes)).toBe(0);
  });

  it("標出與取消的過程 fetch 呼叫數為 0，也不寫 localStorage", async () => {
    const f = vi.fn(async () => new Response("{}", { status: 404 }));
    vi.stubGlobal("fetch", f);
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const s = scene();
    await mount(s.tasks, s.relations);
    const base = f.mock.calls.length;
    await click(btnOf(10));
    await click(btnOf(11));
    await click(btnOf(11));
    await click(btnOf(10));
    await click(document.body);
    expect(f.mock.calls.length).toBe(base);
    expect(setItem).not.toHaveBeenCalled();
  });
});
