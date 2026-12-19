// @vitest-environment jsdom
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PullRequest, Task } from "../../shared/model.ts";
import type { Held } from "../detail/useQueueTrail.ts";
import type { RelationView } from "../relations/useRelations.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { Implement } from "./stations/Implement.tsx";
import { Ship } from "./stations/Ship.tsx";
import { Triage } from "./stations/Triage.tsx";
import { Rounds } from "./Rounds.tsx";
import { StationFoot } from "./StationFoot.tsx";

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
    if (path.endsWith("/containers")) return new Response(JSON.stringify({ status: "ok", containers: [] }));
    return new Response("沒有預備回應", { status: 404 });
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

const station = (name: string, extra: Record<string, unknown> = {}) => ({
  station: name,
  visited: true,
  current: false,
  skill: "",
  label_events: [],
  comments: [],
  dispatch: null,
  trace: null,
  ...extra,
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

const note = (body: string, commit: string) => ({ body, at: "2026-01-01T00:00:00Z", commit });

function makeTask(extra: Record<string, unknown> = {}): Task {
  return {
    number: 7,
    title: "任務7",
    body: "要做的事",
    state: "open",
    status_labels: [],
    kind_labels: ["fac-kind-bug"],
    line: {
      current: "實作",
      stations: ["分辨", "實作", "上線"].map((s) => station(s, { current: s === "實作" })),
      edges: [],
      waiting: [],
      unknown_labels: [],
    },
    label_events: [],
    place: { box: "實作", state: "running", since: "2026-01-01T00:00:00Z" },
    pulls: [],
    severity: { level: "normal", labels: ["fac-sev-normal"] },
    ...extra,
  } as unknown as Task;
}

async function mount(node: React.ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await act(async () => {
    root.render(<Providers>{node}</Providers>);
  });
  await act(async () => {});
  return host;
}

describe("分辨", () => {
  it("有任務內文與相關，沒有 PR、容器、動作紀錄", async () => {
    const host = await mount(<Triage task={makeTask()} tasks={[]} relation={undefined} relations={undefined} />);
    expect(host.querySelector('[data-station-panel="triage"]')).not.toBeNull();
    expect(host.textContent).toContain("要做的事");
    expect(host.querySelector('[data-block="relations"]')).not.toBeNull();
    expect(host.querySelector('[data-block="pull"]')).toBeNull();
    expect(host.querySelector('[data-part="station-foot"]')).toBeNull();
    expect(urls).toEqual([]);
  });

  it("相關任務有父任務時，分辨的面板畫出父任務連結", async () => {
    const relation = { status: "ok", parent: 3, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [] } as unknown as RelationView;
    const host = await mount(<Triage task={makeTask()} tasks={[]} relation={relation} relations={undefined} />);
    const rel = host.querySelector('[data-block="relations"]')!;
    expect(rel.textContent).toContain("父任務：#3");
    expect(rel.querySelector('a[href="#task-3"]')).not.toBeNull();
  });

  it("有類型、等級、分辨站留言照抄；不顯示作者與時間；冒充的留言不畫", async () => {
    const t = makeTask({
      line: {
        current: "實作",
        stations: [
          station("分辨", {
            comments: [
              { body: "判斷：簡單。理由：只改一行字。", at: "2026-01-01T00:00:00Z", station: "分辨", presumed: false, impersonated: false },
              { body: "冒充的留言", at: "2026-01-02T00:00:00Z", station: "分辨", presumed: false, impersonated: true },
            ],
          }),
        ],
        edges: [],
        waiting: [],
        unknown_labels: [],
      },
    });
    const host = await mount(<Triage task={t} tasks={[]} relation={undefined} relations={undefined} />);
    expect(host.querySelector('[data-field="kind"]')?.textContent).toContain("fac-kind-bug");
    expect(host.querySelector('[data-field="severity"]')?.textContent).toContain("一般");
    expect(host.textContent).toContain("判斷：簡單。理由：只改一行字。");
    expect(host.textContent).not.toContain("冒充的留言");
    expect(host.textContent).not.toContain("2026");
  });

  it("沒有留言整區不畫", async () => {
    const host = await mount(<Triage task={makeTask()} tasks={[]} relation={undefined} relations={undefined} />);
    expect(host.querySelector('[data-block="triage-comments"]')).toBeNull();
    expect(host.textContent).not.toContain("分辨站的留言");
    expect(host.textContent).not.toContain("沒有留言");
  });
});

describe("實作", () => {
  const ok = (number: number, extra: Record<string, unknown> = {}) => ({
    number,
    status: "ok",
    body: "說明全文",
    files: [{ path: "src/a.ts", additions: 3, deletions: 1, anchor: "abc123" }],
    change_request: null,
    ...extra,
  });

  // 路由回什麼，由各測試決定；null 表示整個請求失敗。
  async function mountWith(pulls: PullRequest[], detail: unknown[] | null): Promise<HTMLElement> {
    vi.stubGlobal("fetch", async (input: unknown) => {
      const path = String(input).split("?")[0]!;
      urls.push(path);
      if (path.endsWith("/pull-detail")) {
        return detail === null ? new Response("壞了", { status: 500 }) : new Response(JSON.stringify({ pulls: detail }));
      }
      return new Response("沒有預備回應", { status: 404 });
    });
    return mount(<Implement task={makeTask({ pulls })} repo="o/r" detailCache={{ current: null }} />);
  }

  it("先一行：PR 編號、狀態、CI；接著說明全文；檔案在最下面；整頁不含舊的退回區塊", async () => {
    const host = await mountWith([pull()], [ok(9)]);
    const line = host.querySelector('[data-part="implement-line"]')!;
    expect(line.textContent).toContain("PR #9");
    expect(line.textContent).toContain("未合併");
    expect(line.querySelector('[data-field="ci"]')?.textContent).toBe("通過");
    expect(line.querySelector<HTMLAnchorElement>('a[href="https://github.com/o/r/pull/9"]')).not.toBeNull();
    const body = host.querySelector('[data-part="pull-body"]')!;
    const files = host.querySelector('[data-part="pull-files"]')!;
    expect(line.compareDocumentPosition(body) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(body.compareDocumentPosition(files) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    for (const banned of ["上一輪為什麼被退回", "沒有紀錄", "exit code", "作者", "head commit"]) expect(host.textContent).not.toContain(banned);
  });

  it("好幾個 PR 只有最新的打開", async () => {
    const host = await mountWith([pull({ number: 5 }), pull({ number: 9 })], [ok(9), ok(5)]);
    const folds = [...host.querySelectorAll<HTMLDetailsElement>('[data-block="result-fold"] > details')];
    expect(folds.map((d) => d.open)).toEqual([true, false]);
    expect(folds[0]!.querySelector('[data-pull="9"]')).not.toBeNull();
  });

  it("退回原因在最上面", async () => {
    const host = await mountWith([pull()], [ok(9, { change_request: { body: "漏了測試", at: "2026-01-01T00:00:00Z" } })]);
    const returned = host.querySelector('[data-block="implement-returned"]')!;
    const line = host.querySelector('[data-part="implement-line"]')!;
    expect(returned.compareDocumentPosition(line) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("沒有 PR 只寫還沒有 PR", async () => {
    const host = await mountWith([], []);
    expect(host.textContent).toContain("還沒有 PR");
    expect(host.querySelector("details")).toBeNull();
  });

  it("說明全文、清單預設收合、標題有數量、檔名連到 GitHub 檔案頁", async () => {
    const host = await mountWith([pull()], [ok(9)]);
    expect(host.querySelector('[data-part="pull-body"]')?.textContent).toContain("說明全文");
    const d = host.querySelector<HTMLDetailsElement>("details.pull-files")!;
    expect(d.open).toBe(false);
    expect(d.querySelector("summary")?.textContent).toBe("改了 1 個檔案");
    const a = d.querySelector<HTMLAnchorElement>("a")!;
    expect(a.getAttribute("href")).toBe("https://github.com/o/r/pull/9/files#diff-abc123");
    expect(a.target).toBe("_blank");
    expect(a.rel).toContain("noopener");
    expect(a.textContent).toBe("src/a.ts");
  });

  it("說明空寫沒有說明；沒改檔案寫沒改檔案而且沒有 details", async () => {
    const host = await mountWith([pull()], [ok(9, { body: "  ", files: [] })]);
    expect(host.textContent).toContain("沒有說明");
    expect(host.textContent).toContain("沒有改檔案");
    expect(host.querySelector("details")).toBeNull();
  });

  it("多個 PR 新到舊各一張卡", async () => {
    const host = await mountWith([pull({ number: 5 }), pull({ number: 9 })], [ok(9), ok(5)]);
    const order = [...host.querySelectorAll("[data-pull]")].map((e) => e.getAttribute("data-pull"));
    expect(order).toEqual(["9", "5"]);
  });

  it("被退回有內文才畫退回區塊；內文空寫沒有寫原因；沒被退回沒有區塊", async () => {
    let host = await mountWith([pull()], [ok(9, { change_request: { body: "漏了測試", at: "2026-01-01T00:00:00Z" } })]);
    expect(host.querySelector('[data-block="implement-returned"]')?.textContent).toContain("漏了測試");
    document.body.innerHTML = "";
    host = await mountWith([pull()], [ok(9, { change_request: { body: "", at: "2026-01-01T00:00:00Z" } })]);
    expect(host.querySelector('[data-block="implement-returned"]')?.textContent).toContain("被退回過，沒有寫原因");
    document.body.innerHTML = "";
    host = await mountWith([pull()], [ok(9)]);
    expect(host.querySelector('[data-block="implement-returned"]')).toBeNull();
  });

  it("單一 PR 讀不到寫讀不到加原因種類，另一個照常", async () => {
    const host = await mountWith(
      [pull({ number: 5 }), pull({ number: 9 })],
      [{ number: 9, status: "unreadable", kind: "rate_limit", reason: "限流了" }, ok(5)],
    );
    expect(host.querySelector('[data-pull="9"]')?.textContent).toContain("讀不到（GitHub 限流）");
    expect(host.querySelector('[data-pull="5"]')?.textContent).toContain("說明全文");
  });

  it("整個請求失敗，每個 PR 都寫讀不到，不畫空白", async () => {
    const host = await mountWith([pull()], null);
    expect(host.querySelector('[data-pull="9"]')?.textContent).toContain("讀不到");
  });

  it("讀取中寫讀取中", async () => {
    vi.stubGlobal("fetch", () => new Promise<Response>(() => {}));
    const host = await mount(<Implement task={makeTask({ pulls: [pull()] })} repo="o/r" detailCache={{ current: null }} />);
    expect(host.textContent).toContain("讀取中");
  });

  it("畫面不含 diff 內容", async () => {
    const host = await mountWith([pull()], [ok(9)]);
    expect(host.querySelector("pre.diff, [data-part='diff']")).toBeNull();
  });
});

describe("上線", () => {
  it("掛載時讀合併佇列一次；切走再切回（重掛）用 ref，仍是一次", async () => {
    const cache: { current: Held | null } = { current: null };
    const t = makeTask();
    const host = await mount(<Ship task={t} queueCache={cache} />);
    // 走過上線、沒有部署留言：部署結果整區不畫。
    expect(host.querySelector('[data-block="deploy-result"]')).toBeNull();
    expect(urls.filter((u) => u.endsWith("/queue"))).toHaveLength(1);
    await act(async () => root.unmount());
    root = createTestRoot(host);
    await act(async () => {
      root.render(
        <Providers>
          <Ship task={t} queueCache={cache} />
        </Providers>,
      );
    });
    await act(async () => {});
    expect(urls.filter((u) => u.endsWith("/queue"))).toHaveLength(1);
  });

  const shipTask = (extra: Record<string, unknown> = {}, comments: unknown[] = []): Task =>
    makeTask({
      line: {
        current: "上線",
        stations: ["分辨", "實作", "上線"].map((s) => station(s, { current: s === "上線", comments: s === "上線" ? comments : [] })),
        edges: [],
        waiting: [],
        unknown_labels: [],
      },
      ...extra,
    });
  const cm = (body: string, extra: Record<string, unknown> = {}) => ({ body, at: "2026-01-01T00:00:00Z", station: "上線", presumed: false, impersonated: false, ...extra });
  const order = (host: HTMLElement): string[] =>
    [...host.querySelectorAll("[data-block]")].map((e) => e.getAttribute("data-block") ?? "");

  it("部署結果在最上面，合併佇列在收合裡", async () => {
    const t = shipTask({}, [cm("已部署 v1")]);
    const host = await mount(<Ship task={t} queueCache={{ current: null }} />);
    expect(order(host)).toEqual(["deploy-result", "queue-trail"]);
    const d = host.querySelector<HTMLDetailsElement>("details[data-part='queue']");
    expect(d).not.toBeNull();
    expect(d!.open).toBe(false);
    expect(d!.querySelector('[data-block="queue-trail"]')).not.toBeNull();
  });

  it("PR 卡住（CI 紅、還沒合併）時佇列是打開的", async () => {
    const t = shipTask({ pulls: [pull({ ci: "failure" })] }, [cm("已部署 v1")]);
    const host = await mount(<Ship task={t} queueCache={{ current: null }} />);
    expect(host.querySelector<HTMLDetailsElement>("details[data-part='queue']")!.open).toBe(true);
  });

  it("還沒上線只寫還沒上線，不畫佇列也不發請求", async () => {
    const t = makeTask();
    t.line.stations = t.line.stations.map((s) => (s.station === "上線" ? { ...s, visited: false } : s));
    const host = await mount(<Ship task={t} queueCache={{ current: null }} />);
    expect(host.textContent).toContain("還沒上線");
    expect(host.querySelector('[data-block="queue-trail"]')).toBeNull();
    expect(host.querySelector("details[data-part='queue']")).toBeNull();
    expect(urls.filter((u) => u.endsWith("/queue"))).toHaveLength(0);
  });
});

describe("Rounds", () => {
  it("新的在上展開，舊的收合；空的寫沒有紀錄", async () => {
    const host = await mount(
      <Rounds
        items={[
          { key: "a", title: "新", body: <p>新的內容</p> },
          { key: "b", title: "舊", body: <p>舊的內容</p> },
        ]}
      />,
    );
    const d = [...host.querySelectorAll<HTMLDetailsElement>("details")];
    expect(d.map((x) => x.open)).toEqual([true, false]);
    document.body.innerHTML = "";
    const empty = await mount(<Rounds items={[]} />);
    expect(empty.textContent).toBe("沒有紀錄");
  });
});

describe("StationFoot", () => {
  const view = station("實作", { current: true });

  it("只有標籤紀錄，預設收合；沒有動作紀錄與容器，也不發請求", async () => {
    const withEvents = station("實作", {
      current: true,
      label_events: [{ at: "2026-01-01T00:00:00Z", label: "fac-ready", action: "labeled" }],
    });
    const host = await mount(<StationFoot station={withEvents as never} />);
    const d = [...host.querySelectorAll<HTMLDetailsElement>("details")];
    expect(d).toHaveLength(1);
    expect(d[0]!.getAttribute("data-part")).toBe("labels");
    expect(d.every((x) => !x.open)).toBe(true);
    expect(host.textContent).toContain("fac-ready");
    expect(host.querySelector('[data-part="trace"]')).toBeNull();
    expect(host.querySelector('[data-block="container"]')).toBeNull();
    expect(urls).toEqual([]);
  });

  it("沒有標籤紀錄：整區不畫", async () => {
    const host = await mount(<StationFoot station={view as never} />);
    expect(host.querySelector('[data-part="labels"]')).toBeNull();
    expect(host.textContent).not.toContain("標籤紀錄");
    expect(host.querySelectorAll("details")).toHaveLength(0);
    expect(host.querySelector('[data-block="container"]')).toBeNull();
    expect(urls).toEqual([]);
  });
});
