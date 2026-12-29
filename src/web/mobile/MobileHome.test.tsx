// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Box, GateSettings, Task, TaskState, WaitingItem } from "../../shared/model.ts";
import { decisionQueue } from "../decide/queue.ts";
import { GateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { sortInBox } from "../map/PipelineMap.tsx";
import { stoppedFromText } from "../stoppedFrom.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileHome, waitingCards, type SpecRef } from "./MobileHome.tsx";

const NOW = "2026-01-10T12:00:00Z";

beforeAll(() => {
  // jsdom 沒有 matchMedia（Mantine 要用）。補一個不做事的。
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
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

function task(number: number, box: Box, state: TaskState, since: string | null, items: WaitingItem[], title = `任務 ${number}`): Task {
  return {
    number,
    title,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: items.map((i) => i.text), waiting_items: items },
    label_events: [],
    place: { box, state, since },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
  } as unknown as Task;
}

const gate: WaitingItem = { kind: "spec-gate", text: "核准或退回 design", gate: "design" };
const ask: WaitingItem = { kind: "triage-question", text: "回答分辨站的提問" };
const other: WaitingItem = { kind: "other", text: "看證據，然後合併或退回" };

const LONG = `很長的標題${"Supercalifragilistic".repeat(6)}`;

const tasks: Task[] = [
  task(1, "規格關卡", "waiting", "2026-01-10T09:00:00Z", [gate]),
  task(2, "待補充", "waiting", "2026-01-09T09:00:00Z", [ask]),
  task(3, "驗證關卡", "waiting", "2026-01-10T10:00:00Z", [other], LONG),
  task(4, "實作", "running", "2026-01-10T11:00:00Z", []),
  task(5, "規格關卡", "waiting", "2026-01-10T08:00:00Z", [gate]),
];
const specs: SpecRef[] = [{ name: "console", issue: 1 }];

async function mount(props: Partial<Parameters<typeof MobileHome>[0]> = {}): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <MantineProvider>
        <MobileHome tasks={tasks} now={NOW} failure={null} specs={specs} {...props} />
      </MantineProvider>,
    );
  });
  return host;
}

const cards = (h: HTMLElement): HTMLElement[] => [...h.querySelectorAll<HTMLElement>(".m-card")];

describe("手機首頁沒有前情知識的連結", () => {
  const link = (h: HTMLElement): HTMLAnchorElement | null =>
    [...h.querySelectorAll<HTMLAnchorElement>("a")].find((a) => a.textContent === "前情知識") ?? null;

  it("有任務、沒有任務、讀取中、讀取失敗，都沒有，也沒有連到 #/m/learn 的連結", async () => {
    for (const props of [{}, { tasks: [] }, { tasks: null }, { failure: "壞了" }]) {
      const host = await mount(props);
      expect(link(host), JSON.stringify(props)).toBeNull();
      expect(host.querySelector('a[href="#/m/learn"]'), JSON.stringify(props)).toBeNull();
      host.remove();
    }
  });
});

describe("手機首頁：有畫面標籤", () => {
  it("帶 has_ui 的 spec-gate 有標籤，沒帶的沒有任何標籤；標題很長標籤仍在", async () => {
    const withUi = task(21, "規格關卡", "waiting", "2026-01-10T09:00:00Z", [{ ...gate, has_ui: true }], LONG);
    const without = task(22, "規格關卡", "waiting", "2026-01-10T09:00:00Z", [gate]);
    const host = await mount({ tasks: [withUi, without] });
    const [a, b] = cards(host).sort((x, y) => (x.textContent!.includes("#21") ? -1 : y.textContent!.includes("#21") ? 1 : 0));
    expect(a!.querySelector(".ui-tag")?.textContent).toBe("有畫面");
    expect(b!.querySelector(".ui-tag")).toBeNull();
    expect(b!.textContent).not.toContain("沒有畫面");
  });
});

describe("手機首頁：待裁決卡片的來源", () => {
  const decided = (n: number, from: Task["place"] extends infer P ? (P extends { stopped_from: infer S } ? S : never) : never, title?: string): Task => {
    const t = task(n, "待裁決", "waiting", "2026-01-10T09:00:00Z", [other], title);
    return { ...t, place: { ...t.place!, blocker_station: false, stopped_from: from } } as Task;
  };
  const sourceOf = (c: HTMLElement): string | null => c.querySelector(".m-card-source")?.textContent ?? null;

  it("來源上線、來源分辨、來源不明各一張，字與電腦版同一份對照", async () => {
    const list = [decided(11, "上線"), decided(12, "分辨"), decided(13, "來源不明"), decided(14, null)];
    const host = await mount({ tasks: list });
    const by = (n: number): HTMLElement => cards(host).find((x) => x.textContent!.includes(`#${n}　`))!;
    expect(sourceOf(by(11))).toBe(stoppedFromText(list[0]!));
    expect(sourceOf(by(11))).toBe("來源：上線站");
    expect(sourceOf(by(12))).toBe("來源：分辨站");
    expect(sourceOf(by(13))).toBe("來源不明");
    expect(sourceOf(by(14))).toBe("來源不明");
  });

  it("待開工的卡片只寫「待開工」，不管 stopped_from；派工提醒仍是來源不明", async () => {
    const parked = (n: number, from: Parameters<typeof decided>[1]): Task =>
      ({ ...decided(n, from), status_labels: ["fac-needs-decision"], body: "先放著，等廠主說開始。\n其他字" }) as Task;
    const reminder = { ...decided(25, null), status_labels: ["fac-needs-decision"], body: "派工提醒：外迴圈到期" } as Task;
    const list = [parked(21, "上線"), parked(22, null), parked(23, "來源不明"), reminder];
    const host = await mount({ tasks: list });
    const by = (n: number): HTMLElement => cards(host).find((x) => x.textContent!.includes(`#${n}　`))!;
    // 一次只畫選中那一段：派工提醒在親自決定，其餘在待開工。
    expect(sourceOf(by(25))).toBe("來源不明");
    await act(async () => {
      host.querySelectorAll<HTMLElement>('[role="tab"]')[1]!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
    expect(sourceOf(by(21))).toBe("待開工");
    expect(sourceOf(by(22))).toBe("待開工");
    expect(sourceOf(by(23))).toBe("待開工");
  });

  it("待裁決任務的卡片連到 #/m/answer/<編號>，種類寫「待裁決」", async () => {
    const t = { ...decided(41, "上線"), status_labels: ["fac-needs-decision"] } as Task;
    const host = await mount({ tasks: [t] });
    const c = cards(host).find((x) => x.textContent!.includes("#41　"))!;
    expect(c.tagName).toBe("A");
    expect(c.getAttribute("href")).toBe("#/m/answer/41");
    expect(c.querySelector(".m-card-kind")!.textContent).toBe("待裁決");
    expect(c.textContent).not.toContain("回電腦做");
  });

  it("不是待裁決的卡片沒有來源那一行", async () => {
    const host = await mount();
    expect(host.querySelector(".m-card-source")).toBeNull();
  });

  it("卡片種類、順序、按鈕不動，也沒有「等待中」的區塊", async () => {
    const list = [decided(11, "上線"), ...tasks];
    const host = await mount({ tasks: list });
    expect(waitingCards(list).map((t) => t.number)).toEqual(
      list.filter((t) => t.line.waiting.length > 0).sort(sortInBox).map((t) => t.number),
    );
    expect(cards(host).find((x) => x.textContent!.includes("#11　"))!.textContent).toContain("回電腦做");
    expect(host.querySelectorAll("section")).toHaveLength(1);
    expect(host.textContent).not.toContain("等待中");
  });

  it("很長的標題與來源會換行：卡片用 overflow-wrap: anywhere", async () => {
    const css = readFileSync(join(import.meta.dirname, "mobile.css"), "utf8");
    expect(css).toMatch(/\.m-card\s*\{[^}]*overflow-wrap:\s*anywhere/);
    const host = await mount({ tasks: [decided(11, "上線", LONG)] });
    expect(host.textContent).toContain(LONG);
  });
});

describe("手機首頁：審查與驗證關卡的卡片", () => {
  const settings = {
    status: "ok",
    gates: [],
    presets: [],
    cells: { requirements: "stop", design: "auto", tasks: "stop", review: "stop", verify: "auto" },
    reviewed_label: "fac-gate-reviewed",
  } as unknown as GateSettings;
  // 審查標籤的任務沒有等待項目、place 不是 waiting，靠 decisionQueue 加進來；驗證那一種本來就在等。
  const gated = (n: number, labels: string[], since: string, items: WaitingItem[] = []): Task =>
    ({
      ...task(n, items.length === 0 ? "審查關卡" : "驗證關卡", items.length === 0 ? "running" : "waiting", since, items),
      status_labels: labels,
      gate_labels: [],
    }) as unknown as Task;
  const list: Task[] = [
    gated(31, ["fac-review-flagged"], "2026-01-10T07:00:00Z"),
    gated(32, ["fac-review-clean"], "2026-01-10T06:00:00Z"),
    gated(33, ["fac-evidence"], "2026-01-10T05:00:00Z", [other]),
    ...tasks,
  ];
  const mountGate = async (): Promise<HTMLElement> => {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    await act(async () => {
      root.render(
        <MantineProvider>
          <GateSettingsContext.Provider value={settings}>
            <MobileHome tasks={list} now={NOW} failure={null} specs={specs} />
          </GateSettingsContext.Provider>
        </MantineProvider>,
      );
    });
    return host;
  };
  const gate = { settings, parentOf: () => null };

  it("審查標籤的任務出現在首頁，筆數與順序跟 decisionQueue 一致", async () => {
    const host = await mountGate();
    const queue = decisionQueue(list, gate);
    expect(queue.map((t) => t.number)).toEqual(expect.arrayContaining([31, 32]));
    const nos: number[] = [];
    for (const tab of host.querySelectorAll<HTMLElement>('[role="tab"]')) {
      await act(async () => {
        tab.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
      for (const c of host.querySelectorAll(".m-card-title")) nos.push(Number(/#(\d+)/.exec(c.textContent ?? "")?.[1]));
    }
    expect(nos).toEqual(queue.map((t) => t.number));
  });

  it("審查卡連 #/m/review/<編號>，驗證卡連 #/m/verify/<編號>，都是連結、不寫「回電腦做」", async () => {
    const host = await mountGate();
    const found = new Map<number, HTMLElement>();
    for (const tab of host.querySelectorAll<HTMLElement>('[role="tab"]')) {
      await act(async () => {
        tab.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
      for (const c of cards(host)) found.set(Number(/#(\d+)/.exec(c.textContent ?? "")?.[1]), c);
    }
    for (const [n, href] of [
      [31, "#/m/review/31"],
      [32, "#/m/review/32"],
      [33, "#/m/verify/33"],
    ] as const) {
      const c = found.get(n)!;
      expect(c.tagName, String(n)).toBe("A");
      expect(c.getAttribute("href")).toBe(href);
      expect(c.querySelector(".m-card-desktop")).toBeNull();
      expect(c.textContent).not.toContain("回電腦做");
    }
    expect(found.get(31)!.querySelector(".m-card-what")!.textContent).toBe("看程式檢查結果，決定要不要往下走");
    expect(found.get(33)!.querySelector(".m-card-what")!.textContent).toBe("看證據，然後合併或退回");
  });
});

describe("手機首頁", () => {
  it("卡片數量等於電腦版 line.waiting.length > 0 的任務數，順序與 sortInBox 相同", async () => {
    const host = await mount();
    const expected = tasks.filter((t) => t.line.waiting.length > 0).sort(sortInBox);
    expect(waitingCards(tasks).map((t) => t.number)).toEqual(expected.map((t) => t.number));
    expect(cards(host)).toHaveLength(4);
    const nos = cards(host).map((c) => /#(\d+)/.exec(c.querySelector(".m-card-title")!.textContent!)![1]);
    expect(nos).toEqual(expected.map((t) => String(t.number)));
  });

  it("卡片有種類、等待時間、編號與標題、一句要做什麼", async () => {
    const host = await mount();
    const c = cards(host).find((x) => x.textContent!.includes("#2"))!;
    expect(c.querySelector(".m-card-kind")!.textContent).toBe("分辨站的提問");
    expect(c.querySelector(".m-card-kind")!.firstElementChild!.firstElementChild!.tagName.toLowerCase()).toBe("svg");
    expect(c.querySelector(".m-card-wait")!.textContent).toContain("已等 1 天 3 小時");
    expect(c.querySelector(".m-card-title")!.textContent).toContain("任務 2");
    expect(c.querySelector(".m-card-what")!.textContent).toBe("回答分辨站的提問");
  });

  it("手機首頁的導覽用「待決定」；任何卡都沒有「決定」連結與 .m-card-go", async () => {
    const host = await mount();
    expect(host.querySelector("section")!.getAttribute("aria-label")).toBe("待決定");
    expect(host.querySelector(".m-card-go")).toBeNull();
    for (const c of cards(host)) {
      expect([...c.querySelectorAll("a")].some((a) => a.textContent === "決定")).toBe(false);
      expect(c.querySelector("a")).toBeNull();
    }
  });

  it("spec-gate 的卡本身是 <a>，連 #/m/spec/<功能名稱>；triage-question 連 #/m/answer/<編號>", async () => {
    const host = await mount();
    const byNo = (n: number): HTMLElement => cards(host).find((x) => x.textContent!.includes(`#${n}　`))!;
    expect(byNo(1).querySelector(".m-card-kind")!.textContent).toBe("規格關卡：design");
    expect(byNo(1).tagName).toBe("A");
    expect(byNo(1).getAttribute("href")).toBe("#/m/spec/console");
    expect(byNo(2).tagName).toBe("A");
    expect(byNo(2).getAttribute("href")).toBe("#/m/answer/2");
  });

  it("「回電腦做」的卡不是 <a>，是 <article>", async () => {
    const host = await mount();
    const c = cards(host).find((x) => x.textContent!.includes("#3　"))!;
    expect(c.tagName).toBe("ARTICLE");
  });

  it("spec-gate 找不到對應的功能就當 other：回電腦做，沒有連結", async () => {
    const host = await mount();
    const c = cards(host).find((x) => x.textContent!.includes("#5　"))!;
    expect(c.dataset.kind).toBe("other");
    expect(c.textContent).toContain("回電腦做");
    expect(c.querySelector("a")).toBeNull();
    expect(c.querySelector("button")).toBeNull();
  });

  it("other 卡片寫「回電腦做」，沒有 a 與 button", async () => {
    const host = await mount();
    const c = cards(host).find((x) => x.textContent!.includes("#3　"))!;
    expect(c.querySelector(".m-card-kind")!.textContent).toBe("看證據，然後合併或退回");
    expect(c.textContent).toContain("回電腦做");
    expect(c.querySelector("a")).toBeNull();
    expect(c.querySelector("button")).toBeNull();
  });

  it("異常任務：列在待決定、寫出原因與「回電腦做」，沒有「決定」連結", async () => {
    const reason: WaitingItem = { kind: "other", text: "異常：多狀態（同時帶兩個以上狀態標籤）" };
    const anomaly = task(9, "異常", "waiting", null, [reason]);
    const host = await mount({ tasks: [anomaly] });
    expect(cards(host)).toHaveLength(1);
    const c = cards(host)[0]!;
    expect(c.querySelector(".m-card-kind")!.textContent).toBe(reason.text);
    expect(c.textContent).toContain("回電腦做");
    expect(c.querySelector("a")).toBeNull();
    expect(c.textContent).not.toContain("決定");
  });

  it("長標題完整出現在畫面上", async () => {
    const host = await mount();
    expect(host.textContent).toContain(LONG);
  });

  it("沒有任何一筆：寫「沒有任務待決定」", async () => {
    const host = await mount({ tasks: [tasks[3] as Task] });
    // MantineProvider 會在容器裡放一個 <style>，它的文字不算畫面。
    const shown = [...host.querySelectorAll("style")].reduce((t, s) => t.replace(s.textContent ?? "", ""), host.textContent ?? "");
    expect(shown).toBe("沒有任務待決定");
    expect(cards(host)).toHaveLength(0);
  });

  it("讀取失敗：寫失敗與原因，不畫成空清單", async () => {
    const host = await mount({ tasks: null, failure: "HTTP 502 讀不到" });
    expect(host.textContent).toContain("讀取失敗");
    expect(host.textContent).toContain("HTTP 502 讀不到");
    expect(host.textContent).not.toContain("沒有任務待決定");
  });
});
