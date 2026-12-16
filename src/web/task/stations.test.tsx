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

  it("沒有留言寫沒有留言", async () => {
    const host = await mount(<Triage task={makeTask()} tasks={[]} relation={undefined} relations={undefined} />);
    expect(host.textContent).toContain("沒有留言");
  });
});

describe("實作", () => {
  it("PR、CI、head commit 七碼、PR 連結；沒有 exit code、變更清單、作者", async () => {
    const host = await mount(<Implement task={makeTask({ pulls: [pull()] })} repo="o/r" />);
    expect(host.querySelector('[data-field="ci"]')?.textContent).toBe("通過");
    expect(host.querySelector('[data-field="head"]')?.textContent).toBe("bbbbbbb");
    expect(host.querySelector<HTMLAnchorElement>('a[href="https://github.com/o/r/pull/9"]')).not.toBeNull();
    for (const banned of ["exit code", "變更清單", "作者"]) expect(host.textContent).not.toContain(banned);
  });

  it("上一輪被退回的風險說明：新的在上展開，更舊的收合；現在這一輪的不算", async () => {
    const rounds = [
      { commit: "bbbbbbb", risk_note: note("這一輪的說明", "bbbbbbb"), evidence: null, evidence_valid: false },
      { commit: "aaaaaaa", risk_note: note("上一輪退回：漏了測試", "aaaaaaa"), evidence: null, evidence_valid: false },
      { commit: "9999999", risk_note: note("更早一輪", "9999999"), evidence: null, evidence_valid: false },
    ];
    const host = await mount(<Implement task={makeTask({ pulls: [pull({ rounds })] })} repo="o/r" />);
    const details = [...host.querySelectorAll<HTMLDetailsElement>("details.round")];
    expect(details).toHaveLength(2);
    expect(details[0]!.open).toBe(true);
    expect(details[0]!.textContent).toContain("上一輪退回：漏了測試");
    expect(details[1]!.open).toBe(false);
    expect(host.textContent).not.toContain("這一輪的說明");
  });

  it("沒有上一輪寫沒有紀錄", async () => {
    const host = await mount(<Implement task={makeTask({ pulls: [pull()] })} repo="o/r" />);
    expect(host.querySelector('[data-block="implement-returned"]')?.textContent).toContain("沒有紀錄");
  });
});

describe("上線", () => {
  it("掛載時讀合併佇列一次；切走再切回（重掛）用 ref，仍是一次", async () => {
    const cache: { current: Held | null } = { current: null };
    const t = makeTask();
    const host = await mount(<Ship task={t} queueCache={cache} />);
    expect(host.querySelector('[data-block="deploy-result"]')).not.toBeNull();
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

  it("預設收合：動作紀錄與標籤紀錄都不是展開的", async () => {
    const host = await mount(<StationFoot task={makeTask()} station={view as never} isCurrent={false} />);
    const d = [...host.querySelectorAll<HTMLDetailsElement>("details")];
    expect(d).toHaveLength(2);
    expect(d.every((x) => !x.open)).toBe(true);
  });

  it("current 而且在跑：有容器", async () => {
    const host = await mount(<StationFoot task={makeTask()} station={view as never} isCurrent />);
    expect(host.querySelector('[data-block="container"]')).not.toBeNull();
    expect(urls.some((u) => u.endsWith("/containers"))).toBe(true);
  });

  it("別的站沒有容器，也不發請求", async () => {
    const host = await mount(<StationFoot task={makeTask()} station={view as never} isCurrent={false} />);
    expect(host.querySelector('[data-block="container"]')).toBeNull();
    expect(urls).toEqual([]);
  });

  it("current 但在等你決定（沒在跑）：沒有容器", async () => {
    const waiting = makeTask({ place: { box: "待補充", state: "waiting", since: "2026-01-01T00:00:00Z" } });
    const host = await mount(<StationFoot task={waiting} station={view as never} isCurrent />);
    expect(host.querySelector('[data-block="container"]')).toBeNull();
  });
});
