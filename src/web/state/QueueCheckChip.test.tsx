// @vitest-environment jsdom
// 「確認是否在合併中」標記畫在哪（specs/load-queue-late/design.md Boundary C）。
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { GateSettings, QueueCheck, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { MapCard } from "../map/MapCard.tsx";
import { StationCard } from "../map/StationDrawer.tsx";
import { MobileHome } from "../mobile/MobileHome.tsx";
import { MobileStatusCards } from "../mobile/MobileStatusCards.tsx";
import { Providers } from "../Providers.tsx";
import { GateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { StatusRow } from "../standing/StatusRow.tsx";
import { WaitingList } from "../standing/WaitingList.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { CHECKING_ROW } from "./QueueCheckChip.tsx";

const NOW = "2026-01-10T12:00:00Z";
const TEXT = "確認是否在合併中";
const ASK = "看證據，合併或退回";
const settings = {
  status: "ok",
  gates: [],
  presets: [],
  cells: { requirements: "stop", design: "auto", tasks: "stop", review: "stop", verify: "stop" },
  reviewed_label: "fac-gate-reviewed",
} as unknown as GateSettings;

function task(check?: QueueCheck, extra: Partial<Task> = {}): Task {
  return {
    number: 7,
    title: "任務七",
    body: "",
    state: "open",
    status_labels: ["fac-evidence"],
    gate_labels: [],
    kind_labels: [],
    line: { waiting: ["看"], waiting_items: [{ kind: "other", text: "看證據，然後合併或退回", cell: "verify" }], stations: [] },
    label_events: [],
    place: { box: "驗證關卡", state: "waiting", since: "2026-01-09T00:00:00Z" },
    pulls: [{ number: 70, state: "open", rounds: [] }],
    severity: deriveSeverity(["fac-sev-normal"]),
    waiting_note: { code: "held", cause: "major", reason: "等廠主", human: true },
    ...(check === undefined ? {} : { queue_check: check }),
    ...extra,
  } as unknown as Task;
}

const pending = task({ status: "pending" });
const unreadable = task({ status: "unreadable", reason: "502" });
const settled = task();
const queued = task(undefined, { pulls: [{ number: 70, state: "open", rounds: [], queue: { position: 1, state: "QUEUED" } }] as never });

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

afterEach(() => {
  cleanupTestRoots();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

async function mount(node: ReactNode): Promise<HTMLElement> {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <GateSettingsContext.Provider value={settings}>{node}</GateSettingsContext.Provider>
      </Providers>,
    );
  });
  return host;
}

const chips = (host: HTMLElement): string[] => [...host.querySelectorAll("[data-queue-chip]")].map((e) => e.textContent!);

const places: [string, (t: Task) => ReactNode][] = [
  ["產線圖的任務卡", (t) => <MapCard task={t} now={NOW} />],
  ["框的清單卡", (t) => <StationCard task={t} now={NOW} />],
  ["待決定列表", (t) => <WaitingList tasks={[t]} now={NOW} />],
  ["待決定卡的列", (t) => <StatusRow tasks={[t]} now={NOW} gaps={[]} />],
  ["手機首頁", (t) => <MobileHome tasks={[t]} now={NOW} failure={null} specs={[]} />],
];

describe.each(places)("%s", (_name, draw) => {
  it("還沒讀到：帶標記", async () => {
    expect(chips(await mount(draw(pending)))).toEqual([TEXT]);
  });

  it("讀不到、讀到了：沒有標記", async () => {
    expect(chips(await mount(draw(unreadable)))).toEqual([]);
    expect(chips(await mount(draw(settled)))).toEqual([]);
  });
});

describe("手機現況卡展開的列", () => {
  const open = async (t: Task): Promise<HTMLElement> => {
    const host = await mount(<MobileStatusCards tasks={[t]} now={NOW} />);
    await act(async () => host.querySelector<HTMLButtonElement>('[data-cell="waiting"]')!.click());
    return host;
  };

  it("還沒讀到帶標記、筆數是 0；讀到了沒有標記", async () => {
    const host = await open(pending);
    expect(chips(host)).toEqual([TEXT]);
    expect(host.querySelector('[data-cell="waiting"] [data-count]')!.textContent).toBe("0");
    expect(chips(await open(settled))).toEqual([]);
  });
});

// 待決定卡的列高是固定的，標記不可以被擠到下一列底下。jsdom 不排版，驗 class 與樣式檔。
describe("待決定卡的列不被標記撐高", () => {
  const row = async (t: Task): Promise<HTMLElement> =>
    (await mount(<StatusRow tasks={[t]} now={NOW} gaps={[]} />)).querySelector<HTMLElement>('[data-cell="waiting"] a.status-item')!;

  it("只有還沒定的列帶列的 class", async () => {
    expect(CHECKING_ROW).not.toBe("");
    expect((await row(pending)).classList.contains(CHECKING_ROW)).toBe(true);
    expect((await row(settled)).classList.contains(CHECKING_ROW)).toBe(false);
  });

  it("寬卡標記不縮不換行；窄卡三行各 16px", async () => {
    const css = readFileSync(resolve(import.meta.dirname, "QueueCheckChip.module.css"), "utf8");
    expect(css).toMatch(/a\.row > \.chip\s*\{[^}]*flex:\s*none[^}]*white-space:\s*nowrap/);
    expect(css).toMatch(/@container \(max-width: 279px\)[\s\S]*a\.row > \*\s*\{[^}]*line-height:\s*16px/);
  });
});

describe("還沒讀到時不叫廠主決定", () => {
  it("產線圖的卡不寫第三行", async () => {
    expect((await mount(<MapCard task={pending} now={NOW} />)).querySelector("[data-waiting-line]")).toBeNull();
    expect((await mount(<MapCard task={settled} now={NOW} />)).querySelector("[data-waiting-line]")).not.toBeNull();
  });

  it("待決定列表不寫要廠主做什麼", async () => {
    const plain = { waiting_note: undefined } as Partial<Task>;
    expect((await mount(<WaitingList tasks={[task({ status: "pending" }, plain)]} now={NOW} />)).textContent).not.toContain(ASK);
    expect((await mount(<WaitingList tasks={[task(undefined, plain)]} now={NOW} />)).textContent).toContain(ASK);
  });

  it("手機首頁不寫要廠主做什麼", async () => {
    const host = await mount(<MobileHome tasks={[pending]} now={NOW} failure={null} specs={[]} />);
    expect(host.querySelector("[data-handling-note]")).toBeNull();
    expect(host.querySelector(".m-card-what")).toBeNull();
    const after = await mount(<MobileHome tasks={[settled]} now={NOW} failure={null} specs={[]} />);
    expect(after.querySelector("[data-handling-note]")).not.toBeNull();
    expect(after.querySelector(".m-card-what")).not.toBeNull();
  });

  it("排在佇列裡的改標「合併中」", async () => {
    const host = await mount(<MapCard task={queued} now={NOW} />);
    expect(chips(host)).toEqual([]);
    expect(host.querySelector("[data-merging]")!.textContent).toBe("合併中");
  });
});
