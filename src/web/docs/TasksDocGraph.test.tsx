// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Relations, SpecFeature, Task } from "../../shared/model.ts";
import { asSpecLoad, withSpecLoad } from "../load/specLoadStub.ts";
import { MobileSpec } from "../mobile/MobileSpec.tsx";
import { Providers } from "../Providers.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { Spec } from "../task/stations/Spec.tsx";
import { TestShell } from "../testing.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TasksDoc } from "./TasksDoc.tsx";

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
  vi.useRealTimers();
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

const TASKS_MD = [
  "# 實作任務 — demo",
  "",
  "順序：1 最先。",
  "",
  "- [ ] 1. 甲",
  "  - _Depends: none_",
  "- [ ] 2. 乙",
  "  - _Depends: 1, #9917_",
  "",
].join("\n");

const specJson = (generated = true): string =>
  JSON.stringify({
    phase: "tasks-generated",
    approvals: {
      requirements: { generated: true, approved: true },
      design: { generated: true, approved: true },
      tasks: { generated, approved: false },
    },
  });

const feature = (): SpecFeature => ({
  name: "demo",
  issue: 7,
  spec_json: { content: specJson(), sha: "sj" },
  files: { "tasks.md": { content: TASKS_MD, sha: "t" } },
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
const loaded = (relations: Record<number, Relations>): RelationsState => ({ phase: "loaded", status: "ok", relations });
const NOT_OPENED = loaded({ 7: rel() });

const parent = { number: 7, title: "主任務", state: "open" } as unknown as Task;
const child = (number: number, title: string, state: "open" | "closed"): Task => ({ number, title, state }) as unknown as Task;
const KIDS = [child(11, "demo 子任務 1：甲", "closed"), child(12, "demo 子任務 2：乙", "open")];
const OPENED = loaded({ 7: rel({ children: [11, 12] }), 11: rel(), 12: rel({ blocked_by: [11] }) });

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(<Providers>{node}</Providers>);
  });
  await act(async () => {});
  return host;
}

const graphOf = (h: Element): Element | null => h.querySelector('[data-part="wave-graph"]');
const boxes = (h: Element): string[][] =>
  [...h.querySelectorAll('[data-part="wave-box"]')].map((b) => [...b.children].map((c) => c.textContent ?? ""));

describe.each([
  ["要核准", true],
  ["唯讀", false],
])("拆單的分批圖（%s）", (_name, annotate) => {
  const doc = (relations: RelationsState, tasks: Task[] = [parent]): Promise<HTMLElement> =>
    mount(<TasksDoc feature={feature()} annotate={annotate} mobile={false} graph={{ tasks, relations }} />);

  it("圖在全文上面，只寫編號、名稱與等誰，框不能點", async () => {
    const h = await doc(NOT_OPENED);
    const graph = graphOf(h)!;
    expect(graph.querySelector("h2")!.textContent).toBe("先後順序");
    expect(boxes(h)).toEqual([["1. 甲"], ["2. 乙", "等 1、#9917"]]);
    expect(graph.querySelector("a, button")).toBeNull();
    const first = [...h.querySelectorAll("p")].find((p) => p.textContent === "順序：1 最先。")!;
    expect(graph.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("圖不在可標註的範圍裡", async () => {
    const h = await doc(NOT_OPENED);
    expect(graphOf(h)!.closest(".annotate-host, .annotate-root, [data-src]")).toBeNull();
    expect(h.querySelector(".annotate-host") !== null).toBe(annotate);
  });

  it("子任務開齊了照 blocked-by 畫", async () => {
    const h = await doc(OPENED, [parent, ...KIDS]);
    expect(boxes(h)).toEqual([["1. 甲"], ["2. 乙", "等 1"]]);
  });

  it("讀不到：寫一句，沒有圖，全文照常", async () => {
    const h = await doc(loaded({ 7: rel({ children: [11, 12] }), 11: rel(), 12: rel({ status: "unreadable" }) }), [parent, ...KIDS]);
    expect(graphOf(h)).toBeNull();
    expect(h.querySelector('[data-part="order-note"]')!.textContent).toBe("讀不到子任務的先後關係");
    expect(h.textContent).toContain("順序：1 最先。");
  });
});

describe("拆單的分批圖：畫不畫", () => {
  it("沒給任務與關係（舊的輪次、任務還沒讀到）：沒有圖", async () => {
    const h = await mount(<TasksDoc feature={feature()} annotate mobile={false} />);
    expect(graphOf(h)).toBeNull();
    expect(h.querySelector('[data-part="order-note"]')).toBeNull();
  });

  it("畫出有已關子任務的圖，時鐘走 60 秒，fetch 是 0 次", async () => {
    const doFetch = vi.fn();
    vi.stubGlobal("fetch", doFetch);
    vi.useFakeTimers();
    const h = await mount(<TasksDoc feature={feature()} annotate mobile={false} graph={{ tasks: [parent, ...KIDS], relations: OPENED }} />);
    expect(graphOf(h)).not.toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(doFetch).toHaveBeenCalledTimes(0);
  });
});

const stationTask = {
  number: 7,
  title: "主任務",
  decisions: [],
  pulls: [],
  status_labels: [],
  line: { stations: [] },
  place: { box: "規格關卡", state: "waiting" },
} as unknown as Task;

describe("任務頁的規格站把任務與關係傳給拆單", () => {
  // 第 1 輪寫好又被退回，第 2 輪是現在這一版。
  const versions: Record<string, { at: string; sha: string; content: string }[]> = {
    "spec.json": [
      { at: "2026-12-01T11:00:00Z", sha: "t1", content: specJson() },
      { at: "2026-12-02T10:00:00Z", sha: "t2", content: specJson(false) },
      { at: "2026-12-03T10:00:00Z", sha: "t3", content: specJson() },
    ],
    "tasks.md": [
      { at: "2026-12-01T10:59:00Z", sha: "v1", content: TASKS_MD },
      { at: "2026-12-03T09:59:00Z", sha: "v2", content: TASKS_MD },
    ],
  };

  beforeEach(() => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        const name = /\/versions\/([^/]+)$/.exec(url)?.[1];
        const v = name === undefined ? undefined : versions[name];
        return { ok: v !== undefined, status: v === undefined ? 404 : 200, json: async () => ({ versions: v ?? [] }) };
      }),
    );
  });

  const station = (relations: RelationsState | undefined): Promise<HTMLElement> =>
    mount(
      <Spec
        task={stationTask}
        tasks={[stationTask]}
        spec={{ phase: "loaded", feature: feature() }}
        relation={undefined}
        {...(relations === undefined ? {} : { relations })}
        waiting
        onSpecDone={() => {}}
        doc="tasks"
      />,
    );

  it("最後一輪有圖，舊的輪次沒有", async () => {
    const h = await station(NOT_OPENED);
    const title = [...h.querySelectorAll<HTMLElement>(".stepper-round-item")[0]!.querySelectorAll<HTMLElement>("[data-stepper-title]")].find(
      (b) => b.textContent === "拆單",
    )!;
    await act(async () => title.click());
    await act(async () => {});
    const rounds = [...h.querySelectorAll(".stepper-round-item")];
    expect(rounds).toHaveLength(2);
    expect(rounds[0]!.textContent).toContain("順序：1 最先。");
    expect(graphOf(rounds[0]!)).toBeNull();
    expect(graphOf(rounds[1]!)).not.toBeNull();
  });

  it("沒有關係可傳：沒有圖", async () => {
    expect(graphOf(await station(undefined))).toBeNull();
  });
});

describe("手機核准頁的拆單", () => {
  const page = async (tasks: Task[] | null): Promise<HTMLElement> => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) =>
        withSpecLoad(() => new Response(JSON.stringify(feature()), { status: 200 }))(url, init),
      ),
    );
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(
        <TestShell>
          <MobileSpec name="demo" tasks={tasks} relations={NOT_OPENED} />
        </TestShell>,
      );
    });
    await act(async () => {});
    return host;
  };

  it("任務讀到了：有圖", async () => {
    const h = await page([parent]);
    expect(boxes(h)).toEqual([["1. 甲"], ["2. 乙", "等 1、#9917"]]);
  });

  it("任務還沒讀到：全文在，沒有圖", async () => {
    const h = await page(null);
    expect(h.textContent).toContain("順序：1 最先。");
    expect(graphOf(h)).toBeNull();
  });
});
