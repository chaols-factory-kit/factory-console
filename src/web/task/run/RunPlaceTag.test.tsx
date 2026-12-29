// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { MachinesResponse, MachineState } from "../../../shared/machines.ts";
import type { Task } from "../../../shared/model.ts";
import { stationStates } from "../../../shared/task-stations.ts";
import { MachinesProvider } from "../../machines/MachinesContext.tsx";
import { StepContent } from "../../mobile/MobileStepper.tsx";
import { Providers } from "../../Providers.tsx";
import { stubMatchMedia } from "../../settings/gateTestKit.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { Implement } from "../stations/Implement.tsx";
import { TriageScene } from "../stations/TriageScene.tsx";
import { Stepper, type RoundSpec, type StepSpec } from "../stepper/Stepper.tsx";
import { RunPlaceContext, RunPlaceTag } from "./RunPlaceTag.tsx";

// 「在輔機跑」標籤（specs/multi-machine design 第 6 節 Boundary 5）。

beforeAll(stubMatchMedia);
afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const SEEN = new Date(2026, 11, 3, 20, 15).toISOString();

const row = (key: string, label: string, state: MachineState = "ok", last_seen: string | null = null) => ({
  key, label, state, slots: 4, running: 1, last_seen, stale: false, cpu: null, memory: null,
});

// 任務 7 在 rows 的第一台輔機跑。
const machines = (rows = [row("h0", "輔機")], task = 7): MachinesResponse => ({
  machines: [row("main", "主機"), ...rows],
  tasks: [{ task, machine: rows[0]!.key }],
});

async function mount(node: ReactNode, data: MachinesResponse | null = machines(), number: number | null = 7): Promise<HTMLElement> {
  vi.stubGlobal("fetch", vi.fn(() => Promise.resolve({ ok: false })));
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <MachinesProvider value={data}>
          <RunPlaceContext.Provider value={number}>{node}</RunPlaceContext.Provider>
        </MachinesProvider>
      </Providers>,
    );
  });
  return host;
}

const tags = (host: HTMLElement): string[] => [...host.querySelectorAll('[data-part="run-place"]')].map((e) => e.textContent ?? "");

describe("RunPlaceTag", () => {
  it.each([
    ["沒讀到機器", null, 7],
    ["沒有輔機", { machines: [], tasks: [] }, 7],
    ["在主機跑", machines(undefined, 8), 7],
    ["沒有正在跑的任務", machines(), null],
  ] as const)("%s：什麼都不畫", async (_name, data, number) => {
    const host = await mount(<RunPlaceTag />, data as MachinesResponse | null, number);
    expect(tags(host)).toEqual([]);
  });

  it("在輔機跑", async () => {
    expect(tags(await mount(<RunPlaceTag />))).toEqual(["在輔機跑"]);
  });

  it("兩台以上寫是哪一台", async () => {
    const data = machines([row("h1", "輔機 B")]);
    expect(tags(await mount(<RunPlaceTag />, data))).toEqual(["在輔機 B 跑"]);
  });

  it("連不上：標籤加最後看到的時間", async () => {
    const host = await mount(<RunPlaceTag />, machines([row("h0", "輔機", "lost", SEEN)]));
    expect(tags(host)).toEqual(["在輔機跑輔機連不上，最後看到 20:15"]);
    expect(host.querySelector('[data-part="run-place-lost"]')?.textContent).toBe("輔機連不上，最後看到 20:15");
  });

  it("從來沒連到過：只寫連不上", async () => {
    const host = await mount(<RunPlaceTag />, machines([row("h0", "輔機 A", "lost")]));
    expect(host.querySelector('[data-part="run-place-lost"]')?.textContent).toBe("輔機 A 連不上");
  });
});

const step = (key: string, title: string, state: "done" | "current"): StepSpec => ({ key, title, state, icon: null, children: null });

describe("Stepper 上的標籤", () => {
  it("只放在最後一輪、目前的執行紀錄那一步，標題旁", async () => {
    const rounds: RoundSpec[] = [
      { n: 1, steps: [step("1-執行紀錄", "執行紀錄", "current")] },
      { n: 2, steps: [step("2-待派工", "待派工", "current"), step("2-執行紀錄", "上線中", "current")] },
    ];
    const host = await mount(<Stepper rounds={rounds} />);
    expect(tags(host)).toEqual(["在輔機跑"]);
    const heads = [...host.querySelectorAll(".stepper-head")];
    expect(heads.map((h) => h.querySelector('[data-part="run-place"]') !== null)).toEqual([false, false, true]);
  });

  it("做完的那一輪沒有標籤", async () => {
    const host = await mount(<Stepper rounds={[{ n: 1, steps: [step("執行紀錄", "執行紀錄", "done")] }]} />);
    expect(tags(host)).toEqual([]);
  });
});

const task = (box: string, station: string, over: object = {}): Task =>
  ({
    number: 7,
    title: "任務7",
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    gate_labels: [],
    line: {
      current: station,
      stations: [{ station, visited: true, current: true, skill: "", label_events: [], comments: [], dispatch: null, trace: null }],
      edges: [],
      waiting: [],
      unknown_labels: [],
      waiting_items: [],
    },
    label_events: [],
    place: { box, state: "running", since: "2026-01-01T00:00:00Z" },
    pulls: [],
    decisions: [],
    severity: { level: "normal", labels: [], conflict: false },
    ...over,
  }) as unknown as Task;

describe("沒有 stepper、直接放紀錄框的站", () => {
  it("實作站沒有任何一輪：框上面放標籤", async () => {
    // 派工站的紀錄讀不到時排不出輪。
    const t = task("實作", "實作");
    const bare = { ...t, line: { ...t.line, stations: [] } } as Task;
    const host = await mount(<Implement task={bare} repo="o/r" detailCache={{ current: null }} />);
    const panel = host.querySelector('[data-station-panel="implement"]')!;
    expect(panel.querySelector(".stepper")).toBeNull();
    expect(panel.firstElementChild?.getAttribute("data-part")).toBe("run-place");
    expect(tags(host)).toEqual(["在輔機跑"]);
  });

  it("分辨站的正在跑畫面：框上面放標籤", async () => {
    const host = await mount(<TriageScene task={task("分辨", "分辨", { status_labels: ["fac-triage"] })} />);
    expect(host.querySelector('[data-block="triage-calls"]')).not.toBeNull();
    expect(tags(host)).toEqual(["在輔機跑"]);
  });
});

describe("手機任務頁", () => {
  const content = (t: Task, selected: "verify" | "implement") => (
    <StepContent
      task={t}
      tasks={[t]}
      states={stationStates(t, null)}
      relation={undefined}
      relations={{ phase: "loading" }}
      repo="o/r"
      specs={[]}
      selected={selected}
      now="2026-01-01T01:00:00Z"
    />
  );

  it("正在跑的那一站有標籤", async () => {
    const host = await mount(content(task("驗證", "驗證"), "verify"), machines(), null);
    expect(tags(host)).toEqual(["在輔機跑"]);
  });

  it("開別的站沒有標籤", async () => {
    const host = await mount(content(task("驗證", "驗證"), "implement"), machines(), null);
    expect(tags(host)).toEqual([]);
  });
});
