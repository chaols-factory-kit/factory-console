// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Relations, Task } from "../../shared/model.ts";
import type { RelationsState } from "../relations/useRelations.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { SubtaskProvider } from "../relations/SubtaskContext.tsx";
import { MobileTask as RawMobileTask, type MobileTaskProps } from "./MobileTask.tsx";

// App 在外面包了 SubtaskProvider，標題列靠它認出主任務。
function MobileTask(p: MobileTaskProps): ReactNode {
  return (
    <SubtaskProvider tasks={p.tasks ?? []} relations={p.relations}>
      <RawMobileTask {...p} />
    </SubtaskProvider>
  );
}

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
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
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

async function render(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createTestRoot(host);
  await act(async () => root.render(<MantineProvider>{node}</MantineProvider>));
  return host;
}

function mk(number: number, over: Partial<Task> = {}): Task {
  return {
    number,
    title: `任務${number}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [], waiting_items: [], stations: [], edges: [], current: null, previous_state: null, anomaly: false, anomaly_reasons: [], unknown_labels: [] },
    label_events: [],
    place: { box: "實作", state: "running", since: "2026-01-10T09:00:00Z" },
    pulls: [],
    severity: { level: "normal", labels: ["fac-sev-normal"], conflict: false },
    ...over,
  } as Task;
}

function rel(over: Partial<Relations> = {}): Relations {
  return { status: "ok", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [], ...over };
}

const loaded = (r: Record<number, Relations>): RelationsState => ({ phase: "loaded", status: "ok", relations: r });

function props(over: Partial<MobileTaskProps> & { task?: Task; rel?: Relations } = {}): MobileTaskProps {
  const task = over.task ?? mk(5);
  const r = over.rel ?? rel();
  const relations = over.relations ?? loaded({ [task.number]: r });
  const { task: _t, rel: _r, ...rest } = over;
  return {
    tasks: [task],
    number: task.number,
    raw: String(task.number),
    failure: null,
    relations,
    repo: "acme/widgets",
    onRetry: () => {},
    specs: [],
    now: "2026-01-10T09:30:00Z",
    relation: r,
    ...rest,
  };
}

const head = (host: HTMLElement): HTMLElement => host.querySelector<HTMLElement>("[data-part='task-head']")!;

describe("手機任務頁頂端", () => {
  it("編號、標題、狀態那一行、GitHub 圖示", async () => {
    const host = await render(<MobileTask {...props({ task: mk(5, { title: "改按鈕" }) })} />);
    const h = head(host);
    expect(h.querySelector(".crumb-num-self")!.textContent).toBe("5");
    expect(h.querySelector(".crumb-self-title")!.textContent).toBe("改按鈕");
    expect(h.querySelector("[data-part='status']")!.textContent).toContain("分辨");
    const gh = h.querySelector<HTMLAnchorElement>("a[data-part='github']")!;
    expect(gh.closest(".m-task-title")).not.toBeNull();
    expect(gh.textContent).toBe("");
    expect(gh.getAttribute("aria-label")).toBe("在 GitHub 開啟");
    expect(gh.getAttribute("target")).toBe("_blank");
    expect(gh.getAttribute("href")).toBe("https://github.com/acme/widgets/issues/5");
  });

  it("repo 空字串不畫 GitHub 連結", async () => {
    const host = await render(<MobileTask {...props({ repo: "" })} />);
    expect(head(host).querySelector("[data-part='github']")).toBeNull();
  });

  it("很長的標題完整出現在文件裡", async () => {
    const long = "很長的標題".repeat(80);
    const host = await render(<MobileTask {...props({ task: mk(5, { title: long }) })} />);
    expect(head(host).textContent).toContain(long);
  });

  it("五行小字清單：沒有值的四行各寫各的", async () => {
    const task = mk(5, { severity: { level: null, labels: [], conflict: false } });
    const host = await render(<MobileTask {...props({ task })} />);
    const facts = head(host).querySelector("dl")!;
    expect(facts.querySelectorAll("dt")).toHaveLength(5);
    const t = facts.textContent!;
    expect(t).toContain("還沒分級");
    expect(t).toContain("還沒分類");
    expect(t).toContain("還沒有 PR");
    expect(t).toMatch(/被擋住沒有/);
  });

  it("有值的寫值：等級、類型、PR", async () => {
    const task = mk(5, {
      kind_labels: ["fac-kind-bug"],
      pulls: [{ number: 12, state: "open", ci: "success", head_sha: "abcdef1234" }] as never,
    });
    const host = await render(<MobileTask {...props({ task })} />);
    const t = head(host).querySelector("dl")!.textContent!;
    expect(t).toContain("一般");
    expect(t).toContain("PR #12");
    expect(t).toContain("CI success");
    expect(t).not.toContain("還沒有 PR");
  });

  it("等級與類型用跟中欄一樣的標籤元件", async () => {
    const task = mk(5, { kind_labels: ["fac-kind-feature"] });
    const host = await render(<MobileTask {...props({ task })} />);
    const facts = head(host).querySelector("dl")!;
    expect(facts.querySelector("[data-tag='severity'] .chip.tag-sev[data-sev='normal']")).not.toBeNull();
    expect(facts.querySelector("[data-tag='severity'] .tag-note")).not.toBeNull();
    expect(facts.querySelector("[data-tag='kind'] .chip")!.textContent).toContain("新功能");
  });

  it("等級標籤互相矛盾", async () => {
    const task = mk(5, { severity: { level: null, labels: ["a", "b"], conflict: true } });
    const host = await render(<MobileTask {...props({ task })} />);
    expect(head(host).textContent).toContain("標籤互相矛盾");
  });

  it("被擋住每筆一個連結；讀不到寫讀不到", async () => {
    const blocker = mk(3);
    const task = mk(5);
    const host = await render(<MobileTask {...props({ task, tasks: [task, blocker], rel: rel({ blocked_by: [3], blocked_by_unlisted: [8] }) })} />);
    const links = [...head(host).querySelectorAll<HTMLAnchorElement>("a[data-part='blocked-by']")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["#/m/task/3", "#/m/task/8"]);
    const bad = await render(<MobileTask {...props({ rel: rel({ status: "unreadable", reason: "逾時" }) })} />);
    expect(head(bad).textContent).toContain("讀不到：逾時");
    expect(head(bad).textContent).not.toMatch(/被擋住沒有/);
  });

  it("有主任務才有主任務連結", async () => {
    const parent = mk(1, { title: "母" });
    const task = mk(5);
    const withParent = await render(<MobileTask {...props({ task, tasks: [task, parent], rel: rel({ parent: 1 }) })} />);
    const a = head(withParent).querySelector<HTMLAnchorElement>("a.crumb-parent")!;
    expect(a.getAttribute("href")).toBe("#/m/task/1");
    expect(head(withParent).textContent).not.toContain("主任務：");
    const without = await render(<MobileTask {...props()} />);
    expect(head(without).querySelector(".crumb-parent")).toBeNull();
  });

  it("讀不到而退回舊資料才有提示，平常沒有；提醒裡沒有會送出的按鈕", async () => {
    const cached = await render(<MobileTask {...props({ task: mk(5, { cached_at: "2026-01-10T09:10:00Z" }) })} />);
    expect(head(cached).textContent).toContain("GitHub 讀不到，這是 20 分鐘前的資料");
    expect(head(cached).querySelectorAll("button")).toHaveLength(1);
    const fresh = await render(<MobileTask {...props()} />);
    expect(head(fresh).textContent).not.toContain("分鐘前");
  });

  it("頂端只有狀態那一行是 button，而且不送出任何東西", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const host = await render(<MobileTask {...props()} />);
    const buttons = [...head(host).querySelectorAll("button")];
    expect(buttons).toHaveLength(1);
    expect(buttons[0]!.getAttribute("type")).toBe("button");
    await act(async () => buttons[0]!.click());
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("請求預算：開著的任務進頁 fetch 為 0 次", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await render(<MobileTask {...props()} />);
    expect(fetchMock).toHaveBeenCalledTimes(0);
  });

  it("剛移走：現在的站換了而廠主沒在看它，寫移走提醒", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createTestRoot(host);
    const at = (current: string): Task => {
      const t = mk(5);
      t.line = { ...t.line, current } as Task["line"];
      return t;
    };
    const first = at("實作");
    await act(async () => root.render(<MantineProvider><MobileTask {...props({ task: first })} /></MantineProvider>));
    expect(host.querySelector("[data-moved]")).toBeNull();
    const moved = at("審查");
    await act(async () => root.render(<MantineProvider><MobileTask {...props({ task: moved })} /></MantineProvider>));
    expect(host.querySelector("[data-moved]")).not.toBeNull();
  });
});
