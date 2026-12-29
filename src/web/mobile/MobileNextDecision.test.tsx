// @vitest-environment jsdom
// 手機版的「下一筆」那一條與灰卡（specs/next-decision 子任務 6）。
import { readFileSync } from "node:fs";
import { act, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { PARKED_LINE, type HandlingCtx } from "../../shared/handling.ts";
import type { GateSettings, PullRequest, SpecFeature, Station, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { clearSpecDecisions } from "../actions/decidedSpec.ts";
import { beginDecision, clearSentDecisions, heldPhase, lockButton, reconcile, settleButton, settleDecision, signatureOf } from "../actions/sentDecision.ts";
import { WithFeed } from "../feedback/WithFeed.tsx";
import { withSpecLoad } from "../load/specLoadStub.ts";
import { Providers } from "../Providers.tsx";
import { GateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { settings } from "../settings/gateTestKit.tsx";
import { DecisionQueueProvider } from "../task/DecisionQueueContext.tsx";
import { GO_GUARD_MS } from "../task/NextBar.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { MobileAnswer } from "./MobileAnswer.tsx";
import { MobileGatePage } from "./MobileGatePage.tsx";
import { MobileHome } from "./MobileHome.tsx";
import { MobileReview } from "./MobileReview.tsx";
import { MobileSpec } from "./MobileSpec.tsx";
import { MobileStatusCards } from "./MobileStatusCards.tsx";
import { MobileVerify } from "./MobileVerify.tsx";

beforeAll(() => {
  // 手機寬度：useIsMobile 要是 true。
  window.matchMedia = ((query: string) => ({
    matches: true,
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
  clearSentDecisions();
  clearSpecDecisions();
  document.body.innerHTML = "";
  window.sessionStorage.clear();
});

const SINCE = "2026-01-01T00:00:00Z";

const pull = (n = 9): PullRequest =>
  ({
    number: n,
    branch: "task/7",
    state: "open",
    ci: "success",
    head_sha: `sha${n}`,
    risk_note: { body: "## 風險說明 — abc\n好撤銷 × 小範圍\n1. 一點", at: SINCE, commit: "abc" },
    evidence: { body: `## 證據 — ${n}\n證據內文`, at: SINCE, commit: "abc" },
    evidence_valid: true,
    impersonated_notes: [],
  }) as unknown as PullRequest;

const station = (name: Station, comments: { body: string; at: string }[]) => ({
  station: name,
  visited: true,
  current: false,
  skill: "",
  label_events: [],
  comments,
  dispatch: null,
  trace: null,
});

const task = (number: number, box: string, label: string, over: Record<string, unknown> = {}): Task =>
  ({
    number,
    title: `任務${number}`,
    body: "內文",
    state: "open",
    status_labels: [label],
    kind_labels: [],
    gate_labels: [],
    severity: deriveSeverity(["fac-sev-normal"]),
    line: {
      stations: [station("分辨", [{ body: "要匯出哪幾欄？", at: SINCE }])],
      waiting: [],
      waiting_items: [],
      previous_state: "fac-in-pr",
      anomaly: false,
    },
    label_events: [],
    place: { box, state: "waiting", since: SINCE },
    pulls: [],
    decisions: [],
    ...over,
  }) as unknown as Task;

const verifyTask = (number = 7): Task => task(number, "驗證關卡", "fac-evidence", { pulls: [pull()] });
const reviewTask = (): Task => task(7, "審查關卡", "fac-review-flagged", { pulls: [pull()] });

const handlingSettings = {
  status: "ok",
  gates: [],
  presets: [],
  cells: { requirements: "stop", design: "stop", tasks: "stop", review: "stop", verify: "stop" },
  reviewed_label: "fac-gate-reviewed",
} as unknown as GateSettings;
const ctx: HandlingCtx = { settings: handlingSettings, parent: () => null };
const QUEUE = [verifyTask(101), verifyTask(102)];

let root: Root;
async function mount(node: ReactNode, queue: Task[] = QUEUE): Promise<{ host: HTMLElement; rerender: (n: ReactNode) => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  const draw = async (n: ReactNode): Promise<void> => {
    await act(async () => {
      root.render(
        <Providers>
          <WithFeed>
            <GateSettingsContext.Provider value={settings()}>
              <DecisionQueueProvider value={{ queue, ctx, status: "ready" }}>{n}</DecisionQueueProvider>
            </GateSettingsContext.Provider>
          </WithFeed>
        </Providers>,
      );
    });
  };
  await draw(node);
  return { host, rerender: draw };
}

// POST 停在這裡，測試自己決定什麼時候回；GET 回空的。
function deferredPost(): { reply: (ok: boolean) => Promise<void> } {
  let resolve: (r: Response) => void = () => {};
  vi.stubGlobal(
    "fetch",
    vi.fn((_url: string, init?: RequestInit) =>
      init?.method === "POST"
        ? new Promise<Response>((r) => {
            resolve = r;
          })
        : Promise.resolve(new Response(JSON.stringify({ files: [] }))),
    ),
  );
  return {
    reply: async (ok) => {
      await act(async () => resolve(new Response(JSON.stringify(ok ? { ok: true } : { ok: false, error: "壞了" }))));
    },
  };
}

const click = async (el: Element): Promise<void> => {
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
};
const button = (host: Element, text: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll("button")].find((b) => (b.textContent ?? "").trim() === text);
const press = async (host: Element, text: string): Promise<void> => {
  const b = button(host, text);
  expect(b, `找不到「${text}」`).toBeDefined();
  await click(b!);
};
const type = async (el: HTMLTextAreaElement, v: string): Promise<void> => {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const bars = (host: Element): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('[data-block="next-bar"]')];
const theBar = (host: Element): HTMLElement => {
  const all = bars(host);
  expect(all, "應該剛好一條").toHaveLength(1);
  return all[0]!;
};
const hidden = (el: Element): boolean => el.closest("[hidden]") !== null;
const follows = (a: Element, b: Element): boolean => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;

async function mergeOn(host: HTMLElement): Promise<void> {
  await press(host, "合併 PR");
  await press(host, "確定合併");
}
async function stepBackOn(host: HTMLElement): Promise<void> {
  await press(host, "退回到 fac-ready");
  await press(host, "確定退回");
}

describe("手機驗證頁", () => {
  it("合併：原本的按鈕位置換成一條，下一筆連到手機決定頁", async () => {
    deferredPost();
    const { host } = await mount(<MobileVerify task={verifyTask()} repo="o/r" />);
    await mergeOn(host);
    const bar = theBar(host);
    expect(bar.textContent).toContain("已送出");
    expect(bar.textContent).toContain("#101 任務101");
    expect(bar.textContent).toContain("驗證關卡，還有 2 筆等你決定");
    expect(bar.querySelector("a")!.getAttribute("href")).toBe("#/m/verify/101");
    expect(button(bar, "留在這裡")).toBeDefined();
    expect(bar.dataset.flow).toBe("true");
    expect(bar.closest("article")).not.toBeNull();
    expect(hidden(button(host, "合併 PR")!)).toBe(true);
    expect(hidden(host.querySelector(".m-step-back")!)).toBe(true);
  });

  it("退回：條在退回那一區，只有一條", async () => {
    deferredPost();
    const { host } = await mount(<MobileVerify task={verifyTask()} repo="o/r" />);
    await stepBackOn(host);
    const bar = theBar(host);
    expect(follows(host.querySelector("article")!, bar)).toBe(true);
    expect(bar.closest("article")).toBeNull();
    expect(hidden(button(host, "合併 PR")!)).toBe(true);
  });

  it("連按兩下不跳：條掛上後的時間內「決定下一筆」不吃點擊", async () => {
    let now = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    deferredPost();
    const { host } = await mount(<MobileVerify task={verifyTask()} repo="o/r" />);
    await mergeOn(host);
    const go = theBar(host).querySelector("a")!;
    now += GO_GUARD_MS - 100;
    const early = new MouseEvent("click", { bubbles: true, cancelable: true });
    await act(async () => void go.dispatchEvent(early));
    expect(early.defaultPrevented).toBe(true);
    now += 200;
    const late = new MouseEvent("click", { bubbles: true, cancelable: true });
    await act(async () => void go.dispatchEvent(late));
    expect(late.defaultPrevented).toBe(false);
  });

  it("按「決定下一筆」回到頁首：下一筆從頭看；太快的那一下不捲", async () => {
    let now = 1_000_000;
    vi.spyOn(Date, "now").mockImplementation(() => now);
    const scroll = vi.fn();
    vi.stubGlobal("scrollTo", scroll);
    deferredPost();
    const { host } = await mount(<MobileVerify task={verifyTask()} repo="o/r" />);
    await mergeOn(host);
    const go = theBar(host).querySelector("a")!;
    await click(go);
    expect(scroll).not.toHaveBeenCalled();
    now += GO_GUARD_MS + 100;
    await click(go);
    expect(scroll).toHaveBeenCalledWith(0, 0);
  });

  it("失敗：條收掉，按鈕回來", async () => {
    const d = deferredPost();
    const { host } = await mount(<MobileVerify task={verifyTask()} repo="o/r" />);
    await mergeOn(host);
    theBar(host);
    await d.reply(false);
    expect(bars(host)).toHaveLength(0);
    expect(hidden(button(host, "合併 PR")!)).toBe(false);
    expect(button(host, "合併 PR")!.disabled).toBe(false);
  });
});

describe("手機審查頁", () => {
  const node = (): ReactNode => <MobileReview task={reviewTask()} repo="o/r" settings={settings()} parent={null} />;

  it("看過了：條在原本那顆按鈕的位置", async () => {
    deferredPost();
    const { host } = await mount(node());
    const seen = button(host, "看過了")!;
    await click(seen);
    const bar = theBar(host);
    expect(follows(bar, host.querySelector(".m-review-pull")!)).toBe(true);
    expect(hidden(seen)).toBe(true);
  });

  it("退回：條在退回那一區", async () => {
    deferredPost();
    const { host } = await mount(node());
    await stepBackOn(host);
    expect(follows(host.querySelector(".m-review-pull")!, theBar(host))).toBe(true);
  });
});

describe("手機回答頁", () => {
  const answer = (): ReactNode => <MobileAnswer task={task(7, "待補充", "fac-needs-info")} failure={null} number={7} />;
  const decide = (n = 7): ReactNode => <MobileAnswer task={task(n, "待裁決", "fac-needs-decision")} failure={null} number={n} />;

  it("送出回答：貼底的那一條", async () => {
    deferredPost();
    const { host } = await mount(answer());
    await type(host.querySelector("textarea")!, "這幾欄");
    await press(host, "送出回答");
    const bar = theBar(host);
    expect(bar.dataset.flow).toBeUndefined();
    expect(hidden(host.querySelector(".answer-bar")!)).toBe(true);
  });

  for (const name of ["送回分辨", "不做"]) {
    it(`${name}：出現同一條`, async () => {
      deferredPost();
      const { host } = await mount(decide());
      await press(host, name);
      expect(theBar(host).textContent).toContain("#101");
    });
  }

  it("改判不是決定動作：沒有那一條", async () => {
    deferredPost();
    const { host } = await mount(answer());
    await press(host, "改判");
    expect(bars(host)).toHaveLength(0);
  });

  it("換到下一筆的回答頁：上一筆的成功狀態不帶過去", async () => {
    const d = deferredPost();
    const { host, rerender } = await mount(decide(7));
    await press(host, "送回分辨");
    await d.reply(true);
    await rerender(decide(8));
    expect(host.textContent).not.toContain("成功。");
    expect(button(host, "送回分辨")!.disabled).toBe(false);
  });
});

describe("手機決定頁的外殼", () => {
  const page = (number: number, tasks: Task[]): ReactNode => (
    <MobileGatePage kind="verify" tasks={tasks} failure={null} number={number} repo="o/r" />
  );

  it("成功後這一筆離開關卡，清單也不再有它：條照樣留著", async () => {
    const d = deferredPost();
    const { host, rerender } = await mount(page(7, [verifyTask()]));
    await mergeOn(host);
    await d.reply(true);
    await rerender(page(7, [{ ...verifyTask(), state: "closed" } as Task]));
    await act(async () => reconcile([]));
    expect(theBar(host).textContent).toContain("已送出合併 PR #9");
  });

  it("「留在這裡」收掉留下來的那一條", async () => {
    const d = deferredPost();
    const { host } = await mount(page(7, [verifyTask()]));
    await mergeOn(host);
    await d.reply(true);
    await act(async () => reconcile([]));
    await press(theBar(host), "留在這裡");
    expect(bars(host)).toHaveLength(0);
  });

  it("換到下一筆的驗證頁：按鈕可以按", async () => {
    const d = deferredPost();
    const tasks = [verifyTask(7), verifyTask(8)];
    const { host, rerender } = await mount(page(7, tasks));
    await mergeOn(host);
    await d.reply(true);
    await rerender(page(8, tasks));
    expect(bars(host)).toHaveLength(0);
    expect(button(host, "合併 PR")!.disabled).toBe(false);
  });
});

describe("手機規格頁", () => {
  const feature = (approved: number): SpecFeature => {
    const a = (i: number) => ({ generated: true, approved: i < approved });
    return {
      name: "console",
      issue: 7,
      spec_json: { content: JSON.stringify({ approvals: { requirements: a(0), design: a(1), tasks: a(2) } }), sha: `S${approved}` },
      files: {
        "requirements.md": { content: "需求全文", sha: "R1" },
        "design.md": { content: "設計全文", sha: "D1" },
        "tasks.md": { content: "- [ ] 1. 一", sha: "T1" },
      },
    };
  };

  async function mountSpec(before: number, after: number): Promise<HTMLElement> {
    let posted = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        withSpecLoad((_url, init) => {
          if (init?.method === "POST") {
            posted = true;
            return new Response(JSON.stringify({ ok: true }));
          }
          return new Response(JSON.stringify(feature(posted ? after : before)));
        }),
      ),
    );
    const host = document.createElement("div");
    document.body.append(host);
    root = createTestRoot(host);
    await act(async () => {
      root.render(
        <TestShell>
          <GateSettingsContext.Provider value={settings()}>
            <DecisionQueueProvider value={{ queue: QUEUE, ctx, status: "ready" }}>
              <MobileSpec name="console" tasks={[task(7, "規格關卡", "fac-needs-spec")]} relations={{ phase: "loading" }} />
            </DecisionQueueProvider>
          </GateSettingsContext.Provider>
        </TestShell>,
      );
    });
    return host;
  }

  const tabOf = (h: Element, label: string): HTMLButtonElement => [...h.querySelectorAll<HTMLButtonElement>('[role="tab"]')].find((b) => (b.textContent ?? "").startsWith(label))!;
  const shownDoc = (h: Element): string | undefined => (h.querySelector('[role="tabpanel"]') as HTMLElement).dataset.doc;
  const nextRound = async (): Promise<void> => {
    await act(async () => reconcile([task(7, "規格關卡", "fac-needs-spec", { place: { box: "規格關卡", state: "waiting", since: "2026-02-02T00:00:00Z" } })]));
  };

  it("先切過分頁再核准：出現下一道的「核准」時，全文是下一道的（#3046）", async () => {
    const host = await mountSpec(1, 2);
    await click(tabOf(host, "需求"));
    expect(shownDoc(host)).toBe("requirements");
    await press(host, "看這一道的全文");
    await click(tabOf(host, "需求"));
    await press(host, "核准");
    await nextRound();
    expect(host.querySelector(".spec-bar")!.textContent).toContain("待核准");
    expect(shownDoc(host)).toBe("tasks");
    // 同一道裡照樣可以切去看別份
    await click(tabOf(host, "需求"));
    expect(shownDoc(host)).toBe("requirements");
  });

  // 清單是空的：核准列只能靠這一頁手上的任務，記下按下那一刻的框。
  it.each(["核准", "退回"])("「%s」：那一筆不在待決定清單裡，照樣記成已送出", async (action) => {
    const mine = task(7, "規格關卡", "fac-needs-spec");
    let resolve: (r: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn(
        withSpecLoad((_url, init) =>
          init?.method === "POST"
            ? new Promise<Response>((r) => {
                resolve = r;
              })
            : new Response(JSON.stringify(feature(1))),
        ),
      ),
    );
    const host = document.createElement("div");
    document.body.append(host);
    root = createTestRoot(host);
    await act(async () => {
      root.render(
        <TestShell>
          <GateSettingsContext.Provider value={settings()}>
            <DecisionQueueProvider value={{ queue: [], ctx, status: "ready" }}>
              <MobileSpec name="console" tasks={[mine]} relations={{ phase: "loading" }} />
            </DecisionQueueProvider>
          </GateSettingsContext.Provider>
        </TestShell>,
      );
    });
    if (action === "核准") await press(host, "核准");
    else {
      await press(host, "退回");
      await type(host.querySelector('textarea[aria-label="退回原因"]')!, "不清楚");
      await press(host, "送出退回");
    }
    expect(heldPhase(mine)).toBe("sent");
    await act(async () => resolve(new Response(JSON.stringify({ ok: true }))));
    expect(heldPhase(mine)).toBe("ok");
  });

  it("送出失敗：停在原本點的分頁", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(
        withSpecLoad((_url, init) =>
          init?.method === "POST" ? new Response(JSON.stringify({ ok: false, error: "壞了" })) : new Response(JSON.stringify(feature(1))),
        ),
      ),
    );
    const host = document.createElement("div");
    document.body.append(host);
    root = createTestRoot(host);
    await act(async () => {
      root.render(
        <TestShell>
          <GateSettingsContext.Provider value={settings()}>
            <DecisionQueueProvider value={{ queue: QUEUE, ctx, status: "ready" }}>
              <MobileSpec name="console" tasks={[task(7, "規格關卡", "fac-needs-spec")]} relations={{ phase: "loading" }} />
            </DecisionQueueProvider>
          </GateSettingsContext.Provider>
        </TestShell>,
      );
    });
    await click(tabOf(host, "需求"));
    await press(host, "核准");
    expect(shownDoc(host)).toBe("requirements");
  });

  it("核准最後一道：沒有要核准的了，條還在而且貼底", async () => {
    const host = await mountSpec(2, 3);
    await press(host, "核准");
    expect(host.textContent).toContain("這一筆現在沒有要核准的");
    const bar = theBar(host);
    expect(bar.textContent).toContain("已核准");
    expect(bar.dataset.flow).toBeUndefined();
  });

  it("成功而同一筆馬上又有下一道：放手之後換成下一道的按鈕", async () => {
    const host = await mountSpec(1, 2);
    await press(host, "核准");
    theBar(host);
    await act(async () => reconcile([task(7, "規格關卡", "fac-needs-spec", { place: { box: "規格關卡", state: "waiting", since: "2026-02-02T00:00:00Z" } })]));
    expect(bars(host)).toHaveLength(0);
    const own = host.querySelector(".spec-bar")!;
    expect(own, "核准列沒有回來").not.toBeNull();
    expect(own.textContent).toContain("待核准");
    expect(hidden(own)).toBe(false);
  });
});

describe("手機首頁的灰卡", () => {
  const list = [verifyTask(1), verifyTask(2), verifyTask(3)].map((t, i) => ({
    ...t,
    place: { ...t.place!, since: `2026-01-0${i + 1}T00:00:00Z` },
    line: { ...t.line, waiting: ["看證據"], waiting_items: [{ kind: "other", text: "看證據" }] },
  })) as Task[];
  const home = (): ReactNode => <MobileHome tasks={list} now="2026-01-10T00:00:00Z" failure={null} specs={[]} />;
  const cards = (h: Element): HTMLElement[] => [...h.querySelectorAll<HTMLElement>(".m-card")];
  const order = (h: Element): string[] => cards(h).map((c) => /#(\d+)/.exec(c.textContent ?? "")![1]!);
  const ownerCount = (h: Element): string => h.querySelector(".handling-tab-owner .handling-tab-count")!.textContent!;
  // 按下決定鈕做的兩件事（actions/common.tsx）：「下一筆」的紀錄與按鈕鎖。
  const send = async (t: Task = list[0]!): Promise<void> => {
    await act(async () => {
      beginDecision(t.number, signatureOf(t));
      lockButton(`${t.number}:x`, t.number, signatureOf(t));
    });
  };
  const settle = async (ok: boolean, n = 1): Promise<void> => {
    await act(async () => {
      settleDecision(n, ok);
      settleButton(`${n}:x`, ok);
    });
  };

  it("已送出：灰的、不能點、排最後、不算筆數", async () => {
    const { host } = await mount(home());
    expect(ownerCount(host)).toBe("3");
    await send();
    expect(order(host)).toEqual(["2", "3", "1"]);
    expect(ownerCount(host)).toBe("2");
    const off = cards(host)[2]!;
    expect(off.tagName).not.toBe("A");
    expect(off.getAttribute("aria-disabled")).toBe("true");
    expect(off.className).toContain("m-card-sent");
    expect(off.textContent).toContain("已送出");
  });

  it("已送出的與合併佇列還沒定的同時在：兩筆都不算筆數", async () => {
    const mixed = [list[0]!, { ...list[1]!, queue_check: { status: "pending" } } as Task, list[2]!];
    const { host } = await mount(<MobileHome tasks={mixed} now="2026-01-10T00:00:00Z" failure={null} specs={[]} />);
    expect(ownerCount(host)).toBe("2");
    await send();
    expect(ownerCount(host)).toBe("1");
  });

  it("成功：清掉", async () => {
    const { host } = await mount(home());
    await send();
    await settle(true);
    expect(order(host)).toEqual(["2", "3"]);
    expect(ownerCount(host)).toBe("2");
  });

  it("失敗：恢復原位、可以點、筆數加回來", async () => {
    const { host } = await mount(home());
    await send();
    await settle(false);
    expect(order(host)).toEqual(["1", "2", "3"]);
    expect(cards(host)[0]!.tagName).toBe("A");
    expect(ownerCount(host)).toBe("3");
  });

  it("全部都清掉：寫沒有任務待決定", async () => {
    const { host } = await mount(<MobileHome tasks={[list[0]!]} now="2026-01-10T00:00:00Z" failure={null} specs={[]} />);
    await send();
    await settle(true);
    expect(host.textContent).toContain("沒有任務待決定");
  });

  const parked = list.map((t, i) => ({
    ...t,
    number: 11 + i,
    title: `任務${11 + i}`,
    body: PARKED_LINE,
    status_labels: ["fac-needs-decision"],
    place: { ...t.place!, box: "待裁決" },
  })) as Task[];
  const auto = list.map((t, i) => ({
    ...t,
    number: 21 + i,
    title: `任務${21 + i}`,
    line: { ...t.line, waiting_items: [{ kind: "other", text: "看證據", cell: "design" }] },
  })) as Task[];
  const autoSettings = { ...handlingSettings, cells: { ...handlingSettings.cells, design: "auto" } } as GateSettings;

  it.each([
    { tab: "parked", tasks: parked },
    { tab: "auto", tasks: auto },
  ])("$tab 分頁：送出中灰卡排最後不算筆數；失敗恢復；成功清掉", async ({ tab, tasks }) => {
    const { host } = await mount(
      <GateSettingsContext.Provider value={autoSettings}>
        <MobileHome tasks={tasks} now="2026-01-10T00:00:00Z" failure={null} specs={[]} />
      </GateSettingsContext.Provider>,
    );
    await click(host.querySelector(`.handling-tab-${tab}`)!);
    const tabCount = (): string => host.querySelector(`.handling-tab-${tab} .handling-tab-count`)!.textContent!;
    const [a, b, c] = tasks.map((t) => String(t.number)) as [string, string, string];
    await send(tasks[0]!);
    expect([order(host), tabCount()]).toEqual([[b, c, a], "2"]);
    const off = cards(host)[2]!;
    expect(off.matches("div.m-card-sent[data-sent][aria-disabled='true']")).toBe(true);
    expect(off.querySelector("a, button, [tabindex]")).toBeNull();
    expect(off.textContent).toContain("已送出");
    await settle(false, tasks[0]!.number);
    expect([order(host), tabCount()]).toEqual([[a, b, c], "3"]);
    expect(cards(host)[0]!.matches(".m-card-sent")).toBe(false);
    await send(tasks[0]!);
    await settle(true, tasks[0]!.number);
    expect([order(host), tabCount()]).toEqual([[b, c], "2"]);
  });

  it("現況卡的待決定也不算已送出的那一筆", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}")));
    const { host } = await mount(<MobileStatusCards tasks={list} now="2026-01-10T00:00:00Z" />);
    const count = (): string => host.querySelector('[data-cell="waiting"] [data-count]')!.textContent!;
    expect(count()).toBe("3");
    await send();
    expect(count()).toBe("2");
  });
});

describe("手機樣式", () => {
  const css = readFileSync("src/web/mobile/mobile.css", "utf8");

  it("貼底的那一條固定在分頁列上方；按鈕在上、字在下", () => {
    expect(css).toMatch(/\.m-shell \.next-bar:not\(\[data-flow\]\)\s*\{[^}]*position:\s*fixed[^}]*bottom:\s*calc\(56px/);
    expect(css).toMatch(/\.m-shell \.next-bar-btns\s*\{[^}]*order:\s*-1[^}]*flex-basis:\s*100%/);
  });

  it("跟在內文後面的那一條長在原地：「決定下一筆」靠右，不蓋到剛按的那顆（2.6）", () => {
    expect(css).toMatch(/\.m-shell \.next-bar\[data-flow="true"\] \.next-bar-btns\s*\{[^}]*flex-direction:\s*row-reverse/);
  });
});
