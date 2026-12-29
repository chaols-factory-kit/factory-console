// @vitest-environment jsdom
// 守著「抽屜的卡提供的資訊不少於產線圖的卡」。三道：型別、畫出來的內容、MapCard.tsx 的原始碼。
// 產線圖的卡加東西而這裡紅了：把資料加進 cardFacts.ts、掛 data-fact，抽屜的卡接起來。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, type ComponentProps } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { MachinesResponse } from "../../shared/machines.ts";
import type { Place, Relations, Task } from "../../shared/model.ts";
import { MachinesProvider } from "../machines/MachinesContext.tsx";
import { Providers } from "../Providers.tsx";
import { SubtaskProvider } from "../relations/SubtaskContext.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import type { CardFactKind } from "./cardFacts.ts";
import { classifyQueued } from "./classify.ts";
import { MapCard } from "./MapCard.tsx";
import { StationCard } from "./StationDrawer.tsx";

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
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const NOW = "2026-01-01T12:00:00Z";

// 第一道（型別）之一：MapCard 的每一個參數在這裡列一次。多一個參數，tsc 就紅。
// 「資料」的抽屜也要收；「外觀」的只是產線圖上怎麼畫。
const MAP_PARAMS: Record<keyof ComponentProps<typeof MapCard>, "資料" | "外觀"> = {
  task: "資料",
  now: "資料",
  view: "資料",
  relations: "資料",
  auto: "資料",
  sent: "資料",
  flash: "外觀",
  dimmed: "外觀",
  // 「標出家族」的按鈕與按下去之後的標記：抽屜不放（requirements 5.1）。
  hasFamily: "外觀",
  pressed: "外觀",
  familyMark: "外觀",
  onFamily: "外觀",
};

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

type Over = Partial<Task> & { at?: Partial<Place> };
function task(n: number, over: Over = {}): Task {
  const { at, ...rest } = over;
  return {
    number: n,
    title: `任務 ${n}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [], waiting_items: [] },
    label_events: [],
    place: { box: "實作", state: "running", since: "2026-01-01T09:00:00Z", blocker_station: true, stopped_from: null, ...at },
    pulls: [],
    severity: { level: "normal", labels: [], conflict: false },
    ...rest,
  } as unknown as Task;
}

interface Scenario {
  task: Task;
  others?: Task[];
  rels?: Record<number, Relations>;
  relations?: RelationsState;
  auto?: boolean;
  sent?: boolean;
  machines?: MachinesResponse;
}

// #1 在一台連不上的輔機上跑。
const LOST: MachinesResponse = {
  machines: [{ key: "h0", label: "輔機", state: "lost", slots: 4, running: 1, last_seen: null, stale: false, cpu: null, memory: null }],
  tasks: [{ task: 1, machine: "h0" }],
};

const queued: Partial<Place> = { state: "queued" };
const parentPlace: Partial<Place> = { box: "規格", state: "queued", awaiting_children: true, blocker_station: false };
const busy: Over = {
  status_labels: ["fac-review-flagged"],
  waiting_note: { code: "slots-full", reason: "並行的位子滿了，下一輪再派。", human: false } as never,
  at: { box: "審查關卡", state: "waiting" },
};

// 第一道（型別）之二：卡片資料的每一種各有一個情境。多一種資料，tsc 就紅。
const SCENARIOS: Record<CardFactKind, Scenario> = {
  severity: { task: task(1, { severity: { level: null, labels: [], conflict: false } }) },
  state: { task: task(1) },
  age: { task: task(1, { at: { box: "審查關卡", state: "waiting" } }) },
  auto: { task: task(1, busy), auto: true },
  title: { task: task(1, { title: "很長的標題".repeat(20) }) },
  merging: { task: task(1, { pulls: [{ number: 2, state: "open", queue: { position: 1, state: "QUEUED" } }] as never, at: queued }) },
  machine: { task: task(1), machines: LOST },
  checking: { task: task(1, { queue_check: { status: "pending" } as never, at: { box: "驗證關卡", state: "waiting" } }) },
  reason: { task: task(1, busy), auto: true },
  stage: { task: task(1, { at: { box: "規格", spec_stage: "設計" } }) },
  source: { task: task(1, { status_labels: ["fac-needs-decision"], at: { box: "待裁決", state: "waiting", stopped_from: "分辨" } }) },
  progress: { task: task(1, { at: { ...parentPlace, spec_blocks: 5 } }) },
  blockers: {
    task: task(7, { at: queued }),
    others: [task(1), task(2), task(3), task(4, { at: queued }), task(5, { at: { state: "waiting" } })],
    rels: { 7: rel({ parent: 1, blocked_by: [2, 3, 4, 5] }), 1: rel({ blocked_by: [99] }) },
  },
  children: {
    task: task(1, { at: parentPlace }),
    others: [task(2), task(3), task(4), task(5)],
    rels: { 1: rel({ children: [2, 3, 4, 5] }) },
  },
  relations: { task: task(1, { at: queued }), relations: { phase: "failed", reason: "502" } },
  parent: { task: task(101, { title: "demo-x 子任務 2：清單" }), others: [task(100)], rels: { 101: rel({ parent: 100 }) } },
  subtasks: { task: task(1), rels: { 1: rel({ children: [2, 3] }) } },
};

// 同一種資料的其他樣子。
const VARIANTS: [string, Scenario][] = [
  ["異常框的待決定", { task: task(1, { at: { box: "異常", state: "waiting" } }) }],
  ["上線中", { task: task(1, { at: { box: "上線", ship: "running" } }) }],
  ["等上線", { task: task(1, { at: { box: "上線", state: "queued", ship: "waiting" } }) }],
  ["上線沒成功", { task: task(1, { at: { box: "上線", state: "waiting", ship: "failed" } }) }],
  ["等合併", { task: task(1, { at: { ...parentPlace, spec_blocks: 1 } }), others: [task(2, { state: "closed", place: null, pulls: [{ number: 9, state: "open", branch: "task/2" }] as never })], rels: { 1: rel({ children: [2] }) } }],
  ["關聯還沒讀到", { task: task(1, { at: queued }), relations: { phase: "loading" } }],
  ["來源不明", { task: task(1, { status_labels: ["fac-needs-decision"], at: { box: "待裁決", state: "waiting", stopped_from: "來源不明" } }) }],
  ["已送出", { task: task(1, busy), auto: true, sent: true }],
  ["已送出的子任務", { ...SCENARIOS.parent, sent: true }],
  ["重新派工已送出", { task: task(1, { ...busy, rerun_queued: true }), auto: true }],
];

// 兩張卡都畫出來。view 照產線圖的分類算，兩張拿同一個。
async function both(s: Scenario): Promise<{ map: HTMLElement; drawer: HTMLElement }> {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 404 })));
  const all = [s.task, ...(s.others ?? [])];
  const relations: RelationsState = s.relations ?? { phase: "loaded", status: "ok", relations: { ...Object.fromEntries(all.map((t) => [t.number, rel()])), ...s.rels } };
  const view = classifyQueued(all, relations).get(s.task.number);
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <MachinesProvider value={s.machines ?? null}>
          <SubtaskProvider tasks={all} relations={relations}>
            <div id="map">
              <MapCard task={s.task} now={NOW} view={view} relations={relations} auto={s.auto ?? false} sent={s.sent ?? false} />
            </div>
            <div id="drawer">
              <StationCard task={s.task} now={NOW} view={view} relations={relations} auto={s.auto ?? false} sent={s.sent ?? false} />
            </div>
          </SubtaskProvider>
        </MachinesProvider>
      </Providers>,
    );
  });
  return { map: host.querySelector<HTMLElement>("#map .map-card")!, drawer: host.querySelector<HTMLElement>("#drawer .station-card")! };
}

// 這幾種的字，抽屜要一字不少。其他的（擋住者、子任務、主任務、等多久）版面不同，只比編號與提示。
const SAME_TEXT = new Set(["title", "state", "auto", "merging", "machine", "checking", "reason", "stage", "source", "progress", "relations"]);
const plain = (s: string): string => s.replace(/[\s：]/g, "");
const hints = (el: Element): string[] =>
  [el, ...el.querySelectorAll("*")].flatMap((e) => [e.getAttribute("title"), e.getAttribute("aria-label")]).filter((v): v is string => v !== null);

// 第二道：產線圖卡上有、抽屜卡上沒有的。空陣列就是沒有少。
function missing(map: HTMLElement, drawer: HTMLElement): string[] {
  const card = map.cloneNode(true) as HTMLElement;
  // 「標出家族」的按鈕與父、子、兄的標記除外。
  card.querySelectorAll(".fam-btn, .fam-mark").forEach((e) => e.remove());
  // 整張卡與主體連結的 aria-label 是各件事的整句，不另算一件。
  const whole = (e: Element): boolean => e === card || e.classList.contains("mc-main");
  const factOf = (e: Element | null): Element | null => {
    const f = e?.closest("[data-fact]") ?? null;
    return f === null || f === card ? null : f;
  };
  const out: string[] = [];

  const walker = document.createTreeWalker(card, NodeFilter.SHOW_TEXT);
  for (let n = walker.nextNode(); n !== null; n = walker.nextNode()) {
    if (n.textContent!.trim() !== "" && factOf(n.parentElement) === null) out.push(`沒有 data-fact 的字：${n.textContent}`);
  }
  for (const e of card.querySelectorAll("[title], [aria-label]")) {
    if (!whole(e) && factOf(e) === null) out.push(`沒有 data-fact 的提示：${hints(e)[0]}`);
  }

  for (const fact of card.querySelectorAll("[data-fact]")) {
    const kind = fact.getAttribute("data-fact")!;
    const theirs = [...drawer.querySelectorAll(`[data-fact="${kind}"]`)];
    if (theirs.length === 0) {
      out.push(`抽屜沒有 ${kind}`);
      continue;
    }
    const text = theirs.map((e) => e.textContent ?? "").join("\n");
    const all = [text, ...theirs.flatMap(hints)].join("\n");
    if (SAME_TEXT.has(kind) && !plain(text).includes(plain(fact.textContent ?? ""))) out.push(`${kind} 的字對不上：${fact.textContent}`);
    for (const number of (fact.textContent ?? "").match(/#\d+/g) ?? []) {
      if (!all.includes(number)) out.push(`${kind} 少了 ${number}`);
    }
    for (const hint of hints(fact)) {
      for (const word of hint.split(/\s+/)) if (!all.includes(word)) out.push(`${kind} 的提示對不上：${word}`);
    }
  }
  return out;
}

// 產線圖的卡不畫、抽屜多給的：等級在產線圖只有色條，子任務筆數不畫。
const MAP_OMITS = new Set<CardFactKind>(["severity", "subtasks"]);

describe("畫出來的內容：抽屜不少於產線圖", () => {
  it.each(Object.entries(SCENARIOS) as [CardFactKind, Scenario][])("%s", async (kind, scenario) => {
    const { map, drawer } = await both(scenario);
    // 情境要真的走到那一種資料，不然比對是空的。
    expect(drawer.querySelector(`[data-fact="${kind}"]`), "抽屜沒畫出這個情境要的資料").not.toBeNull();
    if (!MAP_OMITS.has(kind)) expect(map.querySelector(`[data-fact="${kind}"]`), "產線圖沒畫出這個情境要的資料").not.toBeNull();
    expect(missing(map, drawer)).toEqual([]);
  });

  it.each(VARIANTS)("%s", async (_name, scenario) => {
    const { map, drawer } = await both(scenario);
    expect(missing(map, drawer)).toEqual([]);
  });

  it("等級：兩張卡左邊色條的 class 一樣", async () => {
    for (const level of [null, "normal", "notice", "important", "major"] as const) {
      const { map, drawer } = await both({ task: task(1, { severity: { level, labels: [], conflict: false } }) });
      const bar = (e: HTMLElement): string[] => [...e.classList].filter((c) => c.startsWith("bar-"));
      expect(bar(drawer)).toEqual(bar(map));
      expect(bar(map)).toHaveLength(1);
    }
  });

  it("MapCard 的資料參數就是抽屜收的那幾個", () => {
    const given: Record<keyof ComponentProps<typeof StationCard>, true> = { task: true, now: true, view: true, relations: true, auto: true, sent: true };
    expect(Object.entries(MAP_PARAMS).filter(([, v]) => v === "資料").map(([k]) => k).sort()).toEqual(Object.keys(given).sort());
  });

  describe("反例：比對抓得到", () => {
    const after = async (change: (map: HTMLElement) => void): Promise<string[]> => {
      const { map, drawer } = await both(SCENARIOS.reason);
      change(map);
      return missing(map, drawer);
    };
    const add = (into: Element, html: string): void => into.insertAdjacentHTML("beforeend", html);

    it("多一段沒有 data-fact 的字", async () => {
      expect(await after((m) => add(m, "<span>新的資訊</span>"))).toEqual(["沒有 data-fact 的字：新的資訊"]);
    });

    it("多一個沒有 data-fact 的提示", async () => {
      expect(await after((m) => add(m, '<span title="新的提示"></span>'))).toEqual(["沒有 data-fact 的提示：新的提示"]);
    });

    it("多一種抽屜沒有的資料", async () => {
      expect(await after((m) => add(m, '<span data-fact="stage">設計</span>'))).toEqual(["抽屜沒有 stage"]);
    });

    it("同一種資料而字或任務編號對不上", async () => {
      expect(await after((m) => add(m, '<span data-fact="reason">另一句 #42</span>'))).toEqual(["reason 的字對不上：另一句 #42", "reason 少了 #42"]);
    });
  });
});

// 第三道：MapCard 不直接讀任務。編號以外的一律經過 cardFacts、useSubtask、taskHref。
function directReads(source: string): string[] {
  const rest = source
    .replace(/#\/task\//g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "")
    .replace(/\b(useSubtask|taskHref)\(task\)/g, "")
    .replace(/\bcardFacts\(task,/g, "")
    .replace(/\btask\.number\b/g, "")
    // 參數的宣告。
    .replace(/\btask: Task;/g, "")
    .replace(/^\s*task,$/gm, "");
  return (rest.match(/\btask\b.*$/gm) ?? []).map((s) => s.trim());
}

describe("原始碼：MapCard.tsx 只讀任務的編號", () => {
  it("沒有別的讀法", () => {
    expect(directReads(readFileSync(join(import.meta.dirname, "MapCard.tsx"), "utf8"))).toEqual([]);
  });

  it("反例：直接讀欄位、解構、整筆傳給別的函式都抓得到", () => {
    for (const bad of ["const x = task.title;", "const { body } = task;", "isMerging(task)", 'task["place"]']) {
      expect(directReads(bad), bad).toHaveLength(1);
    }
  });
});
