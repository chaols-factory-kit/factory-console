// @vitest-environment jsdom
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PullRequest, Task } from "../../shared/model.ts";
import type { Held } from "../detail/useQueueTrail.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import type { BlockView } from "../../shared/waiting-on.ts";
import { WaitViewContext } from "./stations/WaitViewContext.ts";
import { Implement } from "./stations/Implement.tsx";
import { Review } from "./stations/Review.tsx";
import { Ship } from "./stations/Ship.tsx";
import { Verify } from "./stations/Verify.tsx";
import { Triage } from "./stations/Triage.tsx";
import { TriageScene } from "./stations/TriageScene.tsx";
import { Rounds } from "./Rounds.tsx";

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

// 動作清單預設縮成一條。要看列就先點「展開動作」。
async function expandCalls(host: HTMLElement): Promise<void> {
  const btn = [...host.querySelectorAll("button")].find((b) => b.textContent === "展開動作");
  if (btn === undefined) return;
  await act(async () => {
    btn.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
}

describe("分辨", () => {
  const comment = (body: string, extra: Record<string, unknown> = {}) => ({
    body,
    at: "2026-01-01T00:00:00Z",
    station: "分辨",
    presumed: false,
    impersonated: false,
    ...extra,
  });
  const withComments = (comments: unknown[], extra: Record<string, unknown> = {}): Task =>
    makeTask({
      status_labels: ["fac-ready"],
      line: { current: "實作", stations: [station("分辨", { comments })], edges: [], waiting: [], unknown_labels: [], waiting_items: [] },
      ...extra,
    });

  it("步驟標題是「路線說明」；不畫描述、相關、等級，也沒有 PR、容器、動作紀錄", async () => {
    const host = await mount(<Triage task={withComments([comment("路線：fac-ready\n判斷：簡單。")])} />);
    expect(host.querySelector('[data-station-panel="triage"]')).not.toBeNull();
    expect(host.querySelector("[data-stepper-title]")?.textContent).toBe("路線說明");
    expect(host.querySelector('[data-block="triage-result"]')?.textContent).toContain("判斷：簡單。");
    expect(host.textContent).not.toContain("要做的事");
    expect(host.querySelector('[data-block="body"]')).toBeNull();
    expect(host.querySelector('[data-block="relations"]')).toBeNull();
    expect(host.querySelector('[data-field="severity"]')).toBeNull();
    expect(host.textContent).not.toContain("類型與等級");
    expect(host.textContent).not.toContain("問你什麼");
    expect(host.querySelector('[data-block="pull"]')).toBeNull();
    expect(host.querySelector('[data-part="station-foot"]')).toBeNull();
    expect(urls).toEqual([]);
  });

  it("沒有留言：不寫「還沒有結果」，也不畫收合", async () => {
    const host = await mount(<Triage task={withComments([])} />);
    expect(host.textContent).not.toContain("還沒有結果");
    expect(host.querySelector('[data-block="triage-asked"]')).toBeNull();
  });

  it("最新一則路線說明；沒有「類型：」；冒充的留言不畫；不顯示作者與時間；#123 是連結", async () => {
    const t = withComments([
      comment("路線：fac-ready\n判斷：簡單。接 #12。"),
      comment("冒充的留言", { at: "2026-01-02T00:00:00Z", impersonated: true }),
    ]);
    const host = await mount(<Triage task={t} />);
    expect(host.querySelector('[data-field="kind"]')).toBeNull();
    expect(host.textContent).not.toContain("類型：");
    expect(host.textContent).not.toContain("fac-kind-bug");
    expect(host.textContent).toContain("判斷：簡單。");
    expect(host.querySelector('a[href="#/task/12"]')).not.toBeNull();
    expect(host.textContent).not.toContain("冒充的留言");
    expect(host.textContent).not.toContain("2026");
    expect(host.querySelector('[data-block="triage-asked"]')).toBeNull();
  });

  it("提問不會出現在結果裡；結果只放最新一則路線說明", async () => {
    const t = withComments([comment("路線：fac-ready\n舊的結果"), comment("要不要做？"), comment("路線：fac-ready\n新的結果")]);
    const host = await mount(<Triage task={t} />);
    const result = host.querySelector('[data-block="triage-result"]')!;
    expect(result.textContent).toContain("新的結果");
    expect(result.textContent).not.toContain("舊的結果");
    expect(result.textContent).not.toContain("要不要做？");
  });

  it("只有提問沒有路線說明：不寫「還沒有結果」，也不畫路線說明", async () => {
    const host = await mount(<Triage task={withComments([comment("要不要做？")])} />);
    expect(host.textContent).not.toContain("還沒有結果");
    expect(host.querySelector('[data-block="triage-result"]')).toBeNull();
  });

  it("路線說明只展開最新一則；舊的不畫，也沒有「以前的結果」", async () => {
    const t = withComments([comment("路線：fac-needs-spec\n第一版"), comment("路線：fac-ready\n第二版"), comment("路線：fac-ready\n第三版")]);
    const host = await mount(<Triage task={t} />);
    const text = host.querySelector('[data-block="triage-result"]')?.textContent ?? "";
    expect(text).toContain("第三版");
    expect(text).not.toContain("第二版");
    expect(host.textContent).not.toContain("以前的結果");
    expect(host.querySelector('[data-block="triage-previous"]')).toBeNull();
    expect(host.querySelector('[data-block="triage-asked"]')).toBeNull();
  });

  const buttonTexts = (host: HTMLElement): string[] =>
    [...host.querySelectorAll('[data-part="triage-buttons"] button')].map((b) => b.textContent ?? "");
  const chipTexts = (host: HTMLElement): string[] => [...host.querySelectorAll(".chip")].map((c) => c.textContent ?? "");
  const inStation = (extra: Record<string, unknown> = {}, comments: unknown[] = []): Task =>
    withComments(comments, { status_labels: ["fac-triage"], place: { box: "分辨", state: "queued", since: null }, ...extra });

  const ev = (label: string, action: "labeled" | "unlabeled", at: string) => ({ label, action, at, actor: "u" });
  // 分辨站問過廠主：第 1 輪貼 fac-triage，之後貼上 ask（還沒答）。
  const asking = (ask: string, comments: unknown[], extra: Record<string, unknown> = {}): Task =>
    makeTask({
      status_labels: [ask],
      place: { box: ask === "fac-needs-info" ? "待補充" : "待裁決", state: "waiting", since: null },
      line: {
        current: "實作",
        stations: [
          station("分辨", {
            comments,
            label_events: [
              ev("fac-triage", "labeled", "2026-01-01T00:00:00Z"),
              ev("fac-triage", "unlabeled", "2026-01-01T01:00:00Z"),
              ev(ask, "labeled", "2026-01-01T01:00:00Z"),
            ],
          }),
        ],
        edges: [],
        waiting: [],
        unknown_labels: [],
        waiting_items: [],
      },
      ...extra,
    });
  const openTitles = (host: HTMLElement): string[] =>
    [...host.querySelectorAll("[data-stepper-title]")].filter((b) => b.getAttribute("aria-expanded") === "true").map((b) => b.textContent ?? "");

  it("待裁決：展開「問題」，題目與回答框在上，三顆按鈕在回答框下面", async () => {
    const t = asking("fac-needs-decision", [comment("路線：fac-ready\n說明", { at: "2026-01-01T00:30:00Z" }), comment("要不要做？", { at: "2026-01-01T01:00:00Z" })]);
    const host = await mount(<Triage task={t} />);
    expect(openTitles(host)).toEqual(["問題"]);
    const block = host.querySelector('[data-block="triage-question"]')!;
    expect(block.textContent).toContain("待裁決");
    expect(host.querySelector(".decide-answer"), "要有回答區").not.toBeNull();
    expect(buttonTexts(host)).toEqual(["送出回答", "送回分辨", "判定不做"]);
    expect(host.querySelector(".answer-bar")!.contains(host.querySelector('[data-part="triage-buttons"]'))).toBe(true);
    expect(host.textContent).not.toContain("fac-wont-do");
    expect(host.textContent).not.toContain("要你動手");
  });

  it("待補充掛在別的站，現在看的不是等回答的那一站：問題不畫回答區與按鈕", async () => {
    const t = asking("fac-needs-info", [comment("要不要做？", { at: "2026-01-01T01:00:00Z" })]);
    const host = await mount(<Triage task={t} waiting={false} />);
    expect(host.querySelector(".answer")).toBeNull();
    expect(buttonTexts(host)).toEqual([]);
    expect(openTitles(host)).toEqual(["問題"]);
  });

  it("待補充：展開「問題」，三顆按鈕，補上送回分辨與判定不做", async () => {
    const t = asking("fac-needs-info", [comment("要不要做？", { at: "2026-01-01T01:00:00Z" })]);
    const host = await mount(<Triage task={t} />);
    expect(openTitles(host)).toEqual(["問題"]);
    expect(buttonTexts(host)).toEqual(["送出回答", "送回分辨", "判定不做"]);
  });

  const QUESTION = "### 問題 1：要不要做\n\n| 選項 | 做法 | 影響 |\n|---|---|---|\n| A | 做 | x |\n| B | 不做 | y |\n\n建議：A。";
  const ownerReply = comment("選 B：不做", { at: "2026-01-02T12:00:00Z", from_account: false });
  const answered = (decisions: unknown[], extraComments: unknown[] = []): Task =>
    makeTask({
      status_labels: ["fac-ready"],
      place: { box: "實作", state: "queued", since: null },
      decisions,
      line: {
        current: "實作",
        stations: [
          station("分辨", {
            comments: [
              comment(QUESTION, { at: "2026-01-01T01:00:00Z", from_account: true }),
              ...extraComments,
              comment("路線：fac-ready\n第二輪的說明", { at: "2026-01-03T01:00:00Z" }),
            ],
            label_events: [
              ev("fac-triage", "labeled", "2026-01-01T00:00:00Z"),
              ev("fac-triage", "unlabeled", "2026-01-01T01:00:00Z"),
              ev("fac-needs-info", "labeled", "2026-01-01T01:00:00Z"),
              ev("fac-needs-info", "unlabeled", "2026-01-03T00:00:00Z"),
              ev("fac-triage", "labeled", "2026-01-03T00:00:00Z"),
              ev("fac-triage", "unlabeled", "2026-01-03T01:00:00Z"),
            ],
          }),
        ],
        edges: [],
        waiting: [],
        unknown_labels: [],
        waiting_items: [],
      },
    });
  const reply = { station: "triage", at: "2026-01-02T00:00:00Z", what: "q", result: "選 A：做", who: "owner" };

  it("兩輪：第 1 輪以問題收尾，預設只展開最後一輪的路線說明", async () => {
    const host = await mount(<Triage task={answered([reply])} />);
    // 輪標題後面接著輪的時間行（task-stepper-2 第 7 塊），這裡只看輪號。
    expect([...host.querySelectorAll("[data-stepper-round]")].map((r) => r.textContent?.replace(/^(第 \d+ 輪).*$/, "$1"))).toEqual(["第 1 輪", "第 2 輪"]);
    expect(host.querySelectorAll("[data-stepper-round-time]")).toHaveLength(2);
    expect([...host.querySelectorAll("[data-stepper-title]")].map((b) => b.textContent)).toEqual(["問題", "路線說明"]);
    expect(openTitles(host)).toEqual(["路線說明"]);
    expect(host.querySelector('[data-block="triage-result"]')!.textContent).toContain("第二輪的說明");
  });

  it("答完的問題：點開看到題目與選項的摘要，下面引用廠主的回答", async () => {
    const host = await mount(<Triage task={answered([reply])} />);
    const title = host.querySelector<HTMLElement>("[data-stepper-title]")!;
    await act(async () => title.click());
    const block = host.querySelector('[data-block="triage-question"]')!;
    expect(block.querySelector('[data-part="question-summary"]')!.textContent).toBe("要不要做（A 做；B 不做）");
    expect(block.querySelector('[data-part="owner-answer"]')!.textContent).toContain("選 A：做");
    expect(openTitles(host)).toEqual(["問題", "路線說明"]);
    expect(buttonTexts(host)).toEqual([]);
  });

  it("答完的問題：廠主的回答是提問之後人寫的留言（task.decisions 沒有分辨站的紀錄時）", async () => {
    const host = await mount(<Triage task={answered([], [ownerReply])} />);
    await act(async () => host.querySelector<HTMLElement>("[data-stepper-title]")!.click());
    const block = host.querySelector('[data-block="triage-question"]')!;
    expect(block.querySelector('[data-part="question-summary"]')!.textContent).toBe("要不要做（A 做；B 不做）");
    expect(block.querySelector('[data-part="owner-answer"]')!.textContent).toContain("選 B：不做");
  });

  it("答完的問題：分辨站的決定沒有結論時，照舊找留言", async () => {
    const host = await mount(<Triage task={answered([{ ...reply, result: "" }], [ownerReply])} />);
    await act(async () => host.querySelector<HTMLElement>("[data-stepper-title]")!.click());
    expect(host.querySelector('[data-part="owner-answer"]')!.textContent).toContain("選 B：不做");
  });

  it("答完的問題，回答被擠掉：只有摘要，不畫回答那一行", async () => {
    const host = await mount(<Triage task={answered([])} />);
    await act(async () => host.querySelector<HTMLElement>("[data-stepper-title]")!.click());
    const block = host.querySelector('[data-block="triage-question"]')!;
    expect(block.querySelector('[data-part="question-summary"]')).not.toBeNull();
    expect(block.querySelector('[data-part="owner-answer"]')).toBeNull();
  });

  it("先放著：待開工、待裁決、分辨站是標籤；兩顆按鈕；沒有開始之後的步驟說明", async () => {
    const t = withComments([], {
      status_labels: ["fac-needs-decision"],
      body: "先放著，等廠主說開始。\n\n要做的事",
      place: { box: "待裁決", state: "waiting", since: null },
      line: {
        current: "實作",
        stations: [station("分辨", { label_events: [ev("fac-needs-decision", "labeled", "2026-01-01T00:00:00Z")] })],
        edges: [],
        waiting: [],
        unknown_labels: [],
        waiting_items: [],
      },
    });
    const host = await mount(<Triage task={t} />);
    expect(openTitles(host)).toEqual(["待開工"]);
    const text = host.querySelector('[data-part="scene-text"]')!.textContent!;
    expect(text).toBe("現在是 待開工，標籤是 待裁決，還沒進 分辨站。按「開始」之後才進 分辨站。");
    expect(chipTexts(host)).toEqual(["待開工", "待裁決", "分辨站", "分辨站"]);
    expect(buttonTexts(host)).toEqual(["開始", "判定不做"]);
    expect(host.textContent).not.toContain("拿掉");
  });

  it("待派工：沒有 context 時步驟叫待派工，內容是原因短句；沒有按鈕", async () => {
    const host = await mount(<Triage task={inStation({ waiting_note: { code: "slots-full", human: false, reason: "整句原文" } })} />);
    expect(openTitles(host)).toEqual(["待派工"]);
    expect(host.querySelector('[data-part="scene-text"]')!.textContent).toBe("並行的位子滿了");
    expect(host.textContent).not.toContain("整句原文");
    expect(buttonTexts(host)).toEqual([]);
  });

  it("待派工：讀不到原因只寫步驟名稱", async () => {
    const host = await mount(<Triage task={inStation()} />);
    expect(openTitles(host)).toEqual(["待派工"]);
    expect(host.querySelector('[data-part="scene-text"]')).toBeNull();
    const unknown = await mount(<Triage task={inStation({ waiting_note: { code: "x-new", human: false, reason: "" } })} />);
    expect(openTitles(unknown)).toEqual(["待派工"]);
    expect(unknown.querySelector('[data-part="scene-text"]')).toBeNull();
  });

  const waitingView = (numbers: number[]): BlockView => ({
    kind: "waiting",
    blockers: numbers.map((number) => ({ number, via: "self" as const, box: null, state: "queued" as const, waitingFor: [] })),
  });

  it("等待中：context 給 waiting，步驟叫等待中，寫在等 #編號且編號是連結", async () => {
    const host = await mount(
      <WaitViewContext.Provider value={waitingView([2602])}>
        <Triage task={inStation()} />
      </WaitViewContext.Provider>,
    );
    expect(openTitles(host)).toEqual(["等待中"]);
    const body = host.querySelector('[data-part="scene-text"]')!;
    expect(body.textContent).toBe("等待 #2602");
    expect(body.querySelector("a")!.getAttribute("href")).toBe("#/task/2602");
  });

  it("等待中：五筆列三筆加另 2 筆", async () => {
    const host = await mount(
      <WaitViewContext.Provider value={waitingView([1, 2, 3, 4, 5])}>
        <Triage task={inStation()} />
      </WaitViewContext.Provider>,
    );
    expect(host.querySelector('[data-part="scene-text"]')!.textContent).toBe("等待 #1、#2、#3，另 2 筆");
  });

  it("等子任務：context 給 children，步驟照舊叫待派工，寫在等子任務與編號", async () => {
    const view: BlockView = { kind: "children", open: [{ number: 2646, state: "queued", waitingFor: [] }, { number: 2647, state: "running", waitingFor: [] }], more: 0 };
    const host = await mount(
      <WaitViewContext.Provider value={view}>
        <Triage task={inStation()} />
      </WaitViewContext.Provider>,
    );
    expect(openTitles(host)).toEqual(["待派工"]);
    expect(host.querySelector('[data-part="scene-text"]')!.textContent).toBe("等待子任務 #2646、#2647");
  });

  it("手機分辨站 waiting 情境：給 waiting 寫在等 #編號；沒有 context 寫短句", async () => {
    const t = inStation({ waiting_note: { code: "slots-full", human: false, reason: "" } });
    const withCtx = await mount(
      <WaitViewContext.Provider value={waitingView([2602])}>
        <TriageScene task={t} />
      </WaitViewContext.Provider>,
    );
    expect(withCtx.querySelector("[data-wait-body]")!.textContent).toBe("等待 #2602");
    expect(withCtx.querySelector("[data-wait-body] a")!.getAttribute("href")).toBe("#/task/2602");
    const plain = await mount(<TriageScene task={t} />);
    expect(plain.querySelector("[data-wait-body]")!.textContent).toBe("並行的位子滿了");
  });

  it("等待中：實作站的待派工那一步也讀 context", async () => {
    const t = makeTask({
      place: { box: "實作", state: "queued", since: "2026-01-01T00:00:00Z" },
      line: { current: "實作", stations: [station("實作", { current: true })], edges: [], waiting: [], unknown_labels: [], waiting_items: [] },
    });
    const host = await mount(
      <WaitViewContext.Provider value={waitingView([2602])}>
        <Implement task={t} repo="o/r" detailCache={{ current: null }} />
      </WaitViewContext.Provider>,
    );
    expect(openTitles(host)).toEqual(["等待中"]);
    expect(host.textContent).toContain("等待 #2602");
  });

  const live = (tokens: unknown, calls: unknown[]) =>
    ({
      list: { phase: "loading" },
      live: { n: 1, state: { phase: "loaded", record: { steps: [{ calls, tokens, cost_usd: null, cost_approx: true }] } } },
    }) as never;

  it("正在跑：到目前為止的 token 與最近的動作；沒有按鈕；缺資料的那半句不出現", async () => {
    const t = inStation({ place: { box: "分辨", state: "running", since: null } });
    const calls = [{ name: "Read", input: "CONTEXT.md", status: "ok", error: null }];
    const host = await mount(<Triage task={t} share={live({ input: 1000, output: 234, cache_read: 0, cache_creation: 0 }, calls)} />);
    const text = host.querySelector('[data-part="scene-text"]')!.textContent!;
    expect(text).toContain("分辨站");
    expect(text).toContain("到目前為止用了 1,234 token。");
    expect(text).not.toContain("平常跑");
    expect(host.querySelector('[data-block="triage-calls"]')!.textContent).not.toContain("工具呼叫");
    expect(host.querySelector('[data-block="triage-calls"]')!.textContent).not.toContain("失敗前最後的動作");
    expect(host.querySelector(".triage-calls-list")).toBeNull();
    expect(host.querySelector('[data-block="triage-calls"] h2')).toBeNull();
    await expandCalls(host);
    expect(host.querySelector(".run-call-verb")?.textContent).toBe("讀");
    expect(host.querySelector(".run-call-target")?.textContent).toBe("CONTEXT.md");
    expect(host.querySelector('[data-part="scene-text"]')!.classList.contains("dim")).toBe(true);
    expect(buttonTexts(host)).toEqual([]);
    const none = await mount(<Triage task={t} share={live(null, [])} />);
    expect(none.querySelector('[data-part="scene-text"]')!.textContent).not.toContain("token");
  });

  it("動作清單（展開後全部畫出來）：動詞對照、失敗標出、沒有呼叫不畫列", async () => {
    const t = inStation({ place: { box: "分辨", state: "running", since: null } });
    const filler = Array.from({ length: 300 }, () => ({ name: "Read", input: "x", status: "ok", error: null }));
    const calls = [
      ...filler,
      { name: "Read", input: "a", status: "ok", error: null },
      { name: "Bash", input: "b", status: "failed", error: null },
      { name: "Write", input: "c", status: "ok", error: null },
      { name: "Grep", input: "d", status: "ok", error: null },
    ];
    const host = await mount(<Triage task={t} share={live(null, calls)} />);
    await expandCalls(host);
    const rows = [...host.querySelectorAll('[data-block="triage-calls"] .run-call')];
    expect(rows).toHaveLength(304);
    expect(rows.slice(-4).map((r) => r.querySelector(".run-call-target")!.textContent)).toEqual(["a", "b", "c", "d"]);
    expect(rows.at(-3)!.getAttribute("data-status")).toBe("failed");
    const none = await mount(<Triage task={t} share={live(null, [])} />);
    expect(none.querySelector('[data-block="triage-calls"] li')).toBeNull();
  });

  it("正在跑：有平常跑多久就寫分鐘", async () => {
    vi.stubGlobal("fetch", async (input: unknown) => {
      const path = String(input).split("?")[0]!;
      if (path.endsWith("/standing/runs")) return new Response(JSON.stringify({ ok: true, runs: [], typical: { 分辨: 150_000 } }));
      return new Response("沒有預備回應", { status: 404 });
    });
    const host = await mount(<Triage task={inStation({ place: { box: "分辨", state: "running", since: null } })} />);
    expect(host.querySelector('[data-part="scene-text"]')!.textContent).toContain("平常跑 3 分鐘。");
  });

  describe("正在跑：框一定畫出來", () => {
    const running = (): Task => inStation({ place: { box: "分辨", state: "running", since: null } });
    const frame = (host: HTMLElement): string => host.querySelector('[data-block="triage-calls"]')?.textContent ?? "";
    const state = (s: unknown) => ({ list: { phase: "loading" }, live: { n: 1, state: s } }) as never;

    it("share 是 null（右欄還沒交過來）：畫框，畫骨架", async () => {
      const host = await mount(<Triage task={running()} share={null} />);
      expect(host.querySelector('[data-block="triage-calls"] .run-log-skeleton')).not.toBeNull();
    });

    it("右欄還沒讀到、右欄收起來不讀（live 是 null）：畫框，畫骨架", async () => {
      const host = await mount(<Triage task={running()} share={{ list: { phase: "loading" }, live: null } as never} />);
      expect(host.querySelector('[data-block="triage-calls"] .run-log-skeleton')).not.toBeNull();
      expect(buttonTexts(host)).toEqual([]);
    });

    it("讀到了、這一輪還沒有動作：寫這一輪沒有存動作", async () => {
      const host = await mount(<Triage task={running()} share={live(null, [])} />);
      expect(frame(host)).toContain("這一輪沒有存動作");
    });

    it("沒存：寫這一輪沒有存執行紀錄", async () => {
      const host = await mount(<Triage task={running()} share={state({ phase: "no-record", reason: "x" })} />);
      expect(frame(host)).toBe("這一輪沒有存執行紀錄");
    });

    it("讀取失敗：寫讀取失敗與原因（紅字），不畫成空的", async () => {
      const host = await mount(<Triage task={running()} share={state({ phase: "failed", reason: "連不上" })} />);
      expect(frame(host)).toContain("讀取失敗：連不上");
      expect(host.querySelector('[data-block="triage-calls"] [role="alert"]')).not.toBeNull();
    });

    it("有動作：列出動作，沒有按鈕", async () => {
      const calls = [{ name: "Read", input: "CONTEXT.md", status: "ok", error: null }];
      const host = await mount(<Triage task={running()} share={live(null, calls)} />);
      await expandCalls(host);
      expect(host.querySelector(".run-call-verb")?.textContent).toBe("讀");
      expect(host.querySelector(".run-call-target")?.textContent).toBe("CONTEXT.md");
      expect(buttonTexts(host)).toEqual([]);
    });

    it("跑完（不是 running）：照待派工畫，不放正在跑的框", async () => {
      const host = await mount(<Triage task={inStation()} share={live(null, [])} />);
      expect(host.querySelector('[data-block="triage-calls"]')).toBeNull();
    });
  });

  describe("正在跑：整份執行紀錄與退回", () => {
    const running = (): Task => inStation({ place: { box: "分辨", state: "running", since: null } });
    const makeCalls = (n: number) => Array.from({ length: n }, (_, i) => ({ name: "Read", input: `file-${i}.md`, status: "ok", error: null }));
    const shareOf = (steps: unknown[]) => ({ list: { phase: "loading" }, live: { n: 1, state: { phase: "loaded", record: { steps } } } }) as never;
    const step = (calls: unknown[]) => ({ calls, tokens: null, cost_usd: null, cost_approx: true });

    it("整份：中欄放 RunCalls，每一個動作都在，不只最近 5 個", async () => {
      const host = await mount(<Triage task={running()} share={shareOf([step(makeCalls(8))])} />);
      const box = host.querySelector('[data-block="triage-calls"]')!;
      expect(box.getAttribute("data-log-mode")).toBe("full");
      expect(box.querySelector(".run-calls")).not.toBeNull();
      await expandCalls(host);
      expect(box.querySelectorAll(".run-call")).toHaveLength(8);
      expect(box.textContent).toContain("file-0.md");
      expect(buttonTexts(host)).toEqual([]);
    });

    it("新讀回來多一個動作：已畫出來的動作 DOM 節點沒有被換掉", async () => {
      const host = document.createElement("div");
      document.body.append(host);
      root = createTestRoot(host);
      const render = async (n: number) => {
        await act(async () => {
          root.render(
            <Providers>
              <Triage task={running()} share={shareOf([step(makeCalls(n))])} />
            </Providers>,
          );
        });
      };
      await render(3);
      await expandCalls(host);
      const before = Array.from(host.querySelectorAll(".run-call"));
      await render(4);
      const after = Array.from(host.querySelectorAll(".run-call"));
      expect(after).toHaveLength(4);
      before.forEach((node, i) => expect(after[i]).toBe(node));
    });

    it("300 個動作與 301 個動作：縮著不畫列，展開全畫，沒有退回線", async () => {
      for (const n of [300, 301]) {
        const host = await mount(<Triage task={running()} share={shareOf([step(makeCalls(n))])} />);
        const box = host.querySelector('[data-block="triage-calls"]')!;
        expect(box.getAttribute("data-log-mode")).toBe("full");
        expect(box.querySelectorAll(".run-call")).toHaveLength(0);
        await expandCalls(host);
        expect(box.querySelectorAll(".run-call")).toHaveLength(n);
        expect(box.querySelector(".triage-calls-list")).toBeNull();
        expect(box.textContent).not.toContain("最近的動作");
        expect(box.textContent).toContain(`file-${n - 1}.md`);
        expect(box.textContent).toContain("file-0.md");
      }
    });

    it("很多動作時展開後最後一個動作在", async () => {
      const total = 302;
      const host = await mount(<Triage task={running()} share={shareOf([step(makeCalls(total))])} />);
      await expandCalls(host);
      expect(host.textContent).toContain(`file-${total - 1}.md`);
    });
  });

  it("工人失敗：連結、失敗前最後的動作（失敗的標紅）、兩顆按鈕重新派工與判定不做，沒有要你動手", async () => {
    vi.stubGlobal("fetch", async (input: unknown) => {
      const path = String(input).split("?")[0]!;
      if (path.endsWith("/runs/4/record"))
        return new Response(
          JSON.stringify({
            status: "ok",
            record: {
              steps: [
                {
                  calls: [
                    { name: "Read", input: "a.md", status: "ok", error: null },
                    { name: "Bash", input: "gh issue view", status: "failed", error: null },
                  ],
                  tokens: null,
                  cost_usd: null,
                  cost_approx: true,
                },
              ],
            },
          }),
        );
      return new Response("沒有預備回應", { status: 404 });
    });
    const share = {
      list: { phase: "loaded", result: { status: "ok", runs: [{ n: 4, station: "分辨", skill: "fac-triage", result: "failure", started_at: "2026-12-05T14:00:00Z", log: "ok" }] } },
      live: null,
    } as never;
    const t = inStation({ waiting_note: { code: "worker-failed", human: true, reason: "" } });
    const host = await mount(<Triage task={t} share={share} />);
    expect(host.querySelector('a[href="#/task/7/run/4"]')?.textContent).toBe("看這一輪的執行紀錄");
    const box = host.querySelector('[data-block="triage-calls"]')!;
    expect(box.querySelector(".run-calls")).not.toBeNull();
    expect(box.textContent).not.toContain("失敗前最後的動作");
    expect(box.textContent).not.toContain("工具呼叫");
    expect(host.querySelector(".triage-calls-list")).toBeNull();
    await expandCalls(host);
    expect(host.querySelector('.run-call[data-status="failed"]')?.textContent).toContain("gh issue view");
    expect(buttonTexts(host)).toEqual(["重新派工", "判定不做"]);
    expect(host.textContent).not.toContain("要你動手");
  });

  it("工人失敗而只有工人說的話、沒有動作：分辨站失敗那一段照樣畫", async () => {
    vi.stubGlobal("fetch", async (input: unknown) => {
      const path = String(input).split("?")[0]!;
      if (path.endsWith("/runs/4/record"))
        return new Response(JSON.stringify({ status: "ok", record: { steps: [], said: [{ at_ms: null, text: "先停一下", after_calls: 0 }] } }));
      return new Response("沒有預備回應", { status: 404 });
    });
    const share = {
      list: { phase: "loaded", result: { status: "ok", runs: [{ n: 4, station: "分辨", skill: "fac-triage", result: "failure", started_at: "2026-12-05T14:00:00Z", log: "ok" }] } },
      live: null,
    } as never;
    const t = inStation({ waiting_note: { code: "worker-failed", human: true, reason: "" } });
    const host = await mount(<Triage task={t} share={share} />);
    await expandCalls(host);
    expect(host.querySelector('[data-block="triage-calls"] .run-said')?.textContent).toContain("先停一下");
  });

  it("第二輪以上：這一輪是待派工，上一輪的問題收合在上面", async () => {
    const t = inStation({
      line: {
        current: "分辨",
        stations: [
          station("分辨", {
            comments: [comment(QUESTION, { at: "2026-01-01T01:00:00Z" })],
            label_events: [
              ev("fac-triage", "labeled", "2026-01-01T00:00:00Z"),
              ev("fac-triage", "unlabeled", "2026-01-01T01:00:00Z"),
              ev("fac-needs-info", "labeled", "2026-01-01T01:00:00Z"),
              ev("fac-needs-info", "unlabeled", "2026-01-03T00:00:00Z"),
              ev("fac-triage", "labeled", "2026-01-03T00:00:00Z"),
            ],
          }),
        ],
        edges: [],
        waiting: [],
        unknown_labels: [],
        waiting_items: [],
      },
    });
    const host = await mount(<Triage task={t} />);
    expect([...host.querySelectorAll("[data-stepper-round]")].map((r) => r.textContent?.replace(/^(第 \d+ 輪).*$/, "$1"))).toEqual(["第 1 輪", "第 2 輪"]);
    expect(openTitles(host)).toEqual(["待派工"]);
    expect(host.querySelector('[data-part="scene-text"]')).toBeNull();
    expect(host.querySelector('[data-block="triage-question"]')).toBeNull();
  });

  it("不正常：最上面一句說身上有哪幾個狀態標籤，下面照常，沒有按鈕", async () => {
    const t = inStation({ status_labels: ["fac-triage", "fac-needs-info"], place: { box: "待補充", state: "waiting", since: null } });
    const host = await mount(<Triage task={t} />);
    expect(host.querySelector('[data-part="abnormal"]')!.textContent).toBe("身上有 fac-triage、fac-needs-info 共 2 個狀態標籤，只能留一個。");
    expect(buttonTexts(host)).toEqual([]);
    const kinds = [...host.querySelectorAll('[data-part="abnormal"] .chip')].map((c) => c.getAttribute("data-kind"));
    expect(kinds).toEqual(["error", "error"]);
  });

  it("標籤種類：先放著那一句待開工與待裁決是 wait、分辨站是 station", async () => {
    const parked = withComments([], {
      status_labels: ["fac-needs-decision"],
      body: "先放著，等廠主說開始。\n\n要做的事",
      place: { box: "待裁決", state: "waiting", since: null },
      line: {
        current: "實作",
        stations: [station("分辨", { label_events: [ev("fac-needs-decision", "labeled", "2026-01-01T00:00:00Z")] })],
        edges: [],
        waiting: [],
        unknown_labels: [],
        waiting_items: [],
      },
    });
    const host = await mount(<Triage task={parked} />);
    const kinds = [...host.querySelectorAll(".chip")].map((c) => c.getAttribute("data-kind"));
    expect(kinds).toEqual(["wait", "wait", "station", "station"]);
  });

  it("有結果：站名與標籤是標籤元件，工人寫的路線說明不是", async () => {
    const host = await mount(<Triage task={withComments([comment("路線：fac-ready\n說明")])} />);
    expect(host.querySelector(".chip")).toBeNull();
    expect(host.querySelector('[data-block="triage-result"] .chip')).toBeNull();
    expect(buttonTexts(host)).toEqual([]);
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

  const ev = (label: string, action: "labeled" | "unlabeled", at: string) => ({ label, action, at, actor: "u" });
  const impl = (extra: Record<string, unknown>) => ({
    station: "實作",
    visited: true,
    current: true,
    skill: "",
    label_events: [],
    comments: [],
    dispatch: null,
    trace: null,
    ...extra,
  });
  const RETURN_BODY = "<!-- fac-station: dispatch -->\n派工退回實作：預覽是好的，產品走不到任務寫的畫面\n\n細節全文";

  // 實作站兩輪：第 1 輪開了 PR，派工退回，第 2 輪在同一個 PR 上修，現在停在審查。
  const twoRounds = (pulls: PullRequest[] = [pull({ number: 9 })]): Task =>
    makeTask({
      place: { box: "審查", state: "queued", since: null },
      pulls,
      line: {
        current: "審查",
        stations: [
          station("分辨"),
          impl({
            current: false,
            label_events: [
              ev("fac-ready", "labeled", "2026-12-01T00:00:00Z"),
              ev("fac-in-pr", "labeled", "2026-12-01T01:00:00Z"),
              ev("fac-ready", "labeled", "2026-12-02T00:00:00Z"),
              ev("fac-in-pr", "labeled", "2026-12-02T02:00:00Z"),
            ],
            comments: [{ body: RETURN_BODY, at: "2026-12-01T23:00:00Z", station: "實作", presumed: false, impersonated: false }],
          }),
          station("上線"),
        ],
        edges: [],
        waiting: [],
        unknown_labels: [],
      },
    });

  const RUNS = [
    { n: 1, station: "實作", started_at: "2026-12-01T00:10:00.000Z", result: "success", log: "none", file: "a" },
    { n: 2, station: "實作", started_at: "2026-12-02T00:10:00.000Z", result: "success", log: "none", file: "b" },
  ];
  const shareWithRuns = (): never => ({ list: { phase: "loaded", result: { status: "ok", runs: RUNS } }, live: null }) as never;
  const NOTE = { body: "## 這一輪改了什麼\n\n- 補上測試", at: "2026-12-02T01:00:00Z" };

  // 路由回什麼，由各測試決定；null 表示整個請求失敗。
  function stub(detail: unknown[] | null): void {
    vi.stubGlobal("fetch", async (input: unknown) => {
      const path = String(input).split("?")[0]!;
      urls.push(path);
      if (path.endsWith("/pull-detail")) {
        return detail === null ? new Response("壞了", { status: 500 }) : new Response(JSON.stringify({ pulls: detail }));
      }
      return new Response("沒有預備回應", { status: 404 });
    });
  }
  async function mountWith(pulls: PullRequest[], detail: unknown[] | null): Promise<HTMLElement> {
    stub(detail);
    return mount(<Implement task={makeTask({ pulls })} repo="o/r" detailCache={{ current: null }} />);
  }
  async function mountTwo(detail: unknown[] | null = [ok(9, { round_notes: [NOTE] })]): Promise<HTMLElement> {
    stub(detail);
    return mount(<Implement task={twoRounds()} repo="o/r" detailCache={{ current: null }} share={shareWithRuns()} />);
  }
  const click = async (el: Element): Promise<void> => {
    await act(async () => {
      el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
  };
  const titleOf = (host: HTMLElement, round: number, name: string): HTMLElement =>
    [...[...host.querySelectorAll(".stepper-round-item")][round - 1]!.querySelectorAll<HTMLElement>("[data-stepper-title]")].find((b) => b.textContent === name)!;
  const openTitles = (host: HTMLElement): string[] =>
    [...host.querySelectorAll("[data-stepper-title]")].filter((b) => b.getAttribute("aria-expanded") === "true").map((b) => b.textContent ?? "");

  it("兩輪：第 1 輪兩步、第 2 輪三步（沒有做完的待派工），預設只展開最後一步", async () => {
    const host = await mountTwo();
    const rounds = [...host.querySelectorAll(".stepper-round-item")];
    expect(rounds.map((r) => [...r.querySelectorAll("[data-stepper-title]")].map((b) => b.textContent))).toEqual([
      ["執行紀錄", "PR"],
      ["退回原因", "執行紀錄", "PR"],
    ]);
    expect(openTitles(host)).toEqual(["PR"]);
  });

  it("第 1 輪 PR：只有一個 PR 時沒有那一列，直接是說明全文，檔案在最下面", async () => {
    const host = await mountTwo();
    await click(titleOf(host, 1, "PR"));
    const pr = host.querySelectorAll('[data-pull="9"]')[0]!;
    expect(pr.querySelector('[data-part="implement-line"]')).toBeNull();
    const body = pr.querySelector('[data-part="pull-body"]')!;
    expect(pr.firstElementChild).toBe(body);
    expect(body.textContent).toContain("說明全文");
    expect(pr.querySelector('[data-part="round-note"]')).toBeNull();
    const files = pr.querySelector('[data-part="pull-files"]')!;
    expect(body.compareDocumentPosition(files) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("只有一個 PR 時第 2 輪直接是這一輪改了什麼", async () => {
    const host = await mountTwo();
    expect(host.querySelector('[data-part="implement-line"]')).toBeNull();
    expect(host.querySelector('[data-pull="9"]')!.firstElementChild!.getAttribute("data-part")).toBe("round-note");
  });

  it("兩個以上的 PR：每一輪 PR 的內容上面一列，寫可點的編號、狀態、CI", async () => {
    stub([ok(9, { round_notes: [NOTE] })]);
    const t = twoRounds([pull({ number: 5, state: "closed" }), pull({ number: 9 })]);
    const host = await mount(<Implement task={t} repo="o/r" detailCache={{ current: null }} share={shareWithRuns()} />);
    await click(titleOf(host, 1, "PR"));
    const blocks = [...host.querySelectorAll('[data-pull="9"]')];
    expect(blocks).toHaveLength(2);
    for (const b of blocks) {
      const line = b.querySelector('[data-part="implement-line"]')!;
      expect(b.firstElementChild).toBe(line);
      expect([...line.children].map((c) => c.textContent)).toEqual(["PR #9", "開著", "CI 通過"]);
      const a = line.querySelector("a")!;
      expect(a.getAttribute("href")).toBe("https://github.com/o/r/pull/9");
      expect(a.target).toBe("_blank");
    }
  });

  it.each([
    ["open", "success", "開著", "CI 通過"],
    ["merged", "failure", "已合併", "CI 失敗"],
    ["closed", "pending", "已關掉", "CI 跑著"],
    ["open", "none", "開著", "CI 沒有"],
  ] as const)("那一列的用字：%s、%s", async (state, ci, stateName, ciName) => {
    const host = await mountWith([pull({ number: 5 }), pull({ number: 9, state, ci })], [ok(9)]);
    const line = host.querySelector('[data-part="implement-line"]')!;
    expect([...line.children].map((c) => c.textContent)).toEqual(["PR #9", stateName, ciName]);
  });

  it("第 2 輪 PR：一行加這一輪改了什麼，不放說明全文", async () => {
    const host = await mountTwo();
    const pr = host.querySelectorAll('[data-pull="9"]')[0]!;
    expect(pr.querySelector('[data-part="round-note"]')?.textContent).toContain("補上測試");
    expect(pr.querySelector('[data-part="pull-body"]')).toBeNull();
    expect(pr.querySelector('[data-part="pull-files"]')).not.toBeNull();
  });

  it("第 2 輪 PR 沒有這一輪的留言：寫這一輪沒有寫改了什麼", async () => {
    const host = await mountTwo([ok(9, { round_notes: [{ body: "## 這一輪改了什麼\n\n- 第 1 輪的", at: "2026-12-01T00:30:00Z" }] })]);
    expect(host.querySelector('[data-part="round-note"]')?.textContent).toBe("這一輪沒有寫改了什麼。");
    document.body.innerHTML = "";
    const old = await mountTwo([ok(9)]);
    expect(old.querySelector('[data-part="round-note"]')?.textContent).toBe("這一輪沒有寫改了什麼。");
  });

  it("第 2 輪退回原因展開是那一則全文", async () => {
    const host = await mountTwo();
    await click(titleOf(host, 2, "退回原因"));
    const returned = host.querySelector('[data-block="implement-returned"]')!;
    expect(returned.textContent).toContain("派工退回實作：預覽是好的，產品走不到任務寫的畫面");
    expect(returned.textContent).toContain("細節全文");
  });

  it("PR 讀不到寫讀不到；整個請求失敗也是", async () => {
    const host = await mountTwo([{ number: 9, status: "unreadable", kind: "rate_limit", reason: "限流了" }]);
    expect(host.querySelector('[data-pull="9"]')?.textContent).toContain("讀不到（GitHub 限流）");
    document.body.innerHTML = "";
    const failed = await mountTwo(null);
    expect(failed.querySelector('[data-pull="9"]')?.textContent).toContain("讀不到");
  });

  it("讀取中寫讀取中", async () => {
    vi.stubGlobal("fetch", () => new Promise<Response>(() => {}));
    const host = await mount(<Implement task={twoRounds()} repo="o/r" detailCache={{ current: null }} share={shareWithRuns()} />);
    expect(host.textContent).toContain("讀取中");
  });

  it("檔案清單預設收合、標題有數量、檔名連到 GitHub 檔案頁", async () => {
    const host = await mountTwo();
    const d = host.querySelector<HTMLDetailsElement>("details.pull-files")!;
    expect(d.open).toBe(false);
    expect(d.querySelector("summary")?.textContent).toBe("改了 1 個檔案");
    const a = d.querySelector<HTMLAnchorElement>("a")!;
    expect(a.getAttribute("href")).toBe("https://github.com/o/r/pull/9/files#diff-abc123");
    expect(a.target).toBe("_blank");
    expect(a.rel).toContain("noopener");
  });

  it("畫面不含 diff 內容", async () => {
    const host = await mountTwo();
    expect(host.querySelector("pre.diff, [data-part='diff']")).toBeNull();
  });

  it("沒有任何一輪：寫還沒有東西可看", async () => {
    stub([]);
    const host = await mount(
      <Implement task={makeTask({ place: { box: "分辨", state: "queued", since: null }, line: { current: "分辨", stations: [station("分辨")], edges: [], waiting: [], unknown_labels: [] } })} repo="o/r" detailCache={{ current: null }} />,
    );
    expect(host.querySelector('[data-part="station-empty"]')?.textContent).toBe("還沒有東西可看");
  });

  // 請求預算：數請求，超過上限就紅。
  describe("請求預算", () => {
    const PR_DETAIL_MAX = 1;
    const RECORD_MAX = 0;

    it("收合的步驟一段時間內不打紀錄路由，PR 細節一個任務只打一次", async () => {
      vi.useFakeTimers();
      try {
        const host = await mountTwo();
        await act(async () => {
          await vi.advanceTimersByTimeAsync(60_000);
        });
        expect(host.querySelector("[data-stepper-title]")).not.toBeNull();
        expect(urls.filter((u) => u.endsWith("/record"))).toHaveLength(RECORD_MAX);
        expect(urls.filter((u) => u.endsWith("/pull-detail"))).toHaveLength(PR_DETAIL_MAX);
      } finally {
        vi.useRealTimers();
      }
    });

    it("展開兩個步驟，PR 細節還是一次", async () => {
      const host = await mountTwo();
      await click(titleOf(host, 1, "PR"));
      await click(titleOf(host, 2, "退回原因"));
      expect(urls.filter((u) => u.endsWith("/pull-detail"))).toHaveLength(PR_DETAIL_MAX);
    });
  });
});

describe("三站正在跑：中欄最上面放執行紀錄框", () => {
  const SITES = [
    { name: "實作", Comp: Implement },
    { name: "審查", Comp: Review },
    { name: "驗證", Comp: Verify },
  ] as const;
  const taskIn = (name: string, state: "running" | "queued", extra: Record<string, unknown> = {}): Task =>
    makeTask({
      line: {
        current: name,
        stations: ["分辨", name, "上線"].map((s) => station(s, { current: s === name })),
        edges: [],
        waiting: [],
        unknown_labels: [],
      },
      place: { box: name, state, since: "2026-01-01T00:00:00Z" },
      ...extra,
    });
  const calls = [{ name: "Read", input: "CONTEXT.md", status: "ok", error: null }];
  const shareOf = (): never =>
    ({ list: { phase: "loading" }, live: { n: 1, state: { phase: "loaded", record: { steps: [{ calls, tokens: null, cost_usd: null, cost_approx: true }] } } } }) as never;
  const mountSite = (Comp: (typeof SITES)[number]["Comp"], task: Task, share: never | null): Promise<HTMLElement> =>
    mount(<Comp task={task} repo="o/r" detailCache={{ current: null }} share={share} />);
  const logOf = (host: HTMLElement): Element | null => host.querySelector('[data-block="station-log"]');

  for (const { name, Comp } of SITES) {
    describe(name, () => {
      it("正在跑：框在最上面，下面的內容還在", async () => {
        const host = await mountSite(Comp, taskIn(name, "running", { pulls: [pull()] }), shareOf());
        const log = logOf(host)!;
        expect(log).not.toBeNull();
        await expandCalls(host);
        expect(log.textContent).toContain("CONTEXT.md");
        // 審查站與驗證站是 stepper：沒有風險說明或證據時只有執行紀錄那一步，沒有「下面的內容」。
        if (name === "審查" || name === "驗證") return;
        // 實作站的 PR 在 stepper 的最後一步，標題在執行紀錄那一步之後。
        const below = name === "實作" ? [...host.querySelectorAll("[data-stepper-title]")].at(-1)! : host.querySelector('[data-pull], [data-block="implement-pull"]')!;
        expect(below).not.toBeNull();
        expect(log.compareDocumentPosition(below) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
      });

      it("沒在跑（待派工）：沒有框", async () => {
        const host = await mountSite(Comp, taskIn(name, "queued", { pulls: [pull()] }), shareOf());
        expect(logOf(host)).toBeNull();
      });

      it("跑完（live 為 null 而且不是 running）：框消失", async () => {
        const host = await mountSite(Comp, taskIn(name, "queued", { pulls: [pull()] }), { list: { phase: "loading" }, live: null } as never);
        expect(logOf(host)).toBeNull();
      });

      it("沒在跑、沒有 PR：不含「沒有 PR」，寫還沒有東西可看", async () => {
        const host = await mountSite(Comp, taskIn(name, "queued", { pulls: [] }), null as never);
        expect(host.textContent).not.toContain("沒有 PR");
        expect(host.textContent).not.toContain("還沒有 PR");
        // 實作站沒在跑、沒有 PR 時，stepper 有目前這一步的待派工，不寫還沒有東西可看。
        if (name === "實作") expect(host.textContent).toContain("待派工");
        else expect(host.querySelector('[data-part="station-empty"]')?.textContent).toBe("還沒有東西可看");
      });

      it("正在跑、沒有 PR：有框，不寫還沒有東西可看", async () => {
        const host = await mountSite(Comp, taskIn(name, "running", { pulls: [] }), shareOf());
        expect(logOf(host)).not.toBeNull();
        expect(host.querySelector('[data-part="station-empty"]')).toBeNull();
      });

      it("簡單任務與複雜任務（有無規格）畫面相同", async () => {
        const a = await mountSite(Comp, taskIn(name, "running", { pulls: [pull()] }), shareOf());
        // Mantine 每次 mount 產生不同的元件編號，比之前先抹掉。
        const strip = (h: string): string => h.replace(/mantine-[a-z0-9]{1,9}\b/g, "mantine-id");
        // 編號是 Math.random().toString(36).slice(2, 11)，結尾是 0 時少於 9 碼。
        expect(strip('id="mantine-qsgl6e5g"')).toBe('id="mantine-id"');
        expect(strip('id="mantine-qsgl6e5g1"')).toBe('id="mantine-id"');
        const html = strip(a.innerHTML);
        cleanupTestRoots();
        document.body.innerHTML = "";
        const b = await mountSite(Comp, taskIn(name, "running", { pulls: [pull()], spec: { feature: "x" } }), shareOf());
        expect(strip(b.innerHTML)).toBe(html);
      });
    });
  }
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

  const titles = (host: HTMLElement): string[] =>
    [...host.querySelectorAll("[data-stepper-title]")].map((e) => e.textContent ?? "");
  const openOf = (host: HTMLElement): string[] =>
    [...host.querySelectorAll("[data-stepper-title]")].filter((e) => e.getAttribute("aria-expanded") === "true").map((e) => e.textContent ?? "");

  it("第 1 輪，合併佇列與部署結果；預設只展開部署結果全文", async () => {
    const t = shipTask({}, [cm("已部署 v1")]);
    const host = await mount(<Ship task={t} queueCache={{ current: null }} />);
    expect(host.querySelector("[data-stepper-round]")?.textContent).toContain("第 1 輪");
    expect(titles(host)).toEqual(["合併佇列", "部署結果"]);
    expect(openOf(host)).toEqual(["部署結果"]);
    expect(order(host)).toEqual(["deploy-result"]);
    expect(host.querySelector('[data-block="deploy-result"]')?.textContent).toContain("已部署 v1");
    // 請求預算：沒有目前的執行紀錄步驟時不打紀錄路由；合併佇列一個任務頁最多 1 次。
    expect(urls.filter((u) => u.includes("/runs") || u.includes("/run-record"))).toHaveLength(0);
    expect(urls.filter((u) => u.endsWith("/queue")).length).toBeLessThanOrEqual(1);
  });

  it("沒卡住時合併佇列收合，點標題後看得到經過", async () => {
    const t = shipTask({}, [cm("已部署 v1")]);
    const host = await mount(<Ship task={t} queueCache={{ current: null }} />);
    expect(host.querySelector('[data-block="queue-trail"]')).toBeNull();
    await act(async () => {
      host.querySelectorAll<HTMLElement>("[data-stepper-title]")[0]!.click();
    });
    expect(host.querySelector('[data-block="queue-trail"]')).not.toBeNull();
    expect(urls.filter((u) => u.endsWith("/queue"))).toHaveLength(1);
  });

  it("PR 卡住（CI 紅、還沒合併）時只有合併佇列，而且展開", async () => {
    const t = shipTask({ pulls: [pull({ ci: "failure" })] }, [cm("已部署 v1")]);
    const host = await mount(<Ship task={t} queueCache={{ current: null }} />);
    expect(titles(host)).toEqual(["合併佇列"]);
    expect(openOf(host)).toEqual(["合併佇列"]);
    expect(host.querySelector('[data-block="queue-trail"]')).not.toBeNull();
  });

  it("沒有部署留言時不畫部署結果", async () => {
    const host = await mount(<Ship task={makeTask()} queueCache={{ current: null }} />);
    expect(titles(host)).toEqual(["合併佇列"]);
    expect(host.querySelector('[data-block="deploy-result"]')).toBeNull();
  });

  it("還沒上線只寫還沒上線，不畫 stepper 也不發請求", async () => {
    const t = makeTask();
    t.line.stations = t.line.stations.map((s) => (s.station === "上線" ? { ...s, visited: false } : s));
    const host = await mount(<Ship task={t} queueCache={{ current: null }} />);
    expect(host.textContent).toContain("還沒上線");
    expect(host.querySelector(".stepper")).toBeNull();
    expect(host.querySelector('[data-block="queue-trail"]')).toBeNull();
    expect(urls.filter((u) => u.endsWith("/queue") || u.includes("/runs"))).toHaveLength(0);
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

