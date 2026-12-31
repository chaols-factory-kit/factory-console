// @vitest-environment jsdom
// 任務頁（電腦與手機）的驗證站掛目錄（specs/toc-more-articles 的 B1）。
import { join, resolve } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PullRequest, Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { MobileTask } from "../mobile/MobileTask.tsx";
import { Providers } from "../Providers.tsx";
import { relationOf, type RelationsState } from "../relations/useRelations.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TaskPage } from "./TaskPage.tsx";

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

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ files: [] }), { status: 200 })));
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
  window.location.hash = "";
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const app = createApp({
  port: 4870,
  repo: "seed/example",
  source: "seed",
  hasCredential: () => false,
  webRoot: "/nonexistent",
  reader: createSeedSource(join(ROOT, "seed")),
  line: {
    table: loadDispatchTable(ROOT),
    account: "seed-owner",
    dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir: join(ROOT, "seed") })),
    traces: () => ({ get: () => [] }),
  },
});
const seed = ((await (await app.request("/api/tasks", { headers: { Host: "127.0.0.1:4870" } })).json()) as { tasks: Task[] }).tasks;

// 一筆停在驗證關卡的簡單任務，一個 PR。rounds 新到舊。
function verifying(...bodies: string[]): Task {
  const t = structuredClone(seed.find((x) => x.state === "open" && x.line != null && x.place !== null)!);
  t.place = { ...t.place!, box: "驗證關卡" as never, state: "waiting" };
  t.status_labels = ["fac-evidence"];
  t.decisions = [];
  t.line.current = "驗證";
  for (const s of t.line.stations) {
    s.visited = ["分辨", "實作", "審查", "驗證"].includes(s.station);
    s.current = s.station === "驗證";
  }
  const rounds = bodies.map((body, i) => ({
    commit: String(bodies.length - i).repeat(7),
    risk_note: null,
    evidence: { body, at: `2026-01-0${bodies.length - i}T00:00:00Z`, commit: String(bodies.length - i).repeat(7) },
    evidence_valid: i === 0,
  }));
  t.pulls = [
    {
      number: 900,
      branch: "task/900",
      state: "open",
      ci: "success",
      head_sha: rounds[0]!.commit,
      risk_note: null,
      evidence: rounds[0]!.evidence,
      evidence_valid: true,
      rounds,
      impersonated_notes: [],
    } as PullRequest,
  ];
  return t;
}

// 帶一條註腳：畫面上多一個自動產生的標題，只列文章時不列。
const NEWEST = "### 畫面\n\n內容[^1]\n\n### 未驗證項目\n\n沒有\n\n### 其他\n\n沒有\n\n[^1]: 註。";
const OLDER = "### 舊畫面\n\n內容\n\n### 未驗證項目\n\n沒有";

const flush = (): Promise<void> => act(async () => new Promise((r) => setTimeout(r, 40)));

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => root.render(<Providers>{node}</Providers>));
  await flush();
  return host;
}

async function desktop(task: Task): Promise<HTMLElement> {
  window.location.hash = `#/task/${task.number}/verify`;
  return mount(<TaskPage number={task.number} raw={String(task.number)} tasks={[task]} now="2026-01-10T00:00:00Z" repo="seed/example" station={"verify" as never} />);
}

async function mobile(task: Task): Promise<HTMLElement> {
  const relations: RelationsState = {
    phase: "loaded",
    status: "ok",
    relations: { [task.number]: { status: "ok", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [] } },
  };
  const host = await mount(
    <MobileTask
      tasks={[task]}
      number={task.number}
      raw={String(task.number)}
      failure={null}
      relations={relations}
      relation={relationOf(relations, task.number)}
      repo="seed/example"
      specs={[]}
      now="2026-01-10T00:00:00Z"
      onRetry={() => {}}
    />,
  );
  expect(host.querySelector("#m-step-verify")?.getAttribute("aria-current")).toBe("true");
  return host;
}

const button = (host: Element): HTMLElement | null => host.querySelector<HTMLElement>("[data-toc-button]");
const items = (host: Element): HTMLElement[] => [...host.querySelectorAll<HTMLElement>(".reading-toc-item")];
const openMenu = async (host: Element): Promise<void> => {
  await act(async () => button(host)!.click());
};
const expandOlder = async (host: Element): Promise<void> => {
  const title = [...host.querySelectorAll<HTMLElement>("[data-stepper-title]")].find((e) => e.textContent === "證據")!;
  await act(async () => title.click());
  await flush();
};

describe.each([
  ["任務頁", desktop],
  ["手機任務頁", mobile],
])("%s的驗證站掛目錄", (_name, open) => {
  it("只列證據的標題；展開前一輪後多出那一輪的，點它捲到那一輪的那一章", async () => {
    const host = await open(verifying(NEWEST, OLDER));
    await openMenu(host);
    expect(items(host).map((e) => e.textContent)).toEqual(["畫面", "未驗證項目", "其他"]);
    await openMenu(host);
    await expandOlder(host);
    await openMenu(host);
    expect(items(host).map((e) => e.textContent)).toEqual(["舊畫面", "未驗證項目", "畫面", "未驗證項目", "其他"]);
    const hit: Element[] = [];
    Element.prototype.scrollIntoView = function (this: Element) {
      hit.push(this);
    };
    const bodies = [...host.querySelectorAll("[data-stepper-body]")];
    await act(async () => items(host)[1]!.click());
    await openMenu(host);
    await act(async () => items(host)[3]!.click());
    expect(hit.map((h) => h.textContent)).toEqual(["未驗證項目", "未驗證項目"]);
    expect(hit.map((h) => bodies.findIndex((b) => b.contains(h)))).toEqual([0, 1]);
  });

  it("文章標題不到 3 個沒有按鈕，展開前一輪湊滿才出現", async () => {
    const host = await open(verifying("### 畫面\n\n### 未驗證項目", OLDER));
    expect(button(host)).toBeNull();
    await expandOlder(host);
    expect(button(host)).not.toBeNull();
  });
});
