// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { readFileSync } from "node:fs";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Comment, Relations, Task } from "../../shared/model.ts";
import { stationStates } from "../../shared/task-stations.ts";
import { relationOf, type RelationsState } from "../relations/useRelations.ts";
import { taskSteps } from "../task/steps.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileHome } from "./MobileHome.tsx";
import { initialStep } from "./MobileStepper.tsx";
import { MobileTask, type MobileTaskProps } from "./MobileTask.tsx";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  })) as typeof window.matchMedia;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function render(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createTestRoot(host);
  await act(async () => root.render(<MantineProvider>{node}</MantineProvider>));
  return host;
}

function comment(body: string, at: string, station: Comment["station"]): Comment {
  return { body, at, station, presumed: false, impersonated: false };
}

function mk(number: number, over: Partial<Task> = {}): Task {
  return {
    number,
    title: `任務${number}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [], waiting_items: [], stations: [], edges: [], current: "實作", previous_state: null, anomaly: false, anomaly_reasons: [], unknown_labels: [] },
    label_events: [],
    place: { box: "實作", state: "running", since: "2026-01-10T09:00:00Z" },
    pulls: [],
    severity: { level: "normal", labels: ["fac-sev-normal"], conflict: false },
    ...over,
  } as Task;
}

// 走過分辨、現在在實作的一般（簡單）任務。
function onImplement(number: number, over: Partial<Task> = {}): Task {
  const t = mk(number, over);
  t.line.stations = [
    { station: "分辨", visited: true, comments: [] },
    { station: "規格", visited: true, comments: [] },
    { station: "實作", visited: true, comments: [] },
  ] as never;
  return t;
}

// 走過規格就是主任務：實作、審查、驗證由子任務代表。
const onImplementParent = onImplement;

// 等你決定的審查關卡。
function atReview(number: number): Task {
  const t = onImplement(number, {
    status_labels: ["fac-review-clean"],
    place: { box: "審查關卡", state: "waiting", since: "2026-01-10T09:00:00Z" },
  } as never);
  t.line.current = "審查";
  t.line.stations = [...t.line.stations, { station: "審查", visited: true, comments: [] }] as never;
  t.line.waiting = ["看風險說明"];
  t.line.waiting_items = [{ kind: "other", text: "看風險說明" }] as never;
  return t;
}

function rel(over: Partial<Relations> = {}): Relations {
  return { status: "ok", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [], ...over };
}

const loaded = (r: Record<number, Relations>): RelationsState => ({ phase: "loaded", status: "ok", relations: r });

function props(task: Task, over: Partial<MobileTaskProps> = {}): MobileTaskProps {
  const relations = over.relations ?? loaded({ [task.number]: rel() });
  return {
    tasks: [task],
    number: task.number,
    raw: String(task.number),
    failure: null,
    relations,
    relation: relationOf(relations, task.number),
    repo: "acme/widgets",
    specs: [],
    now: "2026-01-10T09:30:00Z",
    onRetry: () => {},
    ...over,
  };
}

const stepBtn = (host: HTMLElement, key: string): HTMLButtonElement => host.querySelector<HTMLButtonElement>(`#m-step-${key}`)!;
const click = async (el: HTMLElement): Promise<void> => {
  await act(async () => el.click());
};
const current = (host: HTMLElement): string[] => [...host.querySelectorAll('[aria-current="true"]')].map((e) => e.id);
const stepper = (host: HTMLElement): HTMLElement => host.querySelector<HTMLElement>(".m-stepper")!;
const contentBox = (host: HTMLElement): HTMLElement => host.querySelector<HTMLElement>("#m-step-content")!;
const order = (host: HTMLElement): string[] => [...stepper(host).querySelectorAll<HTMLElement>(".m-step")].map((e) => e.dataset.step!);

beforeEach(() => {
  // 展開實作與上線會各讀一次既有路由；測試裡讀不到也沒關係，各元件自己畫失敗。
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 500 })));
});

describe("initialStep", () => {
  const pick = (t: Task): string => {
    const states = stationStates(t, null, []);
    return initialStep(t, taskSteps(t, null, [], null, "2026-01-10T09:30:00Z", "unknown"), states);
  };

  it("等你決定的站優先", () => {
    expect(pick(atReview(5))).toBe("review");
  });

  it("沒有等你決定的就是現在的站", () => {
    expect(pick(onImplement(5))).toBe("implement");
  });

  it("已關閉是上線", () => {
    expect(pick(onImplement(5, { state: "closed", place: null } as never))).toBe("ship");
  });
});

describe("依種類列步驟（第 3 塊）", () => {
  const parentProps = (): MobileTaskProps => {
    const parent = onImplementParent(5);
    const kid = mk(6);
    const relations = loaded({ 5: rel({ children: [6] }), 6: rel({ parent: 5 }) });
    return props(parent, { tasks: [parent, kid], relations });
  };

  it("主任務：沒有實作、審查、驗證，有子任務；預設選中子任務；內容有子任務清單", async () => {
    const host = await render(<MobileTask {...parentProps()} />);
    const keys = order(host);
    expect(keys).toContain("subtasks");
    expect(keys).not.toContain("implement");
    expect(keys).not.toContain("review");
    expect(keys).not.toContain("verify");
    expect(current(host)).toEqual(["m-step-subtasks"]);
    expect(contentBox(host).querySelector('[data-block="subtask-list"]')).not.toBeNull();
  });

  it("主任務：點別的再點回子任務，內容不是空白", async () => {
    const host = await render(<MobileTask {...parentProps()} />);
    await click(stepBtn(host, "body"));
    expect(contentBox(host).querySelector('[data-block="subtask-list"]')).toBeNull();
    await click(stepBtn(host, "subtasks"));
    expect(contentBox(host).querySelector('[data-block="subtask-list"]')).not.toBeNull();
  });

  it("子任務：沒有分辨與規格，有實作、審查、驗證", async () => {
    const parent = onImplementParent(5);
    const kid = mk(6);
    const relations = loaded({ 5: rel({ children: [6] }), 6: rel({ parent: 5 }) });
    const host = await render(<MobileTask {...props(kid, { tasks: [parent, kid], relations })} />);
    const keys = order(host);
    expect(keys).not.toContain("triage");
    expect(keys).not.toContain("spec");
    expect(keys.some((k) => k.startsWith("spec-"))).toBe(false);
    expect(keys).toEqual(expect.arrayContaining(["body", "implement", "review", "verify", "ship"]));
  });

  it("initialStep：主任務的現在的站是實作時對到子任務", () => {
    const t = onImplementParent(5);
    const states = stationStates(t, null, []);
    const steps = taskSteps(t, null, [mk(6)], null, "2026-01-10T09:30:00Z", "parent");
    expect(initialStep(t, steps, states, "parent")).toBe("subtasks");
  });
});

describe("主任務的子任務在進行：開「子任務」", () => {
  // 走過分辨、規格的主任務。place 預設是拆完、派工沒在跑它。
  function split(place: object = {}): Task {
    const t = mk(5, { status_labels: ["fac-needs-spec"], place: { box: "規格", state: "queued", since: "2026-01-10T09:00:00Z", awaiting_children: true, ...place } } as never);
    t.line.current = "規格";
    t.line.stations = [
      { station: "分辨", visited: true, comments: [] },
      { station: "規格", visited: true, comments: [] },
    ] as never;
    return t;
  }
  const relations = loaded({ 5: rel({ children: [6] }), 6: rel({ parent: 5 }) });
  const propsOf = (t: Task): MobileTaskProps => props(t, { tasks: [t, mk(6)], relations });
  const notSplit = (): Task => split({ awaiting_children: false, state: "running" });

  async function mountTask(t: Task): Promise<{ host: HTMLElement; update: (next: Task) => Promise<void> }> {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createTestRoot(host);
    const update = async (next: Task): Promise<void> => {
      await act(async () =>
        root.render(
          <MantineProvider>
            <MobileTask {...propsOf(next)} />
          </MantineProvider>,
        ),
      );
    };
    await update(t);
    return { host, update };
  }

  it("一進頁面選中子任務，內容是子任務清單", async () => {
    const { host } = await mountTask(split());
    expect(current(host)).toEqual(["m-step-subtasks"]);
    expect(contentBox(host).querySelector('[data-block="subtask-list"]')).not.toBeNull();
  });

  it("規格站正在跑：照舊開規格", async () => {
    const { host } = await mountTask(split({ state: "running" }));
    expect(current(host)).toEqual(["m-step-spec"]);
  });

  it("主任務在等廠主決定：照舊開那一站", async () => {
    const t = split({ box: "待裁決", state: "waiting", stopped_from: "規格", awaiting_children: false });
    t.status_labels = ["fac-needs-decision"];
    const { host } = await mountTask(t);
    expect(current(host)).toEqual(["m-step-spec"]);
  });

  it.each([
    ["工人失敗", "worker-failed"],
    ["工人停了", "worker-stopped"],
    ["記成往前了、標籤沒變", "advanced-stuck"],
  ])("主任務的%s：照舊開規格", async (_name, code) => {
    const t = split();
    t.waiting_note = { code, human: true, reason: "要人出手" };
    const { host } = await mountTask(t);
    expect(current(host)).toEqual(["m-step-spec"]);
  });

  it("派工只是在等子任務：照樣開子任務", async () => {
    const t = split();
    t.waiting_note = { code: "children", human: false, reason: "不派工。在等子任務" };
    const { host } = await mountTask(t);
    expect(current(host)).toEqual(["m-step-subtasks"]);
  });

  it("頁面開著時子任務開出來了：自動換到子任務", async () => {
    const { host, update } = await mountTask(notSplit());
    expect(current(host)).toEqual(["m-step-spec"]);
    await update(split());
    expect(current(host)).toEqual(["m-step-subtasks"]);
  });

  it("廠主自己點了別的步驟：不跳走", async () => {
    const { host, update } = await mountTask(notSplit());
    await click(stepBtn(host, "body"));
    await update(split());
    expect(current(host)).toEqual(["m-step-body"]);
  });

  it("點了別的又點回現在的站：照樣跟著換", async () => {
    const { host, update } = await mountTask(notSplit());
    await click(stepBtn(host, "body"));
    await click(stepBtn(host, "spec"));
    await update(split());
    expect(current(host)).toEqual(["m-step-subtasks"]);
  });
});

describe("步驟列", () => {
  it("9 列（主任務）：內文、分辨、規格與底下四步、子任務、上線；最後一步帶 data-last；每列有圓點", async () => {
    const host = await render(<MobileTask {...props(onImplement(5))} />);
    const steps = [...stepper(host).querySelectorAll<HTMLElement>("[role='listitem'].m-step")];
    const keys = steps.map((s) => s.dataset.step);
    expect(keys[0]).toBe("body");
    expect(keys.filter((k) => k?.startsWith("spec-"))).toHaveLength(4);
    expect(keys).toHaveLength(new Set(keys).size);
    expect(keys).toHaveLength(9);
    expect(steps.every((s) => s.querySelector(".step-dot") !== null)).toBe(true);
    expect(steps.filter((s) => s.dataset.last === "true")).toEqual([steps.at(-1)]);
  });

  it("內容區塊不在 stepper 的 DOM 裡，而且在它之後", async () => {
    const host = await render(<MobileTask {...props(onImplement(5))} />);
    const box = contentBox(host);
    expect(box).not.toBeNull();
    expect(stepper(host).contains(box)).toBe(false);
    expect(stepper(host).compareDocumentPosition(box) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(box.getAttribute("role")).toBe("region");
  });

  it("一進頁面剛好一站 aria-current，內容是那一站；按另一站換過去，列數與順序不變", async () => {
    const host = await render(<MobileTask {...props(onImplement(5))} />);
    expect(current(host)).toEqual(["m-step-subtasks"]);
    expect(contentBox(host).getAttribute("aria-labelledby")).toBe("m-step-subtasks");
    expect(contentBox(host).querySelector('[data-block="subtask-list"]')).not.toBeNull();
    const before = order(host);
    await click(stepBtn(host, "body"));
    expect(current(host)).toEqual(["m-step-body"]);
    expect(contentBox(host).querySelector('[data-block="subtask-list"]')).toBeNull();
    expect(order(host)).toEqual(before);
    expect(before).toHaveLength(9);
  });

  it("按已選著的站不變", async () => {
    const host = await render(<MobileTask {...props(onImplement(5))} />);
    await click(stepBtn(host, "subtasks"));
    expect(current(host)).toEqual(["m-step-subtasks"]);
    expect(contentBox(host).querySelector('[data-block="subtask-list"]')).not.toBeNull();
  });

  it("被選著的按鈕 aria-current 並加粗；按鈕沒有 aria-expanded", async () => {
    const host = await render(<MobileTask {...props(onImplement(5))} />);
    // 整頁唯一會展開東西的是頂端的「決定模式」。
    expect([...host.querySelectorAll("[aria-expanded]")].map((e) => e.getAttribute("data-part"))).toEqual(["gate-mode"]);
    const css = readFileSync("src/web/mobile/mobile.css", "utf8");
    expect(css).toMatch(/\.m-step-btn\[aria-current="true"\] \.line-tab-label\s*\{[^}]*font-weight:\s*700/);
  });

  it("不能選的步驟 aria-disabled，按了不動", async () => {
    const host = await render(<MobileTask {...props(onImplement(5))} />);
    const ship = stepBtn(host, "ship");
    expect(ship.getAttribute("aria-disabled")).toBe("true");
    await click(ship);
    expect(current(host)).toEqual(["m-step-subtasks"]);
  });

  it("沒被選著時，等你決定的圓點照樣有狀態標示（主任務的審查由子任務代表）", async () => {
    const host = await render(<MobileTask {...props(atReview(5))} />);
    expect(current(host)).toEqual(["m-step-subtasks"]);
    await click(stepBtn(host, "body"));
    expect(current(host)).toEqual(["m-step-body"]);
    expect(host.querySelector("#m-step-review")).toBeNull();
    expect(stepBtn(host, "subtasks")).not.toBeNull();
  });

  // 子任務有實作、審查、驗證。
  const asChild = (t: Task): MobileTaskProps => {
    const parent = mk(90);
    return props(t, { tasks: [parent, t], relations: loaded({ 90: rel({ children: [t.number] }), [t.number]: rel({ parent: 90 }) }) });
  };

  it("實作站讀輪清單：做完的一輪有「執行紀錄」那一列，列上有「等了 N」", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) =>
        String(input).split("?")[0]!.endsWith("/runs")
          ? new Response(JSON.stringify({ status: "ok", runs: [{ n: 1, station: "實作", started_at: "2026-12-04T11:35:00.000Z", result: "success", log: "none", file: "a" }] }))
          : new Response("{}", { status: 500 }),
      ),
    );
    const t = onImplement(7, { place: { box: "審查", state: "queued", since: "2026-12-04T13:00:00Z" } } as never);
    const impl = t.line.stations[2] as never as { label_events: unknown[] };
    impl.label_events = [{ label: "fac-ready", action: "labeled", at: "2026-12-04T09:00:00Z", actor: "u" }];
    const host = await render(<MobileTask {...asChild(t)} />);
    await click(stepBtn(host, "implement"));
    await act(async () => {});
    const wait = contentBox(host).querySelector("[data-stepper-wait]");
    expect(wait?.textContent).toContain("等了 2 小時 35 分");
  });

  it("驗證站讀輪清單：做完的一輪有「執行紀錄」那一列，不寫「還沒有東西可看」", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) =>
        String(input).split("?")[0]!.endsWith("/runs")
          ? new Response(JSON.stringify({ status: "ok", runs: [{ n: 1, station: "驗證", started_at: "2026-12-04T11:35:00.000Z", result: "success", log: "none", file: "a" }] }))
          : new Response("{}", { status: 500 }),
      ),
    );
    const t = onImplement(8, { place: { box: "驗證", state: "queued", since: "2026-12-04T13:00:00Z" } } as never);
    t.line.current = "驗證";
    const host = await render(<MobileTask {...asChild(t)} />);
    await click(stepBtn(host, "verify"));
    await act(async () => {});
    const panel = contentBox(host).querySelector('[data-station-panel="verify"]')!;
    expect(panel.textContent).toContain("執行紀錄");
    expect(panel.querySelector('[data-part="station-empty"]')).toBeNull();
  });

  it("正在跑的圓點帶 running 狀態，工人失敗的帶 failed；樣式有外框", async () => {
    const run = await render(<MobileTask {...asChild(onImplement(5))} />);
    expect(stepBtn(run, "implement").closest<HTMLElement>(".m-step")!.dataset.status).toBe("running");
    const t = onImplement(6, { place: { box: "實作", state: "queued", since: "2026-01-10T09:00:00Z" } } as never);
    (t.line.stations[2] as never as { trace: unknown }).trace = { rounds: [{ started_at: "2026-01-10T09:00:00Z", result: "failure" }] };
    const bad = await render(<MobileTask {...asChild(t)} />);
    expect(stepBtn(bad, "implement").closest<HTMLElement>(".m-step")!.dataset.status).toBe("failed");
    const css = readFileSync("src/web/styles.css", "utf8");
    expect(css).toMatch(/\.step-tab\[data-status="running"\] \.step-dot\s*\{[^}]*box-shadow/);
  });

  it("圓點裡的圖示外層是置中的 flex，沒有行高空隙", () => {
    const css = readFileSync("src/web/styles.css", "utf8");
    const m = css.match(/\.step-dot \.line-tab-mark\s*\{([^}]*)\}/);
    expect(m).not.toBeNull();
    expect(m![1]).toMatch(/display:\s*flex/);
    expect(m![1]).toMatch(/align-items:\s*center/);
    expect(m![1]).toMatch(/justify-content:\s*center/);
    expect(m![1]).toMatch(/line-height:\s*0/);
  });

  it("可按的東西 min-height 44px", () => {
    const css = readFileSync("src/web/mobile/mobile.css", "utf8");
    expect(css).toMatch(/\.m-step-btn\s*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/\.m-step-go\s*\{[^}]*min-height:\s*44px/);
  });
});

describe("各站內容與留言", () => {
  it("每一站展開有電腦版同一元件的內容", async () => {
    const t = atReview(5);
    const host = await render(<MobileTask {...props(t, { specs: [{ name: "feat", issue: 5 }] })} />);
    const marks: Record<string, string> = {
      triage: '[data-station-panel="triage"]',
      subtasks: '[data-block="subtask-list"]',
    };
    for (const [key, sel] of Object.entries(marks)) {
      await click(stepBtn(host, key));
      expect(host.querySelector(sel), key).not.toBeNull();
    }
    await click(stepBtn(host, "spec"));
    expect(host.querySelector('a[href="#/m/spec/feat"]')).not.toBeNull();
  });

  it("內文空的寫沒有內文；內文含 script 字樣畫成文字", async () => {
    const empty = await render(<MobileTask {...props(onImplement(5))} />);
    await click(stepBtn(empty, "body"));
    expect(empty.textContent).toContain("沒有內文");
    const t = onImplement(6, { body: "<script>alert(1)</script><img src=x onerror=alert(2)>\n第二行" });
    const host = await render(<MobileTask {...props(t)} />);
    await click(stepBtn(host, "body"));
    expect(host.querySelector("script, img")).toBeNull();
    expect(host.textContent).toContain("<script>alert(1)</script>");
  });

  it("規格那一站：有規格是連結，沒有寫沒有規格且沒有連結", async () => {
    const withSpec = await render(<MobileTask {...props(onImplement(5), { specs: [{ name: "a b", issue: 5 }] })} />);
    await click(stepBtn(withSpec, "spec"));
    expect(contentBox(withSpec).querySelector<HTMLAnchorElement>("a")!.getAttribute("href")).toBe("#/m/spec/a%20b");
    const none = await render(<MobileTask {...props(onImplement(6), { specs: [{ name: "x", issue: 9 }] })} />);
    await click(stepBtn(none, "spec"));
    expect(none.textContent).toContain("這筆任務沒有規格");
    expect(contentBox(none).querySelector("a")).toBeNull();
  });

  // 規格清單由這一格自己讀（App 給空的）：讀取中、讀失敗、沒有規格三種分開（#3002）。
  const openSpecStep = async (answer: () => Promise<Response>): Promise<HTMLElement> => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: unknown) => (String(input) === "/api/specs" ? answer() : new Response("{}", { status: 500 }))),
    );
    const host = await render(<MobileTask {...props(onImplement(5))} />);
    await click(stepBtn(host, "spec"));
    await act(async () => {});
    return contentBox(host);
  };
  const list = (specs: unknown): Promise<Response> => Promise.resolve(new Response(JSON.stringify({ specs })));

  it("規格清單還沒讀回來寫讀取中，不寫沒有規格；讀回來換成看規格", async () => {
    let answer: (r: Response) => void = () => {};
    const box = await openSpecStep(() => new Promise((res) => (answer = res)));
    expect(box.querySelector('[role="status"]')?.textContent).toBe("讀取中");
    expect(box.textContent).not.toContain("沒有規格");
    expect(box.querySelector("a")).toBeNull();
    await act(async () => answer(new Response(JSON.stringify({ specs: [{ name: "feat", issue: 5 }] }))));
    expect(box.querySelector("a")!.getAttribute("href")).toBe("#/m/spec/feat");
    expect(box.textContent).not.toContain("讀取中");
  });

  it("規格清單讀回來而且沒有這一筆，才寫沒有規格", async () => {
    const box = await openSpecStep(() => list([{ name: "x", issue: 9 }]));
    expect(box.textContent).toContain("這筆任務沒有規格");
    expect(box.textContent).not.toContain("讀取中");
    expect(box.querySelector('[role="alert"]')).toBeNull();
  });

  it("規格清單是空的也算讀到了：寫沒有規格", async () => {
    const box = await openSpecStep(() => list([]));
    expect(box.textContent).toContain("這筆任務沒有規格");
    expect(box.textContent).not.toContain("讀取中");
  });

  it.each([
    ["HTTP 錯誤", () => Promise.resolve(new Response("x", { status: 502 })), "讀不到規格：HTTP 502"],
    ["連不上", () => Promise.reject(new Error("Failed to fetch")), "讀不到規格：Failed to fetch"],
    ["回應沒有清單", () => Promise.resolve(new Response("{}")), "讀不到規格：回應格式不對"],
  ])("規格清單讀失敗（%s）寫讀不到與原因，不寫沒有規格", async (_name, answer, text) => {
    const box = await openSpecStep(answer);
    expect(box.querySelector('[role="alert"]')?.textContent).toBe(text);
    expect(box.textContent).not.toContain("沒有規格");
    expect(box.textContent).not.toContain("讀取中");
    expect(box.querySelector("a")).toBeNull();
  });

  it("規格底下四步：能選的選了顯示規格連結", async () => {
    const host = await render(<MobileTask {...props(onImplement(5), { specs: [{ name: "feat", issue: 5 }] })} />);
    const btn = stepBtn(host, "spec-requirements");
    expect(btn).not.toBeNull();
    if (btn.getAttribute("aria-disabled") === "true") return;
    await click(btn);
    expect(current(host)).toEqual(["m-step-spec-requirements"]);
    expect(contentBox(host).querySelector('a[href="#/m/spec/feat"]')).not.toBeNull();
  });

  it("沒有重複的留言區；分辨的留言只出現一次", async () => {
    const t = onImplement(5);
    t.line.stations = [
      { station: "分辨", visited: true, comments: [comment("分辨留言", "2026-01-02T00:00:00Z", "分辨")] },
      { station: "實作", visited: true, comments: [comment("實作甲", "2026-01-01T00:00:00Z", "實作")] },
    ] as never;
    const host = await render(<MobileTask {...props(t)} />);
    expect(host.querySelector(".m-task-comments")).toBeNull();
    await click(stepBtn(host, "triage"));
    expect(host.textContent!.split("分辨留言")).toHaveLength(2);
    expect(host.querySelector(".m-task-comments")).toBeNull();
  });

  it("內文那一步用電腦版的內文：#123 變連結", async () => {
    const t = onImplement(5);
    t.body = "接著 #123 做";
    const host = await render(<MobileTask {...props(t)} />);
    await click(stepBtn(host, "body"));
    expect(contentBox(host).querySelector('a[href="#/task/123"]')).not.toBeNull();
  });

  it("長文那幾站掛浮動目錄的範圍，短的站不掛", async () => {
    const host = await render(<MobileTask {...props(onImplement(5))} />);
    expect(contentBox(host).hasAttribute("data-reading-scope")).toBe(true);
    await click(stepBtn(host, "ship"));
    expect(contentBox(host).querySelector(".reading-toc-float")).toBeNull();
  });

  it("留言含 img 字樣畫成文字", async () => {
    const t = onImplement(5);
    t.body = "<img src=x onerror=alert(3)>";
    const host = await render(<MobileTask {...props(t)} />);
    await click(stepBtn(host, "body"));
    expect(host.querySelector("img")).toBeNull();
    expect(contentBox(host).textContent).toContain("<img src=x onerror=alert(3)>");
  });

  it("不 import 決定用的元件，頁內沒有舊的內文與留言區塊", async () => {
    const src = readFileSync("src/web/mobile/MobileStepper.tsx", "utf8");
    for (const name of ["Ask", "ActionDock", "SpecBar", "StationFoot", "RunView", "RunRail", "FailedRunLink"]) {
      expect(src, name).not.toMatch(new RegExp(`import[^\\n]*\\b${name}\\b`));
    }
    const host = await render(<MobileTask {...props(onImplement(5))} />);
    expect(host.querySelector('details[data-section="body"], details[data-section="comments"]')).toBeNull();
  });
});

describe("等你決定的那一站的關卡頁按鈕", () => {
  it("按鈕是 <a>，href 與手機首頁卡片相同", async () => {
    const t = atReview(5);
    const host = await render(<MobileTask {...props(t)} />);
    const a = host.querySelector<HTMLAnchorElement>("a.m-step-go")!;
    expect(a.tagName).toBe("A");
    expect(a.getAttribute("href")).toBe("#/m/review/5");
    const home = await render(<MobileHome tasks={[t]} now="2026-01-10T09:30:00Z" failure={null} specs={[]} />);
    expect(home.querySelector(`a[href="${a.getAttribute("href")}"]`)).not.toBeNull();
  });

  it("不是等你決定的站沒有按鈕", async () => {
    const host = await render(<MobileTask {...props(atReview(5))} />);
    await click(stepBtn(host, "triage"));
    expect(host.querySelector("a.m-step-go")).toBeNull();
  });

  it("對不到關卡頁時寫等什麼，沒有連結", async () => {
    const t = onImplement(5, { place: { box: "待裁決", state: "waiting", since: "2026-01-10T09:00:00Z", stopped_from: "實作" } } as never);
    t.line.waiting = ["要你選一個"];
    t.line.waiting_items = [{ kind: "other", text: "要你選一個" }] as never;
    const host = await render(<MobileTask {...props(t)} />);
    expect(host.querySelector(".m-step-waiting")!.textContent).toBe("要你選一個");
    expect(host.querySelector("a.m-step-go")).toBeNull();
  });
});

describe("請求預算", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("進頁 0 次，推進 60 秒不增加；選上線至多 1 次，換走再換回不增加", async () => {
    const f = vi.fn(async () => new Response("{}", { status: 500 }));
    vi.stubGlobal("fetch", f);
    const t = onImplement(5);
    t.pulls = [];
    const host = await render(<MobileTask {...props(t)} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    const count = (): number => f.mock.calls.length;
    const base = count();
    await click(stepBtn(host, "body"));
    expect(count()).toBe(base);
    await click(stepBtn(host, "subtasks"));
    await click(stepBtn(host, "body"));
    const afterImpl = count();
    await click(stepBtn(host, "subtasks"));
    expect(count()).toBe(afterImpl);
  });
});
