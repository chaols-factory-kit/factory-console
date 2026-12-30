// @vitest-environment jsdom
import { join, resolve } from "node:path";
import { MantineProvider } from "@mantine/core";
import { act, useEffect, useState } from "react";
import type { Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Station, Task } from "../../shared/model.ts";
import { keyOfStation, STATION_KEYS, stationStates, type StationKey } from "../../shared/task-stations.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { clearSentDecisions } from "../actions/sentDecision.ts";
import { Providers } from "../Providers.tsx";
import { SubtaskProvider } from "../relations/SubtaskContext.tsx";
import { parseRoute } from "../route.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { StepRail } from "./StepRail.tsx";
import type { Step } from "./steps.ts";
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
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

beforeEach(() => {
  window.history.replaceState(null, "", "/");
  window.location.hash = "";
});

afterEach(() => {
  // 已送出的決定是模組層級的：上一條送出的不帶到下一條。
  clearSentDecisions();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const seedDir = join(ROOT, "seed");
const app = createApp({
  port: 4870,
  repo: "seed/example",
  source: "seed",
  hasCredential: () => false,
  webRoot: "/nonexistent",
  reader: createSeedSource(seedDir),
  line: {
    table: loadDispatchTable(ROOT),
    account: "seed-owner",
    dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir })),
    traces: () => ({ get: () => [] }),
  },
});
const tasks = ((await (await app.request("/api/tasks", { headers: { Host: "127.0.0.1:4870" } })).json()) as { tasks: Task[] }).tasks;

// 一筆在等廠主回答的任務（待補充，有「回答」輸入框）。
const asking = tasks.find((x) => x.state === "open" && x.place?.state === "waiting" && x.status_labels.length === 1 && x.status_labels[0] === "fac-needs-info")!;
// 同一筆，多走過規格：除了在等的那一站，還有另一格能點，才切得開。
const askingWide: Task = (() => {
  const c = structuredClone(asking);
  const s = c.line.stations.find((x) => x.station === "規格")!;
  s.visited = true;
  return c;
})();
const other = tasks.find((x) => x.state === "open" && x.place?.state === "waiting" && x.number !== asking.number)!;
const closedTask = tasks.find((x) => x.state === "closed")!;
const reread = (): Task[] => tasks.map((x) => ({ ...x }));

describe("歷史頁與左欄", () => {
  const tabs = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('nav [role="tab"]')];
  const selectedTabs = (host: HTMLElement): HTMLElement[] => tabs(host).filter((t) => t.getAttribute("aria-selected") === "true");

  it("歷史頁開著：左欄沒有選中的站，第一個能選的站仍可用鍵盤聚焦", async () => {
    const { host } = await mount(askingWide.number, [askingWide], `#/task/${askingWide.number}/history`, { history: true });
    expect(host.querySelector("[data-history]")).not.toBeNull();
    expect(selectedTabs(host)).toEqual([]);
    const focusable = tabs(host).filter((t) => t.tabIndex === 0);
    expect(focusable).toEqual([tabs(host).find((t) => t.getAttribute("aria-disabled") !== "true")]);
    expect(host.querySelector('[role="tabpanel"]')!.getAttribute("aria-labelledby")).toBeNull();
    expect(host.querySelector('[role="tabpanel"]')!.getAttribute("aria-label")).toBe("完整歷史");
  });

  // 歷史跟著網址走的任務頁，從歷史頁開始；`start` 給別的網址就從那裡開始。
  const mountRouted = async (start = `#/task/${askingWide.number}/history`): Promise<HTMLElement> => {
    const number = askingWide.number;
    window.location.hash = start;
    function WithHistory(): ReturnType<typeof Routed> {
      const [hash, setHash] = useState(window.location.hash);
      useEffect(() => {
        const on = (): void => setHash(window.location.hash);
        window.addEventListener("hashchange", on);
        return () => window.removeEventListener("hashchange", on);
      }, []);
      return <Routed list={[askingWide]} number={number} extra={{ history: hash.endsWith("/history") }} />;
    }
    const host = document.createElement("div");
    document.body.append(host);
    root = createTestRoot(host);
    await act(async () => {
      root.render(
        <Providers>
          <WithHistory />
        </Providers>,
      );
    });
    return host;
  };

  it("從資訊抽屜打開完整歷史，抽屜收起", async () => {
    const host = await mountRouted(`#/task/${askingWide.number}`);
    const toggle = host.querySelector<HTMLButtonElement>('[data-part="info-toggle"]')!;
    await act(async () => toggle.click());
    expect(toggle.getAttribute("aria-expanded")).toBe("true");
    await act(async () => {
      window.location.hash = `#/task/${askingWide.number}/history`;
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(host.querySelector("[data-history]")).not.toBeNull();
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
  });

  it("任務頁點最近一件：打開歷史頁、展開並捲到那一件；歷史路由總共只讀 1 次（#3328）", async () => {
    const at = "2026-01-01T01:00:00Z";
    const one = (text: string) => ({ at, source: "decision", text, parts: [{ at, text, body: `${text}的全文`, ref: { kind: "none" } }] });
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (input: unknown) => {
      if (!String(input).includes("/history")) return new Response("{}", { status: 404 });
      calls.push(String(input));
      return new Response(JSON.stringify({ entries: [one("甲"), one("乙")], failed: [] }));
    });
    const seen: string[] = [];
    const proto = HTMLElement.prototype as { scrollIntoView?: unknown };
    proto.scrollIntoView = function (this: HTMLElement) {
      seen.push(this.querySelector("[data-history-text]")?.textContent ?? "");
    };
    try {
      const host = await mountRouted(`#/task/${askingWide.number}`);
      await act(async () => {});
      const recent = host.querySelectorAll<HTMLAnchorElement>("a[data-history-recent]");
      expect(recent).toHaveLength(2);
      await act(async () => {
        recent[1]!.click();
        await new Promise((r) => setTimeout(r, 20));
      });
      expect(window.location.hash).toBe(`#/task/${askingWide.number}/history`);
      // jsdom 點連結換網址不一定送得到事件，這裡補一次。
      await act(async () => {
        window.dispatchEvent(new HashChangeEvent("hashchange"));
      });
      expect(host.querySelector("[data-history]")).not.toBeNull();
      expect([...host.querySelectorAll("[data-history-body]")].map((b) => b.textContent)).toEqual(["乙的全文"]);
      expect(seen).toContain("乙");
      expect(host.querySelector("a[data-history-recent]")).toBeNull();
      expect(calls).toHaveLength(1);
    } finally {
      delete proto.scrollIntoView;
    }
  });

  it("點任何一站回到那一站", async () => {
    const number = askingWide.number;
    const host = await mountRouted();
    const count = tabs(host).filter((t) => t.getAttribute("aria-disabled") !== "true").length;
    expect(count).toBeGreaterThan(1);
    for (let i = 0; i < count; i++) {
      await act(async () => {
        window.location.hash = `#/task/${number}/history`;
        await new Promise((r) => setTimeout(r, 20));
      });
      const tab = tabs(host).filter((t) => t.getAttribute("aria-disabled") !== "true")[i]!;
      const step = tab.dataset.step;
      await act(async () => {
        tab.click();
        await new Promise((r) => setTimeout(r, 20));
      });
      expect(host.querySelector("[data-history]"), step).toBeNull();
      expect(selectedTabs(host).map((t) => t.dataset.step), step).toEqual([step]);
    }
  });
});

// 一筆走過分辨到審查、現在在實作、沒在等的任務：分辨、規格以外都看得到「能點」與「不能點」。
function walking(current: Station, visited: Station[]): Task {
  const base = structuredClone(tasks.find((x) => x.state === "open" && x.place?.state !== "waiting" && x.line != null)!);
  base.line.current = current;
  for (const s of base.line.stations) {
    s.visited = visited.includes(s.station);
    s.current = s.station === current;
  }
  base.place = { ...base.place!, box: current as never, state: "running" };
  return base;
}

// 規格讀到了：需求核准、設計等你核准、任務還沒寫。讀不到時左欄的規格格不能點（task-spec-steps-live 6.1）。
const loadedSpec = {
  phase: "loaded",
  feature: {
    name: "demo",
    issue: null,
    files: {},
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
  },
} as never;

let root: Root;
// 把網址的 hash 接到 TaskPage 的 station，像 App 那樣：hashchange 才換路由。
function Routed({ list, number, extra }: { list: Task[]; number: number; extra: Partial<Parameters<typeof TaskPage>[0]> }) {
  const [r, setR] = useState(() => parseRoute(window.location.hash));
  useEffect(() => {
    const on = (): void => setR(parseRoute(window.location.hash));
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  const station = r.page === "task" ? r.station : null;
  // App 在 TaskPage 外面包 SubtaskProvider，測試照樣包一層。
  return (
    <SubtaskProvider tasks={list} relations={extra.relations ?? { phase: "loading" }}>
      <TaskPage number={number} raw={String(number)} tasks={list} now="2026-01-01T00:00:00Z" repo="seed/example" station={station} {...extra} />
    </SubtaskProvider>
  );
}

async function mount(
  number: number,
  list: Task[] = tasks,
  hash = `#/task/${number}`,
  extra: Partial<Parameters<typeof TaskPage>[0]> = {},
): Promise<{ host: HTMLElement; render: (n: number, l: Task[]) => Promise<void> }> {
  window.location.hash = hash;
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  const render = async (n: number, l: Task[]): Promise<void> => {
    await act(async () => {
      root.render(
        <Providers>
          <Routed list={l} number={n} extra={extra} />
        </Providers>,
      );
    });
  };
  await render(number, list);
  await act(async () => {});
  return { host, render };
}

// 左欄所有步驟（內文、六站、規格四份）。
const allTabs = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('[role="tablist"][aria-label="任務的站"] [role="tab"]')];
// 其中的六站。
const tabs = (host: HTMLElement): HTMLElement[] => allTabs(host).filter((t) => t.dataset.station !== undefined);
const stepTab = (host: HTMLElement, key: string): HTMLElement => allTabs(host).find((t) => t.dataset.step === key)!;
// 「規格」是標題不能點：點規格就是點它底下的需求那一份。
const tabOf = (host: HTMLElement, key: StationKey): HTMLElement =>
  (key === "spec" ? stepTab(host, "spec-requirements") : undefined) ?? tabs(host).find((t) => t.dataset.station === key)!;
// 選中的站。規格四份當作規格；內文不算站。
const selected = (host: HTMLElement): string[] =>
  allTabs(host)
    .filter((t) => t.getAttribute("aria-selected") === "true")
    .flatMap((t) => (t.dataset.station !== undefined ? [t.dataset.station] : t.dataset.step?.startsWith("spec-") === true ? ["spec"] : []));
const click = async (host: HTMLElement, key: StationKey): Promise<void> => {
  await act(async () => tabOf(host, key).click());
};
const keyDown = async (el: HTMLElement, key: string): Promise<void> => {
  await act(async () => {
    el.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
  });
};
const box = (host: HTMLElement): HTMLTextAreaElement | null => host.querySelector<HTMLTextAreaElement>('textarea[aria-label="回答"]');
const type = async (el: HTMLTextAreaElement, value: string): Promise<void> => {
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    set.call(el, value);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};

describe("分頁列", () => {
  it("role=tablist，一排六格，選中的 aria-selected 而且只有一個", async () => {
    const { host } = await mount(asking.number);
    expect(host.querySelectorAll('[role="tablist"][aria-label="任務的站"]')).toHaveLength(1);
    expect(tabs(host)).toHaveLength(6);
    expect(tabs(host).map((t) => t.dataset.station)).toEqual([...STATION_KEYS]);
    expect(selected(host)).toHaveLength(1);
  });

  it("左欄垂直，第一格是內文，永遠能選", async () => {
    const { host } = await mount(asking.number);
    const list = host.querySelector('[role="tablist"][aria-label="任務的站"]')!;
    expect(list.getAttribute("aria-orientation")).toBe("vertical");
    expect(allTabs(host)[0]!.dataset.step).toBe("body");
    expect(allTabs(host)[0]!.getAttribute("aria-disabled")).toBeNull();
  });

  it("選中的不只靠顏色：aria-selected 加 class，只有一個", async () => {
    const { host } = await mount(asking.number);
    const sel = allTabs(host).filter((t) => t.getAttribute("aria-selected") === "true");
    expect(sel).toHaveLength(1);
    expect(sel[0]!.className).toContain("line-tab-selected");
    for (const t of allTabs(host).filter((x) => x !== sel[0])) expect(t.className).not.toContain("line-tab-selected");
  });

  it("不能點的站 aria-disabled，而且寫原因", async () => {
    const t = walking("實作", ["分辨", "實作"]);
    const { host } = await mount(t.number, [t]);
    const review = tabOf(host, "review");
    expect(review.getAttribute("aria-disabled")).toBe("true");
    expect(review.textContent).not.toContain("還沒走到");
    expect(review.getAttribute("title")).toBe("還沒走到");
    expect(review.getAttribute("aria-label")).toContain("還沒走到");
    expect(tabOf(host, "implement").getAttribute("aria-disabled")).toBeNull();
  });

  it("簡單任務跳過的規格站不能點，寫原因", async () => {
    const t = walking("實作", ["分辨", "實作"]);
    expect(stationStates(t, null).stations.find((s) => s.key === "spec")?.status).toBe("skipped");
    const { host } = await mount(t.number, [t]);
    expect(tabOf(host, "spec").getAttribute("aria-disabled")).toBe("true");
    expect(tabOf(host, "spec").textContent).toContain("直接實作，跳過");
    expect(tabOf(host, "review").getAttribute("aria-disabled")).toBe("true");
  });

  it("上下鍵只在能選的步驟之間移動，略過不能選的", async () => {
    const t = walking("實作", ["分辨", "規格", "實作"]);
    const { host } = await mount(t.number, [t], `#/task/${t.number}/triage`, { spec: loadedSpec });
    const enabled = (): string[] => allTabs(host).filter((x) => x.getAttribute("aria-disabled") !== "true").map((x) => x.dataset.step!);
    expect(allTabs(host).some((x) => x.getAttribute("aria-disabled") === "true"), "要有不能選的").toBe(true);
    expect(enabled().length).toBeGreaterThanOrEqual(4);
    const sel = (): string => allTabs(host).find((x) => x.getAttribute("aria-selected") === "true")!.dataset.step!;
    expect(sel()).toBe("triage");
    const list = enabled();
    const at = list.indexOf("triage");
    await keyDown(stepTab(host, "triage"), "ArrowDown");
    expect(sel()).toBe(list[at + 1]);
    await keyDown(stepTab(host, sel()), "ArrowUp");
    expect(sel()).toBe("triage");
    await keyDown(stepTab(host, "triage"), "End");
    expect(sel()).toBe(list[list.length - 1]);
    await keyDown(stepTab(host, sel()), "ArrowDown");
    expect(sel()).toBe(list[0]);
  });

  it("選內文：中間顯示 Task.body，網址是 /body", async () => {
    const t = walking("實作", ["分辨", "實作"]);
    const { host } = await mount(t.number, [t], `#/task/${t.number}/body`);
    expect(selected(host)).toEqual([]);
    expect(stepTab(host, "body").getAttribute("aria-selected")).toBe("true");
    expect(host.querySelector('[data-block="task-body"]')?.textContent).toBe(t.body);
    expect(window.location.hash).toBe(`#/task/${t.number}/body`);
  });

  it("內文用 Text 畫：標題與清單是標題與清單元素", async () => {
    const t = { ...walking("實作", ["分辨", "實作"]), body: "## 要做\n\n- 甲\n- 乙" };
    const { host } = await mount(t.number, [t], `#/task/${t.number}/body`);
    const block = host.querySelector('[data-block="task-body"]');
    expect(block?.querySelector("h2")?.textContent).toBe("要做");
    expect(block?.querySelectorAll("li").length).toBe(2);
  });

  it("內文是空的：沒有內文區塊", async () => {
    const t = { ...walking("實作", ["分辨", "實作"]), body: "" };
    const { host } = await mount(t.number, [t], `#/task/${t.number}/body`);
    expect(host.querySelector('[data-block="task-body"]')).toBeNull();
  });

  it("規格四份各有網址：/spec/design 選中設計那一格", async () => {
    const t = walking("實作", ["分辨", "規格", "實作"]);
    const { host } = await mount(t.number, [t], `#/task/${t.number}/spec/design`, { spec: loadedSpec });
    expect(stepTab(host, "spec-design").getAttribute("aria-selected")).toBe("true");
    expect(window.location.hash).toBe(`#/task/${t.number}/spec/design`);
  });
});

describe("網址", () => {
  it("沒帶站名：跟隨中，開現在的站，網址不補", async () => {
    const t = walking("實作", ["分辨", "實作"]);
    const { host } = await mount(t.number, [t]);
    expect(selected(host)).toEqual(["implement"]);
    expect(window.location.hash).toBe(`#/task/${t.number}`);
  });

  it("站名認不得：開現在的站，網址補成不帶站", async () => {
    const t = walking("實作", ["分辨", "實作"]);
    const { host } = await mount(t.number, [t], `#/task/${t.number}/nothing`);
    expect(selected(host)).toEqual(["implement"]);
    expect(window.location.hash).toBe(`#/task/${t.number}`);
  });

  it("資料還沒讀完（settled=false）：指到暫時走不到的站，網址不先補成現在的站", async () => {
    const t = walking("規格", ["分辨", "規格"]);
    t.place = { ...t.place!, awaiting_children: false };
    await mount(t.number, [t], `#/task/${t.number}/implement`, { settled: false });
    expect(window.location.hash).toBe(`#/task/${t.number}/implement`);
  });

  it("資料讀完了（預設）：指到還沒走到的站，網址補成不帶站", async () => {
    const t = walking("規格", ["分辨", "規格"]);
    t.place = { ...t.place!, awaiting_children: false };
    await mount(t.number, [t], `#/task/${t.number}/implement`);
    expect(window.location.hash).toBe(`#/task/${t.number}`);
  });

  it("點別的站網址帶站，點回現在的站網址回到不帶站，而且不新增歷史", async () => {
    const t = walking("實作", ["分辨", "實作"]);
    const { host } = await mount(t.number, [t]);
    const before = window.history.length;
    await click(host, "triage");
    expect(window.location.hash).toBe(`#/task/${t.number}/triage`);
    expect(selected(host)).toEqual(["triage"]);
    await click(host, "implement");
    expect(window.location.hash).toBe(`#/task/${t.number}`);
    expect(window.history.length).toBe(before);
  });

  it("舊網址 #/task/<編號>/intake 開分辨那一格，面板是分辨的", async () => {
    const t = walking("實作", ["分辨", "實作"]);
    const { host } = await mount(t.number, [t], `#/task/${t.number}/intake`);
    expect(selected(host)).toEqual(["triage"]);
    expect(host.querySelector('[data-station-panel="triage"]')).not.toBeNull();
  });

  it("重新整理（重掛）停在同一站", async () => {
    const t = walking("實作", ["分辨", "實作"]);
    const { host } = await mount(t.number, [t]);
    await click(host, "triage");
    document.body.innerHTML = "";
    const again = await mount(t.number, [t], window.location.hash);
    expect(selected(again.host)).toEqual(["triage"]);
  });

  it("指到還沒走到的站：開現在的站，網址補成現在的站，沒有提示句", async () => {
    const t = walking("實作", ["分辨", "實作"]);
    const { host } = await mount(t.number, [t], `#/task/${t.number}/verify`);
    expect(selected(host)).toEqual(["implement"]);
    expect(host.querySelector(".task-head-notice")).toBeNull();
    expect(host.textContent).not.toContain("還沒走到：");
    expect(host.querySelector('[data-part="goto-current"]')).toBeNull();
    expect(window.location.hash).toBe(`#/task/${t.number}`);
  });

  it("已關任務開最後走到的站，網址不補", async () => {
    const { host } = await mount(closedTask.number);
    const last = stationStates(closedTask, null).current;
    expect(selected(host)).toEqual([last]);
    expect(window.location.hash).toBe(`#/task/${closedTask.number}`);
  });

  it("等你決定的任務沒帶站名：開它停下來的那一站", async () => {
    const review = tasks.find((x) => x.place?.box === "審查關卡" && x.state === "open")!;
    const { host } = await mount(review.number);
    expect(selected(host)).toEqual(["review"]);
  });

  it("等你決定而判不出站（待補充沒有來源）：開現在的站，決定的按鈕照樣在", async () => {
    const { host } = await mount(asking.number);
    expect(selected(host)).toEqual([stationStates(asking, null).current]);
    expect(box(host)).not.toBeNull();
  });
});

describe("主任務的子任務在進行：開「子任務」", () => {
  const gate = { generated: true, approved: true };
  const splitSpec = {
    phase: "loaded",
    feature: {
      name: "demo",
      issue: null,
      files: {},
      spec_json: { sha: "s", content: JSON.stringify({ phase: "implementing", approvals: { requirements: gate, design: gate, tasks: gate } }) },
    },
  } as never;

  // 一筆走過分辨、規格的主任務與一筆子任務。place 預設是拆完、派工沒在跑它。
  function setup(place: object = {}, kidOver: Partial<Task> = {}): { list: Task[]; parent: Task; kid: Task; extra: Partial<Parameters<typeof TaskPage>[0]> } {
    const parent = walking("規格", ["分辨", "規格"]);
    parent.status_labels = ["fac-needs-spec"];
    parent.place = { ...parent.place!, state: "queued", awaiting_children: true, ...place };
    const kid = { ...walking("實作", ["分辨", "實作"]), number: parent.number + 1000, ...kidOver };
    const ok = { status: "ok", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [] };
    const relations = {
      phase: "loaded",
      status: "ok",
      relations: { [parent.number]: { ...ok, children: [kid.number] }, [kid.number]: { ...ok, parent: parent.number } },
    } as never;
    return { list: [parent, kid], parent, kid, extra: { relations, spec: splitSpec } };
  }
  const selectedStep = (host: HTMLElement): string[] => allTabs(host).filter((t) => t.getAttribute("aria-selected") === "true").map((t) => t.dataset.step!);
  const subtaskList = (host: HTMLElement): Element | null => host.querySelector('[data-block="subtask-list"]');
  const notSplit = (parent: Task): Task => ({ ...parent, place: { ...parent.place!, awaiting_children: false, state: "running" } });

  it.each([
    ["子任務在跑", {}],
    ["子任務全部待派工", { place: { box: "實作", state: "queued", since: null } }],
    ["子任務都關了、主任務還沒收尾", { state: "closed", place: null }],
  ])("%s：左欄選中子任務，中間是子任務清單", async (_name, kidOver) => {
    const { list, parent, extra } = setup({}, kidOver as Partial<Task>);
    const { host } = await mount(parent.number, list, `#/task/${parent.number}`, extra);
    expect(selectedStep(host)).toEqual(["subtasks"]);
    expect(subtaskList(host)).not.toBeNull();
    expect(followBtn(host)?.textContent).toBe("跟隨中");
    expect(window.location.hash).toBe(`#/task/${parent.number}`);
  });

  it("主任務自己在等廠主決定：照舊開那一站", async () => {
    const { list, parent, extra } = setup({ box: "待裁決", state: "waiting", stopped_from: "規格", awaiting_children: false });
    parent.status_labels = ["fac-needs-decision"];
    const { host } = await mount(parent.number, list, `#/task/${parent.number}`, extra);
    expect(selected(host)).toEqual(["spec"]);
  });

  it.each([
    ["規格站正在跑", { state: "running" }],
    ["規格框在等廠主", { state: "waiting" }],
  ])("%s：照舊開規格", async (_name, place) => {
    const { list, parent, extra } = setup(place);
    const { host } = await mount(parent.number, list, `#/task/${parent.number}`, extra);
    expect(selected(host)).toEqual(["spec"]);
  });

  it.each([
    ["工人失敗", "worker-failed"],
    ["工人停了", "worker-stopped"],
    ["記成往前了、標籤沒變", "advanced-stuck"],
  ])("子任務都關了、主任務的%s：照舊開規格", async (_name, code) => {
    const { list, parent, extra } = setup({}, { state: "closed", place: null });
    parent.waiting_note = { code, human: true, reason: "要人出手" };
    const { host } = await mount(parent.number, list, `#/task/${parent.number}`, extra);
    expect(selected(host)).toEqual(["spec"]);
    expect(subtaskList(host)).toBeNull();
  });

  it("派工只是在等子任務：照樣開子任務", async () => {
    const { list, parent, extra } = setup();
    parent.waiting_note = { code: "children", human: false, reason: "不派工。在等子任務" };
    const { host } = await mount(parent.number, list, `#/task/${parent.number}`, extra);
    expect(selectedStep(host)).toEqual(["subtasks"]);
  });

  it("頁面開著時子任務開出來了：跟隨中自動換到子任務", async () => {
    const { list, parent, kid, extra } = setup();
    const { host, render } = await mount(parent.number, [notSplit(parent), kid], `#/task/${parent.number}`, extra);
    expect(selected(host)).toEqual(["spec"]);
    await render(parent.number, list);
    expect(selectedStep(host)).toEqual(["subtasks"]);
    expect(followBtn(host)?.textContent).toBe("跟隨中");
  });

  it("廠主自己點了別的步驟：不跳走；按跟隨回到子任務", async () => {
    const { list, parent, kid, extra } = setup();
    const { host, render } = await mount(parent.number, [notSplit(parent), kid], `#/task/${parent.number}`, extra);
    await click(host, "triage");
    await render(parent.number, list);
    expect(selectedStep(host)).toEqual(["triage"]);
    expect(followBtn(host)?.textContent).toContain("有新進度：子任務");
    await act(async () => followBtn(host)!.click());
    expect(selectedStep(host)).toEqual(["subtasks"]);
  });

  it("在子任務上點需求：開需求，不被帶回子任務", async () => {
    const { list, parent, extra } = setup();
    const { host } = await mount(parent.number, list, `#/task/${parent.number}`, extra);
    await click(host, "spec");
    expect(selectedStep(host)).toEqual(["spec-requirements"]);
    expect(window.location.hash).toBe(`#/task/${parent.number}/spec/requirements`);
  });

  it("網址指定某一份規格：照舊開那一份", async () => {
    const { list, parent, extra } = setup();
    const { host } = await mount(parent.number, list, `#/task/${parent.number}/spec/design`, extra);
    expect(selectedStep(host)).toEqual(["spec-design"]);
    expect(window.location.hash).toBe(`#/task/${parent.number}/spec/design`);
  });
});

describe("header 與外框", () => {
  it("header 只有編號、標題、GitHub 連結；看的就是現在的站時沒有按鈕與狀態；沒有「你當初要什麼」", async () => {
    const t = walking("實作", ["分辨", "實作"]);
    const { host } = await mount(t.number, [t]);
    const head = host.querySelector('[data-block="decide-header"]')!;
    expect(head.textContent).not.toContain(`#${t.number}`);
    expect(head.textContent).toContain(t.title);
    expect(head.querySelector('[data-part="status"]')).toBeNull();
    expect(head.querySelector('[data-part="goto-current"]')).toBeNull();
    const gh = head.querySelector('a[data-part="github"]')!;
    expect(gh.getAttribute("href")).toBe(`https://github.com/seed/example/issues/${t.number}`);
    expect(gh.getAttribute("aria-label")).toBe("在 GitHub 開啟");
    expect(gh.getAttribute("title")).toBe("在 GitHub 開啟");
    expect(gh.textContent).toBe("");
    expect(gh.querySelector("svg")).not.toBeNull();
    expect(head.querySelector(".label")).toBeNull();
    expect(host.textContent).not.toContain("你當初要什麼");
    expect(host.querySelector(".crumb-parent")).toBeNull();
    expect(host.textContent).not.toContain("主任務：");
    expect(head.querySelector(".crumb-self-title")?.textContent).toBe(t.title);
  });

  it("看別的站：頂端沒有「前往目前位置」，GitHub 圖示在標題行裡", async () => {
    const t = walking("實作", ["分辨", "實作"]);
    const { host } = await mount(t.number, [t], `#/task/${t.number}/triage`);
    expect(selected(host)).toEqual(["triage"]);
    expect(host.querySelector('[data-part="goto-current"]')).toBeNull();
    expect(host.textContent).not.toContain("前往目前位置");
    expect(host.querySelector(".three-col-head-line")).toBeNull();
    expect(host.querySelector("h2.heading-title")!.querySelector('a[data-part="github"]')).not.toBeNull();
  });

  it("已關掉的任務看別的站：沒有跟隨按鈕", async () => {
    const { host } = await mount(closedTask.number);
    const last = stationStates(closedTask, null).current;
    const other = tabs(host).find((x) => x.dataset.station !== last && x.getAttribute("aria-disabled") !== "true");
    if (other !== undefined) await click(host, other.dataset.station as StationKey);
    expect(followBtn(host)).toBeNull();
  });

  // 一筆子任務與它的主任務。relations 的 parent 可以換成讀不到、沒有主任務等情況。
  function subtaskSetup(opts: { subTitle?: string; parentTitle?: string } = {}): { t: Task; parent: Task; rel: (r: object) => never } {
    const base = walking("實作", ["分辨", "實作"]);
    const t = { ...base, title: opts.subTitle ?? "demo-feature 第 3 塊：任務頁頂端" };
    const parent = { ...structuredClone(base), number: base.number + 1000, title: opts.parentTitle ?? "示範主任務的完整標題" };
    const ok = { status: "ok", parent: parent.number, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [] };
    const rel = (r: object): never => ({ phase: "loaded", status: "ok", relations: { [t.number]: { ...ok, ...r } } }) as never;
    return { t, parent, rel };
  }

  it("子任務：標題只有一行，順序是主任務編號、主任務標題、斜線、編號、標題；主任務段連到主任務", async () => {
    const { t, parent, rel } = subtaskSetup();
    const { host } = await mount(t.number, [t, parent], `#/task/${t.number}`, { relations: rel({}) });
    const h2 = host.querySelector("h2.heading-title")!;
    const line = h2.querySelector<HTMLAnchorElement>("a.crumb-parent")!;
    expect(line.getAttribute("href")).toBe(`#/task/${parent.number}`);
    expect(line.textContent).toBe(`${parent.number}${parent.title}`);
    expect(line.getAttribute("title")).toBe(`#${parent.number} ${parent.title}`);
    expect(h2.textContent).toBe(`${parent.number}${parent.title}/${t.number}任務頁頂端`);
    expect(h2.textContent).not.toContain("#");
    expect(h2.textContent).not.toContain("主任務：");
    expect(h2.querySelector(".crumb-self")?.getAttribute("title")).toBe(t.title);
    expect(h2.querySelector('a[data-part="github"]')).not.toBeNull();
  });

  it("主任務標題讀不到：只有主任務編號，仍是連結", async () => {
    const { t, parent, rel } = subtaskSetup({ parentTitle: "" });
    const { host } = await mount(t.number, [t, parent], `#/task/${t.number}`, { relations: rel({}) });
    const line = host.querySelector(".crumb-parent")!;
    expect(line.textContent).toBe(`${parent.number}`);
    expect(line.getAttribute("href")).toBe(`#/task/${parent.number}`);
    expect(line.getAttribute("title")).toBe(`#${parent.number}`);
  });

  it("不是子任務、關係 loading、failed、主任務不在清單：沒有主任務段與斜線，標題逐字等於原標題", async () => {
    const { t, parent, rel } = subtaskSetup();
    const cases: [string, Task[], unknown][] = [
      ["沒有主任務", [t, parent], rel({ parent: null })],
      ["loading", [t, parent], { phase: "loading" }],
      ["failed", [t, parent], { phase: "loaded", status: "failed" }],
      ["這一筆的關係讀不到", [t, parent], rel({ status: "failed" })],
      ["主任務不在清單", [t], rel({})],
    ];
    for (const [name, list, relations] of cases) {
      document.body.innerHTML = "";
      const { host } = await mount(t.number, list, `#/task/${t.number}`, { relations: relations as never });
      expect(host.querySelector(".crumb-parent"), name).toBeNull();
      expect(host.querySelector(".crumb-sep"), name).toBeNull();
      expect(host.querySelector("h2.heading-title .crumb-self-title")?.textContent, name).toBe(t.title);
      expect(host.textContent, name).not.toContain("主任務：");
    }
  });

  it("沒有 repo：標題行沒有 GitHub 圖示", async () => {
    const t = walking("實作", ["分辨", "實作"]);
    const { host } = await mount(t.number, [t], undefined, { repo: "" });
    expect(host.querySelector('a[data-part="github"]')).toBeNull();
  });

  it("主任務標題含 <script>：當純文字，沒有 script 元素", async () => {
    const { t, parent, rel } = subtaskSetup({ parentTitle: "<script>alert(1)</script>" });
    const { host } = await mount(t.number, [t, parent], `#/task/${t.number}`, { relations: rel({}) });
    const line = host.querySelector(".crumb-parent")!;
    expect(line.querySelector("script")).toBeNull();
    expect(line.textContent).toBe(`${parent.number}<script>alert(1)</script>`);
  });

  it("三欄：左欄、中間、右欄；換步驟左右欄不重掛，右欄放四區", async () => {
    const t = walking("實作", ["分辨", "實作"]);
    const { host } = await mount(t.number, [t]);
    const left = host.querySelector(".three-col-left");
    const right = host.querySelector('[data-block="info-rail"]');
    expect(left).not.toBeNull();
    for (const name of ["task", "decisions", "history"]) {
      expect(right?.querySelector(`[data-info="${name}"]`), name).not.toBeNull();
    }
    expect(right?.querySelector('[data-info="children"]')).toBeNull();
    expect(right?.querySelector('[data-info="runs"]')).toBeNull();
    await click(host, "triage");
    expect(host.querySelector(".three-col-left")).toBe(left);
    expect(host.querySelector('[data-block="info-rail"]')).toBe(right);
  });
});

describe("左欄依種類（left-column-by-kind 2.1）", () => {
  const stepKeys = (host: HTMLElement): string[] => allTabs(host).map((t) => t.dataset.step!);
  // 主任務：走過規格、有兩筆子任務，現在在實作。
  function parentSetup(): { p: Task; kids: Task[]; list: Task[]; rel: never } {
    const base = walking("實作", ["分辨", "規格", "實作"]);
    const p = { ...base, status_labels: ["fac-needs-spec"] } as Task;
    const kids = [1, 2].map((i) => ({ ...structuredClone(base), number: base.number + 100 + i, title: `主任務 第 ${i} 塊` }));
    const ok = { status: "ok", parent: null, children: kids.map((k) => k.number), blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [] };
    const childOk = (n: number) => ({ ...ok, parent: n, children: [] });
    const relations = { phase: "loaded", status: "ok", relations: { [p.number]: ok, ...Object.fromEntries(kids.map((k) => [k.number, childOk(p.number)])) } } as never;
    return { p, kids, list: [p, ...kids], rel: relations };
  }

  it("打開主任務：沒有實作、審查、驗證，有子任務，在規格之後、上線之前", async () => {
    const { p, list, rel } = parentSetup();
    const { host } = await mount(p.number, list, `#/task/${p.number}`, { relations: rel });
    const keys = stepKeys(host);
    expect(keys[0]).toBe("body");
    for (const k of ["implement", "review", "verify"]) expect(keys).not.toContain(k);
    expect(keys.indexOf("subtasks")).toBeGreaterThan(keys.indexOf("spec"));
    expect(keys.indexOf("subtasks")).toBeLessThan(keys.indexOf("ship"));
  });

  it("主任務現在在實作：跟隨中選中「子任務」，中間是子任務清單", async () => {
    const { p, list, rel } = parentSetup();
    const { host } = await mount(p.number, list, `#/task/${p.number}`, { relations: rel });
    expect(stepTab(host, "subtasks").getAttribute("aria-selected")).toBe("true");
    expect(host.querySelector('[data-block="subtask-list"]')).not.toBeNull();
  });

  it("網址 /implement 指到主任務：開現在的站（子任務），網址補成不帶站", async () => {
    const { p, list, rel } = parentSetup();
    const { host } = await mount(p.number, list, `#/task/${p.number}/implement`, { relations: rel });
    expect(stepTab(host, "subtasks").getAttribute("aria-selected")).toBe("true");
    expect(window.location.hash).toBe(`#/task/${p.number}`);
  });

  it("點「子任務」：中間有子任務清單，不是內文", async () => {
    const { p, list, rel } = parentSetup();
    const { host } = await mount(p.number, list, `#/task/${p.number}/body`, { relations: rel });
    expect(host.querySelector('[data-block="subtask-list"]')).toBeNull();
    await act(async () => stepTab(host, "subtasks").click());
    expect(host.querySelector('[data-block="subtask-list"]')).not.toBeNull();
  });

  it("打開子任務：內文、實作、審查、驗證、上線，沒有分辨與規格", async () => {
    const { p, kids, list, rel } = parentSetup();
    const k = kids[0]!;
    const { host } = await mount(k.number, list, `#/task/${k.number}`, { relations: rel });
    const keys = stepKeys(host);
    expect(keys).toEqual(["body", "implement", "review", "verify", "ship"]);
    expect(keys).not.toContain("subtasks");
    expect(p.number).not.toBe(k.number);
  });
});

const followBtn = (host: HTMLElement): HTMLButtonElement | null => host.querySelector<HTMLButtonElement>('[data-part="follow"]');
const followText = (host: HTMLElement): string => host.querySelector(".follow-def")?.textContent ?? "";

describe("跟隨", () => {
  it("網址不帶站：跟隨中，按鈕是「跟隨中」，點了網址不變", async () => {
    const t = walking("實作", ["分辨", "實作"]);
    const { host } = await mount(t.number, [t]);
    expect(selected(host)).toEqual(["implement"]);
    expect(followBtn(host)!.dataset.f).toBe("on");
    expect(followBtn(host)!.textContent).toBe("跟隨中");
    expect(followBtn(host)!.getAttribute("aria-disabled")).toBe("true");
    await act(async () => followBtn(host)!.click());
    expect(window.location.hash).toBe(`#/task/${t.number}`);
  });

  it("按鈕在左欄、步驟列後面", async () => {
    const t = walking("實作", ["分辨", "實作"]);
    const { host } = await mount(t.number, [t]);
    const nav = host.querySelector(".three-col-left")!;
    const rail = nav.querySelector('[role="tablist"]')!;
    expect(nav.contains(followBtn(host))).toBe(true);
    expect(rail.compareDocumentPosition(followBtn(host)!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("點別的站：網址帶站，按鈕是「已暫停跟隨」，按下去網址回到不帶站", async () => {
    const t = walking("實作", ["分辨", "實作"]);
    const { host } = await mount(t.number, [t]);
    await click(host, "triage");
    expect(window.location.hash).toBe(`#/task/${t.number}/triage`);
    expect(followBtn(host)!.dataset.f).toBe("paused");
    expect(followText(host)).toBe("已暫停跟隨");
    await act(async () => followBtn(host)!.click());
    expect(window.location.hash).toBe(`#/task/${t.number}`);
    expect(selected(host)).toEqual(["implement"]);
    expect(followBtn(host)!.dataset.f).toBe("on");
  });

  it("暫停中現在的站換了：按鈕是「有新進度：」加站名，畫面不換", async () => {
    const t = walking("審查", ["分辨", "實作", "審查"]);
    const { host, render } = await mount(t.number, [t], `#/task/${t.number}/triage`);
    expect(selected(host)).toEqual(["triage"]);
    const next = walking("驗證", ["分辨", "實作", "審查", "驗證"]);
    next.number = t.number;
    await render(t.number, [next]);
    expect(selected(host)).toEqual(["triage"]);
    expect(followBtn(host)!.dataset.f).toBe("news");
    expect(followText(host)).toBe("有新進度：驗證");
    expect(host.querySelector('[data-part="goto-current"]')).toBeNull();
    expect(host.querySelector(".line-moved")).toBeNull();
    expect(window.location.hash).toBe(`#/task/${t.number}/triage`);
    await act(async () => followBtn(host)!.click());
    expect(selected(host)).toEqual(["verify"]);
    expect(window.location.hash).toBe(`#/task/${t.number}`);
  });

  it("跟隨中現在的站換了：自動切過去，網址不動", async () => {
    const t = walking("審查", ["分辨", "實作", "審查"]);
    const { host, render } = await mount(t.number, [t]);
    expect(selected(host)).toEqual(["review"]);
    const next = walking("驗證", ["分辨", "實作", "審查", "驗證"]);
    next.number = t.number;
    await render(t.number, [next]);
    expect(selected(host)).toEqual(["verify"]);
    expect(followBtn(host)!.dataset.f).toBe("on");
    expect(window.location.hash).toBe(`#/task/${t.number}`);
  });

  it("點左欄現在的站：網址回到不帶站", async () => {
    const t = walking("實作", ["分辨", "實作"]);
    const { host } = await mount(t.number, [t], `#/task/${t.number}/triage`);
    await click(host, "implement");
    expect(window.location.hash).toBe(`#/task/${t.number}`);
    expect(followBtn(host)!.dataset.f).toBe("on");
  });

  it("網址有 run 段：按鈕是暫停", async () => {
    const t = walking("實作", ["分辨", "實作"]);
    const { host } = await mount(t.number, [t], `#/task/${t.number}/run/1`, { run: 1 });
    expect(followBtn(host)!.dataset.f).toBe("paused");
  });

  it("輸入框有字、站換了：畫面不換，按鈕是「有新進度」；清空後換", async () => {
    const { host, render } = await mount(askingWide.number, [askingWide]);
    const first = selected(host);
    await type(box(host)!, "打到一半");
    const next = walking("驗證", ["分辨", "實作", "審查", "驗證"]);
    next.number = askingWide.number;
    await render(askingWide.number, [next]);
    expect(selected(host)).toEqual(first);
    expect(followBtn(host)!.dataset.f).toBe("news");
    expect(followText(host)).toBe("有新進度：驗證");
    expect(window.location.hash).toBe(`#/task/${askingWide.number}`);
    await render(askingWide.number, [askingWide]);
    expect(selected(host)).toEqual(first);
    await type(box(host)!, "");
    await render(askingWide.number, [next]);
    expect(selected(host)).toEqual(["verify"]);
    expect(followBtn(host)!.dataset.f).toBe("on");
  });

  it("輸入框有字、站換了：按按鈕馬上換，草稿還在", async () => {
    const { host, render } = await mount(askingWide.number, [askingWide], `#/task/${askingWide.number}`, { spec: loadedSpec });
    const first = selected(host);
    await type(box(host)!, "留著");
    const next = walking("驗證", ["分辨", "實作", "審查", "驗證"]);
    next.number = askingWide.number;
    await render(askingWide.number, [next]);
    await act(async () => followBtn(host)!.click());
    expect(selected(host)).toEqual(["verify"]);
    await render(askingWide.number, [askingWide]);
    await click(host, first[0] as StationKey);
    expect(box(host)!.value).toBe("留著");
  });

  it("兩段字都在按鈕裡（預設與移上去）", async () => {
    const t = walking("實作", ["分辨", "實作"]);
    const { host } = await mount(t.number, [t], `#/task/${t.number}/triage`);
    expect(followBtn(host)!.querySelector(".follow-def")!.textContent).toBe("已暫停跟隨");
    expect(followBtn(host)!.querySelector(".follow-hov")!.textContent).toBe("回到正在進行的站");
  });

  it("已關掉的任務沒有跟隨按鈕", async () => {
    const { host } = await mount(closedTask.number);
    expect(followBtn(host)).toBeNull();
  });
});

describe("往下一站的提示", () => {

  it("沒有新站就沒有提示", async () => {
    const { host, render } = await mount(asking.number);
    await render(asking.number, reread());
    expect(host.querySelector(".line-moved")).toBeNull();
  });
});

describe("草稿與換任務", () => {
  it("在等的那一站打字，切站再切回，字還在；沒有寫 localStorage", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const { host } = await mount(askingWide.number, [askingWide], `#/task/${askingWide.number}`, { spec: loadedSpec });
    const waitingKey = selected(host)[0] as StationKey;
    expect(box(host)).not.toBeNull();
    await type(box(host)!, "打到一半");
    const away = tabs(host).find((t) => t.dataset.station !== waitingKey && t.getAttribute("aria-disabled") !== "true")!;
    expect(away, "要有另一格能點").toBeDefined();
    await click(host, away.dataset.station as StationKey);
    expect(box(host)).toBeNull();
    await click(host, waitingKey);
    expect(box(host)!.value).toBe("打到一半");
    expect(setItem).not.toHaveBeenCalled();
  });

  it("輪詢（換一份 tasks）不清草稿", async () => {
    const { host, render } = await mount(asking.number);
    await type(box(host)!, "輪詢也不清");
    await render(asking.number, reread());
    expect(box(host)!.value).toBe("輪詢也不清");
  });

  it("換任務重掛：字清空", async () => {
    const { host, render } = await mount(asking.number);
    await type(box(host)!, "這一筆的字");
    window.location.hash = `#/task/${other.number}`;
    await render(other.number, tasks);
    await render(asking.number, tasks);
    window.location.hash = `#/task/${asking.number}`;
    await render(asking.number, tasks);
    expect(box(host)!.value).toBe("");
  });
});

describe("沒開的站不掛載", () => {
  it("開別的站時沒有決定的按鈕與回答框", async () => {
    const current = stationStates(askingWide, null).current;
    const away = stationStates(askingWide, null).stations.find((s) => s.key !== current && (s.status === "walked" || s.status === "current"))!;
    expect(away, "要有另一站能開").toBeDefined();
    const { host } = await mount(askingWide.number, [askingWide], `#/task/${askingWide.number}/${away.key}`);
    expect(box(host)).toBeNull();
    expect(host.querySelector('[data-block="risk-note"]')).toBeNull();
  });
});

describe("設計稿收起來的狀態（design-preview-open 2.2）", () => {
  it("收起第一個資料夾，換到別站再回內文，還是收著；重新進這一筆又打開", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (String(url).startsWith("/api/design-dir") ? Response.json({ entries: [] }) : new Response("x", { status: 500 }))));
    const task: Task = { ...structuredClone(askingWide), body: "## 廠主附的設計稿\n\n- 在哪：docs/design/f/\n" };
    const folder = (host: HTMLElement): HTMLElement => host.querySelector<HTMLElement>("[data-design-toggle]")!;
    const { host } = await mount(task.number, [task], `#/task/${task.number}/body`);
    expect(folder(host).getAttribute("aria-expanded")).toBe("true");
    await act(async () => folder(host).click());
    // 換站走網址，hashchange 要等一輪才到。
    const settle = (): Promise<void> => act(() => new Promise<void>((r) => setTimeout(r, 0)));
    const current = stationStates(task, null).current;
    const away = stationStates(task, null).stations.find((s) => s.key !== current && (s.status === "walked" || s.status === "current"))!;
    await act(async () => tabOf(host, away.key).click());
    await settle();
    expect(host.querySelector('[data-block="design-preview"]')).toBeNull();
    await act(async () => stepTab(host, "body").click());
    await settle();
    expect(folder(host).getAttribute("aria-expanded")).toBe("false");

    const again = await mount(task.number, [task], `#/task/${task.number}/body`);
    expect(folder(again.host).getAttribute("aria-expanded")).toBe("true");
  });
});

describe("三站用底部按鈕列", () => {
  it("等決定（待補充）在分辨：回答區在最上面，沒有「問你什麼」、action-dock、.station-decide", async () => {
    const { host } = await mount(asking.number);
    expect(host.querySelector(".station-decide")).toBeNull();
    expect(host.querySelector('[data-block="action-dock"]')).toBeNull();
    expect(host.querySelector('[data-block="ask"]')).toBeNull();
    const answer = host.querySelector('[data-station-panel="triage"] .answer');
    expect(answer, "要有回答區").not.toBeNull();
    // 三顆按鈕並排在回答框下面，沒有另外放在最下面的小按鈕。
    const buttons = [...host.querySelectorAll('[data-station-panel="triage"] [data-part="triage-buttons"] button')].map((b) => b.textContent);
    expect(buttons).toEqual(["送出回答", "送回分辨", "判定不做"]);
    expect(answer!.contains(host.querySelector('[data-part="triage-buttons"]'))).toBe(true);
  });

  it("分辨站等回答，但狀態標籤不是剛好一個：回答區回傳空，底部列要在，看得到為什麼不能按", async () => {
    const t = structuredClone(asking);
    t.status_labels = ["fac-needs-info", "fac-ready"];
    const { host } = await mount(t.number, [t], `#/task/${t.number}/triage`);
    expect(host.querySelector('[data-station-panel="triage"] .answer')).toBeNull();
    expect(host.querySelector('[data-block="action-dock"]')).not.toBeNull();
  });

  it("分辨、實作、上線三站的中欄都沒有「標籤紀錄」", async () => {
    const t = walking("上線", ["分辨", "實作", "上線"]);
    for (const s of t.line.stations) s.label_events = [{ at: "2026-01-01T00:00:00Z", label: "fac-ready", action: "labeled" }] as never;
    for (const key of ["triage", "implement", "ship"]) {
      document.body.innerHTML = "";
      const { host } = await mount(t.number, [t], `#/task/${t.number}/${key}`);
      const panel = host.querySelector(`[data-station-panel="${key}"]`);
      expect(panel, key).not.toBeNull();
      expect(panel!.textContent, key).not.toContain("標籤紀錄");
      expect(host.querySelector('details[data-part="labels"]'), key).toBeNull();
    }
  });

  describe("不處理的任務：中欄有「關掉」「送回分辨」（next-decision-all-sends 5.2）", () => {
    const WONT = 106;
    const names = (el: Element | null): string[] => [...(el?.querySelectorAll("button") ?? [])].map((b) => b.textContent ?? "");
    const mid = (host: HTMLElement): HTMLElement => host.querySelector<HTMLElement>(".three-col-mid")!;
    const right = (host: HTMLElement): HTMLElement => host.querySelector<HTMLElement>(".three-col-right")!;

    it("中欄有兩顆，右欄沒有", async () => {
      const { host } = await mount(WONT);
      expect(names(mid(host))).toEqual(expect.arrayContaining(["關掉", "送回分辨"]));
      expect(names(right(host))).not.toContain("關掉");
      expect(names(right(host))).not.toContain("送回分辨");
    });

    for (const station of ["審查", "驗證"] as const) {
      it(`走到${station}站之後判不做的，一樣有`, async () => {
        const t = structuredClone(tasks.find((x) => x.number === WONT)!);
        for (const s of t.line.stations) if (s.station === station) s.visited = true;
        const { host } = await mount(WONT, [t]);
        expect(names(mid(host))).toEqual(expect.arrayContaining(["關掉", "送回分辨"]));
      });
    }

    it("「關掉」成功後任務關掉，那一條還在中欄", async () => {
      vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true }), { status: 200 })));
      const t = tasks.find((x) => x.number === WONT)!;
      const { host, render } = await mount(WONT);
      const close = [...mid(host).querySelectorAll("button")].find((b) => b.textContent === "關掉")!;
      await act(async () => close.click());
      await render(WONT, [{ ...t, state: "closed", place: null }]);
      const bars = host.querySelectorAll('[data-block="next-bar"]');
      expect(bars).toHaveLength(1);
      expect(mid(host).contains(bars[0]!)).toBe(true);
      expect(bars[0]!.textContent).toContain("已關掉");
    });
  });

  it("不在等決定：找不到 action-dock 與 .station-decide", async () => {
    const t = walking("實作", ["分辨", "實作"]);
    const { host } = await mount(t.number, [t]);
    expect(host.querySelector('[data-block="action-dock"]')).toBeNull();
    expect(host.querySelector(".station-decide")).toBeNull();
  });
});

describe("讀取畫面（精簡版任務讀完整版）", () => {
  const t = (): Task => structuredClone(tasks.find((x) => x.state === "open" && x.line != null)!);

  it("load 有值：整個內容區畫讀取畫面，有進度條、百分比、秒數，沒有占位", async () => {
    const task = t();
    const { initialLoad } = await import("../load/useLoad.ts");
    const { host } = await mount(task.number, [task], `#/task/${task.number}`, {
      full: { state: "loading", reason: null, load: initialLoad(performance.now()), retry: () => {} },
    });
    const art = host.querySelector('[data-decide="loading"]')!;
    expect(art.querySelectorAll(".loading-screen").length).toBe(1);
    expect(art.querySelector(".progress")).not.toBeNull();
    expect(art.querySelector(".pct strong")!.textContent).toBe("0%");
    expect(art.querySelector(".pct span")!.textContent).toMatch(/秒$/);
    expect(art.querySelector('[role="status"][aria-label="讀取中"]')).toBeNull();
  });

  it("load 沒給：照舊畫占位", async () => {
    const task = t();
    const { host } = await mount(task.number, [task], `#/task/${task.number}`, { full: { state: "loading", reason: null, retry: () => {} } });
    expect(host.querySelector('[data-decide="loading"] [role="status"][aria-label="讀取中"]')).not.toBeNull();
    expect(host.querySelector(".loading-screen")).toBeNull();
  });

  it("failed：原因原文與重試；not-found：找不到，沒有讀取失敗", async () => {
    const task = t();
    const retry = vi.fn();
    const a = await mount(task.number, [task], `#/task/${task.number}`, { full: { state: "failed", reason: "預覽模擬的讀取失敗", load: null, retry } });
    expect(a.host.querySelector('[data-decide="failed"]')!.textContent).toContain("預覽模擬的讀取失敗");
    a.host.querySelector("button")!.click();
    expect(retry).toHaveBeenCalledTimes(1);
    const b = await mount(task.number, [task], `#/task/${task.number}`, { full: { state: "not-found", reason: null, load: null, retry } });
    const gone = b.host.querySelector('[data-decide="not-found"]')!;
    expect(gone.textContent).toContain(`找不到 #${task.number}`);
    expect(gone.textContent).not.toContain("讀取失敗");
  });
});

describe("左欄 stepper 結構", () => {
  const mk = (key: Step["key"], status: Step["status"], note = "", selectable = true): Step => ({ key, status, note, selectable, round: null, redo: false });
  const render = (steps: Step[], selected: Step["key"]): Document =>
    new DOMParser().parseFromString(
      renderToStaticMarkup(
        <MantineProvider>
          <StepRail steps={steps} selected={selected} onSelect={() => {}} panelId="p" />
        </MantineProvider>,
      ),
      "text/html",
    );
  const steps: Step[] = [
    mk("body", "walked"),
    mk("spec-requirements", "running", "寫需求中"),
    mk("spec-ui", "queued"),
    mk("spec-design", "waiting"),
    mk("spec-tasks", "failed"),
    mk("implement", "skipped", "", false),
    mk("review", "skipped", "還要等很久很久的原因", false),
  ];
  it("每一步都有圓點外框，只有最後一步帶 data-last", () => {
    const doc = render(steps, "spec-requirements");
    const tabs = [...doc.querySelectorAll('[role="tab"]')];
    expect(tabs).toHaveLength(steps.length);
    for (const t of tabs) expect(t.querySelector('.step-dot[aria-hidden="true"]')).not.toBeNull();
    expect(doc.querySelectorAll('[data-last="true"]')).toHaveLength(1);
    expect(tabs[tabs.length - 1]!.getAttribute("data-last")).toBe("true");
  });
  it("七種狀態的圓點各渲染不同圖示", () => {
    const seven: Step["status"][] = ["walked", "running", "queued", "waiting", "failed", "skipped", "ahead"];
    const doc = render(seven.map((s, i) => mk(STATION_KEYS[i % STATION_KEYS.length]!, s)), "triage");
    const dots = [...doc.querySelectorAll(".step-dot")].map((e) => e.innerHTML);
    expect(new Set(dots).size).toBe(7);
  });
  it("規格四步帶 step-tab-doc，文字區與無障礙屬性不變", () => {
    const doc = render(steps, "spec-requirements");
    expect(doc.querySelectorAll(".step-tab-doc")).toHaveLength(4);
    expect(doc.querySelector('[role="tablist"]')!.getAttribute("aria-orientation")).toBe("vertical");
    expect(doc.querySelectorAll('[aria-selected="true"]')).toHaveLength(1);
    expect(doc.querySelector('[aria-selected="true"]')!.getAttribute("data-step")).toBe("spec-requirements");
    expect(doc.querySelector('[data-step="review"]')!.textContent).toContain("還要等很久很久的原因");
    expect(doc.querySelector('[data-step="review"] .line-tab-label')!.textContent).toBe("審查");
  });
  it("站名前面有圖示，內文與規格四份沒有", () => {
    const doc = render(steps, "spec-requirements");
    expect(doc.querySelector('[data-step="review"] .line-tab-label svg')).not.toBeNull();
    expect(doc.querySelector('[data-step="body"] .line-tab-label svg')).toBeNull();
    expect(doc.querySelector('[data-step="spec-ui"] .line-tab-label svg')).toBeNull();
  });
  it("要重走的站不畫成綠勾：帶 data-redo，圖示換成重來的箭頭，下一格的連接線不是綠的", () => {
    const redo: Step = { ...mk("implement", "walked", "要重走"), redo: true };
    const doc = render([mk("body", "walked"), mk("triage", "walked"), redo, mk("review", "ahead", "", false)], "body");
    const plain = doc.querySelector('[data-step="triage"] .step-dot')!.innerHTML;
    expect(doc.querySelector('[data-step="implement"]')!.getAttribute("data-redo")).toBe("true");
    expect(doc.querySelector('[data-step="implement"] .step-dot')!.innerHTML).not.toBe(plain);
    expect(doc.querySelector('[data-step="triage"]')!.getAttribute("data-redo")).toBeNull();
    expect(doc.querySelector('[data-step="implement"]')!.getAttribute("data-link")).toBe("done");
    expect(doc.querySelector('[data-step="review"]')!.getAttribute("data-link")).toBeNull();
  });
  it("走過且不是要重走的格帶 data-out，其餘沒有", () => {
    const redo: Step = { ...mk("implement", "walked", "要重走"), redo: true };
    const doc = render([mk("body", "walked"), mk("triage", "walked"), redo, mk("review", "running"), mk("verify", "ahead", "", false)], "body");
    expect(doc.querySelector('[data-step="body"]')!.getAttribute("data-out")).toBe("done");
    expect(doc.querySelector('[data-step="triage"]')!.getAttribute("data-out")).toBe("done");
    for (const k of ["implement", "review", "verify"]) expect(doc.querySelector(`[data-step="${k}"]`)!.getAttribute("data-out")).toBeNull();
  });
  it("第一格帶 data-first、最後一格帶 data-last，只有一步時兩個都帶", () => {
    const doc = render(steps, "body");
    expect(doc.querySelectorAll('[data-first="true"]')).toHaveLength(1);
    expect(doc.querySelector('[data-step="body"]')!.getAttribute("data-first")).toBe("true");
    expect(doc.querySelector('[data-step="review"]')!.getAttribute("data-last")).toBe("true");
    const one = render([mk("body", "walked")], "body");
    const tab = one.querySelector('[data-step="body"]')!;
    expect(tab.getAttribute("data-first")).toBe("true");
    expect(tab.getAttribute("data-last")).toBe("true");
  });
  it("沒有規格時沒有任何 step-tab-doc", () => {
    const doc = render([mk("body", "walked"), mk("triage", "walked"), mk("implement", "running")], "body");
    expect(doc.querySelectorAll(".step-tab-doc")).toHaveLength(0);
  });
  it("選中不同的格，data-out、data-link、data-first、data-last 都一樣", () => {
    const attrs = (d: Document): string[][] =>
      [...d.querySelectorAll('[role="tab"]')].map((e) => ["data-out", "data-link", "data-first", "data-last"].map((a) => e.getAttribute(a) ?? "-"));
    const list = [mk("body", "walked"), mk("triage", "walked"), mk("implement", "running"), mk("review", "ahead", "", false)];
    expect(attrs(render(list, "body"))).toEqual(attrs(render(list, "implement")));
  });
});

describe("右欄決定：點了換站並捲到那一筆", () => {
  const withDecisions = (): Task => {
    const t = walking("審查", ["分辨", "規格", "實作", "審查"]);
    t.decisions = [
      { station: "review", at: "2026-01-01T00:00:00Z", what: "風險說明", result: "看過了", who: "owner" },
      { station: "triage", at: "2026-01-01T00:01:00Z", what: "分辨", result: "簡單，直接做", who: "auto" },
    ];
    return t;
  };
  const proto = HTMLElement.prototype as { scrollIntoView?: unknown };
  afterEach(() => {
    delete proto.scrollIntoView;
  });

  it("點一筆分辨站的決定：網址換成分辨站；分辨站的 stepper 沒有決定那一步，中欄沒有「決定過的」，也不捲動", async () => {
    const t = withDecisions();
    const scroll = vi.fn();
    proto.scrollIntoView = scroll;
    const { host } = await mount(t.number, [t], `#/task/${t.number}/review`);
    const rows = host.querySelectorAll<HTMLAnchorElement>("a.decision-row");
    expect(rows).toHaveLength(2);
    await act(async () => rows[1]!.click());
    await act(async () => {});
    expect(window.location.hash).toBe(`#/task/${t.number}/triage`);
    const mid = host.querySelector<HTMLElement>(".three-col-mid")!;
    expect(mid.querySelector('[aria-label="決定過的"]')).toBeNull();
    expect(mid.textContent).not.toContain("決定過的");
    expect(mid.querySelector("[data-flash]")).toBeNull();
    expect(scroll).not.toHaveBeenCalled();
  });

  it("點一筆指到走不到的站：畫面留在原站，沒有錯誤，沒有捲動", async () => {
    const t = withDecisions();
    t.decisions = [{ station: "ship", at: "2026-01-01T00:00:00Z", what: "上線", result: "決定上線", who: "owner" }];
    const scroll = vi.fn();
    proto.scrollIntoView = scroll;
    const { host } = await mount(t.number, [t], `#/task/${t.number}/review`);
    const shown = (): string | null => host.querySelector("article[data-station]")!.getAttribute("data-station");
    const before = shown();
    await act(async () => host.querySelector<HTMLAnchorElement>("a.decision-row")!.click());
    await act(async () => {});
    expect(shown()).toBe(before);
    expect(scroll).not.toHaveBeenCalled();
    expect(host.querySelector("[data-flash]")).toBeNull();
  });

  it("點之前與點之後 fetch 次數相同", async () => {
    const t = withDecisions();
    proto.scrollIntoView = vi.fn();
    const calls: string[] = [];
    vi.stubGlobal("fetch", async (input: unknown) => {
      calls.push(String(input));
      return new Response("{}", { status: 404 });
    });
    const { host } = await mount(t.number, [t], `#/task/${t.number}/review`);
    const before = calls.length;
    await act(async () => host.querySelectorAll<HTMLAnchorElement>("a.decision-row")[1]!.click());
    await act(async () => {});
    expect(calls.length).toBe(before);
  });
});

describe("站名對照", () => {
  it("六個網址片段對上六個站", () => {
    expect(STATION_KEYS.map((k) => keyOfStation(({ triage: "分辨", spec: "規格", implement: "實作", review: "審查", verify: "驗證", ship: "上線" } as const)[k]))).toEqual([...STATION_KEYS]);
  });
});
