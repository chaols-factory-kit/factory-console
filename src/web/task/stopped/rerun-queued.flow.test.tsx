// @vitest-environment jsdom
// 按下重新派工到派工接走：條與按鈕、待決定清單、請求預算。清單的接法同 App：usePlacedTasks → decisionQueue → reconcile。
import { readFileSync } from "node:fs";
import { act, useEffect, useMemo, type ReactNode } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { interpretSettings } from "../../../server/settings/gates.ts";
import type { GateSettings, Task } from "../../../shared/model.ts";
import { clearSentDecisions, reconcile } from "../../actions/sentDecision.ts";
import { decisionQueue } from "../../decide/queue.ts";
import { RefreshTaskContext } from "../../feedback/RefreshTask.tsx";
import { WithFeed } from "../../feedback/WithFeed.tsx";
import { Providers } from "../../Providers.tsx";
import { GateSettingsContext } from "../../settings/GateSettingsContext.tsx";
import { usePlacedTasks } from "../../state/useHandlingCtx.ts";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { NextBarOrphan } from "../NextBar.tsx";
import { RerunButton } from "./RerunButton.tsx";

const settings: GateSettings = interpretSettings(
  { ok: true, content: readFileSync("seed/factory/gates.json", "utf8"), sha: "g" },
  { ok: true, content: readFileSync("seed/factory/factory-preset.json", "utf8"), sha: "f" },
);

beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false })) as typeof window.matchMedia;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

let root: Root;
let requests: string[];
const START = Date.parse("2026-01-10T10:00:00Z");

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date", "setTimeout", "clearTimeout"] });
  vi.setSystemTime(START);
  requests = [];
  vi.stubGlobal("fetch", async (input: unknown) => {
    requests.push(String(input));
    return new Response(JSON.stringify({ ok: true }));
  });
});

afterEach(() => {
  cleanupTestRoots();
  clearSentDecisions();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

// 每次呼叫都是一份新的清單，跟輪詢回來的一樣。
const list = (tagged: boolean): Task[] => [
  {
    number: 1,
    title: "停下來的任務",
    body: "",
    state: "open",
    status_labels: ["fac-ready"],
    kind_labels: [],
    gate_labels: tagged ? [settings.rerun_label] : [],
    line: { waiting: [], stations: [] },
    label_events: [],
    place: { box: "實作", state: "waiting", since: "2026-01-10T09:00:00Z" },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  } as unknown as Task,
];

function Page({ tasks }: { tasks: Task[] }): ReactNode {
  const placed = usePlacedTasks(tasks);
  const queue = useMemo(() => decisionQueue(placed, { settings, parentOf: () => null }), [placed]);
  useEffect(() => reconcile(queue, Date.now()), [queue]);
  const task = placed[0]!;
  return (
    <>
      <output>{queue.map((t) => t.number).join(",")}</output>
      <RerunButton task={task} station="實作" />
      <NextBarOrphan task={task} />
    </>
  );
}

const host = (): HTMLElement => document.body;
const button = (): HTMLButtonElement => host().querySelector<HTMLButtonElement>("[data-part=rerun] button")!;
const bar = (): Element | null => host().querySelector("[data-block=next-bar]");
const queued = (): string => host().querySelector("output")!.textContent ?? "";

const refresh = async (n: number): Promise<void> => {
  await fetch(`/api/tasks/${n}`);
};

async function show(tasks: Task[]): Promise<void> {
  await act(async () => {
    root.render(
      <Providers>
        <GateSettingsContext.Provider value={settings}>
          <RefreshTaskContext.Provider value={refresh}>
            <WithFeed>
              <Page tasks={tasks} />
            </WithFeed>
          </RefreshTaskContext.Provider>
        </GateSettingsContext.Provider>
      </Providers>,
    );
  });
}

async function press(): Promise<void> {
  const el = document.createElement("div");
  document.body.append(el);
  root = createTestRoot(el);
  await show(list(false));
  expect(queued()).toBe("1");
  await act(async () => {
    button().click();
  });
  // 結果字樣停 2 秒（useSend），之後按鈕只剩已送出的決定與標籤在管。
  await act(async () => {
    await vi.advanceTimersByTimeAsync(2_100);
  });
}

describe("重新派工送出之後", () => {
  it("讀到標籤：離開待決定，超過 2 分鐘那一條還在、按鈕不能按；標籤撕掉後回到待決定", async () => {
    await press();
    // 還沒讀到標籤：按鈕已經不能按，那一條在。
    expect(button().disabled).toBe(true);
    expect(bar()).not.toBeNull();

    await show(list(true));
    expect(queued()).toBe("");
    expect(button().disabled).toBe(true);
    expect(bar()).not.toBeNull();

    vi.setSystemTime(START + 200_000);
    await show(list(true));
    expect(bar()).not.toBeNull();
    expect(button().disabled).toBe(true);
    expect(button().textContent!.trim()).toBe("已重新派工");

    await show(list(false));
    expect(queued()).toBe("1");
    expect(bar()).toBeNull();
    expect(button().disabled).toBe(false);
  });

  it("上線沒成功的重新整理後：帶標籤就不在待決定、按鈕不能按", async () => {
    const el = document.createElement("div");
    document.body.append(el);
    root = createTestRoot(el);
    const shipFailed = (tagged: boolean): Task[] =>
      list(tagged).map((t) => ({ ...t, status_labels: ["fac-evidence"], place: { ...t.place!, box: "上線", ship: "failed" } }));
    await show(shipFailed(true));
    expect(queued()).toBe("");
    expect(button().disabled).toBe(true);
    expect(button().textContent!.trim()).toBe("已重新派工");

    await show(shipFailed(false));
    expect(queued()).toBe("1");
    expect(button().disabled).toBe(false);
  });

  it("請求預算：按一次再跑 10 輪清單更新，只有送出與單筆重抓各 1 次", async () => {
    await press();
    for (let i = 1; i <= 10; i += 1) {
      vi.setSystemTime(START + i * 10_000);
      await show(list(true));
    }
    expect(requests).toEqual(["/api/tasks/1/rerun", "/api/tasks/1"]);
  });

  it("2 分鐘都沒讀到標籤：照現有的上限放手", async () => {
    await press();
    vi.setSystemTime(START + 121_000);
    await show(list(false));
    expect(bar()).toBeNull();
    expect(button().disabled).toBe(false);
  });
});
