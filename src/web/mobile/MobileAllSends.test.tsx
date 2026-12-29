// @vitest-environment jsdom
// 手機的每一種送出都出現同一條，手機的不處理決定頁（specs/next-decision-all-sends/design.md 的 F，tasks.md 6）。
import { readFileSync } from "node:fs";
import { act, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { HandlingCtx } from "../../shared/handling.ts";
import type { GateSettings, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { clearSentDecisions, reconcile } from "../actions/sentDecision.ts";
import { WithFeed } from "../feedback/WithFeed.tsx";
import { Providers } from "../Providers.tsx";
import { parseRoute } from "../route.ts";
import { GateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { settings } from "../settings/gateTestKit.tsx";
import { DecisionQueueProvider, type DecisionQueueValue } from "../task/DecisionQueueContext.tsx";
import { Failed } from "../task/stations/Triage.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileAnswer } from "./MobileAnswer.tsx";
import { MobileGatePage } from "./MobileGatePage.tsx";
import { MobileHome } from "./MobileHome.tsx";
import { tabOf } from "./MobileShell.tsx";
import { MobileStopped } from "./MobileStopped.tsx";
import { MobileWontDoPage } from "./MobileWontDo.tsx";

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
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  cleanupTestRoots();
  clearSentDecisions();
  document.body.innerHTML = "";
  window.sessionStorage.clear();
});

const SINCE = "2026-01-01T00:00:00Z";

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
      stations: [{ station: "分辨", visited: true, current: false, comments: [{ body: "超出範圍，不做。", at: SINCE }] }],
      waiting: [],
      waiting_items: [],
      previous_state: "fac-triage",
      anomaly: false,
    },
    label_events: [],
    place: { box, state: "waiting", since: SINCE },
    pulls: [],
    decisions: [],
    ...over,
  }) as unknown as Task;

const wontDo = (number = 7): Task => task(number, "不處理", "fac-wont-do");

const handlingSettings = {
  status: "ok",
  gates: [],
  presets: [],
  cells: { requirements: "stop", design: "stop", tasks: "stop", review: "stop", verify: "stop" },
  reviewed_label: "fac-gate-reviewed",
} as unknown as GateSettings;
const ctx: HandlingCtx = { settings: handlingSettings, parent: () => null };
const NEXT = task(101, "待補充", "fac-needs-info");

let root: Root;
type Status = DecisionQueueValue["status"];
async function mount(
  node: ReactNode,
  queue: Task[] = [NEXT],
  first: Status = "ready",
): Promise<{ host: HTMLElement; rerender: (n: ReactNode, status?: Status) => Promise<void> }> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  const draw = async (n: ReactNode, status: Status = first): Promise<void> => {
    const value: DecisionQueueValue = { queue, ctx, status };
    await act(async () => {
      root.render(
        <Providers>
          <WithFeed>
            <GateSettingsContext.Provider value={settings()}>
              <DecisionQueueProvider value={value}>{n}</DecisionQueueProvider>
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
function deferredPost(): { reply: (ok: boolean) => Promise<void>; sent: { url: string; body: unknown }[] } {
  let resolve: (r: Response) => void = () => {};
  const sent: { url: string; body: unknown }[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string, init?: RequestInit) => {
      if (init?.method !== "POST") return Promise.resolve(new Response(JSON.stringify({ files: [] })));
      sent.push({ url: String(url), body: JSON.parse(String(init.body)) });
      return new Promise<Response>((r) => {
        resolve = r;
      });
    }),
  );
  return {
    sent,
    reply: async (ok) => {
      await act(async () => resolve(new Response(JSON.stringify(ok ? { ok: true } : { ok: false, error: "壞了" }))));
    },
  };
}

const button = (host: Element, text: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll("button")].find((b) => (b.textContent ?? "").trim() === text);
const press = async (host: Element, text: string): Promise<void> => {
  const b = button(host, text);
  expect(b, `找不到「${text}」`).toBeDefined();
  await act(async () => b!.click());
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

// jsdom 不排版：那一條的位置由這裡給。畫面高 768，沒有畫分頁列與頂端那一列。
function barAt(top: number, bottom: number): void {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const bar = this.classList.contains("next-bar");
    return { top: bar ? top : 0, bottom: bar ? bottom : 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect;
  });
}

describe("長在原地會掉出畫面的改貼底，不用捲就看得到", () => {
  const stopped = task(7, "實作", "fac-ready");
  const failed = task(7, "分辨", "fac-triage");
  const rows: { name: string; node: ReactNode; press: string }[] = [
    { name: "停下來的「重新派工」", node: <MobileStopped task={stopped} kind="failed" stationKey="implement" now={SINCE} />, press: "重新派工" },
    { name: "分辨站工人失敗「重新派工」", node: <Failed task={failed} row={null} />, press: "重新派工" },
    { name: "分辨站工人失敗「判定不做」", node: <Failed task={failed} row={null} />, press: "判定不做" },
  ];

  for (const row of rows) {
    it(`${row.name}：超出畫面下緣就貼底`, async () => {
      barAt(700, 850);
      deferredPost();
      const { host } = await mount(row.node);
      await press(host, row.press);
      expect(theBar(host).dataset.flow).toBeUndefined();
    });

    it(`${row.name}：整條在畫面內就留在原地`, async () => {
      barAt(300, 450);
      deferredPost();
      const { host } = await mount(row.node);
      await press(host, row.press);
      expect(theBar(host).dataset.flow).toBe("true");
    });
  }

  it("跑到畫面上緣外面也貼底", async () => {
    barAt(-40, 110);
    deferredPost();
    const { host } = await mount(rows[0]!.node);
    await press(host, "重新派工");
    expect(theBar(host).dataset.flow).toBeUndefined();
  });
});

// 按下去之後「決定下一筆」不能跟剛按的那顆重疊（next-decision 2.6，#3177 退回）。
// jsdom 不排版：剛按的鈕的位置由測試給；那一條的兩顆照它現在是貼底、對調還是長在原地給，數字是 390 寬預覽量的。
const SPAN = {
  fixed: [12, 138], // 貼底：「決定下一筆」在左
  swapped: [252, 378], // 貼底、左右對調
  flow: [236, 362], // 長在原地：靠右
} as const;
const rect = (left: number, right: number, top: number, bottom: number): DOMRect =>
  ({ left, right, top, bottom, width: right - left, height: bottom - top, x: left, y: top, toJSON: () => ({}) }) as DOMRect;
const goKind = (bar: HTMLElement): keyof typeof SPAN => (bar.dataset.flow === "true" ? "flow" : bar.dataset.swap === "true" ? "swapped" : "fixed");
// 貼底的那一條固定在 674–788，兩顆在 688–732。長在原地的那一條在剛按的那顆的高度。
function goRect(bar: HTMLElement, pressed: DOMRect): DOMRect {
  const kind = goKind(bar);
  const top = kind === "flow" ? pressed.top + 14 : 688;
  const [left, right] = SPAN[kind];
  return rect(left, right, top, top + 44);
}
function layout(pressed: DOMRect): void {
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const bar = this.closest<HTMLElement>(".next-bar");
    if (bar === null) return this.tagName === "BUTTON" ? pressed : rect(0, 0, 0, 0);
    if (this.classList.contains("next-bar-go")) return goRect(bar, pressed);
    return bar.dataset.flow === "true" ? rect(29, 361, pressed.top, pressed.top + 147) : rect(0, 390, 674, 788);
  });
}
const overlaps = (a: DOMRect, b: DOMRect): boolean => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

describe("「決定下一筆」不蓋到剛按的那顆（#3177 退回）", () => {
  const failed = task(7, "分辨", "fac-triage");
  const LEFT = [29, 151] as const; // 「重新派工」
  const RIGHT = [159, 280] as const; // 「判定不做」

  async function pressAt(name: string, [left, right]: readonly [number, number], top: number): Promise<{ bar: HTMLElement; pressed: DOMRect }> {
    const pressed = rect(left, right, top, top + 44);
    layout(pressed);
    deferredPost();
    const { host } = await mount(<Failed task={failed} row={null} />);
    await press(host, name);
    return { bar: theBar(host), pressed };
  }

  it("左邊的鈕在那一條的高度：貼底、兩顆左右對調", async () => {
    const { bar, pressed } = await pressAt("重新派工", LEFT, 698);
    expect(goKind(bar)).toBe("swapped");
    expect(overlaps(goRect(bar, pressed), pressed)).toBe(false);
  });

  it("右邊的鈕在內文中段：長在原地會蓋到它，改貼底", async () => {
    const { bar, pressed } = await pressAt("判定不做", RIGHT, 578);
    expect(goKind(bar)).toBe("fixed");
    expect(overlaps(goRect(bar, pressed), pressed)).toBe(false);
  });

  it("右邊的鈕在那一條的高度：貼底，照原稿的順序就不蓋到", async () => {
    const { bar, pressed } = await pressAt("判定不做", RIGHT, 698);
    expect(goKind(bar)).toBe("fixed");
    expect(overlaps(goRect(bar, pressed), pressed)).toBe(false);
  });

  // 成功後結果字變長會多一行，那一條往上長：現在沒蓋到、長高之後會蓋到的，一開始就對調，看到之後不再換邊。
  it("左邊的鈕在兩顆上方一行以內：一樣對調", async () => {
    const pressed = rect(...LEFT, 640, 684); // 兩顆在 688 起
    layout(pressed);
    deferredPost();
    const { host } = await mount(<MobileWontDoPage tasks={[wontDo()]} failure={null} number={7} />);
    await press(host, "關掉");
    expect(goKind(theBar(host))).toBe("swapped");
  });

  it("剛按的鈕離那一條很遠：順序照原稿", async () => {
    const pressed = rect(16, 74, 491, 535);
    layout(pressed);
    deferredPost();
    const { host } = await mount(<MobileWontDoPage tasks={[wontDo()]} failure={null} number={7} />);
    await press(host, "關掉");
    expect(goKind(theBar(host))).toBe("fixed");
  });

  it("對調的那一條用 row-reverse", () => {
    const css = readFileSync("src/web/mobile/mobile.css", "utf8");
    expect(css).toMatch(/\.m-shell \.next-bar\[data-swap="true"\] \.next-bar-btns,[^{]*\{[^}]*flex-direction:\s*row-reverse/);
  });
});

// 兩顆按鈕第一次出現時就決定好貼不貼底、誰在左誰在右，之後不改（#3177 退回）。
// jsdom 不排版：長在原地的那一條的上緣、結果字變長多出的高度、貼底那兩顆的上緣，測試中途可以改。
function scene(pressed: DOMRect, inlineTop: number): { top: number; grown: number; goTop: number } {
  const s = { top: inlineTop, grown: 0, goTop: 688 };
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
    const bar = this.closest<HTMLElement>(".next-bar");
    if (bar === null) return this.tagName === "BUTTON" ? pressed : rect(0, 0, 0, 0);
    const grown = bar.dataset.phase === "ok" ? s.grown : 0;
    if (this.classList.contains("next-bar-go")) {
      const kind = goKind(bar);
      const top = kind === "flow" ? s.top + 14 : s.goTop - grown;
      return rect(SPAN[kind][0], SPAN[kind][1], top, top + 44);
    }
    if (bar.dataset.flow !== "true") return rect(0, 390, 674 - grown, 788);
    // 清單還沒讀到的那一條少了下一筆那兩行與一顆按鈕，比較矮。
    const height = bar.querySelector(".next-bar-go") === null ? 100 : 147;
    return rect(29, 361, s.top, s.top + height + grown);
  });
  return s;
}
const side = (bar: HTMLElement): { flow: string | undefined; swap: string | undefined } => ({ flow: bar.dataset.flow, swap: bar.dataset.swap });

describe("兩顆按鈕第一次出現就決定好，之後不再改（#3177 退回）", () => {
  const failed = task(7, "分辨", "fac-triage");
  const verify = task(7, "驗證關卡", "fac-evidence", {
    pulls: [
      {
        number: 9,
        branch: "task/7",
        state: "open",
        ci: "success",
        head_sha: "sha9",
        risk_note: null,
        evidence: { body: "## 證據 — 9\n證據內文", at: SINCE, commit: "abc" },
        evidence_valid: true,
        impersonated_notes: [],
      },
    ],
  });
  const gate = (t: Task): ReactNode => <MobileGatePage kind="verify" tasks={[t]} failure={null} number={7} repo="o/r" />;

  it("剛送出時放得下、結果字變長後會掉出畫面：一開始就貼底", async () => {
    // 長在原地的底緣 736，多一行是 769，畫面高 768。一行 33 是 390 寬預覽量的。
    const s = scene(rect(29, 151, 589, 633), 589);
    const d = deferredPost();
    const { host } = await mount(<Failed task={failed} row={null} />);
    await press(host, "重新派工");
    const sent = side(theBar(host));
    expect(sent).toEqual({ flow: undefined, swap: undefined });
    s.grown = 33;
    await d.reply(true);
    expect(side(theBar(host))).toEqual(sent);
  });

  it("長在原地的：結果回來、位置變了、重畫，都不改貼底", async () => {
    const s = scene(rect(29, 151, 300, 344), 300);
    const d = deferredPost();
    const node = <Failed task={failed} row={null} />;
    const { host, rerender } = await mount(node);
    await press(host, "重新派工");
    expect(theBar(host).dataset.flow).toBe("true");
    s.top = 700; // 往下捲、內文變長
    await d.reply(true);
    await rerender(node);
    expect(theBar(host).dataset.flow).toBe("true");
  });

  it("貼底的：結果回來後就算會蓋到剛按的那顆的位置，左右也不換", async () => {
    const s = scene(rect(16, 74, 491, 535), 700);
    const d = deferredPost();
    const { host } = await mount(<MobileWontDoPage tasks={[wontDo()]} failure={null} number={7} />);
    await press(host, "關掉");
    const sent = side(theBar(host));
    expect(sent).toEqual({ flow: undefined, swap: undefined });
    s.goTop = 500;
    await d.reply(true);
    expect(side(theBar(host))).toEqual(sent);
  });

  it("清單比較晚讀完：從兩顆按鈕出現的那一刻算", async () => {
    const s = scene(rect(29, 151, 600, 644), 600); // 只有「留在這裡」時底緣 700，放得下
    const d = deferredPost();
    const node = <Failed task={failed} row={null} />;
    const { host, rerender } = await mount(node, [NEXT], "loading");
    await press(host, "重新派工");
    expect(theBar(host).dataset.flow).toBe("true");
    await rerender(node, "ready");
    const shown = side(theBar(host));
    expect(shown).toEqual({ flow: undefined, swap: undefined });
    s.grown = 24;
    await d.reply(true);
    expect(side(theBar(host))).toEqual(shown);
  });

  // 接手的那一條貼底時頁面多一段底部留白：同時在的話，長在原地的那一條量到的位置比實際高（預覽裡量到的）。
  it("按下去那一次重畫，接手的那一條不先畫出來，量到的是實際位置", async () => {
    const pressed = rect(29, 151, 620, 664);
    vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (this: HTMLElement) {
      const bar = this.closest<HTMLElement>(".next-bar");
      if (bar === null) return this.tagName === "BUTTON" ? pressed : rect(0, 0, 0, 0);
      const padded = document.querySelectorAll(".next-bar").length > 1;
      const top = bar.dataset.flow === "true" ? (padded ? 480 : 657) : 674;
      return this.classList.contains("next-bar-go") ? rect(236, 362, top + 14, top + 58) : rect(29, 361, top, top + 119);
    });
    deferredPost();
    const { host } = await mount(gate(verify));
    await press(host, "合併 PR");
    await press(host, "確定合併");
    expect(theBar(host).dataset.flow).toBeUndefined();
  });

  it("那一排卸掉由接手的那一條畫：「決定下一筆」還在右邊", async () => {
    scene(rect(29, 151, 300, 344), 300);
    const d = deferredPost();
    const { host, rerender } = await mount(gate(verify));
    await press(host, "合併 PR");
    await press(host, "確定合併");
    expect(theBar(host).dataset.flow).toBe("true"); // 長在原地的那一條「決定下一筆」在右
    await d.reply(true);
    await rerender(gate({ ...verify, state: "closed" } as Task));
    expect(side(theBar(host))).toEqual({ flow: undefined, swap: "true" }); // 貼底，仍在右
  });
});

// 手機任務頁的上線站一樣有兩排「重新派工」（需求 2.4）。
describe("手機上線失敗的兩排「重新派工」：同一時間只有一條", () => {
  const shipFailed = task(7, "上線", "fac-ready");
  const node = (
    <>
      <MobileStopped task={shipFailed} kind="failed" stationKey="ship" now={SINCE} />
      <Failed task={shipFailed} row={null} />
    </>
  );
  const STOPPED_ROW = '[data-part="rerun"]';
  const RUN_ROW = '[data-part="triage-buttons"]';

  for (const [name, pressed, other] of [
    ["按停下來那一塊", STOPPED_ROW, RUN_ROW],
    ["按執行紀錄那一排", RUN_ROW, STOPPED_ROW],
  ] as const) {
    it(name, async () => {
      deferredPost();
      const { host } = await mount(node);
      await press(host.querySelector(pressed)!, "重新派工");
      // 那一條在按的那一排的位置，那一排收掉；另一排照原樣看得到。
      expect(theBar(host).nextElementSibling!.querySelector(pressed)).not.toBeNull();
      expect(hidden(host.querySelector(pressed)!)).toBe(true);
      expect(hidden(host.querySelector(other)!)).toBe(false);
    });
  }
});

describe("手機決定頁：那一排卸掉之後接手的那一條貼底", () => {
  const verify = task(7, "驗證關卡", "fac-evidence", {
    pulls: [
      {
        number: 9,
        branch: "task/7",
        state: "open",
        ci: "success",
        head_sha: "sha9",
        risk_note: null,
        evidence: { body: "## 證據 — 9\n證據內文", at: SINCE, commit: "abc" },
        evidence_valid: true,
        impersonated_notes: [],
      },
    ],
  });
  const page = (tasks: Task[]): ReactNode => <MobileGatePage kind="verify" tasks={tasks} failure={null} number={7} repo="o/r" />;

  it("成功後這一筆離開關卡", async () => {
    const d = deferredPost();
    const { host, rerender } = await mount(page([verify]));
    await press(host, "合併 PR");
    await press(host, "確定合併");
    await d.reply(true);
    await rerender(page([{ ...verify, state: "closed" } as Task]));
    expect(theBar(host).dataset.flow).toBeUndefined();
  });
});

describe("手機回答頁的「改判」", () => {
  const asking = task(7, "待補充", "fac-needs-info");
  const node = <MobileAnswer task={asking} failure={null} number={7} />;

  it("親自決定的那一筆：出現同一條", async () => {
    deferredPost();
    const { host } = await mount(node, [asking, NEXT]);
    await press(host, "改判");
    expect(theBar(host).textContent).toContain("#101");
  });

  it("不在待決定清單裡：不出現", async () => {
    deferredPost();
    const { host } = await mount(node, [NEXT]);
    await press(host, "改判");
    expect(bars(host)).toHaveLength(0);
  });
});

describe("手機的不處理決定頁", () => {
  const page = (t: Task | null, number = 7): ReactNode => (
    <MobileWontDoPage tasks={t === null ? [] : [t]} failure={null} number={number} />
  );
  const box = (host: Element): HTMLTextAreaElement => host.querySelector<HTMLTextAreaElement>('textarea[aria-label="送回分辨的理由"]')!;

  it("由上到下：‹ 待決定、不處理與標題、判斷不做的理由、輸入框、關掉、送回分辨", async () => {
    deferredPost();
    const { host } = await mount(page(wontDo()));
    const back = host.querySelector<HTMLAnchorElement>("a.m-back")!;
    expect(back.textContent).toBe("‹ 待決定");
    expect(back.getAttribute("href")).toBe("#/m");
    const head = host.querySelector(".m-wontdo-head")!;
    expect(head.querySelector("small")!.textContent).toBe("不處理");
    expect(head.querySelector("h2")!.textContent).toContain("#7");
    expect(head.querySelector("h2")!.textContent).toContain("任務7");
    const why = [...host.querySelectorAll("h3")].find((h) => h.textContent === "判斷不做的理由")!;
    expect(host.textContent).toContain("超出範圍，不做。");
    const order = [back, head, why, box(host), button(host, "關掉")!, button(host, "送回分辨")!];
    order.slice(1).forEach((el, i) => expect(follows(order[i]!, el), `第 ${i + 1} 個順序`).toBe(true));
    expect(box(host).placeholder).toBe("送回分辨的理由（可不填）");
    // 輸入框與兩顆按鈕在底部那一塊
    for (const el of [box(host), button(host, "關掉")!, button(host, "送回分辨")!]) expect(el.closest(".m-wontdo-bar")).not.toBeNull();
  });

  it("沒有理由：寫「沒有寫理由」", async () => {
    const t = wontDo();
    const { host } = await mount(page({ ...t, line: { ...t.line, stations: [] } } as Task));
    expect(host.textContent).toContain("沒有寫理由");
  });

  for (const [name, t] of [
    ["換了狀態", task(7, "分辨", "fac-triage")],
    ["已關掉", { ...wontDo(), state: "closed" } as Task],
  ] as const) {
    it(`現在不是不處理（${name}）：寫一句並附回待決定`, async () => {
      const { host } = await mount(page(t));
      expect(host.textContent).toContain("這筆現在不在不處理");
      const home = [...host.querySelectorAll("a")].find((a) => a.textContent === "回待決定")!;
      expect(home.getAttribute("href")).toBe("#/m");
      expect(button(host, "關掉")).toBeUndefined();
    });
  }

  it("找不到任務、編號不合法、讀取失敗各寫各的", async () => {
    expect((await mount(page(null))).host.textContent).toContain("找不到任務 #7");
    expect((await mount(<MobileWontDoPage tasks={[]} failure={null} number={null} />)).host.textContent).toContain("任務編號不合法");
    expect((await mount(<MobileWontDoPage tasks={null} failure="壞掉" number={7} />)).host.textContent).toContain("讀取失敗：壞掉");
  });

  for (const [name, path] of [
    ["關掉", "/api/tasks/7/close"],
    ["送回分辨", "/api/tasks/7/retriage"],
  ] as const) {
    it(`按「${name}」：原地換成那一條`, async () => {
      const d = deferredPost();
      const { host } = await mount(page(wontDo()));
      await press(host, name);
      expect(d.sent.at(-1)!.url).toBe(path);
      const bar = theBar(host);
      expect(bar.textContent).toContain("已送出");
      expect(bar.textContent).toContain("#101");
      expect(bar.dataset.flow).toBeUndefined();
      expect(hidden(host.querySelector(".m-wontdo-bar")!)).toBe(true);
    });
  }

  it("送回分辨帶寫的理由；失敗時條收掉、理由還在、底部寫原因", async () => {
    const d = deferredPost();
    const { host } = await mount(page(wontDo()));
    await type(box(host), "其實要做");
    await press(host, "送回分辨");
    expect(d.sent.at(-1)!.body).toEqual({ seen: ["fac-wont-do"], reason: "其實要做" });
    await d.reply(false);
    expect(bars(host)).toHaveLength(0);
    expect(box(host).value).toBe("其實要做");
    expect(hidden(box(host))).toBe(false);
    expect(host.querySelector('.m-wontdo-bar [role="alert"]')!.textContent).toBe("送出失敗：壞了");
    expect(button(host, "送回分辨")!.disabled).toBe(false);
  });

  it("按「留在這裡」：底部只剩結果那一行，輸入框與兩顆按鈕都不回來", async () => {
    const d = deferredPost();
    const { host } = await mount(page(wontDo()));
    await press(host, "關掉");
    await press(host, "留在這裡");
    const bottom = (): HTMLElement => host.querySelector<HTMLElement>(".m-wontdo-bar")!;
    expect(bottom().textContent).toBe("已送出");
    await d.reply(true);
    expect(bottom().textContent).toBe("已關掉");
    expect(bottom().querySelectorAll("button, textarea")).toHaveLength(0);
  });

  it("成功後讀回新資料已經不是不處理：那一條還在", async () => {
    const d = deferredPost();
    const { host, rerender } = await mount(page(wontDo()));
    await press(host, "關掉");
    await d.reply(true);
    await rerender(page({ ...wontDo(), state: "closed" } as Task));
    await act(async () => reconcile([]));
    expect(theBar(host).textContent).toContain("已關掉");
    expect(host.textContent).toContain("這筆現在不在不處理");
  });

  it("網址與分頁列", () => {
    expect(parseRoute("#/m/wont-do/106")).toEqual({ page: "m-wont-do", number: 106, raw: "106" });
    expect(parseRoute("#/m/wont-do/abc")).toEqual({ page: "m-wont-do", number: null, raw: "abc" });
    expect(tabOf(parseRoute("#/m/wont-do/106"))).toBe("waiting");
  });

  it("首頁的不處理卡連到這一頁", async () => {
    const t = wontDo(106);
    const card = { ...t, line: { ...t.line, waiting: ["確認不做，關掉任務"], waiting_items: [{ kind: "other", text: "確認不做，關掉任務" }] } } as Task;
    const { host } = await mount(<MobileHome tasks={[card]} now="2026-01-10T00:00:00Z" failure={null} specs={[]} />);
    const link = host.querySelector<HTMLAnchorElement>("a.m-card")!;
    expect(link.getAttribute("href")).toBe("#/m/wont-do/106");
    expect(link.querySelector(".m-card-kind")!.textContent).toBe("不處理");
    expect(host.textContent).not.toContain("回電腦做");
  });

  it("輸入框與按鈕固定在分頁列上方，內容底部留白", () => {
    const css = readFileSync("src/web/mobile/mobile.css", "utf8");
    expect(css).toMatch(/\.m-shell \.m-wontdo-bar\s*\{[^}]*position:\s*fixed[^}]*bottom:\s*calc\(56px/);
    expect(css).toMatch(/\.m-main:has\(\.m-wontdo-bar\)\s*\{[^}]*padding-bottom/);
  });
});
