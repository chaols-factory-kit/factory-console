// @vitest-environment jsdom
// 任務頁的「決定模式」那一列與只能看的視窗（specs/task-decide-mode/tasks.md 第 5 項）。
import { act, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import { flushSync } from "react-dom";
import { readFileSync } from "node:fs";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventResult, GateChild, GateFacts, GateSettings, GateStateResponse, Task } from "../../../shared/model.ts";
import { Providers } from "../../Providers.tsx";
import type { RelationsState, RelationView } from "../../relations/useRelations.ts";
import { GateSettingsContext, GateSettingsFailedContext } from "../../settings/GateSettingsContext.tsx";
import { all, PRESETS, settings, stubMatchMedia, task as mkTask } from "../../settings/gateTestKit.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { MobileTask } from "../../mobile/MobileTask.tsx";
import { InfoRail } from "../InfoRail.tsx";

beforeAll(() => {
  stubMatchMedia();
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

// ── 假的關卡狀態路由 ──────────────────────────────────────────────────────
let urls: string[] = [];
let answer: GateStateResponse | "fail" = { ok: false, reason: "沒有準備回應" };
// 儲存的路由收到什麼、回什麼。
let posts: { url: string; body: unknown }[] = [];
let postAnswer: () => Promise<EventResult> = async () => ({ ok: true });

const facts = (over: Partial<GateFacts> = {}): GateFacts => ({
  number: 7,
  state: "open",
  status: "fac-needs-spec",
  gate_labels: [],
  major: false,
  running: false,
  queue: "no",
  pull: "none",
  spec: "none",
  review_passed: false,
  nothing_to_see: false,
  ...over,
});

const response = (over: Partial<Extract<GateStateResponse, { ok: true }>> = {}): GateStateResponse => ({
  ok: true,
  settings: settings(),
  task: facts(),
  parent: null,
  children: [],
  ...over,
});

const spec = (approvals: Record<string, { generated: boolean; approved: boolean }>, preapproved = false): GateFacts["spec"] => ({
  approvals,
  preapproved,
  hold: false,
  has_ui: false,
});

let root: Root;

beforeEach(() => {
  urls = [];
  answer = response();
  posts = [];
  postAnswer = async () => ({ ok: true });
  window.history.replaceState(null, "", "/");
  vi.stubGlobal("fetch", async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    if (init?.method === "POST") {
      posts.push({ url, body: JSON.parse(String(init.body)) });
      return new Response(JSON.stringify(await postAnswer()));
    }
    if (url.includes("/gate-state")) {
      urls.push(url);
      return answer === "fail" ? new Response("壞了", { status: 500 }) : new Response(JSON.stringify(answer));
    }
    return new Response("沒有預備回應", { status: 404 });
  });
});

afterEach(() => {
  // 先卸載再換回真的計時器：反過來的話，卸載時會把假的 setTimeout 放回 window，後面的測試永遠等不到。
  const left = cleanupTestRoots();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  expect(left, "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

const okRelation = (parent: number | null = null): RelationView =>
  ({ status: "ok", parent, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [] }) as RelationView;

const loaded = (r: Record<number, RelationView>): RelationsState => ({ phase: "loaded", status: "ok", relations: r }) as RelationsState;

interface Mounted {
  host: HTMLElement;
  rerender: (t: Task) => Promise<void>;
}

async function mount(
  t: Task,
  opts: { settings?: GateSettings | null; failed?: boolean; parent?: Task; relations?: RelationsState; mobile?: boolean } = {},
): Promise<Mounted> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  const relation = okRelation(opts.parent?.number ?? null);
  const relations = opts.relations ?? loaded({ [t.number]: relation });
  const value = opts.settings === undefined ? settings() : opts.settings;
  const render = async (next: Task): Promise<void> => {
    const tasks = opts.parent === undefined ? [next] : [next, opts.parent];
    const body: ReactNode = opts.mobile ? (
      <MobileTask tasks={tasks} number={next.number} raw={String(next.number)} failure={null} relations={relations} relation={relation} repo="o/r" specs={[]} now="2026-01-10T09:30:00Z" onRetry={() => {}} />
    ) : (
      <InfoRail task={next} tasks={tasks} relation={relation} relations={relations} queueCache={{ current: null }} />
    );
    await act(async () => {
      root.render(
        <Providers>
          <GateSettingsFailedContext.Provider value={opts.failed === true}>
            <GateSettingsContext.Provider value={value}>{body}</GateSettingsContext.Provider>
          </GateSettingsFailedContext.Provider>
        </Providers>,
      );
    });
  };
  await render(t);
  return { host, rerender: render };
}

const rail = (over: Partial<Task> = {}): Task => mkTask(7, { decisions: [], line: { waiting: [], waiting_items: [], stations: [], edges: [], current: "實作", previous_state: null, anomaly: false, anomaly_reasons: [], unknown_labels: [] }, ...over } as Partial<Task>);

const valueCell = (host: HTMLElement): HTMLElement => host.querySelector<HTMLElement>('dd[data-gate-mode]')!;
const trigger = (host: HTMLElement): HTMLButtonElement => valueCell(host).querySelector<HTMLButtonElement>("button")!;
const sourceText = (host: HTMLElement): string | null => valueCell(host).querySelector("[data-gate-source]")?.textContent ?? null;
const panel = (): HTMLElement | null => document.querySelector<HTMLElement>('[data-part="gate-mode-panel"]');
const gateRow = (id: string): HTMLElement => panel()!.querySelector<HTMLElement>(`[data-gate="${id}"]`)!;
const hasControl = (id: string): boolean => gateRow(id).querySelector("input") !== null;
const open = async (host: HTMLElement): Promise<void> => {
  await act(async () => trigger(host).click());
  await act(async () => {});
};

describe("決定模式那一列", () => {
  it("接在「誰處理」下面，值是模式名稱加向下箭頭", async () => {
    const { host } = await mount(rail());
    const labels = [...host.querySelectorAll('[data-info="task"] dt')].map((d) => d.textContent);
    expect(labels.indexOf("決定模式")).toBe(labels.indexOf("誰處理") + 1);
    expect(trigger(host).querySelector(".chip")!.textContent).toBe("工程師");
    expect(trigger(host).querySelector("svg")).not.toBeNull();
  });

  it("沒有另外設寫「照預設」", async () => {
    const { host } = await mount(rail());
    expect(sourceText(host)).toBe("照預設");
  });

  it("自己帶了設定寫「這筆另外設」", async () => {
    const { host } = await mount(rail({ gate_labels: ["fac-gate-autopilot"] }));
    expect(trigger(host).textContent).toBe("autopilot");
    expect(sourceText(host)).toBe("這筆另外設");
  });

  it("子任務沒有自己設而主任務設了，寫「沿用 #主任務」", async () => {
    const { host } = await mount(rail(), { parent: mkTask(3, { gate_labels: ["fac-gate-autopilot"] }) });
    expect(trigger(host).textContent).toBe("autopilot");
    expect(sourceText(host)).toBe("沿用 #3");
  });

  it("組合不是任何一個模式寫「自訂」", async () => {
    const { host } = await mount(rail({ gate_labels: ["fac-gate-verify-auto"] }));
    expect(trigger(host).textContent).toBe("自訂");
  });

  it("設定還沒讀到寫「讀取中」，不寫來源", async () => {
    const { host } = await mount(rail(), { settings: null });
    expect(trigger(host).textContent).toBe("讀取中");
    expect(sourceText(host)).toBeNull();
  });

  it.each([
    ["設定讀不懂", { settings: settings({ status: "unreadable", error: "壞了", presets: [], gates: [], cells: {}, task_default: {} }) }],
    ["設定讀取失敗", { settings: null, failed: true }],
  ])("%s寫「讀不到」，不寫名稱與來源", async (_name, opts) => {
    const { host } = await mount(rail({ gate_labels: ["fac-gate-autopilot"] }), opts);
    expect(trigger(host).textContent).toBe("讀不到");
    expect(sourceText(host)).toBeNull();
  });

  it("讀不到主任務、自己的逐關標籤不滿五格：寫「讀不到」", async () => {
    const relations: RelationsState = { phase: "failed" } as RelationsState;
    const { host } = await mount(rail(), { relations });
    expect(trigger(host).textContent).toBe("讀不到");
    expect(sourceText(host)).toBeNull();
  });

  it("讀不到主任務、五格逐關標籤都有：照寫", async () => {
    const relations: RelationsState = { phase: "failed" } as RelationsState;
    const gate_labels = ["requirements", "design", "tasks", "review", "verify"].map((id) => `fac-gate-${id}-auto`);
    const { host } = await mount(rail({ gate_labels }), { relations });
    expect(trigger(host).textContent).toBe("autopilot");
    expect(sourceText(host)).toBe("這筆另外設");
  });
});

describe("讀關卡狀態的請求", () => {
  it("沒打開不讀；打開讀一次；開著 60 秒、資料沒變不再讀", async () => {
    vi.useFakeTimers();
    const { host, rerender } = await mount(rail());
    expect(urls).toEqual([]);
    await act(async () => trigger(host).click());
    await act(async () => vi.advanceTimersByTimeAsync(60_000));
    await rerender(rail());
    await act(async () => vi.advanceTimersByTimeAsync(1_000));
    expect(urls).toEqual(["/api/tasks/7/gate-state"]);
  });

  it("開著的時候這一筆的關卡標籤變了，重讀一次", async () => {
    const { host, rerender } = await mount(rail());
    await open(host);
    await rerender(rail({ gate_labels: ["fac-gate-autopilot"] }));
    await act(async () => {});
    expect(urls.length).toBe(2);
  });

  it("頁面網址的 seed-factory 帶給讀狀態的請求", async () => {
    window.history.replaceState(null, "", "/?seed-factory=preset&seed-tasks=1");
    const { host } = await mount(rail());
    await open(host);
    expect(urls).toEqual(["/api/tasks/7/gate-state?seed-factory=preset"]);
  });

  it("讀取失敗寫原因", async () => {
    answer = "fail";
    const { host } = await mount(rail());
    await open(host);
    expect(panel()!.textContent).toContain("讀不到關卡狀態：HTTP 500");
  });

  it("路由回讀不到就寫它的原因", async () => {
    answer = { ok: false, reason: "找不到任務 #7" };
    const { host } = await mount(rail());
    await open(host);
    expect(panel()!.textContent).toContain("讀不到關卡狀態：找不到任務 #7");
  });
});

describe("視窗", () => {
  it("由上到下：標題、來源、模式、五關、儲存那一列", async () => {
    const { host } = await mount(rail());
    await open(host);
    const all_ = [...panel()!.querySelectorAll("h3, [aria-label='來源'], [aria-label='模式'], [data-gate], [data-part='gate-save']")];
    expect(all_.map((e) => e.getAttribute("data-gate") ?? e.getAttribute("data-part") ?? e.getAttribute("aria-label") ?? e.textContent)).toEqual([
      "決定模式", "來源", "模式", "requirements", "design", "tasks", "review", "verify", "gate-save",
    ]);
    expect(panel()!.querySelector('[aria-label="說明：決定模式"]')).not.toBeNull();
    expect(panel()!.querySelector("[aria-label='來源']")!.textContent).toBe("照預設這筆另外設");
    const inputs = [...panel()!.querySelectorAll("input")];
    expect(inputs.length).toBeGreaterThan(0);
    expect(inputs.every((i) => !i.disabled)).toBe(true);
    expect([...panel()!.querySelectorAll("[data-part='gate-save'] button")].map((b) => b.textContent)).toEqual(["還原", "儲存"]);
    expect(panel()!.textContent).not.toContain("任務已經關掉");
  });

  it("來源選中的那一段跟著這一筆有沒有另外設", async () => {
    answer = response({ task: facts({ gate_labels: ["fac-gate-autopilot"] }) });
    const { host } = await mount(rail({ gate_labels: ["fac-gate-autopilot"] }));
    await open(host);
    const checked = panel()!.querySelector<HTMLInputElement>("[aria-label='來源'] input:checked")!;
    expect(checked.value).toBe("own");
  });

  it("組合不是任何一個模式：標題旁寫「自訂」", async () => {
    answer = response({ task: facts({ gate_labels: ["fac-gate-verify-auto"] }) });
    const { host } = await mount(rail({ gate_labels: ["fac-gate-verify-auto"] }));
    await open(host);
    expect(panel()!.querySelector(".settings-custom")!.textContent).toBe("自訂");
  });

  it("還沒到：有開關、沒有多寫的字", async () => {
    const { host } = await mount(rail());
    await open(host);
    for (const id of ["requirements", "design", "tasks", "review", "verify"]) {
      expect(hasControl(id), id).toBe(true);
      expect(gateRow(id).querySelector("[data-gate-state]"), id).toBeNull();
    }
  });

  it("正在等你：寫字加開關", async () => {
    answer = response({ task: facts({ status: "fac-evidence", pull: "open", review_passed: true }) });
    const { host } = await mount(rail());
    await open(host);
    expect(gateRow("verify").textContent).toContain("正在等你");
    expect(hasControl("verify")).toBe(true);
    expect(gateRow("review").textContent).toContain("這一輪過了");
    expect(hasControl("review")).toBe(false);
    expect(gateRow("design").textContent).toContain("不寫規格，不會停");
    expect(hasControl("design")).toBe(false);
  });

  it("已經過了、已經先核准", async () => {
    const one = { generated: true, approved: true };
    answer = response({ task: facts({ spec: spec({ requirements: one }) }) });
    const a = await mount(rail());
    await open(a.host);
    expect(gateRow("requirements").textContent).toContain("已經過了");
    expect(hasControl("requirements")).toBe(false);
    cleanupTestRoots();
    document.body.innerHTML = "";

    answer = response({ task: facts({ spec: spec({ requirements: one }, true) }) });
    const b = await mount(rail());
    await open(b.host);
    expect(gateRow("design").textContent).toContain("已經先核准，不會停");
    expect(hasControl("design")).toBe(false);
    expect(hasControl("verify")).toBe(true);
  });

  it("排進合併：五關都沒有開關，驗證寫「已排進合併，不會停」", async () => {
    answer = response({ task: facts({ status: "fac-evidence", pull: "open", queue: "queued" }) });
    const { host } = await mount(rail());
    await open(host);
    for (const id of ["requirements", "design", "tasks", "review", "verify"]) expect(hasControl(id), id).toBe(false);
    expect(gateRow("verify").textContent).toContain("已排進合併，不會停");
    expect(gateRow("review").textContent).toContain("這一輪過了");
  });

  it("排進合併而規格檔還沒寫核准：規格寫「已經過了」", async () => {
    answer = response({ task: facts({ pull: "open", queue: "queued", spec: spec({}) }) });
    const { host } = await mount(rail());
    await open(host);
    expect(gateRow("design").textContent).toContain("已經過了");
    expect(hasControl("design")).toBe(false);
  });

  it("PR 合併了：五關都沒有開關，驗證寫「已經過了」", async () => {
    answer = response({ task: facts({ pull: "merged" }) });
    const { host } = await mount(rail());
    await open(host);
    for (const id of ["requirements", "design", "tasks", "review", "verify"]) expect(hasControl(id), id).toBe(false);
    expect(gateRow("verify").textContent).toContain("已經過了");
  });

  it("子任務：來源第一段是「沿用主任務」，規格三列寫「已經過了」", async () => {
    answer = response({ parent: { number: 3, gate_labels: ["fac-gate-autopilot"] } });
    const { host } = await mount(rail(), { parent: mkTask(3, { gate_labels: ["fac-gate-autopilot"] }) });
    await open(host);
    expect(panel()!.querySelector("[aria-label='來源']")!.textContent).toBe("沿用主任務這筆另外設");
    for (const id of ["requirements", "design", "tasks"]) {
      expect(gateRow(id).textContent).toContain("已經過了");
      expect(hasControl(id)).toBe(false);
    }
  });

  it("有還開著的子任務：審查與驗證有開關，寫明只套用在沒有另外設的子任務", async () => {
    const child = { ...facts({ number: 8 }), title: "子" } as GateChild;
    answer = response({ task: facts({ pull: "merged" }), children: [child] });
    const { host } = await mount(rail());
    await open(host);
    expect(hasControl("review")).toBe(true);
    expect(hasControl("verify")).toBe(true);
    expect(hasControl("design")).toBe(false);
    expect(panel()!.textContent).toContain("審查與驗證只套用在沒有另外設的子任務。");
  });

  it("沒有子任務就不寫那一句", async () => {
    const { host } = await mount(rail());
    await open(host);
    expect(panel()!.textContent).not.toContain("子任務");
  });

  it("已關掉：只能看，寫原因，還沒過的關寫值不畫開關", async () => {
    answer = response({ task: facts({ state: "closed", status: "fac-evidence", spec: spec({ requirements: { generated: true, approved: true } }) }) });
    const { host } = await mount(rail({ state: "closed" }));
    await open(host);
    expect(panel()!.textContent).toContain("任務已經關掉，不能改。");
    for (const id of ["requirements", "design", "tasks", "review", "verify"]) expect(hasControl(id), id).toBe(false);
    expect(gateRow("verify").textContent).toContain("人決定");
    expect(gateRow("verify").textContent).not.toContain("正在等你");
    expect([...panel()!.querySelectorAll("input")].every((i) => i.disabled)).toBe(true);
    expect(panel()!.querySelector("[data-part='gate-save']")).toBeNull();
  });

  // 原稿「已關掉」：合併過的那一輪審查寫「這一輪過了」，不是「已經過了」。
  it("已關掉而 PR 合併了：審查列寫「這一輪過了」，驗證列寫「已經過了」", async () => {
    answer = response({ task: facts({ state: "closed", pull: "merged" }) });
    const { host } = await mount(rail({ state: "closed" }));
    await open(host);
    expect(gateRow("review").textContent).toContain("這一輪過了");
    expect(gateRow("verify").textContent).toContain("已經過了");
  });

  it("設定讀不到：視窗只寫那一句，不發請求", async () => {
    const broken = settings({ status: "unreadable", error: "壞了", presets: [], gates: [], cells: {}, task_default: {} });
    const { host } = await mount(rail(), { settings: broken });
    await open(host);
    expect(panel()!.textContent).toBe("決定模式讀不到這座工廠的設定，不知道這一筆會停在哪幾關。");
    expect(panel()!.querySelector("input")).toBeNull();
    expect(urls).toEqual([]);
  });

  it("路由讀到的設定是壞的：一樣只寫那一句", async () => {
    answer = response({ settings: settings({ status: "unreadable", presets: [], gates: [], cells: {}, task_default: {} }) });
    const { host } = await mount(rail());
    await open(host);
    expect(panel()!.textContent).toBe("決定模式讀不到這座工廠的設定，不知道這一筆會停在哪幾關。");
  });

  it("讀不到主任務：不寫「照預設」與模式名稱", async () => {
    answer = response({ parent: "unreadable" });
    const { host } = await mount(rail());
    await open(host);
    expect(panel()!.textContent).toBe("決定模式讀不到主任務，不知道這一筆會停在哪幾關。");
  });

  it("關卡標籤讀不懂：寫出來", async () => {
    const gate_labels = ["fac-gate-verify-auto", "fac-gate-verify-stop"];
    answer = response({ task: facts({ gate_labels }) });
    const { host } = await mount(rail({ gate_labels }));
    await open(host);
    expect(panel()!.textContent).toContain("關卡標籤讀不懂，五關都停。同一格有兩個值");
  });

  it("按 Esc、點外面會關掉；點視窗裡面不會", async () => {
    const { host } = await mount(rail());
    await open(host);
    await act(async () => panel()!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })));
    expect(panel()).not.toBeNull();
    await act(async () => document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })));
    expect(panel()).toBeNull();

    await open(host);
    const outer = vi.fn();
    document.addEventListener("keydown", outer);
    await act(async () => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    document.removeEventListener("keydown", outer);
    expect(panel()).toBeNull();
    // 只關視窗：不再傳給外面（任務抽屜也收 Esc）。
    expect(outer).not.toHaveBeenCalled();
  });

  it("頁面上有沒打開的視窗留下的空外框，Esc 照樣關得掉", async () => {
    const { host } = await mount(rail());
    const shell = document.createElement("div");
    shell.className = "mantine-Modal-root";
    document.body.append(shell);
    await open(host);
    await act(async () => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(panel()).toBeNull();
  });

  it("再按一次值就關掉；重開重讀", async () => {
    const { host } = await mount(rail());
    await open(host);
    await act(async () => trigger(host).click());
    expect(panel()).toBeNull();
    await open(host);
    expect(urls.length).toBe(2);
  });

  it("問號開的說明視窗裡點、按一次 Esc 只關說明；再按一次才關決定模式", async () => {
    const { host } = await mount(rail());
    await open(host);
    await act(async () => panel()!.querySelector<HTMLButtonElement>('[aria-label="說明：決定模式"]')!.click());
    await act(async () => {});
    const help = document.querySelector(".mantine-Modal-root")!;
    expect(help).not.toBeNull();
    await act(async () => help.querySelector("h2")!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })));
    expect(panel()).not.toBeNull();

    // 真的按鍵：兩個監聽之間 React 就把說明拆掉了。測試裡派的事件不會，這裡在後面掛一個監聽替它做。
    const flush = (): void => flushSync(() => {});
    window.addEventListener("keydown", flush, true);
    await act(async () => help.querySelector("h2")!.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    window.removeEventListener("keydown", flush, true);
    expect(document.querySelector('.mantine-Modal-root [role="dialog"]')).toBeNull();
    expect(panel()).not.toBeNull();

    await act(async () => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(panel()).toBeNull();
  });

  it("模式名稱照設定的套餐", async () => {
    const pm = { id: "pm", name: "PM", label: "fac-gate-pm", gates: { ...all("auto"), requirements: "stop" as const } };
    const withPm = settings({ presets: [...PRESETS, pm] });
    answer = response({ settings: withPm, task: facts({ gate_labels: ["fac-gate-pm"] }) });
    const { host } = await mount(rail({ gate_labels: ["fac-gate-pm"] }), { settings: withPm });
    expect(trigger(host).textContent).toBe("PM");
    await open(host);
    const checked = panel()!.querySelector<HTMLInputElement>("[aria-label='模式'] input:checked")!;
    expect(checked.value).toBe("pm");
  });
});

describe("手機", () => {
  it("頂端那幾列裡有「決定模式」，視窗內容在那幾列下面展開", async () => {
    const { host } = await mount(rail({ place: null }), { mobile: true });
    const head = host.querySelector<HTMLElement>('[data-part="task-head"]')!;
    const labels = [...head.querySelectorAll("dl dt")].map((d) => d.textContent);
    expect(labels.indexOf("決定模式")).toBe(labels.indexOf("誰處理") + 1);
    expect(sourceText(head)).toBe("照預設");
    await open(head);
    expect(panel()!.closest("dl")).toBeNull();
    expect(head.querySelector("dl")!.nextElementSibling).toBe(panel());
    expect(panel()!.getAttribute("data-layout")).toBe("inline");
    expect(urls).toEqual(["/api/tasks/7/gate-state"]);
  });

  it("能點的地方高 44px 以上", () => {
    const css = readFileSync("src/web/task/gate-mode/gateMode.module.css", "utf8");
    const rule = (selector: string): string => {
      const hit = css.split("}").find((r) => r.split("{")[0]!.includes(selector));
      expect(hit, selector).toBeDefined();
      return hit!;
    };
    for (const selector of [".trigger[data-layout", ".inline :global(.mantine-SegmentedControl-label)", ".inline :global([data-gate])", ".inline :global(.help-button)"]) {
      expect(rule(selector)).toMatch(/min-height:\s*44px/);
    }
  });
});

// ── 改與儲存（tasks.md 第 6 項）──────────────────────────────────────────

const click = async (el: Element): Promise<void> => {
  await act(async () => (el as HTMLElement).click());
  await act(async () => {});
};
const named = (label: string, within: ParentNode = document): HTMLButtonElement | undefined =>
  [...within.querySelectorAll<HTMLButtonElement>("button")].find((b) => b.textContent === label);
const saveRow = (): HTMLElement => panel()!.querySelector<HTMLElement>('[data-part="gate-save"]')!;
const saveButton = (): HTMLButtonElement => saveRow().querySelectorAll("button")[1]!;
const undoButton = (): HTMLButtonElement => named("還原", saveRow())!;
const toggle = (id: string): Promise<void> => click(gateRow(id).querySelector("input")!);
const preset = (id: string): Promise<void> => click(panel()!.querySelector(`[aria-label='模式'] input[value="${id}"]`)!);
const source = (value: "base" | "own"): Promise<void> => click(panel()!.querySelector(`[aria-label='來源'] input[value="${value}"]`)!);
const chosenSource = (): string => panel()!.querySelector<HTMLInputElement>("[aria-label='來源'] input:checked")!.value;
const isOn = (id: string): boolean => gateRow(id).querySelector<HTMLInputElement>("input")!.checked;
const dialog = (): HTMLElement | null => document.querySelector<HTMLElement>('[role="alertdialog"]');
const EVIDENCE: Partial<GateFacts> = { status: "fac-evidence", pull: "open", review_passed: true };
const childOf = (number: number, over: Partial<GateChild> = {}): GateChild => ({ ...facts({ number, status: "fac-ready" }), title: `子任務 ${number}`, ...over });

async function opened(over: Partial<Extract<GateStateResponse, { ok: true }>> = {}, mobile = false): Promise<Mounted> {
  answer = response(over);
  const t = rail({ gate_labels: (over.task ?? facts()).gate_labels, ...(mobile ? { place: null } : {}) });
  const m = await mount(t, { mobile });
  await open(mobile ? m.host.querySelector<HTMLElement>('[data-part="task-head"]')! : m.host);
  return m;
}

describe("改開關", () => {
  it("直接動開關：來源切到「這筆另外設」，標題旁寫「自訂」，儲存列寫有改動", async () => {
    await opened();
    expect(chosenSource()).toBe("base");
    expect(saveButton().disabled).toBe(true);
    expect(undoButton().disabled).toBe(true);
    expect(saveRow().textContent).not.toContain("有改動，還沒存");

    await toggle("review");
    expect(chosenSource()).toBe("own");
    expect(isOn("review")).toBe(true);
    expect(panel()!.querySelector(".settings-custom")!.textContent).toBe("自訂");
    expect(saveRow().textContent).toContain("有改動，還沒存");
    expect(saveButton().disabled).toBe(false);
    expect(undoButton().disabled).toBe(false);
  });

  it("「還原」回到打開時的樣子", async () => {
    await opened();
    await toggle("review");
    await toggle("verify");
    await click(undoButton());
    expect(chosenSource()).toBe("base");
    expect(isOn("review")).toBe(false);
    expect(isOn("verify")).toBe(false);
    expect(saveButton().disabled).toBe(true);
  });

  it("按模式：五格照它，來源切到「這筆另外設」；切回「照預設」畫預設的五格", async () => {
    await opened();
    await preset("autopilot");
    expect(chosenSource()).toBe("own");
    expect(isOn("verify")).toBe(true);
    await source("base");
    expect(chosenSource()).toBe("base");
    expect(isOn("verify")).toBe(false);
    expect(saveRow().textContent).not.toContain("有改動，還沒存");
  });

  it("只切成「這筆另外設」、五格沒變，也可以存", async () => {
    await opened();
    await source("own");
    expect(saveButton().disabled).toBe(false);
    await click(saveButton());
    expect(posts.map((p) => p.body)).toEqual([{ seen: [], cells: all("stop"), ack: null }]);
  });

  it("工人在跑：改鬆不能存、寫原因；改嚴可以", async () => {
    await opened({ task: facts({ gate_labels: ["fac-gate-autopilot"], running: { station: "實作" } }) });
    await toggle("verify");
    expect(saveButton().disabled).toBe(false);
    await click(undoButton());

    cleanupTestRoots();
    document.body.innerHTML = "";
    await opened({ task: facts({ running: { station: "實作" } }) });
    await toggle("verify");
    expect(saveButton().disabled).toBe(true);
    expect(panel()!.textContent).toContain("工人正在跑，現在不能改鬆。等這一輪跑完再改。");
    expect(posts).toEqual([]);
  });

  it("重大正在等看證據，只把驗證改成自動：不能存，寫原因", async () => {
    await opened({ task: facts({ ...EVIDENCE, major: true }) });
    await toggle("verify");
    expect(saveButton().disabled).toBe(true);
    expect(panel()!.textContent).toContain("難撤銷又大範圍");
  });
});

describe("儲存與改鬆提醒", () => {
  it("改嚴直接送，帶打開時的標籤與五格；成功寫「已儲存」，開關停在存的樣子", async () => {
    await opened({ task: facts({ gate_labels: ["fac-gate-autopilot"] }) });
    await preset("engineer");
    expect(posts).toEqual([]);
    await click(saveButton());
    expect(dialog()).toBeNull();
    expect(posts).toEqual([{ url: "/api/tasks/7/gate", body: { seen: ["fac-gate-autopilot"], cells: all("stop"), ack: null } }]);
    expect(panel()!.textContent).toContain("已儲存，下一次派工起生效。");
    expect(isOn("verify")).toBe(false);
    expect(saveRow().textContent).not.toContain("有改動，還沒存");
    expect(saveButton().disabled).toBe(true);
    // 存好重讀一次。
    expect(urls.length).toBeGreaterThanOrEqual(2);
  });

  it("存好之後標籤又被撕回舊的（派工會這樣做）：畫讀到的，不再寫「已儲存」", async () => {
    const before = ["fac-gate-autopilot"];
    const { rerender } = await opened({ task: facts({ gate_labels: before }) });
    await preset("engineer");
    postAnswer = async () => {
      answer = response({ task: facts({ gate_labels: ["fac-gate-engineer"] }) });
      return { ok: true };
    };
    await click(saveButton());
    await act(async () => {});
    expect(panel()!.textContent).toContain("已儲存，下一次派工起生效。");
    // 任務列跟上新標籤，之後又被撕回去。
    await rerender(rail({ gate_labels: ["fac-gate-engineer"] }));
    await act(async () => {});
    answer = response({ task: facts({ gate_labels: before }) });
    await rerender(rail({ gate_labels: before }));
    await act(async () => {});
    expect(isOn("verify")).toBe(true);
    expect(panel()!.textContent).not.toContain("下一次派工起生效");
  });

  it("送出中按鈕寫「已送出」，開關不能動，不寫成功", async () => {
    let release = (_: EventResult): void => {};
    postAnswer = () => new Promise<EventResult>((r) => (release = r));
    await opened({ task: facts({ gate_labels: ["fac-gate-autopilot"] }) });
    await preset("engineer");
    await click(saveButton());
    expect(saveButton().textContent).toContain("已送出");
    expect([...panel()!.querySelectorAll("input")].every((i) => i.disabled)).toBe(true);
    expect(undoButton().disabled).toBe(true);
    expect(panel()!.textContent).not.toContain("下一次派工起生效");
    await act(async () => release({ ok: true }));
    expect(panel()!.textContent).toContain("已儲存，下一次派工起生效。");
  });

  it("「照預設」存出去的五格是 null", async () => {
    await opened({ task: facts({ gate_labels: ["fac-gate-autopilot"] }) });
    await source("base");
    await click(saveButton());
    expect(posts.map((p) => p.body)).toEqual([{ seen: ["fac-gate-autopilot"], cells: null, ack: null }]);
  });

  it("改鬆先跳提醒：按儲存之前與跳提醒時都不送；「取消」不送，只關提醒", async () => {
    await opened();
    await toggle("verify");
    expect(posts).toEqual([]);
    await click(saveButton());
    expect(posts).toEqual([]);
    expect(dialog()!.textContent).toContain("你要把這幾格改成更自動：");
    expect(dialog()!.textContent).toContain("格-verify：證據的缺口會直接合併並上線");
    expect(dialog()!.textContent).toContain("照樣停的：外迴圈");
    expect(dialog()!.textContent).not.toContain("會跟著變鬆的子任務");
    // 提醒蓋在整個畫面上，不在會裁掉它的右欄裡。
    expect(panel()!.contains(dialog())).toBe(false);

    await act(async () => dialog()!.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })));
    expect(panel()).not.toBeNull();
    await click(named("取消", dialog()!)!);
    expect(dialog()).toBeNull();
    expect(panel()).not.toBeNull();
    expect(isOn("verify")).toBe(true);
    expect(posts).toEqual([]);
  });

  it("提醒開著按 Esc：只關提醒，不送", async () => {
    await opened();
    await toggle("verify");
    await click(saveButton());
    await act(async () => document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(dialog()).toBeNull();
    expect(panel()).not.toBeNull();
    expect(posts).toEqual([]);
  });

  it("按「我了解」才送，帶提醒那一刻的 ack", async () => {
    await opened();
    await toggle("review");
    await click(saveButton());
    await click(named("我了解", dialog()!)!);
    expect(dialog()).toBeNull();
    expect(posts).toEqual([
      { url: "/api/tasks/7/gate", body: { seen: [], cells: { ...all("stop"), review: "auto" }, ack: JSON.stringify([["review"], false, false, []]) } },
    ]);
  });

  it.each([
    ["正在等看證據", EVIDENCE, "verify", "這一筆正在等你看證據。按「我了解」之後，派工可能在一分鐘內直接合併。"],
    ["審查正在等你", { status: "fac-review-flagged", pull: "open" } as Partial<GateFacts>, "review", "這一筆正在等你。按「我了解」之後，派工可能在一分鐘內直接往下走。"],
  ])("放掉的關卡%s：多寫一句派工可能做什麼", async (_name, over, gate, line) => {
    await opened({ task: facts(over) });
    await toggle(gate);
    await click(saveButton());
    expect(dialog()!.textContent).toContain(line);
  });

  it("從主任務改鬆：逐筆列出子任務與兩種標記；等你的是子任務就不寫「這一筆」", async () => {
    await opened({
      children: [childOf(8, { running: { station: "實作" } }), childOf(9, EVIDENCE), childOf(10, { gate_labels: ["fac-gate-engineer"] })],
    });
    await toggle("verify");
    await click(saveButton());
    const list = dialog()!.querySelector<HTMLElement>('[data-part="gate-children"]')!;
    expect(dialog()!.textContent).toContain("會跟著變鬆的子任務");
    expect([...list.querySelectorAll("li")].map((li) => li.textContent)).toEqual(["#8 子任務 8工人正在跑", "#9 子任務 9正在等你"]);
    expect(dialog()!.textContent).toContain("有任務正在等你看證據。按「我了解」之後，派工可能在一分鐘內直接合併。");
    expect(dialog()!.textContent).not.toContain("這一筆正在等你");
  });

  it("失敗：寫原因，不寫成功，改動留著", async () => {
    postAnswer = async () => ({ ok: false, error: "預覽模擬的送出失敗" });
    await opened({ task: facts({ gate_labels: ["fac-gate-autopilot"] }) });
    await preset("engineer");
    await click(saveButton());
    expect(panel()!.textContent).toContain("送出失敗：預覽模擬的送出失敗");
    expect(panel()!.textContent).not.toContain("下一次派工起生效");
    expect(isOn("verify")).toBe(false);
    expect(saveRow().textContent).toContain("有改動，還沒存");
    expect(saveButton().disabled).toBe(false);
  });

  it.each(["別人先改了", "只改了一半。撕不掉"])("回「%s」：丟掉改動，重讀最新的並寫出來", async (error) => {
    await opened({ task: facts({ gate_labels: ["fac-gate-autopilot"] }) });
    await preset("engineer");
    postAnswer = async () => {
      answer = response({ task: facts({ gate_labels: ["fac-gate-verify-auto"] }) });
      return { ok: false, error };
    };
    await click(saveButton());
    await act(async () => {});
    expect(panel()!.textContent).toContain(error);
    expect(panel()!.textContent).not.toContain("下一次派工起生效");
    expect(isOn("verify")).toBe(true);
    expect(isOn("review")).toBe(false);
    expect(saveRow().textContent).not.toContain("有改動，還沒存");
  });

  it("改到一半標籤被別人換了：seen 照改之前的那一份", async () => {
    const { rerender } = await opened();
    await toggle("review");
    answer = response({ task: facts({ gate_labels: ["fac-gate-autopilot"] }) });
    await rerender(rail({ gate_labels: ["fac-gate-autopilot"] }));
    await act(async () => {});
    await click(saveButton());
    await click(named("我了解", dialog()!)!);
    expect((posts[0]!.body as { seen: string[] }).seen).toEqual([]);
  });

  it("頁面網址的 seed-factory 與 seed-action 帶給儲存的請求", async () => {
    window.history.replaceState(null, "", "/?seed-factory=preset&seed-action=ok");
    await opened({ task: facts({ gate_labels: ["fac-gate-autopilot"] }) });
    await preset("engineer");
    await click(saveButton());
    expect(posts.map((p) => p.url)).toEqual(["/api/tasks/7/gate?seed-factory=preset&seed-action=ok"]);
  });

  it("手機：提醒開著時回上一頁，只關提醒", async () => {
    await opened({}, true);
    await toggle("verify");
    await click(saveButton());
    expect(dialog()).not.toBeNull();
    await act(async () => {
      window.history.back();
      await new Promise((r) => setTimeout(r, 30));
    });
    expect(dialog()).toBeNull();
    expect(panel()).not.toBeNull();
    expect(posts).toEqual([]);
  });
});

describe("只能看的控制項", () => {
  // Mantine 停用時只換底色不換字色，打開的開關會變成淺灰底白字。
  it("停用了照樣讀得到值：打開的開關維持底色，分段按鈕的字不變淡", () => {
    const css = readFileSync("src/web/task/gate-mode/gateMode.module.css", "utf8");
    for (const root of [".popover", ".inline"]) {
      expect(css).toContain(`${root} :global(.settings-switch input:disabled:checked + .settings-switch-track)`);
      expect(css).toContain(`${root} :global(.mantine-SegmentedControl-label[data-disabled])`);
    }
  });
});

describe("寬度", () => {
  it("電腦版的視窗跟設定選單用同一個寬度值", () => {
    const styles = readFileSync("src/web/styles.css", "utf8");
    expect(styles).toMatch(/--settings-popover-width:\s*400px/);
    const css = readFileSync("src/web/task/gate-mode/gateMode.module.css", "utf8");
    expect(css).toMatch(/width:\s*var\(--settings-popover-width\)/);
  });
});
