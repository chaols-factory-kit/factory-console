// @vitest-environment jsdom
// 審查、驗證、待裁決、待補充：決定成功之後按鈕不回到可以按（specs/stay-after-decision B4）。
import { act, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { PullRequest, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { MobileAnswer } from "../mobile/MobileAnswer.tsx";
import { MobileReview } from "../mobile/MobileReview.tsx";
import { MobileVerify } from "../mobile/MobileVerify.tsx";
import { GateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { settings, stubMatchMedia } from "../settings/gateTestKit.tsx";
import { ActionDock } from "../task/ActionDock.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { clearQueuedLocal, useQueuedLocal } from "./queuedLocal.ts";
import { clearSentDecisions, closeBar, OK_GIVE_UP_MS, reconcile } from "./sentDecision.ts";

beforeAll(() => {
  stubMatchMedia();
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  cleanupTestRoots();
  clearSentDecisions();
  clearQueuedLocal();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
  window.sessionStorage.clear();
});

const SINCE = "2026-01-01T00:00:00Z";
const LATER = "2026-01-02T00:00:00Z";

const pull = (number: number): PullRequest =>
  ({
    number,
    branch: "task/7",
    state: "open",
    ci: "success",
    head_sha: `sha${number}`,
    risk_note: { body: "## 風險說明 — abc\n好撤銷 × 小範圍", at: SINCE, commit: "abc" },
    evidence: { body: `## 證據 — ${number}\n\n證據內文`, at: SINCE, commit: "abc" },
    evidence_valid: true,
    impersonated_notes: [],
  }) as unknown as PullRequest;

const task = (box: string, label: string, over: Record<string, unknown> = {}): Task =>
  ({
    number: 7,
    title: "任務7",
    body: "",
    state: "open",
    status_labels: [label],
    kind_labels: [],
    gate_labels: [],
    severity: deriveSeverity(["fac-sev-normal"]),
    line: { stations: [], waiting: [], waiting_items: [], previous_state: "fac-ready", anomaly: null },
    label_events: [],
    place: { box, state: "waiting", since: SINCE },
    pulls: [],
    ...over,
  }) as unknown as Task;

const REVIEW = task("審查關卡", "fac-review-clean", { pulls: [pull(9)] });
const VERIFY = task("驗證關卡", "fac-evidence", { pulls: [pull(9)] });
const TWO_PULLS = task("驗證關卡", "fac-evidence", { pulls: [pull(9), pull(10)] });
const DECISION = task("待裁決", "fac-needs-decision");
const INFO = task("待補充", "fac-needs-info");

// POST 停著，測試自己決定什麼時候回；GET 永遠不回。extra：成功的回應多帶的欄位。
function stubPost(): (ok: boolean, extra?: Record<string, unknown>) => Promise<void> {
  let resolve: (r: Response) => void = () => {};
  vi.stubGlobal(
    "fetch",
    vi.fn((_url: string, init?: RequestInit) =>
      init?.method === "POST"
        ? new Promise<Response>((r) => {
            resolve = r;
          })
        : new Promise<Response>(() => {}),
    ),
  );
  return async (ok, extra = {}) => {
    await act(async () => {
      resolve(new Response(JSON.stringify(ok ? { ok: true, ...extra } : { ok: false, error: "壞了" })));
      await vi.advanceTimersByTimeAsync(0);
    });
  };
}

interface Mounted {
  host: HTMLElement;
  rerender: (t: Task) => Promise<void>;
  // 卸掉再掛一個新的：元件自己的狀態全部丟掉。
  remount: (t: Task) => Promise<void>;
}

async function mount(view: (t: Task) => ReactNode, first: Task): Promise<Mounted> {
  const host = document.createElement("div");
  document.body.append(host);
  const root: Root = createTestRoot(host);
  let key = 0;
  const rerender = async (t: Task): Promise<void> => {
    await act(async () => {
      root.render(
        <TestShell>
          <GateSettingsContext.Provider value={settings()}>
            <div key={key}>{view(t)}</div>
          </GateSettingsContext.Provider>
        </TestShell>,
      );
    });
  };
  await rerender(first);
  return {
    host,
    rerender,
    remount: async (t) => {
      key += 1;
      await rerender(t);
    },
  };
}

const dock = (t: Task): ReactNode => <ActionDock task={t} />;
const mReview = (t: Task): ReactNode => <MobileReview task={t} repo="o/r" settings={settings()} parent={null} />;
const mVerify = (t: Task): ReactNode => <MobileVerify task={t} repo="o/r" />;
const mAnswer = (t: Task): ReactNode => <MobileAnswer task={t} failure={null} number={t.number} />;

const byText = (host: Element, text: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll("button")].find((b) => (b.textContent ?? "").trim() === text);
const byKey = (host: Element, key: string): HTMLButtonElement => {
  const b = host.querySelector<HTMLButtonElement>(`button[data-action-key="${key}"]`);
  expect(b, `找不到 ${key}`).not.toBeNull();
  return b!;
};
// 桌面的「退回」是 ReturnBar 的那一顆：沒有 actionKey，成功後字是「已退回」。
const returnButton = (host: Element): HTMLButtonElement => {
  const b = byText(host, "退回") ?? byText(host, "已退回");
  expect(b, "找不到「退回」").toBeDefined();
  return b!;
};
const stateAt = (host: Element, key: string): string | undefined => byKey(host, key).dataset.state;

async function press(host: Element, text: string): Promise<void> {
  const b = byText(host, text);
  expect(b, `找不到「${text}」`).toBeDefined();
  await act(async () => b!.click());
}

async function type(host: Element, value: string): Promise<void> {
  const box = host.querySelector<HTMLTextAreaElement>("textarea")!;
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(box, value);
    box.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

const wait = async (ms: number): Promise<void> => {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
};

// 按「留在這裡」，再等結果字停完。
async function stayAWhile(): Promise<void> {
  await act(async () => closeBar(7));
  await wait(2500);
}

interface Case {
  name: string;
  task: Task;
  run: (host: Element) => Promise<void>;
  // 按下的那一顆與同一筆的另一顆決定鈕。
  pressed: (host: Element) => HTMLButtonElement;
  other: (host: Element) => HTMLButtonElement;
}

const sendReturn = async (h: Element): Promise<void> => {
  await press(h, "退回");
  await type(h, "不對");
  await press(h, "送出退回");
};
const sendAnswer = async (h: Element): Promise<void> => {
  await type(h, "回答");
  await press(h, "送出回答");
};

const CASES: Case[] = [
  { name: "審查：看過了", task: REVIEW, run: (h) => press(h, "看過了"), pressed: (h) => byKey(h, "7:reviewed"), other: returnButton },
  { name: "審查：退回", task: REVIEW, run: sendReturn, pressed: returnButton, other: (h) => byKey(h, "7:reviewed") },
  { name: "驗證：合併", task: VERIFY, run: (h) => press(h, "合併 PR #9"), pressed: (h) => byKey(h, "7:merge:9"), other: returnButton },
  { name: "驗證：退回", task: VERIFY, run: sendReturn, pressed: returnButton, other: (h) => byKey(h, "7:merge:9") },
  { name: "待裁決：送回分辨", task: DECISION, run: (h) => press(h, "送回分辨"), pressed: (h) => byKey(h, "7:back"), other: (h) => byKey(h, "7:wont-do") },
  { name: "待裁決：送出回答", task: DECISION, run: sendAnswer, pressed: (h) => byKey(h, "7:answer"), other: (h) => byKey(h, "7:back") },
  { name: "待補充：送出回答", task: INFO, run: sendAnswer, pressed: (h) => byKey(h, "7:answer"), other: (h) => byKey(h, "7:back") },
];

describe("任務頁：成功之後過 2 秒仍不能按", () => {
  for (const c of CASES) {
    it(c.name, async () => {
      const reply = stubPost();
      const m = await mount(dock, c.task);
      await c.run(m.host);
      await reply(true);
      await stayAWhile();
      expect(c.pressed(m.host).disabled, "按下的那一顆").toBe(true);
      expect(c.pressed(m.host).dataset.state).toBe("ok");
      expect(c.other(m.host).disabled, "另一顆").toBe(true);
      expect(c.other(m.host).dataset.state).toBe("locked");

      // 離開再回來也一樣
      await m.remount(c.task);
      expect(c.pressed(m.host).disabled, "重掛後按下的那一顆").toBe(true);
      expect(c.other(m.host).disabled, "重掛後另一顆").toBe(true);
    });
  }

  it("晚到的舊資料與新清單不讓按鈕回來", async () => {
    const reply = stubPost();
    const m = await mount(dock, REVIEW);
    await press(m.host, "看過了");
    await reply(true);
    await stayAWhile();
    await act(async () => reconcile([]));
    await m.remount(REVIEW);
    expect(stateAt(m.host, "7:reviewed")).toBe("ok");
  });
});

describe("按鈕放開", () => {
  it("起始時間變了：新的那個決定可以按", async () => {
    const reply = stubPost();
    const m = await mount(dock, REVIEW);
    await press(m.host, "看過了");
    await reply(true);
    await stayAWhile();
    await m.rerender({ ...REVIEW, place: { box: "審查關卡", state: "waiting", since: LATER } } as Task);
    expect(stateAt(m.host, "7:reviewed")).toBe("idle");
    expect(returnButton(m.host).disabled).toBe(false);
  });

  it("退回之後起始時間變了：退回鈕可以按", async () => {
    const reply = stubPost();
    const m = await mount(dock, REVIEW);
    await sendReturn(m.host);
    await reply(true);
    await stayAWhile();
    await m.rerender({ ...REVIEW, place: { box: "審查關卡", state: "waiting", since: LATER } } as Task);
    expect(returnButton(m.host).dataset.state).toBe("idle");
    expect(stateAt(m.host, "7:reviewed")).toBe("idle");
  });

  it("框變了：新的那個決定可以按", async () => {
    const reply = stubPost();
    const m = await mount(dock, INFO);
    await sendAnswer(m.host);
    await reply(true);
    await stayAWhile();
    await m.remount(DECISION);
    expect(stateAt(m.host, "7:answer")).toBe("idle");
    expect(stateAt(m.host, "7:back")).toBe("idle");
  });

  it("成功超過 120 秒，沒有新資料也放開", async () => {
    const reply = stubPost();
    const m = await mount(dock, REVIEW);
    await press(m.host, "看過了");
    await reply(true);
    await stayAWhile();
    await wait(OK_GIVE_UP_MS - 2500 - 1000);
    expect(stateAt(m.host, "7:reviewed")).toBe("ok");
    await wait(2000);
    expect(stateAt(m.host, "7:reviewed")).toBe("idle");
    expect(returnButton(m.host).disabled).toBe(false);
  });

  it("退回鈕成功超過 120 秒也放開，不用重掛", async () => {
    const reply = stubPost();
    const m = await mount(dock, REVIEW);
    await sendReturn(m.host);
    await reply(true);
    await stayAWhile();
    expect(returnButton(m.host).dataset.state).toBe("ok");
    await wait(OK_GIVE_UP_MS);
    expect(returnButton(m.host).dataset.state).toBe("idle");
    expect(returnButton(m.host).disabled).toBe(false);
    expect(stateAt(m.host, "7:reviewed")).toBe("idle");
  });

  for (const c of CASES) {
    it(`${c.name}：送出失敗，按鈕回來`, async () => {
      const reply = stubPost();
      const m = await mount(dock, c.task);
      await c.run(m.host);
      await reply(false);
      // 退回失敗時表單留著，送出鈕可以再按
      const form = byText(m.host, "送出退回");
      if (form !== undefined) {
        expect(form.disabled).toBe(false);
        expect(m.host.querySelector<HTMLTextAreaElement>("textarea")!.value).toBe("不對");
      }
      await m.remount(c.task);
      expect(c.pressed(m.host).dataset.state).toBe("idle");
      expect(c.other(m.host).dataset.state).toBe("idle");
    });
  }
});

describe("兩個 PR：合併一個不鎖另一個", () => {
  it("任務頁", async () => {
    const reply = stubPost();
    const m = await mount(dock, TWO_PULLS);
    await press(m.host, "合併 PR #9");
    await reply(true);
    await stayAWhile();
    expect(stateAt(m.host, "7:merge:9")).toBe("ok");
    expect(stateAt(m.host, "7:merge:10")).toBe("idle");
    expect(byKey(m.host, "7:merge:10").disabled).toBe(false);
    expect(returnButton(m.host).disabled).toBe(true);
  });

  it("手機", async () => {
    const reply = stubPost();
    const m = await mount(mVerify, TWO_PULLS);
    const merge = (n: number): HTMLButtonElement => byText(m.host.querySelector(`[aria-label="PR #${n}"]`)!, "合併 PR")!;
    await act(async () => merge(9).click());
    await press(m.host, "確定合併");
    await reply(true);
    await stayAWhile();
    expect(merge(9).disabled).toBe(true);
    expect(merge(10).disabled).toBe(false);
    await m.remount(TWO_PULLS);
    expect(merge(9).disabled).toBe(true);
    expect(merge(10).disabled).toBe(false);
  });

  it("手機：「我認帳」跟著 PR 走，每次打開確認框都從沒有勾開始", async () => {
    const reply = stubPost();
    const accountable = { ...TWO_PULLS, severity: deriveSeverity(["fac-sev-important"]) } as Task;
    const m = await mount(mVerify, accountable);
    const merge = (n: number): HTMLButtonElement => byText(m.host.querySelector(`[aria-label="PR #${n}"]`)!, "合併 PR")!;
    const box = (): HTMLInputElement => m.host.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    const confirm = (): HTMLButtonElement => byText(m.host, "確定合併")!;

    await act(async () => merge(9).click());
    await act(async () => box().click());
    await act(async () => confirm().click());
    await reply(true);
    await stayAWhile();

    await act(async () => merge(10).click());
    expect(box().checked, "換一個 PR").toBe(false);
    expect(confirm().disabled).toBe(true);
    await act(async () => box().click());
    expect(confirm().disabled).toBe(false);

    await press(m.host, "取消");
    await act(async () => merge(10).click());
    expect(box().checked, "取消再打開").toBe(false);
    expect(confirm().disabled).toBe(true);
  });
});

describe("手機的決定頁", () => {
  it("審查：看過了", async () => {
    const reply = stubPost();
    const m = await mount(mReview, REVIEW);
    await press(m.host, "看過了");
    await reply(true);
    await stayAWhile();
    await m.remount(REVIEW);
    expect(stateAt(m.host, "7:reviewed")).toBe("ok");
    expect(byKey(m.host, "7:reviewed").disabled).toBe(true);
    expect(stateAt(m.host, "7:step-back")).toBe("locked");
  });

  it("驗證：合併", async () => {
    const reply = stubPost();
    const m = await mount(mVerify, VERIFY);
    await press(m.host, "合併 PR");
    await press(m.host, "確定合併");
    await reply(true);
    await stayAWhile();
    await m.remount(VERIFY);
    expect(byText(m.host, "合併 PR")!.disabled).toBe(true);
    expect(stateAt(m.host, "7:step-back")).toBe("locked");
  });

  it("待補充：送出回答", async () => {
    const reply = stubPost();
    const m = await mount(mAnswer, INFO);
    await sendAnswer(m.host);
    await reply(true);
    await stayAWhile();
    await m.remount(INFO);
    expect(stateAt(m.host, "7:answer")).toBe("ok");
    expect(byKey(m.host, "7:answer").disabled).toBe(true);
  });

  it("待裁決：不做", async () => {
    const reply = stubPost();
    const m = await mount(mAnswer, DECISION);
    await press(m.host, "不做");
    await reply(true);
    await stayAWhile();
    await m.remount(DECISION);
    expect(stateAt(m.host, "7:status:fac-wont-do")).toBe("ok");
    expect(stateAt(m.host, "7:status:fac-triage")).toBe("locked");
    expect(stateAt(m.host, "7:answer")).toBe("locked");
  });
});

// 手機頁自己另外記的「成功」也只算 120 秒。整段都停在同一頁，不重掛。
describe("手機：成功超過 120 秒沒有新資料，同一頁放開", () => {
  // 從按下成功之後算起：stayAWhile 已經走了 2.5 秒。
  const toSixty = (): Promise<void> => wait(60_000 - 2500);
  const pastGiveUp = (): Promise<void> => wait(OK_GIVE_UP_MS - 60_000 + 1000);
  const status = (host: Element): string[] => [...host.querySelectorAll('[role="status"]')].map((e) => (e.textContent ?? "").trim());
  const section = (host: Element, n: number): Element => host.querySelector(`[aria-label="PR #${n}"]`)!;
  const mergeButton = (host: Element, n: number): HTMLButtonElement => byText(section(host, n), "合併 PR")!;
  const checkbox = (host: Element): HTMLInputElement => host.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
  const ACCOUNTABLE = { ...VERIFY, severity: deriveSeverity(["fac-sev-important"]) } as Task;

  async function mergeNine(host: Element): Promise<void> {
    await act(async () => mergeButton(host, 9).click());
    if (checkbox(host) !== null) await act(async () => checkbox(host).click());
    await press(host, "確定合併");
  }
  async function sendBack(host: Element): Promise<void> {
    await press(host, "退回到 fac-ready");
    await press(host, "確定退回");
  }

  it("驗證：合併。結果字收掉，確認框不自己跳回來，「我認帳」要重勾", async () => {
    const reply = stubPost();
    const m = await mount(mVerify, ACCOUNTABLE);
    await mergeNine(m.host);
    await reply(true);
    await stayAWhile();
    await toSixty();
    expect(mergeButton(m.host, 9).disabled, "60 秒").toBe(true);
    expect(status(m.host)).toContain("已合併");
    expect(stateAt(m.host, "7:step-back")).toBe("locked");

    await pastGiveUp();
    expect(mergeButton(m.host, 9).disabled, "超過 120 秒").toBe(false);
    expect(status(m.host)).not.toContain("已合併");
    expect(byText(m.host, "退回到 fac-ready")!.disabled).toBe(false);
    expect(byText(m.host, "確定合併")).toBeUndefined();
    await act(async () => mergeButton(m.host, 9).click());
    expect(checkbox(m.host).checked).toBe(false);
    expect(byText(m.host, "確定合併")!.disabled).toBe(true);
  });

  it("驗證：一個 PR 放開，不關掉另一個 PR 開著的確認框", async () => {
    const reply = stubPost();
    const m = await mount(mVerify, TWO_PULLS);
    await mergeNine(m.host);
    await reply(true);
    await stayAWhile();
    await act(async () => mergeButton(m.host, 10).click());
    await toSixty();
    await pastGiveUp();
    expect(mergeButton(m.host, 9).disabled).toBe(false);
    expect(section(m.host, 10).querySelector('[aria-label="確認合併"]')).not.toBeNull();
    expect(section(m.host, 9).querySelector('[aria-label="確認合併"]')).toBeNull();
  });

  it("驗證：送進合併佇列後寫「合併中」；一直沒讀到在佇列裡，按鈕回來", async () => {
    // App 那一層的本機記號：畫面拿到的 task 過 useQueuedLocal。
    function Shown({ server }: { server: Task }): ReactNode {
      const [shown] = useQueuedLocal([server]);
      return mVerify(shown!);
    }
    const reply = stubPost();
    const m = await mount((t) => <Shown server={t} />, VERIFY);
    await mergeNine(m.host);
    await reply(true, { queued: true, position: 1 });
    await stayAWhile();
    expect(status(m.host)).toContain("合併中，第 1 位");
    expect(byText(section(m.host, 9), "合併 PR")).toBeUndefined();
    expect(byText(m.host, "確定合併")).toBeUndefined();
    expect(byText(m.host, "退回到 fac-ready")).toBeUndefined();

    await toSixty();
    expect(mergeButton(m.host, 9).disabled).toBe(false);
    expect(byText(m.host, "確定合併")).toBeUndefined();
    expect(byText(m.host, "退回到 fac-ready")!.disabled).toBe(false);
  });

  it("驗證：退回", async () => {
    const reply = stubPost();
    const m = await mount(mVerify, VERIFY);
    await type(m.host, "不對");
    await sendBack(m.host);
    await reply(true);
    await stayAWhile();
    await toSixty();
    expect(status(m.host), "60 秒").toContain("已退回。");
    expect(byText(m.host, "退回到 fac-ready")).toBeUndefined();
    expect(mergeButton(m.host, 9).disabled).toBe(true);

    await pastGiveUp();
    expect(status(m.host)).not.toContain("已退回。");
    expect(byText(m.host, "退回到 fac-ready")!.disabled).toBe(false);
    expect(mergeButton(m.host, 9).disabled).toBe(false);
    // 跟電腦版一樣：送成功過的原因不跟著回來。
    expect(m.host.querySelector<HTMLTextAreaElement>('textarea[aria-label="退回原因"]')!.value).toBe("");
  });

  it("審查：看過了", async () => {
    const reply = stubPost();
    const m = await mount(mReview, REVIEW);
    await press(m.host, "看過了");
    await reply(true);
    await stayAWhile();
    await toSixty();
    expect(status(m.host), "60 秒").toContain("已標記看過了。");
    expect(byText(m.host, "看過了")).toBeUndefined();

    await pastGiveUp();
    expect(status(m.host)).not.toContain("已標記看過了。");
    expect(stateAt(m.host, "7:reviewed")).toBe("idle");
    expect(byKey(m.host, "7:reviewed").disabled).toBe(false);
    expect(byText(m.host, "退回到 fac-ready")!.disabled).toBe(false);
  });

  const ANSWERS: { name: string; task: Task; run: (h: Element) => Promise<void>; key: string }[] = [
    { name: "待裁決：不做", task: DECISION, run: (h) => press(h, "不做"), key: "7:status:fac-wont-do" },
    { name: "待裁決：送出回答", task: DECISION, run: sendAnswer, key: "7:answer" },
    { name: "待補充：送出回答", task: INFO, run: sendAnswer, key: "7:answer" },
    { name: "待補充：改判", task: INFO, run: (h) => press(h, "改判"), key: "7:status:fac-ready" },
  ];

  for (const c of ANSWERS) {
    it(c.name, async () => {
      const reply = stubPost();
      const m = await mount(mAnswer, c.task);
      await c.run(m.host);
      await reply(true);
      await stayAWhile();
      await toSixty();
      expect(stateAt(m.host, c.key), "60 秒").toBe("ok");
      expect(byKey(m.host, c.key).disabled).toBe(true);
      expect(status(m.host)).toContain("成功。");

      await pastGiveUp();
      expect(stateAt(m.host, c.key)).toBe("idle");
      expect(byKey(m.host, c.key).disabled).toBe(false);
      expect(status(m.host)).not.toContain("成功。");
    });
  }

  // design.md 第 11 節：換成新的決定時，這兩頁照舊停著。只有「沒有新資料」才放開。
  const newer = (t: Task): Task => ({ ...t, place: { box: t.place!.box, state: "waiting", since: LATER } }) as Task;

  it("答覆頁：已經讀到新資料的，超過 120 秒也照舊", async () => {
    const reply = stubPost();
    const m = await mount(mAnswer, INFO);
    await sendAnswer(m.host);
    await reply(true);
    await stayAWhile();
    await m.rerender(newer(INFO));
    await toSixty();
    await pastGiveUp();
    expect(stateAt(m.host, "7:answer")).toBe("ok");
    expect(status(m.host)).toContain("成功。");
  });

  it("驗證頁：已經讀到新資料的，超過 120 秒也照舊", async () => {
    const reply = stubPost();
    const m = await mount(mVerify, VERIFY);
    await sendBack(m.host);
    await reply(true);
    await stayAWhile();
    await m.rerender(newer(VERIFY));
    await toSixty();
    await pastGiveUp();
    expect(status(m.host)).toContain("已退回。");
  });
});
