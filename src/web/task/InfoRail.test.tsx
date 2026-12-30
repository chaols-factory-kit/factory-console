// @vitest-environment jsdom
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PullRequest, Task } from "../../shared/model.ts";
import type { Held } from "../detail/useQueueTrail.ts";
import { Providers } from "../Providers.tsx";
import type { RelationView } from "../relations/useRelations.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import type { HistoryState } from "./history/useTaskHistory.ts";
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
  repo?: string,
  history?: HistoryState,
  extra: { historyShown?: boolean; onPickHistory?: (id: string | null) => void } = {},
): Promise<{ host: HTMLElement; rerender: (t: Task) => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  const render = async (t: Task): Promise<void> => {
    await act(async () => {
      root.render(
        <Providers>
          <InfoRail task={t} tasks={tasks} relation={relation} queueCache={cache} history={history} {...(repo ? { repo } : {})} {...extra} />
        </Providers>,
      );
    });
  };
  await render(task);
  await act(async () => {});
  renders.set(host, render);
  return { host, rerender: render };
}

const renders = new WeakMap<HTMLElement, (t: Task) => Promise<void>>();
const rerenderOf = (host: HTMLElement, t: Task): Promise<void> => renders.get(host)!(t);
const section = (host: HTMLElement, name: string): HTMLElement => host.querySelector<HTMLElement>(`[data-info="${name}"]`)!;
const row = (host: HTMLElement, key: string): HTMLElement | null => host.querySelector<HTMLElement>(`[data-info="task"] [data-row="${key}"]`);
const rowText = (host: HTMLElement, key: string): string => row(host, key)?.textContent ?? "";

describe("InfoRail 目錄", () => {
  it("右欄不再有目錄：第一個區塊是這筆任務", async () => {
    const { host } = await mount(makeTask(), okRelation());
    expect(host.querySelector('[data-info="toc"]')).toBeNull();
    expect(host.querySelector(".info-rail")!.firstElementChild!.getAttribute("data-info")).toBe("task");
  });
});

describe("InfoRail 停下來那幾種", () => {
  const names = { "worker-failed": "工人失敗", "worker-stopped": "工人停了", "advanced-stuck": "標籤沒變" } as const;
  for (const [code, name] of Object.entries(names)) {
    it(`誰處理多寫種類名：${name}`, async () => {
      const t = makeTask({ status_labels: ["fac-ready"], pulls: [], waiting_note: { code, reason: "x" } });
      const { host } = await mount(t, okRelation());
      expect(rowText(host, "who")).toContain(name);
    });
  }

  it("還在等派工的任務照現在畫，不多寫種類名", async () => {
    const t = makeTask({ status_labels: ["fac-ready"], pulls: [], waiting_note: { code: "slots-full", reason: "忙線" } });
    const { host } = await mount(t, okRelation());
    expect(row(host, "who")!.querySelectorAll(".chip").length).toBe(1);
  });

  it("歷史最新一筆等於完整歷史的第一筆", async () => {
    const entries = [
      { at: "2026-12-24T09:12:00Z", source: "status", text: "工人失敗，派工不再派", parts: [] },
      { at: "2026-12-24T09:03:00Z", source: "status", text: "派工起了工人", parts: [] },
    ];
    const history = { phase: "loaded", response: { entries, failed: [] } } as unknown as HistoryState;
    const t = makeTask({ status_labels: ["fac-ready"], pulls: [], waiting_note: { code: "worker-failed", reason: "x" } });
    const { host } = await mount(t, okRelation(), [t], { current: null }, undefined, history);
    expect(host.querySelector("[data-history-recent]")!.textContent).toContain(entries[0]!.text);
  });
});

describe("InfoRail 區塊標題", () => {
  it("上半部不畫「這筆任務」標題，區塊的 aria-label 留著", async () => {
    const { host } = await mount(makeTask(), okRelation());
    expect(section(host, "task").querySelector("h3")).toBeNull();
    expect(section(host, "task").getAttribute("aria-label")).toBe("這筆任務");
    expect(host.textContent).not.toContain("這筆任務");
  });

  it("決定與最近的歷史各一個 .info-title，沒有說明按鈕", async () => {
    const { host } = await mount(makeTask(), okRelation());
    expect([...host.querySelectorAll("h3.info-title")].map((h) => h.textContent)).toEqual(["決定", "最近的歷史"]);
    expect(host.querySelector('[aria-label="說明"]')).toBeNull();
  });
});

describe("InfoRail 連到 GitHub", () => {
  const link = (host: HTMLElement, key: string): HTMLAnchorElement | null => row(host, key)!.querySelector<HTMLAnchorElement>("a");

  it("PR 編號與 commit 七碼是開新分頁的文字連結，commit 用完整的 sha", async () => {
    const { host } = await mount(makeTask(), okRelation(), undefined, undefined, "o/r");
    expect(link(host, "pr")!.getAttribute("href")).toBe("https://github.com/o/r/pull/9");
    expect(link(host, "sha")!.getAttribute("href")).toBe("https://github.com/o/r/commit/bbbbbbb1234567");
    expect(link(host, "sha")!.textContent).toBe("bbbbbbb");
    for (const k of ["pr", "sha"]) {
      expect(link(host, k)!.getAttribute("target"), k).toBe("_blank");
      expect(link(host, k)!.getAttribute("rel"), k).toContain("noopener");
      expect(link(host, k)!.classList.contains("text-link"), k).toBe(true);
      expect(link(host, k)!.classList.contains("chip"), k).toBe(false);
    }
  });

  it("repo 名稱讀不到：照寫編號與七碼，不是連結", async () => {
    const { host } = await mount(makeTask(), okRelation());
    expect(rowText(host, "pr")).toContain("#9");
    expect(rowText(host, "sha")).toContain("bbbbbbb");
    expect(link(host, "pr")).toBeNull();
    expect(link(host, "sha")).toBeNull();
  });
});

describe("InfoRail 最近的歷史", () => {
  const history = {
    phase: "loaded",
    response: { entries: [{ at: "2026-12-22T01:00:00Z", source: "status", text: "進審查站", parts: [] }], failed: [] },
  } as unknown as HistoryState;

  it("歷史頁開著時不畫", async () => {
    const { host } = await mount(makeTask(), okRelation(), undefined, undefined, undefined, history, { historyShown: true });
    expect([...host.querySelectorAll("[data-info]")].map((e) => e.getAttribute("data-info"))).toEqual(["task", "decisions"]);
    expect(host.textContent).not.toContain("最近的歷史");
  });

  it("點一件交出它的識別字串", async () => {
    const onPick = vi.fn();
    const { host } = await mount(makeTask(), okRelation(), undefined, undefined, undefined, history, { onPickHistory: onPick });
    await act(async () => host.querySelector<HTMLAnchorElement>("a[data-history-recent]")!.click());
    expect(onPick).toHaveBeenCalledWith("2026-12-22T01:00:00Z|status|進審查站");
  });
});

describe("InfoRail 五區", () => {
  it("這筆任務：等級、類型（中文）、誰處理、PR、CI、commit 各一列，值是 chip", async () => {
    const { host } = await mount(makeTask(), okRelation());
    const s = section(host, "task").textContent ?? "";
    expect(s).not.toContain("fac-kind");
    expect(rowText(host, "sev")).toContain("留意");
    expect(rowText(host, "kind")).toContain("新功能");
    expect(rowText(host, "who")).toMatch(/親自決定|自動|待開工/);
    expect(rowText(host, "pr")).toContain("#9");
    expect(rowText(host, "pr")).toContain("開著");
    expect(rowText(host, "ci")).toContain("通過");
    expect(rowText(host, "sha")).toContain("bbbbbbb");
    expect(rowText(host, "sha")).not.toContain("bbbbbbb1");
    for (const k of ["sev", "kind", "who", "pr", "ci"]) expect(row(host, k)!.querySelector(".chip"), k).not.toBeNull();
  });

  it("等級與類型用跟中欄一樣的標籤元件", async () => {
    const { host } = await mount(makeTask(), okRelation());
    expect(row(host, "sev")!.querySelector("[data-tag='severity'] .chip.tag-sev")).not.toBeNull();
    // 右欄按鈕裡只有標籤與小箭頭，「好撤銷 × 大範圍」在視窗裡。
    expect(row(host, "sev")!.querySelector(".tag-note")).toBeNull();
    expect(row(host, "sev")!.textContent).not.toContain("好撤銷");
    expect(row(host, "kind")!.querySelector("[data-tag='kind'] .chip")).not.toBeNull();
  });

  it("等級：沒分級寫還沒分級、互相矛盾寫標籤互相矛盾；類型沒有寫還沒分類", async () => {
    const a = await mount(makeTask({ severity: { level: null, labels: [], conflict: false }, kind_labels: [] }), okRelation());
    expect(rowText(a.host, "sev")).toContain("還沒分級");
    expect(rowText(a.host, "kind")).toContain("還沒分類");
    document.body.innerHTML = "";
    const b = await mount(makeTask({ severity: { level: null, labels: [], conflict: true } }), okRelation());
    expect(rowText(b.host, "sev")).toContain("標籤互相矛盾");
  });

  it("PR 編號是連結（有 repo 時）；狀態 chip：已合併、已關掉；CI：失敗、跑著、沒有", async () => {
    const t = makeTask({ pulls: [pull({ state: "merged", ci: "failure" })] });
    const { host } = await mount(t, okRelation(), [t], { current: null }, "o/r");
    const a = row(host, "pr")!.querySelector("a")!;
    expect(a.getAttribute("href")).toBe("https://github.com/o/r/pull/9");
    expect(rowText(host, "pr")).toContain("已合併");
    expect(rowText(host, "ci")).toContain("失敗");
    const t2 = makeTask({ pulls: [pull({ state: "closed", ci: "pending" })] });
    await rerenderOf(host, t2);
    expect(rowText(host, "pr")).toContain("已關掉");
    expect(rowText(host, "ci")).toContain("跑著");
    await rerenderOf(host, makeTask({ pulls: [pull({ ci: "none" })] }));
    expect(rowText(host, "ci")).toContain("沒有");
  });

  it("沒有 PR：PR 那一列寫「還沒有」，沒有 CI 與 commit 列", async () => {
    const { host } = await mount(makeTask({ pulls: [] }), okRelation());
    expect(rowText(host, "pr")).toContain("還沒有");
    expect(row(host, "ci")).toBeNull();
    expect(row(host, "sha")).toBeNull();
  });

  const trigger = (host: HTMLElement, k: string): HTMLButtonElement | null => row(host, k)?.querySelector<HTMLButtonElement>("button.tag-trigger") ?? null;

  it("沒有問號；五個標籤各有一個按鈕，commit 與中欄沒有", async () => {
    const { host } = await mount(makeTask(), okRelation());
    expect(host.querySelector('[aria-label="說明"]')).toBeNull();
    for (const k of ["sev", "kind", "who", "pr", "ci"]) expect(row(host, k)!.querySelectorAll("button.tag-trigger"), k).toHaveLength(1);
    expect(row(host, "sha")!.querySelector("button")).toBeNull();
    expect(section(host, "decisions").querySelector(".tag-trigger")).toBeNull();
  });

  it("點標籤開視窗、再點關、點另一個關掉前一個；現在的值有標", async () => {
    const { host } = await mount(makeTask(), okRelation());
    expect(host.querySelector(".tag-help-pop")).toBeNull();
    await act(async () => trigger(host, "sev")!.click());
    expect(row(host, "sev")!.querySelector(".tag-help-pop")).not.toBeNull();
    expect(row(host, "sev")!.querySelector('[data-now="true"]')!.textContent).toContain("留意");
    await act(async () => trigger(host, "kind")!.click());
    expect(host.querySelectorAll(".tag-help-pop")).toHaveLength(1);
    expect(row(host, "sev")!.querySelector(".tag-help-pop")).toBeNull();
    expect(row(host, "kind")!.querySelector(".tag-help-pop")).not.toBeNull();
    await act(async () => trigger(host, "kind")!.click());
    expect(host.querySelector(".tag-help-pop")).toBeNull();
  });

  it("PR 編號是連結，不在按鈕裡；沒有 PR 時那一列沒有按鈕", async () => {
    const { host } = await mount(makeTask(), okRelation(), undefined, undefined, "o/r");
    expect(row(host, "pr")!.querySelector("a")!.closest("button")).toBeNull();
    expect(trigger(host, "pr")!.textContent).toContain("開著");
    expect(trigger(host, "pr")!.textContent).not.toContain("#9");
    await rerenderOf(host, makeTask({ pulls: [] }));
    expect(trigger(host, "pr")).toBeNull();
    expect(rowText(host, "pr")).toContain("還沒有");
  });

  it("沒分級、沒分類：標籤也有按鈕，現在的值一項都不標", async () => {
    const { host } = await mount(makeTask({ severity: { level: null, labels: [], conflict: false }, kind_labels: [] }), okRelation());
    for (const k of ["sev", "kind"]) {
      expect(trigger(host, k), k).not.toBeNull();
      await act(async () => trigger(host, k)!.click());
      expect(row(host, k)!.querySelector(".tag-help-pop"), k).not.toBeNull();
      expect(row(host, k)!.querySelector('[data-now="true"]'), k).toBeNull();
    }
    expect(trigger(host, "kind")!.textContent).toContain("還沒分類");
  });

  it("類型有多個標籤時共用一個按鈕", async () => {
    const { host } = await mount(makeTask({ kind_labels: ["fac-kind-feature", "fac-kind-bug"] }), okRelation());
    expect(row(host, "kind")!.querySelectorAll("button.tag-trigger")).toHaveLength(1);
    expect(trigger(host, "kind")!.querySelectorAll("[data-tag='kind']").length).toBeGreaterThan(1);
  });

  it("誰處理：停下原因在按鈕外面", async () => {
    const t = makeTask({ status_labels: ["fac-ready"], pulls: [], waiting_note: { code: "worker-failed", reason: "x" } });
    const { host } = await mount(t, okRelation());
    expect(trigger(host, "who")!.textContent).not.toContain("工人失敗");
    expect(rowText(host, "who")).toContain("工人失敗");
  });

  it("渲染並點開五個標籤：fetch 0 次", async () => {
    const { host } = await mount(makeTask(), okRelation());
    const before = urls.length;
    for (const k of ["sev", "kind", "who", "pr", "ci"]) {
      await act(async () => trigger(host, k)!.click());
    }
    expect(urls.length).toBe(before);
  });

  it("擋住它的：還開著的擋住者列出來", async () => {
    const blocker = makeTask({ number: 5, title: "先做", state: "open" });
    const t = makeTask();
    const { host } = await mount(t, okRelation({ blocked_by: [5] }), [t, blocker]);
    expect(section(host, "task").textContent).toContain("#5");
  });

  it("有子任務：右欄沒有子任務一區，也沒有子任務的標題", async () => {
    const kid = makeTask({ number: 8, title: "小的" });
    const t = makeTask();
    const { host } = await mount(t, okRelation({ children: [8] }), [t, kid]);
    expect(host.querySelector('[data-info="children"]')).toBeNull();
    expect(host.textContent).not.toContain("子任務");
    expect(host.textContent).not.toContain("小的");
  });

  it("右欄只剩這筆任務、決定、歷史，順序不變", async () => {
    const { host } = await mount(makeTask(), okRelation());
    const names = [...host.querySelectorAll("[data-info]")].map((e) => e.getAttribute("data-info"));
    expect(names).toEqual(["task", "decisions", "history"]);
  });

  it("決定有內容；右欄沒有「標籤經過」，換成連到歷史頁的連結", async () => {
    const { host } = await mount(makeTask(), okRelation());
    expect(section(host, "decisions").textContent).toContain("規格");
    expect(section(host, "decisions").textContent).toContain("你核准");
    expect(host.textContent).not.toContain("標籤經過");
    expect(host.querySelector('[data-info="labels"]')).toBeNull();
    const links = host.querySelectorAll<HTMLAnchorElement>("a[data-history-link]");
    expect(links).toHaveLength(1);
    expect(links[0]!.getAttribute("href")).toBe("#/task/7/history");
    expect(section(host, "history").querySelectorAll("h3.info-title")).toHaveLength(1);
  });

  it("沒有決定寫沒有決定", async () => {
    const { host } = await mount(makeTask({ decisions: [], label_events: [] }), okRelation());
    expect(section(host, "decisions").textContent).toContain("沒有決定");
  });

  it("最近的歷史與件數來自傳入的歷史狀態；右欄自己不讀 /history", async () => {
    const history = {
      phase: "loaded",
      response: { entries: [{ at: "2026-12-22T01:00:00Z", source: "status", text: "進審查站", parts: [] }], failed: [] },
    } as never;
    const { host } = await mount(makeTask(), okRelation(), undefined, undefined, undefined, history);
    expect(section(host, "history").textContent).toContain("看完整歷史（1）");
    expect(section(host, "history").textContent).toContain("進審查站");
    expect(urls.some((u) => u.endsWith("/history"))).toBe(false);
  });

  it("右欄沒有「其他動作」一區，也沒有舊的動作紀錄入口", async () => {
    const { host } = await mount(makeTask(), okRelation());
    expect(host.querySelector('[data-info="actions"]')).toBeNull();
    expect(host.querySelector('[data-block="other-actions"]')).toBeNull();
  });

  it("右欄沒有「執行紀錄」一區，標題與內容都沒有", async () => {
    const { host } = await mount(makeTask(), okRelation());
    expect(section(host, "runs")).toBeNull();
    expect(host.textContent).not.toContain("執行紀錄");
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

describe("InfoRail 卡住與被擋住的提示", () => {
  const stuck = (): Task => makeTask({ pulls: [pull({ ci: "failure" })] });
  const note = (host: HTMLElement, kind: string): HTMLElement | null => host.querySelector<HTMLElement>(`[data-note="${kind}"]`);

  it("卡住：有提示，原因是粗體，展開前不發請求，展開後發一次", async () => {
    const { host } = await mount(stuck(), okRelation());
    const n = note(host, "stuck")!;
    expect(n).not.toBeNull();
    expect(n.querySelector(".info-bold")!.textContent).toContain("CI 失敗");
    expect(n.textContent).toContain("看合併佇列的經過");
    expect(urls.filter((u) => u.endsWith("/queue"))).toHaveLength(0);
    await act(async () => n.querySelector<HTMLButtonElement>('[data-info-toggle="queue"]')!.click());
    await act(async () => {});
    expect(urls.filter((u) => u.endsWith("/queue"))).toHaveLength(1);
    expect(note(host, "stuck")!.querySelector('[data-block="queue-trail"]')).not.toBeNull();
  });

  it("沒卡住：沒有卡住提示", async () => {
    const { host } = await mount(makeTask(), okRelation());
    expect(note(host, "stuck")).toBeNull();
  });

  it("被擋住：粗體「被 N 筆擋住」，一筆一列寫編號與標題", async () => {
    const a = makeTask({ number: 5, title: "先做", state: "open" });
    const b = makeTask({ number: 6, title: "再做", state: "open" });
    const t = makeTask();
    const { host } = await mount(t, okRelation({ blocked_by: [5, 6] }), [t, a, b]);
    const n = note(host, "blocked")!;
    expect(n.querySelector(".info-bold")!.textContent).toBe("被 2 筆擋住");
    const rows = n.querySelectorAll(".info-one");
    expect(rows).toHaveLength(2);
    expect(rows[0]!.textContent).toContain("#5");
    expect(rows[0]!.textContent).toContain("先做");
    expect(rows[1]!.textContent).toContain("#6");
  });

  it("被擋住：長標題有 title；找不到標題的只寫編號", async () => {
    const long = "很長的標題".repeat(20);
    const a = makeTask({ number: 5, title: long, state: "open" });
    const b = makeTask({ number: 6, title: "", state: "open" });
    const t = makeTask();
    const { host } = await mount(t, okRelation({ blocked_by: [5, 6] }), [t, a, b]);
    const rows = note(host, "blocked")!.querySelectorAll<HTMLElement>(".info-one");
    expect(rows[0]!.getAttribute("title")).toBe(long);
    expect(rows[1]!.textContent!.trim()).toBe("#6");
  });

  it("blockedBy 空、或擋住者都已關掉：沒有被擋住提示", async () => {
    const a = makeTask({ number: 5, title: "先做", state: "closed" });
    const t = makeTask();
    const { host } = await mount(t, okRelation({ blocked_by: [5] }), [t, a]);
    expect(note(host, "blocked")).toBeNull();
    document.body.innerHTML = "";
    const c = await mount(makeTask(), okRelation());
    expect(note(c.host, "blocked")).toBeNull();
  });

  it("只有這兩個提示用粗體：沒有提示時右欄的任何東西都不粗", async () => {
    const { host } = await mount(makeTask(), okRelation());
    expect(host.querySelectorAll(".info-bold")).toHaveLength(0);
  });
});

describe("InfoRail 失敗不連坐", () => {
  it("關係讀不到：右欄不畫替代文字，其他區照常", async () => {
    const { host } = await mount(makeTask(), { status: "unreadable", reason: "逾時", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [] } as RelationView);
    expect(host.textContent).not.toContain("讀不到");
    expect(host.textContent).not.toContain("沒有子任務");
    expect(section(host, "task").textContent).toContain("新功能");
    expect(section(host, "decisions").textContent).toContain("你核准");
    expect(section(host, "history").querySelector("a[data-history-link]")).not.toBeNull();
  });

  it("關係還沒讀：右欄不畫替代文字", async () => {
    const { host } = await mount(makeTask(), undefined);
    expect(host.textContent).not.toContain("關係還沒讀");
    expect(host.textContent).not.toContain("沒有子任務");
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

  it("右欄除了展開佇列，不發別的請求", async () => {
    await mount(makeTask({ pulls: [pull({ ci: "failure" })] }), okRelation({ children: [8], blocked_by: [5] }));
    expect(urls).toEqual([]);
  });
});
