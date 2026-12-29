// @vitest-environment jsdom
// 產線圖與右側視窗的灰卡（specs/sent-card-map/design.md 第 6 節 B2）。「算不算已送出」的判定在 actions/heldCards.test.tsx。
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Box, GateSettings, Place, Relations, Task } from "../../shared/model.ts";
import { applyRerunQueued } from "../../shared/rerun-queued.ts";
import { clearSentDecisions, lockButton, OK_GIVE_UP_MS, settleButton, signatureOf } from "../actions/sentDecision.ts";
import { WithFeed } from "../feedback/WithFeed.tsx";
import { Providers } from "../Providers.tsx";
import { SubtaskProvider } from "../relations/SubtaskContext.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { WaitingList } from "../standing/WaitingList.tsx";
import { TriageButtons } from "../task/stations/TriageButtons.tsx";
import { RerunButton } from "../task/stopped/RerunButton.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { PipelineMap } from "./PipelineMap.tsx";
import { StationDrawer } from "./StationDrawer.tsx";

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
  // 框裡要排得下兩欄，三張卡才都畫得出來。
  Object.defineProperty(HTMLElement.prototype, "clientWidth", { configurable: true, get: () => 1000 });
});

afterEach(() => {
  clearSentDecisions();
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

const NOW = "2026-01-10T12:00:00Z";
const day = (n: number): string => `2026-01-0${n}T00:00:00Z`;

function task(n: number, over: Partial<Task> = {}, at: Partial<Place> = {}): Task {
  return {
    number: n,
    title: `任務 ${n}`,
    body: "",
    state: "open",
    status_labels: ["fac-needs-decision"],
    gate_labels: [],
    kind_labels: [],
    line: { stations: [], waiting: ["裁決"], waiting_items: [] },
    label_events: [],
    place: { box: "待裁決", state: "waiting", since: day(n % 10), stopped_from: "分辨", ...at },
    pulls: [],
    severity: { level: "major", labels: [], conflict: false },
    ...over,
  } as unknown as Task;
}

const rel = (o: Partial<Relations> = {}): Relations => ({
  status: "ok",
  parent: null,
  children: [],
  blocked_by: [],
  blocked_by_unlisted: [],
  blocks: [],
  mentioned_by: [],
  ...o,
});
const loaded = (tasks: Task[], over: Record<number, Relations> = {}): RelationsState => ({
  phase: "loaded",
  status: "ok",
  relations: { ...Object.fromEntries(tasks.map((t) => [t.number, rel()])), ...over },
});

const three = [1, 2, 3].map((n) => task(n));

const press = (t: Task, key = `${t.number}:x`): void => lockButton(key, t.number, signatureOf(t));
const finish = (t: Task, ok: boolean, key = `${t.number}:x`): void => settleButton(key, ok);

interface Mounted {
  host: HTMLElement;
  set: (tasks: Task[], extra?: ReactNode) => Promise<void>;
}

async function mount(tasks: Task[], opts: { drawer?: Box; relations?: Record<number, Relations>; extra?: ReactNode } = {}): Promise<Mounted> {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const set = async (next: Task[], extra: ReactNode = opts.extra): Promise<void> => {
    const relations = loaded(next, opts.relations);
    await act(async () => {
      root.render(
        <Providers>
          <WithFeed>
            <SubtaskProvider tasks={next} relations={relations}>
              {extra}
              <PipelineMap tasks={next} now={NOW} onPick={() => {}} relations={relations} />
              {opts.drawer === undefined ? null : <StationDrawer name={opts.drawer} tasks={next} now={NOW} relations={relations} onClose={() => {}} />}
            </SubtaskProvider>
          </WithFeed>
        </Providers>,
      );
    });
  };
  await set(tasks);
  return { host, set };
}

const box = (host: HTMLElement, name: Box = "待裁決"): HTMLElement => host.querySelector<HTMLElement>(`[data-box="${name}"]`)!;
const sub = (host: HTMLElement, name: Box = "待裁決"): string => box(host, name).querySelector(".box-count")!.textContent ?? "";
const noOf = (el: Element): string => el.querySelector(".mc-no, .task-no")!.textContent!;
const order = (host: HTMLElement, name: Box = "待裁決"): string[] => [...box(host, name).querySelectorAll(".map-card")].map(noOf);
const card = (host: HTMLElement, n: number): HTMLElement => [...host.querySelectorAll<HTMLElement>(".map-card")].find((c) => noOf(c) === `#${n}`)!;
// 視窗掛在 body 底下，不在 host 裡。
const drawerCards = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(".station-drawer .station-card")];
const drawerCard = (n: number): HTMLElement => drawerCards().find((c) => noOf(c) === `#${n}`)!;
const gray = (el: HTMLElement): boolean => el.matches("[data-sent][aria-disabled='true']");
const reachable = (el: HTMLElement): boolean => el.matches("a, button, [tabindex]") || el.querySelector("a, button, input, [tabindex]") !== null;

describe("產線圖的灰卡", () => {
  it("送出：灰卡沒有連結與按鈕、位置不動、只畫編號、已送出與標題", async () => {
    const { host } = await mount(three);
    expect(order(host)).toEqual(["#1", "#2", "#3"]);
    expect(card(host, 1).querySelector(".mc-age, .mc-source")).not.toBeNull();
    await act(async () => press(three[0]!));
    expect(order(host)).toEqual(["#1", "#2", "#3"]);
    const off = card(host, 1);
    expect(off.tagName).toBe("DIV");
    expect(off.matches(".map-card.map-card-sent.bar-major")).toBe(true);
    expect(gray(off)).toBe(true);
    expect(reachable(off)).toBe(false);
    expect(off.querySelector(".state-glyph")).not.toBeNull();
    expect(off.textContent).toBe("#1已送出任務 1");
    expect(off.querySelector(".mc-age, .mc-source, .mc-waiting-line, .mc-block, .mc-stage")).toBeNull();
    // 別張照舊。
    expect(card(host, 2).tagName).toBe("A");
  });

  it("子任務：多一段 of #N（一般的字），沒有家族按鈕", async () => {
    const tasks = [task(100, {}, { box: "規格", state: "queued" }), task(101, { title: "demo-x 子任務 2：清單" })];
    const { host } = await mount(tasks, { relations: { 101: rel({ parent: 100 }), 100: rel({ children: [101] }) } });
    expect(card(host, 101).querySelector(".fam-btn")).not.toBeNull();
    await act(async () => press(tasks[1]!));
    const off = card(host, 101);
    expect(off.textContent).toBe("#101of #100已送出清單");
    expect(reachable(off)).toBe(false);
  });

  it("框標題的「N 筆等你」扣掉灰卡；扣到 0 寫「N 筆」，框不再是等廠主的樣子；失敗後都恢復", async () => {
    const { host } = await mount(three);
    expect(sub(host)).toBe("3 筆等你");
    await act(async () => press(three[0]!));
    expect(sub(host)).toBe("2 筆等你");
    await act(async () => {
      press(three[1]!);
      press(three[2]!);
    });
    expect(sub(host)).toBe("3 筆");
    expect(box(host).classList.contains("has-waiting")).toBe(false);
    await act(async () => finish(three[0]!, false));
    expect(sub(host)).toBe("1 筆等你");
    expect(box(host).classList.contains("has-waiting")).toBe(true);
    expect(card(host, 1).tagName).toBe("A");
    expect(card(host, 1).querySelector(".mc-age")).not.toBeNull();
    expect(card(host, 2).matches(".map-card-sent")).toBe(true);
  });

  it("成功後讀到舊資料維持灰；讀到新資料換到新的站", async () => {
    const { host, set } = await mount(three);
    await act(async () => press(three[0]!));
    await act(async () => finish(three[0]!, true));
    expect(gray(card(host, 1))).toBe(true);
    await set([...three]);
    expect(gray(card(host, 1))).toBe(true);
    await set([task(1, { status_labels: ["fac-triage"] }, { box: "分辨", state: "queued", since: day(9) }), ...three.slice(1)]);
    expect(order(host, "分辨")).toEqual(["#1"]);
    expect(card(host, 1).tagName).toBe("A");
    expect(card(host, 1).matches(".map-card-sent")).toBe(false);
  });

  it("成功後讀到新資料、留在原站：恢復原本的樣子", async () => {
    const { host, set } = await mount(three);
    await act(async () => press(three[0]!));
    await act(async () => finish(three[0]!, true));
    expect(gray(card(host, 1))).toBe(true);
    await set([task(1, {}, { since: day(9) }), ...three.slice(1)]);
    expect(card(host, 1).tagName).toBe("A");
    expect(sub(host)).toBe("3 筆等你");
  });

  it("合併送進佇列後畫「合併中」，不是灰卡", async () => {
    const before = task(1, { status_labels: ["fac-evidence"] }, { box: "驗證關卡" });
    const { host, set } = await mount([before]);
    await act(async () => press(before, "1:merge:9"));
    await act(async () => finish(before, true, "1:merge:9"));
    expect(gray(card(host, 1))).toBe(true);
    const queued = task(1, { status_labels: ["fac-evidence"], pulls: [{ number: 9, state: "open", queue: { position: 1, state: "QUEUED" } }] as never }, { box: "驗證關卡", state: "queued" });
    await set([queued]);
    expect(card(host, 1).matches(".map-card-sent")).toBe(false);
    expect(card(host, 1).textContent).toContain("合併中");
  });

  it("圖上多停一下的卡照真實的任務判，不照補顯示的那一份", async () => {
    const before = task(1, { status_labels: ["fac-ready"] }, { box: "實作", state: "queued" });
    const { host, set } = await mount([before]);
    // 換站而且看得到那一站跑過一輪：圖上讓它在原站多停一下（useRunHold）。
    const line = { stations: [{ station: "實作", trace: { rounds: [{ started_at: day(2) }] } }], waiting: [], waiting_items: [] };
    const moved = task(1, { status_labels: ["fac-needs-decision"], line: line as never }, { box: "審查", state: "queued", since: day(9) });
    await set([moved]);
    expect(order(host, "實作")).toEqual(["#1"]);
    await act(async () => press(moved));
    expect(gray(card(host, 1))).toBe(true);
  });

  it("停下來那一列按「重新派工」：卡變灰", async () => {
    const stopped = task(1, { status_labels: [], dispatch_stopped: { reason: "工人失敗" } as never }, { box: "實作" });
    const { host } = await mount([stopped], { extra: <TriageButtons task={stopped} scene="failed" onDone={() => {}} /> });
    let release: () => void = () => {};
    vi.stubGlobal("fetch", () => new Promise<Response>((r) => (release = () => r(new Response(JSON.stringify({ ok: true }))))));
    await act(async () => [...host.querySelectorAll("button")].find((b) => b.textContent === "重新派工")!.click());
    expect(gray(card(host, 1))).toBe(true);
    await act(async () => release());
    await act(async () => {});
    expect(gray(card(host, 1))).toBe(true);
  });

  it("停下來那一頁的「重新派工」鈕：產線圖與右側視窗的卡變灰", async () => {
    const stopped = task(1, { status_labels: [], dispatch_stopped: { reason: "工人失敗" } as never }, { box: "實作" });
    const { host } = await mount([stopped], { drawer: "實作", extra: <RerunButton task={stopped} station="實作" /> });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true }))));
    expect([gray(card(host, 1)), gray(drawerCard(1))]).toEqual([false, false]);
    await act(async () => host.querySelector<HTMLButtonElement>('[data-part="rerun"] button')!.click());
    await act(async () => {});
    expect([gray(card(host, 1)), gray(drawerCard(1))]).toEqual([true, true]);
  });
});

// 重新派工已送出（specs/next-decision-all-sends/design.md 第 6 節 E）：看任務上的標籤，不看按鈕鎖。
describe("重新派工的灰卡", () => {
  const settings = { rerun_label: "fac-gate-rerun" } as unknown as GateSettings;
  // 停下來而且第三行寫「工人失敗，看留言」的那一筆。
  const stopped = task(
    1,
    { status_labels: ["fac-ready"], dispatch_stopped: { reason: "工人失敗" } as never, waiting_note: { code: "worker-failed", reason: "工人失敗", human: false } as never },
    { box: "實作" },
  );
  const labelled = (): Task => applyRerunQueued([{ ...stopped, gate_labels: ["fac-gate-rerun"] }], settings)[0]!;
  const both = (): HTMLElement[] => [card(document.body, 1), drawerCard(1)];

  it("帶 rerun_queued：兩處都是灰卡、寫「已送出」、沒有第三行、沒有連結", async () => {
    const { set } = await mount([stopped], { drawer: "實作" });
    expect(card(document.body, 1).querySelector(".mc-waiting-line")).not.toBeNull();
    expect(both().map(gray)).toEqual([false, false]);
    await set([labelled()]);
    expect(both().map(gray)).toEqual([true, true]);
    expect(both().map((el) => el.textContent)).toEqual(["#1已送出任務 1", "#1已送出任務 1"]);
    expect(both().map(reachable)).toEqual([false, false]);
    expect(card(document.body, 1).matches(".map-card.map-card-sent")).toBe(true);
    expect(drawerCard(1).matches(".station-card.station-card-sent")).toBe(true);
  });

  it("待決定列表：送出中是灰卡，成功就拿掉，讀到標籤也不回來", async () => {
    const row = (): HTMLElement | null => document.querySelector<HTMLElement>(".waiting-card");
    const list = (t: Task): ReactNode => (
      <>
        <RerunButton task={stopped} station="實作" />
        <WaitingList tasks={[t]} now={NOW} />
      </>
    );
    const { set } = await mount([stopped], { extra: list(stopped) });
    let release: () => void = () => {};
    vi.stubGlobal("fetch", () => new Promise<Response>((r) => (release = () => r(new Response(JSON.stringify({ ok: true }))))));
    await act(async () => document.querySelector<HTMLButtonElement>('[data-part="rerun"] button')!.click());
    expect(row()?.matches(".waiting-card-sent")).toBe(true);
    await act(async () => release());
    await act(async () => {});
    expect(row()).toBeNull();
    await set([labelled()], list(labelled()));
    expect(row()).toBeNull();
  });

  it("按下去、成功、讀到標籤、超過 120 秒：兩處一路是灰的；標籤撕掉後恢復", async () => {
    vi.useFakeTimers();
    try {
      const { set } = await mount([stopped], { drawer: "實作", extra: <RerunButton task={stopped} station="實作" /> });
      vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true }))));
      await act(async () => document.querySelector<HTMLButtonElement>('[data-part="rerun"] button')!.click());
      await act(async () => {});
      expect(both().map(gray)).toEqual([true, true]);
      await set([labelled()]);
      expect(both().map(gray)).toEqual([true, true]);
      await act(async () => vi.advanceTimersByTime(OK_GIVE_UP_MS + 1000));
      await set([labelled()]);
      expect(both().map(gray)).toEqual([true, true]);
      await set([task(1, { status_labels: ["fac-needs-decision"] }, { box: "實作", since: day(9) })]);
      expect(both().map(gray)).toEqual([false, false]);
    } finally {
      cleanupTestRoots();
      vi.useRealTimers();
    }
  });
});

describe("右側視窗的灰卡", () => {
  it("跟產線圖的卡同時變灰、鍵盤選不到、失敗一起恢復；視窗標題的筆數照舊", async () => {
    await mount(three, { drawer: "待裁決" });
    const host = document.body;
    expect(drawerCard(1).querySelector("a.sc-main")).not.toBeNull();
    await act(async () => press(three[0]!));
    const off = drawerCard(1);
    expect(off.matches(".station-card.station-card-sent.bar-major")).toBe(true);
    expect([gray(off), gray(card(host, 1))]).toEqual([true, true]);
    expect(reachable(off)).toBe(false);
    expect(off.querySelector(".state-glyph")).not.toBeNull();
    expect(off.textContent).toBe("#1已送出任務 1");
    expect(drawerCards().map(noOf)).toEqual(["#1", "#2", "#3"]);
    expect(document.querySelector(".sd-count")!.textContent).toBe("3 筆");
    await act(async () => finish(three[0]!, false));
    expect([drawerCard(1).querySelector("a.sc-main") !== null, gray(drawerCard(1)), card(host, 1).tagName]).toEqual([true, false, "A"]);
  });

  it("子任務的「主任務」那一行是一般的字", async () => {
    const tasks = [task(100, { title: "主線" }, { box: "規格", state: "queued" }), task(101, { title: "demo-x 子任務 2：清單" })];
    await mount(tasks, { drawer: "待裁決", relations: { 101: rel({ parent: 100 }) } });
    await act(async () => press(tasks[1]!));
    const off = drawerCard(101);
    expect(off.querySelector('[data-fact="parent"]')!.textContent).toBe("主任務#100 主線");
    expect(reachable(off)).toBe(false);
    expect(off.textContent).toBe("#101已送出清單主任務#100 主線");
  });
});
