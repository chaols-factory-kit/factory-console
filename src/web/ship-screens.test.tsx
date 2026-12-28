// @vitest-environment jsdom
// 合併過、還沒關的任務在每個畫面寫同一個字，而且沒有合併、退回、批註（specs/merged-awaiting-ship/ 子任務 3）。
import { join, resolve as resolvePath } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { createApp } from "../server/app.ts";
import { loadDispatchTable } from "../server/line/table.ts";
import { readDispatchWaiting } from "../server/local/dispatch-waiting.ts";
import { createSeedSource } from "../server/source/seed.ts";
import { taskHandling, NO_HANDLING_CTX } from "../shared/handling.ts";
import type { PollResponse, ShipState, Task } from "../shared/model.ts";
import { stoppedKind } from "../shared/stoppedKind.ts";
import { stationStates } from "../shared/task-stations.ts";
import { returnTargetOf, stepBackOf } from "./actions/StepBack.tsx";
import { annotateOf } from "./article-annotate/gateDoc.ts";
import { Header } from "./decide/Header.tsx";
import { Sentence } from "./detail/Now.tsx";
import { MapCard } from "./map/MapCard.tsx";
import { StationCard } from "./map/StationDrawer.tsx";
import { MobileGatePage } from "./mobile/MobileGatePage.tsx";
import { MobileHome } from "./mobile/MobileHome.tsx";
import { MobileTask } from "./mobile/MobileTask.tsx";
import { MobileTaskHead } from "./mobile/MobileTaskHead.tsx";
import { Providers } from "./Providers.tsx";
import { noteText, shownHandling } from "./state/AutoMark.tsx";
import { SubtaskList } from "./task/SubtaskList.tsx";
import { shipSteps } from "./task/stations/shipSteps.ts";
import { Verify } from "./task/stations/Verify.tsx";
import { waitLine } from "./task/stations/waitLine.ts";
import { taskSteps } from "./task/steps.ts";
import { TaskPage } from "./task/TaskPage.tsx";
import { statusLine } from "./task/ThreeColHead.tsx";
import { cleanupTestRoots, createTestRoot } from "./testRoots.ts";

const ROOT = resolvePath(import.meta.dirname, "..", "..");
const SEED = join(ROOT, "seed");
const NOW = "2026-12-04T12:00:00Z";

const TEXT: Record<ShipState, string> = { waiting: "等上線", running: "上線中", failed: "上線沒成功，看留言" };
const SHIPS: ShipState[] = ["waiting", "running", "failed"];

// 三種值都從預覽的初始資料讀出來：#9840 走到第 2、3 段，#9841 是上線沒成功。
const tasksOf: Record<ShipState, Task> = {} as Record<ShipState, Task>;
const lists: Record<ShipState, Task[]> = {} as Record<ShipState, Task[]>;

beforeAll(async () => {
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
  const app = createApp({
    port: 4870,
    repo: "a/b",
    source: "seed",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    now: () => NOW,
    seedDir: SEED,
    reader: createSeedSource(SEED),
    line: {
      table: loadDispatchTable(ROOT),
      account: "seed-owner",
      dispatchRecords: () => ({}),
      traces: () => ({ get: () => [] }),
      waitingRecords: () => readDispatchWaiting(join(SEED, "dispatch-waiting.json")),
    },
  });
  const read = async (q: string): Promise<Task[]> => {
    const res = await app.request(`/api/poll${q}`, { headers: { Host: "127.0.0.1:4870" } });
    return ((await res.json()) as PollResponse).tasks;
  };
  const script = "seed-script=ok,change:ship-waiting,change:ship-running&open=9840";
  lists.waiting = await read(`?step=2&${script}`);
  lists.running = await read(`?step=3&${script}`);
  lists.failed = await read("");
  for (const s of SHIPS) {
    tasksOf[s] = lists[s].find((t) => t.number === (s === "failed" ? 9841 : 9840))!;
  }
}, 30_000);

afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
  window.location.hash = "";
  vi.unstubAllGlobals();
});

async function mount(node: ReactNode): Promise<HTMLElement> {
  // 只看畫面上的字，不讓元件真的去讀。
  vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<Providers>{node}</Providers>);
  });
  return host;
}

const labelsOf = (host: HTMLElement): string =>
  [...host.querySelectorAll("[aria-label]")].map((e) => e.getAttribute("aria-label")).join("｜");

// 合併與退回的鈕（含手機收起來的「退回」摺疊標題）。「合併佇列」是步驟標題，不算。
const decideButtons = (host: HTMLElement): string[] =>
  [...host.querySelectorAll("button, summary")].map((e) => e.textContent ?? "").filter((t) => /^合併 PR|^退回|退回到|認帳/.test(t));

it("初始資料的三筆各是一種", () => {
  for (const s of SHIPS) expect(tasksOf[s].place?.ship).toBe(s);
});

describe.each(SHIPS)("%s", (ship) => {
  const text = TEXT[ship];
  const task = (): Task => tasksOf[ship];

  it("產線圖的卡片看得到這個字，連結的名字也帶它", async () => {
    const host = await mount(<MapCard task={task()} now={NOW} />);
    expect(host.textContent).toContain(text);
    expect(host.querySelector("a")?.getAttribute("aria-label")).toContain(text);
    expect(`${host.textContent}${labelsOf(host)}`).not.toMatch(/待派工|進行中|看證據/);
  });

  it("站視窗的卡寫這個字：上線沒成功寫在「原因」，其他寫在第一行右邊", async () => {
    const host = await mount(<StationCard task={task()} now={NOW} />);
    const reason = host.querySelector('.sc-note[data-fact="reason"]');
    if (ship === "failed") {
      expect(reason?.querySelector(".sc-label")?.textContent).toBe("原因");
      expect(reason?.querySelector(".sc-value")?.textContent).toBe(text);
    } else {
      expect(reason).toBeNull();
      expect(host.querySelector(".sc-state")?.textContent).toBe(text);
    }
    expect(host.textContent).not.toMatch(/待派工|進行中/);
  });

  it("任務頁的步驟、狀態那一行、頂端與那一句都寫這個字", async () => {
    const steps = taskSteps(task(), null, [], null, NOW);
    expect(steps.find((s) => s.key === "ship")?.note).toBe(text);
    expect(statusLine(task(), steps, "ship")).toBe(`上線，${text}`);
    const head = await mount(<Header task={task()} now={NOW} />);
    expect(head.textContent).toContain(`上線 · ${text}`);
    const sentence = await mount(<Sentence task={task()} />);
    expect(sentence.textContent).toContain(`上線站：${text}`);
    const note = noteText(task(), "auto");
    expect(`${note.what}${note.reason ?? ""}`).toContain(text);
    expect(note.what).not.toContain("看證據");
  });

  it("電腦任務頁：左欄與中欄寫這個字，沒有看證據，沒有合併與退回", async () => {
    window.location.hash = "#/task/" + task().number;
    const host = await mount(<TaskPage number={task().number} raw={String(task().number)} tasks={lists[ship]} now={NOW} />);
    const tab = host.querySelector<HTMLElement>('[role="tab"][data-step="ship"]')!;
    expect(tab.querySelector(".line-tab-why")?.textContent).toBe(text);
    const middle = host.querySelector<HTMLElement>(".three-col-mid")!;
    expect(middle.textContent).toContain(text);
    expect(middle.textContent).not.toMatch(/看證據|待派工/);
    const who = host.querySelector(".info-rail")?.querySelectorAll("dt");
    const whoValue = [...(who ?? [])].find((d) => d.textContent === "誰處理")?.nextElementSibling?.textContent;
    expect(whoValue).toContain(ship === "failed" ? "親自決定" : "自動");
    expect(decideButtons(host)).toEqual([]);
  });

  it("手機任務頁頂端的誰處理", async () => {
    const host = await mount(
      <MobileTaskHead
        task={task()}
        tasks={lists[ship]}
        specs={[]}
        relation={undefined}
        relations={{ phase: "loading" }}
        repo=""
        now={NOW}
        status={statusLine(task(), taskSteps(task(), null, [], null, NOW), "ship")}
        onStatus={() => {}}
        moved={null}
      />,
    );
    expect(host.querySelector('[data-part="status"]')?.textContent).toBe(`上線，${text}`);
    const who = [...host.querySelectorAll("dt")].find((d) => d.textContent === "誰處理")?.nextElementSibling;
    // 一格可能有兩個標記：誰處理，加停下來的原因。只有上線沒成功是停下來的。
    const chips = [...(who?.querySelectorAll(".chip") ?? [])].map((c) => c.textContent);
    expect(chips).toEqual(ship === "failed" ? ["親自決定", "工人失敗"] : ["自動"]);
    expect(host.querySelector('[data-part="go-decide"]')).toBeNull();
    // 合併過的沒有開著的 PR，不畫卡住的提示。
    expect(host.querySelector('[data-part="stuck"]')).toBeNull();
  });

  it("主任務的子任務清單寫這個字", async () => {
    const host = await mount(
      <SubtaskList
        children={[task().number]}
        tasks={lists[ship]}
        relations={{ phase: "loaded", status: "ok", relations: {} }}
        now={NOW}
      />,
    );
    expect(host.querySelector(".subtask-where")?.textContent).toBe(text);
  });

  it("手機任務頁：步驟列與上線那一站寫這個字，沒有看證據，沒有合併與退回", async () => {
    const host = await mount(
      <MobileTask
        tasks={lists[ship]}
        number={task().number}
        raw={String(task().number)}
        failure={null}
        relations={{ phase: "loading" }}
        relation={undefined}
        repo=""
        specs={[]}
        now={NOW}
        onRetry={() => {}}
      />,
    );
    expect(host.querySelector('[data-step="ship"] .line-tab-why')?.textContent).toBe(text);
    const content = host.querySelector("#m-step-content")!;
    expect(content.querySelector('[data-station-panel="ship"]')?.textContent).toContain(text);
    expect(content.textContent).not.toMatch(/看證據|待派工/);
    expect(decideButtons(host)).toEqual([]);
  });

  it("沒有退回、沒有批註，手機的驗證關卡頁進不去", async () => {
    expect(stepBackOf(task())).toBeNull();
    expect(returnTargetOf(task())).toBeNull();
    expect(annotateOf(task())).toBeUndefined();
    const host = await mount(<MobileGatePage kind="verify" tasks={lists[ship]} failure={null} number={task().number} />);
    expect(host.textContent).toContain("這筆現在不在驗證關卡");
    expect(decideButtons(host)).toEqual([]);
  });
});

describe("上線沒成功", () => {
  it("等廠主的是上線站", () => {
    const states = stationStates(tasksOf.failed, null);
    expect(states.stations.find((s) => s.status === "waiting")?.key).toBe("ship");
  });

  it("手機待決定清單：第一行寫上線，點進手機任務頁", async () => {
    const host = await mount(<MobileHome tasks={[tasksOf.failed]} now={NOW} failure={null} specs={[]} />);
    const card = host.querySelector<HTMLElement>(".m-card")!;
    expect(card.querySelector(".m-card-kind")?.textContent).toBe("上線");
    expect(card.textContent).toContain(TEXT.failed);
    expect(card.textContent).not.toMatch(/驗證關卡|看證據/);
    expect(card.getAttribute("href")).toBe("#/m/task/9841");
  });
});

describe("合併前留下的派工紀錄是舊的", () => {
  const stale = (ship: ShipState, code: string, at: string): Task => ({
    ...structuredClone(tasksOf[ship]),
    waiting_note: { code, reason: "舊的理由", at, human: false },
  });
  const BEFORE = "2026-12-04T00:00:00Z";
  const AFTER = "2026-12-04T11:59:00Z";

  it.each([
    ["evidence", AFTER],
    ["merge-queue", BEFORE],
  ])("等上線那一步不寫 %s 的理由", (code, at) => {
    expect(waitLine(stale("waiting", code, at), null).text).toBeNull();
  });

  it("合併之後寫的理由照寫", () => {
    expect(waitLine(stale("waiting", "merged", AFTER), null).text).toBe("PR 合併了，交給上線站");
  });

  it.each(["waiting", "running"] as const)("%s：合併前的工人失敗不畫停下來，誰處理照樣寫自動", (ship) => {
    const t = stale(ship, "worker-failed", BEFORE);
    expect(stoppedKind(t)).toBeNull();
    expect(shownHandling(t, taskHandling(t, NO_HANDLING_CTX))).toBe("auto");
  });
});

describe("上線那一站的步驟標題", () => {
  const titles = (t: Task, rows: Parameters<typeof shipSteps>[1] = []): [string, string][] =>
    (shipSteps(t, rows).rounds[0]?.steps ?? []).map((s) => [s.label ?? s.title, s.state]);
  const run = {
    n: 1,
    station: "上線",
    started_at: "2026-12-04T11:59:00Z",
    result: "failure",
    log: "saved",
    duration_ms: null,
    tokens: null,
    tokens_high: false,
    duration_high: false,
    repeated_failure: false,
  } as const;

  it("等上線：從合併時間算已等", () => {
    const step = shipSteps(tasksOf.waiting, []).rounds[0]?.steps.find((s) => s.label === TEXT.waiting);
    expect(step?.time.at).toBe(Date.parse(tasksOf.waiting.place!.since!));
    expect(step?.time.note).toMatchObject({ prefix: "已等" });
  });

  it("跑過了又在等上線：排在執行紀錄後面", () => {
    expect(titles(tasksOf.waiting, [run]).slice(0, 3)).toEqual([
      ["合併佇列", "done"],
      ["執行紀錄", "done"],
      [TEXT.waiting, "current"],
    ]);
  });

  it("上線中：目前那一步是執行紀錄，標題寫上線中", () => {
    expect(titles(tasksOf.running).slice(0, 2)).toEqual([
      ["合併佇列", "done"],
      [TEXT.running, "current"],
    ]);
  });

  it("上線沒成功而沒起過工人：不寫待派工", () => {
    expect(titles(tasksOf.failed).slice(0, 2)).toEqual([
      ["合併佇列", "done"],
      [TEXT.failed, "current"],
    ]);
  });
});

describe("證據全文的批註", () => {
  const verify = async (task: Task): Promise<HTMLElement> => mount(<Verify task={task} repo="" />);

  it("PR 還開著的看得到可批註的全文", async () => {
    const open = structuredClone(tasksOf.waiting);
    delete open.place!.ship;
    expect((await verify(open)).querySelector(".verify-pull [data-src]")).not.toBeNull();
  });

  it("合併過的只能讀", async () => {
    const host = await verify(tasksOf.waiting);
    expect(host.querySelector(".verify-pull")).not.toBeNull();
    expect(host.querySelector(".verify-pull [data-src]")).toBeNull();
  });
});

describe("不是合併過的任務跟原本一樣", () => {
  // #9840 第一段：PR 還開著，在合併佇列裡。同一筆拿掉「排在佇列」就是一般的驗證關卡。
  const open = (): Task => {
    const t = structuredClone(tasksOf.failed);
    delete t.place!.ship;
    t.place = { ...t.place!, box: "驗證關卡" };
    return t;
  };

  it("退回、批註與手機的驗證關卡頁都還在", async () => {
    expect(returnTargetOf(open())).toEqual({ from: "fac-evidence", to: "fac-ready" });
    expect(annotateOf(open())).toEqual({ task: 9841 });
    const host = await mount(<MobileGatePage kind="verify" tasks={[open()]} failure={null} number={9841} />);
    expect(host.textContent).not.toContain("這筆現在不在驗證關卡");
  });
});
