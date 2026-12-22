// @vitest-environment jsdom
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PullRequest, Task } from "../../shared/model.ts";
import type { Held } from "../detail/useQueueTrail.ts";
import { Providers } from "../Providers.tsx";
import type { RelationView } from "../relations/useRelations.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { InfoRail } from "./InfoRail.tsx";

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
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

let root: Root;
let urls: string[] = [];

beforeEach(() => {
  urls = [];
  vi.stubGlobal("fetch", async (input: unknown) => {
    const path = String(input).split("?")[0]!;
    urls.push(path);
    if (path.endsWith("/queue")) return new Response(JSON.stringify({ status: "ok", events: [], enqueued: 0, removed: 0 }));
    return new Response("沒有預備回應", { status: 404 });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

const pull = (extra: Partial<PullRequest> = {}): PullRequest =>
  ({
    number: 9,
    branch: "task/7",
    state: "open",
    ci: "success",
    head_sha: "bbbbbbb1234567",
    risk_note: null,
    evidence: null,
    evidence_valid: false,
    impersonated_notes: [],
    ...extra,
  }) as PullRequest;

function makeTask(extra: Record<string, unknown> = {}): Task {
  return {
    number: 7,
    title: "任務7",
    body: "要做的事",
    state: "open",
    status_labels: ["fac-in-pr"],
    kind_labels: ["fac-kind-feature"],
    severity: { level: "notice", labels: ["fac-sev-notice"], conflict: false },
    line: { stations: [], edges: [], current: "實作", previous_state: null, anomaly: false, anomaly_reasons: [], unknown_labels: [], waiting: [], waiting_items: [] },
    label_events: [{ label: "fac-ready", action: "labeled", at: "2026-01-01T00:00:00Z", actor: "bot" }],
    place: null,
    pulls: [pull()],
    decisions: [{ station: "spec", at: "2026-01-01T00:00:00Z", what: "需求要不要核准", result: "核准", who: "owner" }],
    ...extra,
  } as unknown as Task;
}

const okRelation = (extra: Record<string, unknown> = {}): RelationView =>
  ({ status: "ok", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [], ...extra }) as RelationView;

async function mount(
  task: Task,
  relation: RelationView | undefined,
  tasks: Task[] = [task],
  cache: { current: Held | null } = { current: null },
): Promise<{ host: HTMLElement; rerender: (t: Task) => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  const render = async (t: Task): Promise<void> => {
    await act(async () => {
      root.render(
        <Providers>
          <InfoRail task={t} tasks={tasks} relation={relation} queueCache={cache} />
        </Providers>,
      );
    });
  };
  await render(task);
  await act(async () => {});
  return { host, rerender: render };
}

const section = (host: HTMLElement, name: string): HTMLElement => host.querySelector<HTMLElement>(`[data-info="${name}"]`)!;

describe("InfoRail 目錄", () => {
  it("右欄不再有目錄：第一個區塊是這筆任務", async () => {
    const { host } = await mount(makeTask(), okRelation());
    expect(host.querySelector('[data-info="toc"]')).toBeNull();
    expect(host.querySelector(".info-rail")!.firstElementChild!.getAttribute("data-info")).toBe("task");
  });
});

describe("InfoRail 區塊標題", () => {
  it("每個區塊一個 .info-title，沒有說明按鈕", async () => {
    const { host } = await mount(makeTask(), okRelation());
    const blocks = host.querySelectorAll("[data-info]");
    expect(blocks.length).toBeGreaterThan(0);
    for (const b of Array.from(blocks)) {
      expect(b.querySelectorAll("h3.info-title").length).toBe(1);
      expect(b.querySelector('[aria-label="說明"]')).toBeNull();
    }
  });
});

describe("InfoRail 五區", () => {
  it("這筆任務：等級、類型（中文）、誰處理、PR、CI、commit", async () => {
    const { host } = await mount(makeTask(), okRelation());
    const s = section(host, "task").textContent ?? "";
    expect(s).toContain("留意");
    expect(s).toContain("新功能");
    expect(s).not.toContain("fac-kind");
    expect(s).toMatch(/親自決定|自動|待開工/);
    expect(s).toContain("#9");
    expect(s).toContain("success");
    expect(s).toContain("bbbbbbb");
  });

  it("擋住它的：還開著的擋住者列出來", async () => {
    const blocker = makeTask({ number: 5, title: "先做", state: "open" });
    const t = makeTask();
    const { host } = await mount(t, okRelation({ blocked_by: [5] }), [t, blocker]);
    expect(section(host, "task").textContent).toContain("#5");
  });

  it("沒有子任務寫「沒有子任務」", async () => {
    const { host } = await mount(makeTask(), okRelation());
    expect(section(host, "children").textContent).toContain("沒有子任務");
  });

  it("有子任務就列出來", async () => {
    const kid = makeTask({ number: 8, title: "小的" });
    const t = makeTask();
    const { host } = await mount(t, okRelation({ children: [8] }), [t, kid]);
    expect(section(host, "children").textContent).toContain("小的");
    expect(section(host, "children").textContent).not.toContain("沒有子任務");
  });

  it("決定與標籤經過各有內容", async () => {
    const { host } = await mount(makeTask(), okRelation());
    expect(section(host, "decisions").textContent).toContain("規格");
    expect(section(host, "decisions").textContent).toContain("你核准");
    expect(section(host, "labels").textContent).toContain("fac-ready");
  });

  it("沒有決定、沒有標籤事件各自寫沒有", async () => {
    const { host } = await mount(makeTask({ decisions: [], label_events: [] }), okRelation());
    expect(section(host, "decisions").textContent).toContain("沒有決定");
    expect(section(host, "labels").textContent).toContain("沒有標籤紀錄");
  });

  it("右欄沒有「其他動作」一區，也沒有舊的動作紀錄入口", async () => {
    const { host } = await mount(makeTask(), okRelation());
    expect(host.querySelector('[data-info="actions"]')).toBeNull();
    expect(host.querySelector('[data-block="other-actions"]')).toBeNull();
    expect(section(host, "runs")).not.toBeNull();
  });
});

describe("InfoRail 文字三層", () => {
  it("沒卡住也沒被擋住：沒有粗體", async () => {
    const { host } = await mount(makeTask(), okRelation());
    expect(host.querySelectorAll(".info-bold").length).toBe(0);
  });

  it("PR 卡住：有粗體", async () => {
    const { host } = await mount(makeTask({ pulls: [pull({ ci: "failure" })] }), okRelation());
    expect(host.querySelectorAll(".info-bold").length).toBeGreaterThan(0);
  });

  it("被擋住：有粗體，長標題一行加 title", async () => {
    const long = "很長的標題".repeat(20);
    const blocker = makeTask({ number: 5, title: long, state: "open" });
    const t = makeTask();
    const { host } = await mount(t, okRelation({ blocked_by: [5] }), [t, blocker]);
    expect(host.querySelectorAll(".info-bold").length).toBeGreaterThan(0);
    const one = host.querySelector<HTMLElement>(".info-one")!;
    expect(one.getAttribute("title")).toBe(long);
    expect(urls.filter((u) => !u.endsWith("/runs"))).toEqual([]);
  });
});

describe("InfoRail 失敗不連坐", () => {
  it("關係讀不到：子任務寫失敗，其他區照常", async () => {
    const { host } = await mount(makeTask(), { status: "unreadable", reason: "逾時", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [] } as RelationView);
    expect(section(host, "children").textContent).not.toContain("讀不到");
    expect(section(host, "children").textContent).not.toContain("沒有子任務");
    expect(section(host, "task").textContent).toContain("新功能");
    expect(section(host, "decisions").textContent).toContain("你核准");
    expect(section(host, "labels").textContent).toContain("fac-ready");
  });

  it("關係還沒讀：不寫成沒有子任務", async () => {
    const { host } = await mount(makeTask(), undefined);
    expect(section(host, "children").textContent).not.toContain("沒有子任務");
  });
});

describe("InfoRail 合併佇列的經過", () => {
  const stuck = (): Task => makeTask({ pulls: [pull({ ci: "failure" })] });

  it("沒卡住：不掛載、不發請求", async () => {
    const { host } = await mount(makeTask(), okRelation());
    expect(host.querySelector('[data-block="queue-trail"]')).toBeNull();
    expect(urls.filter((u) => !u.endsWith("/runs"))).toEqual([]);
  });

  it("卡住但沒展開：不發請求", async () => {
    const { host } = await mount(stuck(), okRelation());
    expect(host.querySelector('[data-block="queue-trail"]')).toBeNull();
    expect(urls.filter((u) => !u.endsWith("/runs"))).toEqual([]);
  });

  it("卡住展開才請求一次；收起再展開不重讀", async () => {
    const cache: { current: Held | null } = { current: null };
    const { host } = await mount(stuck(), okRelation(), undefined, cache);
    const toggle = host.querySelector<HTMLButtonElement>('[data-info-toggle="queue"]')!;
    await act(async () => toggle.click());
    await act(async () => {});
    expect(urls.filter((u) => u.endsWith("/queue"))).toHaveLength(1);
    expect(host.querySelector('[data-block="queue-trail"]')).not.toBeNull();
    await act(async () => toggle.click());
    expect(host.querySelector('[data-block="queue-trail"]')).toBeNull();
    await act(async () => toggle.click());
    await act(async () => {});
    expect(urls.filter((u) => u.endsWith("/queue"))).toHaveLength(1);
  });

  it("右欄除了展開佇列與執行紀錄清單（一次），不發別的請求", async () => {
    await mount(makeTask({ pulls: [pull({ ci: "failure" })] }), okRelation({ children: [8], blocked_by: [5] }));
    expect(urls).toEqual(["/api/tasks/7/runs"]);
  });
});
