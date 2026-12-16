// @vitest-environment jsdom
import { join, resolve } from "node:path";
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Decision, PullRequest, SpecFeature, Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import type { SpecState } from "../detail/Now.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { ActionDock } from "./ActionDock.tsx";
import { TaskPage } from "./TaskPage.tsx";
import { Who } from "./Who.tsx";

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

const note = (body: string, commit: string, at: string) => ({ body, at, commit });
const pull = (over: Partial<PullRequest> = {}): PullRequest => ({
  number: 900,
  branch: "task/900",
  state: "open",
  ci: "success",
  head_sha: "bbbbbbb",
  risk_note: null,
  evidence: null,
  evidence_valid: false,
  impersonated_notes: [],
  ...over,
});

// 一筆停在某個關卡的任務：從 seed 的一筆開著的任務改。
function atBox(box: string, over: Partial<Task> = {}): Task {
  const base = structuredClone(seed.find((x) => x.state === "open" && x.line != null && x.place !== null)!);
  base.place = { ...base.place!, box: box as never, state: "waiting" };
  base.status_labels = [];
  base.pulls = [];
  base.decisions = [];
  return { ...base, ...over };
}

const feature = (): SpecFeature => ({
  name: "demo",
  issue: 1,
  spec_json: {
    sha: "s",
    content: JSON.stringify({
      approvals: {
        requirements: { generated: true, approved: true },
        design: { generated: true, approved: false },
        tasks: { generated: false, approved: false },
      },
    }),
  },
  files: {
    "requirements.md": { content: "需求全文 R", sha: "a" },
    "design.md": { content: "設計全文 D", sha: "b" },
    "ui/plan.html": { content: "<p>x</p>", sha: "c" },
  },
});

let root: Root;
async function mount(task: Task, extra: Partial<Parameters<typeof TaskPage>[0]> = {}, station: string = ""): Promise<HTMLElement> {
  window.location.hash = `#/task/${task.number}${station === "" ? "" : `/${station}`}`;
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers>
        <TaskPage
          number={task.number}
          raw={String(task.number)}
          tasks={[task]}
          now="2026-01-01T00:00:00Z"
          repo="seed-owner/example"
          station={(station || null) as never}
          {...extra}
        />
      </Providers>,
    );
  });
  await act(async () => {});
  return host;
}

// 有字的按鈕。沒有字的是說明圖示按鈕（標題旁的 ?），不是動作。
const buttons = (host: Element): string[] =>
  [...host.querySelectorAll("button")].map((b) => b.textContent ?? "").filter((s) => s !== "").sort();

describe("規格站", () => {
  it("等你時全文在問你什麼底下，沒有「看全文」連結", async () => {
    const t = atBox("規格關卡");
    const spec: SpecState = { phase: "loaded", feature: feature() };
    const host = await mount(t, { spec }, "spec");
    const ask = host.querySelector('[data-block="ask"]')!;
    expect(ask).not.toBeNull();
    expect(ask.textContent).toContain("問你什麼");
    expect(ask.textContent).toContain("設計全文 D");
    // 容器警示有自己的連結，不算；全文那一塊與「問你什麼」裡不放任何指到全文的連結。
    expect(ask.querySelector("[data-doc] a")).toBeNull();
    expect([...ask.querySelectorAll("a")].some((a) => (a.textContent ?? "").includes("全文"))).toBe(false);
    expect(host.textContent).not.toContain("看全文");
    // 全文只畫一份：底部列的核准列不重複。
    expect(host.textContent!.split("設計全文 D").length - 1).toBe(1);
    expect(host.querySelector('[data-block="action-dock"]')?.textContent).toContain("核准");
  });

  it("列出 ui/ 底下的畫面方案", async () => {
    const t = atBox("規格關卡");
    const host = await mount(t, { spec: { phase: "loaded", feature: feature() } }, "spec");
    expect(host.querySelector('[data-block="spec-ui"]')?.textContent).toContain("ui/plan.html");
  });
});

describe("審查站", () => {
  const rounds = [
    { commit: "bbbbbbb", risk_note: note("新的風險說明", "bbbbbbb", "2026-01-02T00:00:00Z"), evidence: null, evidence_valid: false },
    { commit: "aaaaaaa", risk_note: null, evidence: null, evidence_valid: false },
  ];
  const decisions: Decision[] = [{ station: "review", at: "2026-01-01T00:00:00Z", what: "q", result: "退回了", who: "owner" }];

  it("現在這輪展開、舊輪收合唯讀並顯示誰決定；找不到當時那一版寫沒有紀錄", async () => {
    const t = atBox("審查關卡", { pulls: [pull({ rounds, risk_note: rounds[0]!.risk_note })], decisions });
    const host = await mount(t, {}, "review");
    const [cur, old] = [...host.querySelectorAll<HTMLDetailsElement>("details.round")];
    expect(cur!.open).toBe(true);
    expect(cur!.textContent).toContain("新的風險說明");
    expect(old!.open).toBe(false);
    expect(old!.textContent).toContain("沒有紀錄");
    expect(old!.textContent).not.toContain("新的風險說明");
    expect(old!.querySelector("button")).toBeNull();
    expect(old!.textContent).toContain("誰決定的：seed-owner");
  });
});

describe("驗證站", () => {
  const rounds = [
    { commit: "bbbbbbb", risk_note: null, evidence: note("新證據", "bbbbbbb", "2026-01-02T00:00:00Z"), evidence_valid: true },
    { commit: "aaaaaaa", risk_note: null, evidence: note("舊證據", "aaaaaaa", "2026-01-01T00:00:00Z"), evidence_valid: false },
  ];

  it("現在這輪證據展開，舊輪收合且不請求證據檔、寫檔案沒有留下來", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ files: [] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const t = atBox("驗證關卡", { pulls: [pull({ rounds, evidence: rounds[0]!.evidence, evidence_valid: true })] });
    const host = await mount(t, {}, "verify");
    const [cur, old] = [...host.querySelectorAll<HTMLDetailsElement>("details.round")];
    expect(cur!.open).toBe(true);
    expect(cur!.textContent).toContain("新證據");
    expect(old!.open).toBe(false);
    expect(old!.textContent).toContain("舊證據");
    expect(old!.textContent).toContain("檔案沒有留下來");
    const urls = fetchMock.mock.calls.map((c) => String((c as unknown[])[0]));
    expect(urls.filter((u) => u.includes("evidence-index"))).toHaveLength(1);
  });

  it("沒有證據：不畫合併，寫「沒有證據，不能合併」", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ files: [] }), { status: 200 })));
    const t = atBox("驗證關卡", { pulls: [pull()] });
    const host = await mount(t, {}, "verify");
    const dock = host.querySelector('[data-block="action-dock"]')!;
    expect(dock.textContent).toContain("沒有證據，不能合併");
    expect(buttons(dock).some((b) => b.includes("合併"))).toBe(false);
    expect(host.querySelector('[data-block="evidence"]')?.textContent).toContain("沒有紀錄");
  });
});

describe("底部動作列", () => {
  it("只在選中的站就是等你決定的那一站才出現；看別的站沒有", async () => {
    const t = atBox("審查關卡", { pulls: [pull({ risk_note: note("x", "bbbbbbb", "2026-01-02T00:00:00Z") })] });
    const waitingHost = await mount(t, {}, "review");
    expect(waitingHost.querySelector('[data-block="action-dock"]')).not.toBeNull();
    await act(async () => root.unmount());
    document.body.innerHTML = "";
    const other = await mount(t, {}, "triage");
    expect(other.querySelector('[data-block="action-dock"]')).toBeNull();
  });

  it("其他動作預設收合，退回上一個標籤在裡面", async () => {
    const t = atBox("審查關卡", { pulls: [pull()] });
    const host = await mount(t, {}, "review");
    const more = host.querySelector<HTMLDetailsElement>('[data-block="other-actions"]')!;
    expect(more.open).toBe(false);
    expect(more.querySelector("summary")?.textContent).toBe("其他動作");
  });

  it("按鈕集合與舊的「目前」完全相同，沒有新增", async () => {
    const { Now } = await import("../detail/Now.tsx");
    const t = atBox("審查關卡", { pulls: [pull()] });
    const spec: SpecState = { phase: "idle" };
    const hostNow = document.createElement("div");
    const hostDock = document.createElement("div");
    document.body.append(hostNow, hostDock);
    const a = createTestRoot(hostNow);
    const b = createTestRoot(hostDock);
    await act(async () => {
      a.render(<Providers><Now task={t} spec={spec} onSpecDone={() => {}} /></Providers>);
      b.render(<Providers><ActionDock task={t} spec={spec} onSpecDone={() => {}} /></Providers>);
    });
    expect(buttons(hostDock)).toEqual(buttons(hostNow));
  });

  it("固定在畫面底部的樣式在", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");
    expect(css).toMatch(/\.action-dock\s*\{[^}]*position:\s*sticky;[^}]*bottom:\s*0/);
  });

  it("前端這幾支不含 token，也不寫 localStorage", async () => {
    const { readFileSync } = await import("node:fs");
    for (const f of ["ActionDock", "Who", "Ask", "stations/Spec", "stations/Review", "stations/Verify"]) {
      const src = readFileSync(join(ROOT, "src/web/task", `${f}.tsx`), "utf8");
      expect(src).not.toMatch(/localStorage|sessionStorage|Authorization|token/i);
    }
  });
});

describe("Who", () => {
  const render = async (who: "auto" | "owner" | "unknown", login = "seed-owner"): Promise<HTMLElement> => {
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => createTestRoot(host).render(<Who who={who} login={login} />));
    return host;
  };

  it("自動：寫自動，沒有頭像", async () => {
    const host = await render("auto");
    expect(host.textContent).toContain("自動");
    expect(host.querySelector("img")).toBeNull();
  });

  it("廠主：頭像走 /api/avatar/<login>，加名稱；頭像壞了只寫名稱", async () => {
    const host = await render("owner");
    const img = host.querySelector("img")!;
    expect(img.getAttribute("src")).toBe("/api/avatar/seed-owner");
    expect(host.textContent).toContain("seed-owner");
    await act(async () => img.dispatchEvent(new Event("error")));
    expect(host.querySelector("img")).toBeNull();
    expect(host.textContent).toContain("seed-owner");
  });

  it("不知道：照寫，沒有頭像", async () => {
    const host = await render("unknown");
    expect(host.textContent).toContain("不知道");
    expect(host.querySelector("img")).toBeNull();
  });
});
