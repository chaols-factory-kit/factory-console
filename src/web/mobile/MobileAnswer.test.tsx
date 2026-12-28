// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Station, Task } from "../../shared/model.ts";
import { RETRIAGE_LABELS } from "../../shared/triage-labels.ts";
import { clearSentDecisions } from "../actions/sentDecision.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { WithFeed } from "../feedback/WithFeed.tsx";
import { MobileAnswer } from "./MobileAnswer.tsx";

beforeAll(() => {
  // jsdom 沒有 matchMedia（Mantine 要用）。補一個不做事的。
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

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  // 已送出的決定是模組層級的：上一條送出的不帶到下一條。
  clearSentDecisions();
});

function stationOf(station: Station, comments: { body: string; at: string }[]) {
  return { station, visited: true, current: false, skill: "", label_events: [], comments, dispatch: null, trace: null };
}

function task(over: Partial<Task> & { comments?: { body: string; at: string }[]; noTriage?: boolean } = {}): Task {
  const { comments, noTriage, ...rest } = over;
  return {
    number: 7,
    title: "要做一個匯出",
    body: "廠主原本寫的話：我要匯出 CSV",
    state: "open",
    status_labels: ["fac-needs-info"],
    kind_labels: [],
    line: {
      stations: noTriage
        ? []
        : [
            stationOf("分辨", comments ?? [
              { body: "舊的問題", at: "2026-01-09T08:00:00Z" },
              { body: "要匯出哪幾欄？", at: "2026-01-10T09:30:00Z" },
            ]),
          ],
      waiting: [],
      waiting_items: [],
    },
    label_events: [],
    place: null,
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
    ...rest,
  } as unknown as Task;
}

async function mount(t: Task | null, failure: string | null = null): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers>
        <WithFeed>
          <MobileAnswer task={t} failure={failure} number={7} />
        </WithFeed>
      </Providers>,
    );
  });
  return host;
}

const button = (host: HTMLElement, text: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === text);

async function type(host: HTMLElement, value: string): Promise<void> {
  const ta = host.querySelector("textarea")!;
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    set.call(ta, value);
    ta.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

async function click(el: HTMLElement): Promise<void> {
  await act(async () => {
    el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true }));
  });
}

function stubFetch(result: { status?: number; body: unknown }): ReturnType<typeof vi.fn> {
  const f = vi.fn(async () => new Response(JSON.stringify(result.body), { status: result.status ?? 200 }));
  vi.stubGlobal("fetch", f);
  return f;
}

describe("MobileAnswer 畫面", () => {
  it("有編號、標題、廠主原本寫的話、問題與時間", async () => {
    const host = await mount(task());
    const text = host.textContent ?? "";
    expect(text).toContain("#7");
    expect(text).toContain("要做一個匯出");
    expect(text).toContain("廠主原本寫的話：我要匯出 CSV");
    expect(text).toContain("要匯出哪幾欄？");
    expect(text).not.toContain("舊的問題");
    expect(host.querySelector(".m-ask-at")!.textContent).not.toBe("");
    const h3 = [...host.querySelectorAll("h3")].find((h) => h.textContent === "分辨站的提問")!;
    expect(h3.querySelector(".station-name")!.firstElementChild!.tagName.toLowerCase()).toBe("svg");
  });

  it("第一個內容元素是連到 #/m 的「‹ 待決定」，讀取失敗與找不到時也是", async () => {
    for (const host of [await mount(task()), await mount(null, "HTTP 500"), await mount(null)]) {
      const first = host.querySelector("section")!.firstElementChild as HTMLAnchorElement;
      expect(first.tagName).toBe("A");
      expect(first.getAttribute("href")).toBe("#/m");
      expect(first.textContent).toBe("‹ 待決定");
    }
  });

  it("不畫歷史與關係，也不叫廠主回電腦看", async () => {
    const host = await mount(task());
    expect(host.textContent).not.toContain("歷史與關係");
    expect(host.textContent).not.toContain("電腦版");
    expect(host.textContent).not.toContain("關聯");
  });

  it("任務不是 fac-needs-info：寫「這筆現在不在等回答」，沒有送出按鈕", async () => {
    const host = await mount(task({ status_labels: ["fac-ready"] }));
    expect(host.textContent).toContain("這筆現在不在等回答");
    expect(host.querySelector("textarea")).toBeNull();
    expect(button(host, "送出回答")).toBeUndefined();
    expect(host.querySelector("select")).toBeNull();
    expect(button(host, "改判")).toBeUndefined();
    expect(host.textContent).not.toContain("改判狀態");
  });

  it("等回答的任務：有回答欄、送出與改判", async () => {
    const host = await mount(task());
    expect(host.querySelector("textarea")).not.toBeNull();
    expect(button(host, "送出回答")).toBeDefined();
    expect(host.querySelector("select")).not.toBeNull();
    expect(button(host, "改判")).toBeDefined();
  });

  it("讀不到提問：寫「讀不到提問」，仍可改判", async () => {
    const host = await mount(task({ noTriage: true }));
    expect(host.textContent).toContain("讀不到提問");
    expect(host.querySelector("select")).not.toBeNull();
    expect(button(host, "改判")).toBeDefined();
  });

  it("讀取失敗與找不到任務都有字，不畫送出按鈕", async () => {
    const failed = await mount(null, "HTTP 500");
    expect(failed.textContent).toContain("HTTP 500");
    document.body.innerHTML = "";
    const missing = await mount(null);
    expect(missing.textContent).toContain("找不到");
    expect(button(missing, "送出回答")).toBeUndefined();
  });

  it("改判選項是 RETRIAGE_LABELS 去掉現在的那一個", async () => {
    const host = await mount(task());
    const opts = [...host.querySelectorAll("option")].map((o) => o.getAttribute("value"));
    expect(opts).toEqual(RETRIAGE_LABELS.filter((l) => l !== "fac-needs-info"));
    expect(opts).not.toContain("fac-needs-info");
  });
});

describe("MobileAnswer 送出", () => {
  it("空回答不送，提示要填回答", async () => {
    const f = stubFetch({ body: { ok: true } });
    const host = await mount(task());
    await type(host, "   ");
    await click(button(host, "送出回答")!);
    expect(f).not.toHaveBeenCalled();
    expect(host.textContent).toContain("要填回答");
  });

  it("成功之後按鈕不重新打開，也沒有回待決定連結", async () => {
    vi.useFakeTimers();
    try {
      stubFetch({ body: { ok: true } });
      const host = await mount(task());
      await type(host, "答");
      await click(button(host, "送出回答")!);
      await act(async () => {
        vi.advanceTimersByTime(10_000);
      });
      const all = [...host.querySelectorAll<HTMLButtonElement>("button[data-action-key]")];
      expect(all.length).toBeGreaterThan(0);
      expect(all.every((b) => b.disabled)).toBe(true);
      expect(host.textContent).not.toContain("回待決定");
      // 按鈕鎖排了一個到期重畫的計時器：卸載要在假計時器還在的時候做，它才清得掉。
      expect(cleanupTestRoots(), "卸載後還有沒清掉的計時器").toBe(0);
    } finally {
      vi.useRealTimers();
    }
  });

  it("按下去那一刻是「✓ 已送出」，沒有「送出中」", async () => {
    let release: (r: Response) => void = () => {};
    vi.stubGlobal("fetch", () => new Promise<Response>((res) => (release = res)));
    const host = await mount(task());
    await type(host, "答");
    await click(button(host, "送出回答")!);
    const sent = host.querySelector('button[data-state="sent"]') as HTMLButtonElement;
    expect(sent.textContent).toContain("已送出");
    expect(host.textContent).not.toContain("送出中");
    await act(async () => release(new Response(JSON.stringify({ ok: true }))));
  });

  it("送出回答：打 /answer，body 與 seen 正確；成功有成功字樣，沒有回待決定連結", async () => {
    const f = stubFetch({ body: { ok: true } });
    const host = await mount(task());
    await type(host, "A 與 B 兩欄");
    await click(button(host, "送出回答")!);
    expect(f).toHaveBeenCalledTimes(1);
    const [path, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe("/api/tasks/7/answer");
    expect(JSON.parse(init.body as string)).toEqual({ body: "A 與 B 兩欄", seen: ["fac-needs-info"] });
    expect(host.textContent).toContain("成功");
    expect(host.textContent).not.toContain("回待決定");
    expect(host.querySelector('a[href="#/m"]:not(.m-back)')).toBeNull();
  });

  it("失敗：畫面有原文，沒有成功字樣", async () => {
    stubFetch({ body: { ok: false, error: "GitHub 說：422 Unprocessable" } });
    const host = await mount(task());
    await type(host, "答");
    await click(button(host, "送出回答")!);
    expect(host.textContent).toContain("GitHub 說：422 Unprocessable");
    expect(host.textContent).not.toContain("成功");
    expect(host.querySelector('a[href="#/m"]:not(.m-back)')).toBeNull();
  });

  it("改判：打 /status，to 是選的那個、seen 是 status_labels", async () => {
    const f = stubFetch({ body: { ok: true } });
    const host = await mount(task());
    const select = host.querySelector("select")!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
      set.call(select, "fac-wont-do");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await click(button(host, "改判")!);
    const [path, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe("/api/tasks/7/status");
    expect(JSON.parse(init.body as string)).toEqual({ to: "fac-wont-do", seen: ["fac-needs-info"] });
    expect(host.textContent).toContain("成功");
  });
});

const TWO_Q = [
  "### 選項 1：格式",
  "",
  "| 代號 | 做法 | 選了會怎樣 |",
  "|---|---|---|",
  "| A | CSV | 簡單 |",
  "| B | XLSX | 較重 |",
  "",
  "推薦：A。",
  "",
  "### 選項 2：範圍",
  "",
  "| 代號 | 做法 | 選了會怎樣 |",
  "|---|---|---|",
  "| A | 全部 | 多 |",
  "| B | 本月 | 少 |",
].join("\n");

const radios = (host: HTMLElement): HTMLInputElement[] => [...host.querySelectorAll<HTMLInputElement>('input[type="radio"]')];

async function pickValue(host: HTMLElement, group: number, value: string): Promise<void> {
  const r = radios(host).find((x) => x.name === `choice-${group}` && x.value === value)!;
  await click(r);
}

describe("MobileAnswer 多題單選", () => {
  const two = (): Task => task({ comments: [{ body: TWO_Q, at: "2026-01-10T09:30:00Z" }] });

  it("每題畫成單選加「自己寫」，沒有「工人推薦」，沒有預先選取", async () => {
    const host = await mount(two());
    expect(radios(host)).toHaveLength(6);
    expect(radios(host).filter((r) => r.value === "__own")).toHaveLength(2);
    expect(radios(host).some((r) => r.checked)).toBe(false);
    expect(host.textContent).not.toContain("工人推薦");
    expect(host.textContent).toContain("自己寫");
  });

  it("少選時送出關著並寫出「每一題都要選一個」，不打請求", async () => {
    const f = stubFetch({ body: { ok: true } });
    const host = await mount(two());
    expect(button(host, "送出回答")!.disabled).toBe(true);
    expect(host.textContent).toContain("每一題都要選一個");
    await pickValue(host, 0, "A");
    expect(button(host, "送出回答")!.disabled).toBe(true);
    expect(f).not.toHaveBeenCalled();
  });

  it("全選後送出：打 /answer，內文每題一行", async () => {
    const f = stubFetch({ body: { ok: true } });
    const host = await mount(two());
    await pickValue(host, 0, "A");
    await pickValue(host, 1, "B");
    expect(button(host, "送出回答")!.disabled).toBe(false);
    await click(button(host, "送出回答")!);
    const [path, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe("/api/tasks/7/answer");
    expect(JSON.parse(init.body as string)).toEqual({
      body: "第 1 題：選 A：CSV\n第 2 題：選 B：本月",
      seen: ["fac-needs-info"],
    });
  });

  it("沒有選項的題只有輸入框，沒有單選", async () => {
    const host = await mount(task());
    expect(radios(host)).toHaveLength(0);
    expect(host.querySelector("textarea")).not.toBeNull();
  });

  it("提問裡的表格畫成 table，內文裡的 <script> 不進 DOM", async () => {
    const host = await mount(
      task({
        body: "內文<script>window.__x=1</script>",
        comments: [{ body: "| 欄 | 值 |\n|---|---|\n| 甲 | 乙 |", at: "2026-01-10T09:30:00Z" }],
      }),
    );
    expect(host.querySelector("table")).not.toBeNull();
    expect(host.querySelector("script")).toBeNull();
  });
});

describe("MobileAnswer 待裁決", () => {
  const DECIDE = ["<!-- fac-station: dispatch -->", "## 要廠主決定", "", "背景。", "", "| 代號 | 做法 | 選了會怎樣 |", "|---|---|---|", "| A | 照做 | 快 |", "| B | 不做 | 慢 |", "", "推薦：A。"].join("\n");
  const decide = (body = "原本的話"): Task =>
    task({ status_labels: ["fac-needs-decision"], body, comments: [{ body: DECIDE, at: "2026-01-10T09:30:00Z" }] });

  it("畫出題目、單選與兩個動作", async () => {
    const host = await mount(decide());
    expect(host.textContent).toContain("背景。");
    expect(radios(host).length).toBeGreaterThanOrEqual(3);
    expect(button(host, "送回分辨")).toBeDefined();
    expect(button(host, "不做")).toBeDefined();
    expect(host.querySelector("select")).toBeNull();
  });

  it("送回分辨與不做各打 /status 的 fac-triage 與 fac-wont-do", async () => {
    for (const [name, to] of [
      ["送回分辨", "fac-triage"],
      ["不做", "fac-wont-do"],
    ] as const) {
      // 兩顆各是一次獨立的決定：上一輪的按鈕鎖不帶過來。
      clearSentDecisions();
      const f = stubFetch({ body: { ok: true } });
      const host = await mount(decide());
      await click(button(host, name)!);
      const [path, init] = f.mock.calls[0] as unknown as [string, RequestInit];
      expect(path).toBe("/api/tasks/7/status");
      expect(JSON.parse(init.body as string)).toEqual({ to, seen: ["fac-needs-decision"] });
      document.body.innerHTML = "";
    }
  });

  it("選了送出：打 /answer，內文是「選 A：…」", async () => {
    const f = stubFetch({ body: { ok: true } });
    const host = await mount(decide());
    await pickValue(host, 0, "A");
    await click(button(host, "送出回答")!);
    const [path, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe("/api/tasks/7/answer");
    expect(JSON.parse(init.body as string)).toEqual({ body: "選 A：照做", seen: ["fac-needs-decision"] });
  });

  it("標示先放著：不畫回答，寫出先放著", async () => {
    const host = await mount(decide("先放著，等廠主說開始。\n其他"));
    expect(host.textContent).toContain("先放著");
    expect(button(host, "送出回答")).toBeUndefined();
    expect(host.querySelector("textarea")).toBeNull();
    expect(radios(host)).toHaveLength(0);
  });
});

// 審查、驗證、規格站停下來。規格見 specs/stopped-station-question/design.md 6.3。
describe("MobileAnswer 三站停下來", () => {
  const DISPATCH = "<!-- fac-station: dispatch -->";
  const OLD = [DISPATCH, "## 要廠主決定", "", "更早一輪的題目。", "", "| 代號 | 做法 | 選了會怎樣 |", "|---|---|---|", "| A | 舊做法 | 舊 |", "| B | 另一個 | 慢 |", "", "推薦：A。"].join("\n");
  const TITLED = (what: string): string =>
    [DISPATCH, "## 要廠主決定", "", `${what}站的題目。`, "", "| 代號 | 做法 | 選了會怎樣 |", "|---|---|---|", "| A | 新做法 | 快 |", "| B | 不做 | 慢 |", "", "推薦：A。"].join("\n");
  const NO_TITLE = (what: string): string =>
    `${DISPATCH}\n派工：工人停下來了。\n\n下面是它最後的輸出。\n\n~~~~text\n${what}站最後說的話\n~~~~\n`;

  function stopped(from: "審查" | "驗證" | "規格", body: string): Task {
    return task({
      status_labels: ["fac-needs-decision"],
      place: { box: "待裁決", stopped_from: from },
      line: {
        stations: [
          stationOf("實作", [{ body: OLD, at: "2026-01-12T08:00:00Z" }]),
          stationOf("規格", from === "規格" ? [{ body, at: "2026-01-10T09:30:00Z" }] : [{ body: "<!-- fac-station: dispatch -->\n別站的話", at: "2026-01-11T09:30:00Z" }]),
          stationOf("審查", from === "審查" ? [{ body, at: "2026-01-10T09:30:00Z" }] : []),
          stationOf("驗證", from === "驗證" ? [{ body, at: "2026-01-10T09:30:00Z" }] : []),
        ],
        waiting: [],
        waiting_items: [],
      },
    } as unknown as Partial<Task>);
  }

  const STATIONS = ["審查", "驗證", "規格"] as const;

  for (const from of STATIONS) {
    it(`${from}站停下來、有標題：題目是那一站的，不是更早一輪或別站的`, async () => {
      const host = await mount(stopped(from, TITLED(from)));
      const text = host.textContent ?? "";
      expect(text).toContain(`${from}站的題目。`);
      expect(text).not.toContain("更早一輪的題目。");
      expect(text).not.toContain("別站的話");
      expect(radios(host).length).toBeGreaterThanOrEqual(3);
    });

    it(`${from}站停下來、沒有標題：題目是最後輸出，送出打 /answer`, async () => {
      const f = stubFetch({ body: { ok: true } });
      const host = await mount(stopped(from, NO_TITLE(from)));
      const text = host.textContent ?? "";
      expect(text).toContain(`${from}站最後說的話`);
      expect(text).not.toContain("更早一輪的題目。");
      expect(text).not.toContain("別站的話");
      await type(host, "照做");
      await click(button(host, "送出回答")!);
      const [path, init] = f.mock.calls[0] as unknown as [string, RequestInit];
      expect(path).toBe("/api/tasks/7/answer");
      expect(JSON.parse(init.body as string)).toEqual({ body: "照做", seen: ["fac-needs-decision"] });
    });
  }

  it("有標題：選了送出打 /answer，內文是「選 A：…」", async () => {
    const f = stubFetch({ body: { ok: true } });
    const host = await mount(stopped("審查", TITLED("審查")));
    await pickValue(host, 0, "A");
    await click(button(host, "送出回答")!);
    const [path, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(path).toBe("/api/tasks/7/answer");
    expect(JSON.parse(init.body as string)).toEqual({ body: "選 A：新做法", seen: ["fac-needs-decision"] });
  });

  it("停下來的是實作站：照舊挑有標題的那一則，不看審查站沒標題的", async () => {
    const t = stopped("審查", NO_TITLE("審查"));
    (t.place as { stopped_from: string }).stopped_from = "實作";
    const host = await mount(t);
    expect(host.textContent).toContain("更早一輪的題目。");
    expect(host.textContent).not.toContain("審查站最後說的話");
  });
});

const count = (text: string, part: string): number => text.split(part).length - 1;

describe("MobileAnswer 提問只畫一份", () => {
  const two = (): Task => task({ comments: [{ body: TWO_Q, at: "2026-01-10T09:30:00Z" }] });
  const DECIDE = ["<!-- fac-station: dispatch -->", "## 要廠主決定", "", "背景一句。", "", "| 代號 | 做法 | 選了會怎樣 |", "|---|---|---|", "| A | 照做 | 快 |", "| B | 不做 | 慢 |", "", "推薦：A。"].join("\n");

  it("待補充：題目與選項的字各只出現一次，選項在文章裡", async () => {
    const host = await mount(two());
    const text = host.textContent ?? "";
    expect(count(text, "格式")).toBe(1);
    expect(count(text, "XLSX")).toBe(1);
    expect(count(text, "推薦：A。")).toBe(1);
    expect(host.querySelector("table")).toBeNull();
    expect(host.querySelector(".article-question")).not.toBeNull();
  });

  it("待裁決：題目與選項的字各只出現一次", async () => {
    const host = await mount(task({ status_labels: ["fac-needs-decision"], comments: [{ body: DECIDE, at: "2026-01-10T09:30:00Z" }] }));
    const text = host.textContent ?? "";
    expect(count(text, "背景一句。")).toBe(1);
    expect(count(text, "照做")).toBe(1);
  });

  it("有選項：預設只有「補充說明」連結；點了展開成淡字輸入框，沒有標題與「（可以不填）」", async () => {
    const host = await mount(two());
    expect(host.querySelector("textarea")).toBeNull();
    const link = host.querySelector<HTMLButtonElement>(".answer-bar-link")!;
    expect(link.textContent).toBe("補充說明");
    await act(async () => link.click());
    const ta = host.querySelector('textarea[placeholder="補充說明"]');
    expect(ta).not.toBeNull();
    expect(document.activeElement).toBe(ta);
    expect(host.textContent).not.toContain("可以不填");
    expect(host.textContent).not.toContain("補充說明");
  });

  it("底部列是回答區的最後一個孩子，提問不在它裡面", async () => {
    const host = await mount(two());
    const section = host.querySelector('section[aria-label="回答"]')!;
    const bar = section.querySelector(".answer-bar")!;
    expect(bar.querySelector(".article-question")).toBeNull();
    expect(bar.querySelector('input[type="radio"]')).toBeNull();
    expect(section.querySelector(".article-question")).not.toBeNull();
  });

  it("認不出選項：全文加「回答」輸入框，沒有「補充說明」淡字", async () => {
    const host = await mount(task());
    expect(count(host.textContent ?? "", "要匯出哪幾欄？")).toBe(1);
    expect(host.querySelector('textarea[placeholder="補充說明"]')).toBeNull();
    expect(host.querySelector("textarea")!.getAttribute("aria-label")).toBe("回答");
  });

  it("最新一則提問：後面有路線說明時，取路線說明之前的提問", async () => {
    const host = await mount(
      task({
        comments: [
          { body: "要匯出哪幾欄？", at: "2026-01-09T08:00:00Z" },
          { body: "路線：fac-ready", at: "2026-01-10T09:30:00Z" },
        ],
      }),
    );
    expect(host.textContent).toContain("要匯出哪幾欄？");
    expect(host.textContent).not.toContain("路線：fac-ready");
  });

  it("選自己寫：輸入框出現，沒寫不能送，寫了送字", async () => {
    const f = stubFetch({ body: { ok: true } });
    const host = await mount(
      task({ comments: [{ body: ["| 代號 | 做法 | 選了會怎樣 |", "|---|---|---|", "| A | CSV | 簡單 |", "| B | XLSX | 較重 |"].join("\n"), at: "2026-01-10T09:30:00Z" }] }),
    );
    await pickValue(host, 0, "__own");
    expect(button(host, "送出回答")!.disabled).toBe(true);
    const own = host.querySelector<HTMLTextAreaElement>('textarea[aria-label="第 1 題：自己寫"]')!;
    expect(document.activeElement).toBe(own);
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
      set.call(own, "我自己的答案");
      own.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click(button(host, "送出回答")!);
    const [, init] = f.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({ body: "我自己的答案", seen: ["fac-needs-info"] });
  });
});

describe("手機答覆頁跟著重讀", () => {
  async function mountRe(t: Task): Promise<{ host: HTMLElement; rerender: (t: Task, stale?: boolean) => Promise<void> }> {
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    const view = (x: Task, stale: boolean) => (
      <Providers>
        <MobileAnswer
          task={x}
          failure={null}
          number={7}
          banners={stale ? { stale: { at: "2026-01-01T00:00:00Z", reason: "壞" } } : {}}
        />
      </Providers>
    );
    await act(async () => {
      root.render(view(t, false));
    });
    return {
      host,
      rerender: async (x, stale = false) => {
        await act(async () => {
          root.render(view(x, stale));
        });
      },
    };
  }

  it("回答框的字與改判選項不被重讀洗掉", async () => {
    const m = await mountRe(task());
    await type(m.host, "打到一半");
    const select = m.host.querySelector("select")!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, "value")!.set!;
      set.call(select, "fac-wont-do");
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    await m.rerender(task({ title: "重讀來的新標題" }));
    expect(m.host.textContent).toContain("重讀來的新標題");
    expect(m.host.querySelector("textarea")!.value).toBe("打到一半");
    expect(m.host.querySelector("select")!.value).toBe("fac-wont-do");
  });

  it("重讀回來已不在等回答：寫這筆現在不在等回答，沒有送出鈕", async () => {
    const m = await mountRe(task());
    await m.rerender(task({ status_labels: ["fac-triage"] }));
    expect(m.host.textContent).toContain("這筆現在不在等回答");
    expect(button(m.host, "送出回答")).toBeUndefined();
  });

  it("重讀失敗保留舊任務與字並出橫幅，成功後橫幅消失", async () => {
    const m = await mountRe(task());
    await type(m.host, "字");
    await m.rerender(task(), true);
    expect(m.host.querySelector("[aria-label='重讀失敗']")).not.toBeNull();
    expect(m.host.querySelector("textarea")!.value).toBe("字");
    await m.rerender(task(), false);
    expect(m.host.querySelector("[aria-label='重讀失敗']")).toBeNull();
    expect(m.host.querySelector("textarea")!.value).toBe("字");
  });
});
