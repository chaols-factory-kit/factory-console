// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { Home } from "../Home.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { MobileDone } from "./MobileDone.tsx";
import { MobileLine } from "./MobileLine.tsx";

const NOW = "2026-01-10T12:00:00Z";
const REPO = "owner/repo";
const LONG = `很長的標題${"Supercalifragilistic".repeat(6)}`;

beforeAll(() => {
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
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

function open(number: number, title = `任務 ${number}`): Task {
  return {
    number,
    title,
    body: "",
    state: "open",
    status_labels: ["fac-ready"],
    kind_labels: [],
    line: { waiting: [], waiting_items: [], stations: [], edges: [] },
    label_events: [],
    place: { box: "實作", state: "running", since: "2026-01-10T09:00:00Z" },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  } as unknown as Task;
}
function closed(number: number, title = `任務 ${number}`): Task {
  return { ...open(number, title), state: "closed", place: null, closed_at: "2026-01-09T09:00:00Z" } as unknown as Task;
}

const FLAT: RelationsState = { phase: "failed", reason: "壞了" } as RelationsState;
const LOADED = (tasks: Task[]): RelationsState =>
  ({
    phase: "loaded",
    status: "ok",
    relations: Object.fromEntries(
      tasks.map((t) => [t.number, { status: "ok", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [] }]),
    ),
  }) as RelationsState;

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<MantineProvider>{node}</MantineProvider>);
  });
  return host;
}

const noSubmit = (h: HTMLElement): void => {
  expect(h.querySelector('button[type="submit"], input[type="submit"], form')).toBeNull();
  // 現況卡是展開鈕，標籤「待派工與等待中」是卡名，不是派工動作。
  for (const el of h.querySelectorAll("button:not(.m-status-card), a")) {
    expect(el.textContent).not.toContain("派工");
    expect(el.textContent).not.toContain("新任務");
  }
};

describe("手機產線頁", () => {
  const tasks = [open(1), open(2, LONG), closed(3)];

  it("渲染出與電腦版首頁同一份產線圖，沒有派工與新任務", async () => {
    const line = await mount(<MobileLine tasks={tasks} now={NOW} repo={REPO} failure={null} />);
    const home = await mount(<Home tasks={tasks} now={NOW} />);
    const frame = (h: HTMLElement): string => h.querySelector(".map-frame")!.innerHTML;
    expect(line.querySelector(".pipeline-map")).not.toBeNull();
    expect(frame(line)).toBe(frame(home));
    noSubmit(line);
  });

  it("讀取失敗寫原因，不畫成空圖；沒有任務寫「沒有任務」", async () => {
    const failed = await mount(<MobileLine tasks={null} now={NOW} repo={REPO} failure="壞了" />);
    expect(failed.textContent).toContain("讀取失敗");
    expect(failed.textContent).toContain("壞了");
    expect(failed.querySelector(".pipeline-map")).toBeNull();
    const none = await mount(<MobileLine tasks={[]} now={NOW} repo={REPO} failure={null} />);
    expect(none.textContent).toContain("沒有任務");
  });

  it("按一筆任務進手機任務頁，不開 GitHub，不進 #/task", async () => {
    const opener = vi.spyOn(window, "open").mockImplementation(() => null);
    window.location.hash = "#/m/line";
    const host = await mount(<MobileLine tasks={tasks} now={NOW} repo={REPO} failure={null} />);
    const a = host.querySelector<HTMLAnchorElement>('a[href="#/task/1"]')!;
    expect(a).not.toBeNull();
    await act(async () => {
      a.click();
    });
    expect(opener).not.toHaveBeenCalled();
    expect(window.location.hash).toBe("#/m/task/1");
    expect(host.querySelector("button.box-toggle")).toBeNull();
  });

  it("「已完成 N 筆」連到手機已完成頁，不落到桌面", async () => {
    window.location.hash = "#/m/line";
    const host = await mount(<MobileLine tasks={tasks} now={NOW} repo={REPO} failure={null} />);
    await act(async () => {
      host.querySelector<HTMLAnchorElement>("a.map-done")!.click();
    });
    expect(window.location.hash).toBe("#/m/done");
  });
});

describe("手機已完成頁", () => {
  const tasks = [open(1), closed(2, LONG), closed(3)];
  // 關掉那一天的中午：預設的「今天」看得到
  const done = (list: Task[] | null, relations: RelationsState, failure: string | null = null): ReactNode => (
    <MobileDone tasks={list} repo={REPO} failure={failure} relations={relations} settled now="2026-01-09T12:00:00Z" />
  );

  it("跟電腦版同一個頁面，沒有送出類按鈕", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ items: [] })));
    const host = await mount(done(tasks, LOADED(tasks)));
    expect(host.querySelector("h1")!.textContent).toBe("已完成");
    expect(host.querySelector('[data-part="count-main"]')!.textContent).toBe("主任務 2 筆");
    noSubmit(host);
    vi.unstubAllGlobals();
  });

  it("讀取失敗寫原因；沒有已完成的寫沒有符合的任務", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ items: [] })));
    const failed = await mount(done(null, FLAT, "壞了"));
    expect(failed.textContent).toContain("讀取失敗");
    expect(failed.textContent).toContain("壞了");
    const none = await mount(done([open(1)], LOADED([open(1)])));
    expect(none.textContent).toContain("這段時間沒有符合的任務");
    vi.unstubAllGlobals();
  });

  it("按一筆任務進手機任務頁，分得出與分不出主子任務都是，不開 GitHub", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ items: [] })));
    const opener = vi.spyOn(window, "open").mockImplementation(() => null);
    for (const relations of [LOADED(tasks), FLAT]) {
      window.location.hash = "#/m/done";
      const host = await mount(done(tasks, relations));
      const a = host.querySelector<HTMLAnchorElement>('a[href="#/task/3"]')!;
      expect(a).not.toBeNull();
      await act(async () => {
        a.click();
      });
      expect(window.location.hash).toBe("#/m/task/3");
    }
    expect(opener).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
