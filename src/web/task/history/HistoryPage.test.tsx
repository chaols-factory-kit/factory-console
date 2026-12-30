// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { MantineProvider } from "@mantine/core";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { HISTORY_SOURCES, type HistoryEntry, type HistoryPart, type HistoryResponse } from "../../../shared/history.ts";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { entryKey } from "./entryKey.ts";
import { HistoryPage } from "./HistoryPage.tsx";
import type { HistoryState } from "./useTaskHistory.ts";

beforeAll(() => {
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
  window.location.hash = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  delete (HTMLElement.prototype as { scrollIntoView?: unknown }).scrollIntoView;
});

const e = (at: string, source: HistoryEntry["source"], text: string, extra: Partial<HistoryEntry> = {}): HistoryEntry => ({
  at,
  source,
  text,
  parts: [{ at, text, ref: { kind: "none" } }],
  ...extra,
});

// 本機時間建的 ISO，避免時區讓日期跑掉。
const at = (d: string, h: number, m = 0): string => new Date(`${d}T${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:00`).toISOString();

// server 回的順序：新到舊。
const ENTRIES: HistoryEntry[] = [
  e(at("2026-12-22", 9, 30), "status", "任務關掉"),
  e(at("2026-12-22", 9, 0), "decision", "驗證：自動決定"),
  e(at("2026-12-22", 1, 0), "run", "實作站第 1 輪，成功", { run: 1 }),
  e(at("2026-12-21", 23, 0), "pr", "連到 PR #9"),
  e(at("2026-12-21", 8, 0), "ship", "上線 abc1234，結果：success"),
];

const AT = at("2026-12-22", 10, 0);
const gh = (href: string): HistoryPart["ref"] => ({ kind: "github", href });
const ISSUE = "https://github.com/o/r/issues/5";

const WITH_BODY = e(AT, "status", "進到規格站", {
  parts: [
    { at: AT, text: "進到規格站", ref: gh(`${ISSUE}#issuecomment-1`), body: "等級：好撤銷\n路線：<script>alert(1)</script>" },
    { at: AT, text: "不再是「待分辨」", ref: gh(ISSUE) },
  ],
});
const PASSED = e(AT, "ci", "檢查通過", {
  parts: [
    { at: AT, text: "檢查通過", ref: gh("https://github.com/o/r/actions/runs/1") },
    { at: AT, text: "factory-checks：成功", ref: gh("https://github.com/o/r/actions/runs/1/job/9") },
  ],
});
const FAILED_CI = e(AT, "ci", "檢查失敗", {
  parts: [
    { at: AT, text: "檢查失敗", ref: gh("https://github.com/o/r/actions/runs/2") },
    { at: AT, text: "test：失敗，紅在「單元測試」", ref: gh("https://github.com/o/r/actions/runs/2/job/555") },
  ],
});
const EXTRA = e(at("2026-12-22", 8, 0), "ci", "略過 1 次", { extra: true });

async function mount(
  state: HistoryState,
  props: { back?: { href: string; label: string }; mobile?: boolean; target?: string } = {},
): Promise<{ host: HTMLElement; retry: ReturnType<typeof vi.fn> }> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const retry = vi.fn();
  await act(async () => {
    root.render(
      <MantineProvider>
        <HistoryPage number={5} history={{ ...state, retry }} back={props.back ?? { href: "#/task/5/review", label: "審查站" }} mobile={props.mobile ?? false} target={props.target ?? null} />
      </MantineProvider>,
    );
  });
  return { host, retry };
}

const loaded = (response: Partial<HistoryResponse>): HistoryState => ({ phase: "loaded", response: { entries: [], failed: [], ...response } });
const rows = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>("[data-history-row]")];
const sources = (host: HTMLElement): string[] => rows(host).map((r) => r.getAttribute("data-source") ?? "");
const texts = (host: HTMLElement): string[] => rows(host).map((r) => r.querySelector("[data-history-text]")?.textContent ?? "");
const click = async (el: Element): Promise<void> => {
  await act(async () => {
    (el as HTMLElement).click();
  });
};
const toggle = (row: Element): HTMLButtonElement | null => row.querySelector<HTMLButtonElement>("button[data-history-toggle]");
const parts = (row: Element): Element | null => row.querySelector("[data-history-parts]");

describe("歷史頁：順序與標題", () => {
  it("最早的在最上面，依日期分組", async () => {
    const { host } = await mount(loaded({ entries: ENTRIES }));
    const days = [...host.querySelectorAll("[data-history-day]")].map((d) => d.getAttribute("data-history-day"));
    expect(days).toEqual(["2026-12-21", "2026-12-22"]);
    expect(sources(host)).toEqual(["ship", "pr", "run", "decision", "status"]);
  });

  it("標題旁只有「N 件事，舊的在上面」，N 不含省略的；不寫編號與時間範圍", async () => {
    const { host } = await mount(loaded({ entries: [...ENTRIES, EXTRA] }));
    expect(host.querySelector("h2")?.textContent).toBe("完整歷史");
    expect(host.querySelector("[data-history-count]")?.textContent).toBe("5 件事，舊的在上面");
    expect(host.textContent).not.toContain("#5");
    expect(host.textContent).not.toContain("2026-12-21 08:00 到");
  });
});

describe("歷史頁：展開", () => {
  it("點整行展開，再點收起；沒有「展開」按鈕", async () => {
    const { host } = await mount(loaded({ entries: [WITH_BODY] }));
    const row = rows(host)[0]!;
    expect([...host.querySelectorAll("button")].map((b) => b.textContent)).not.toContain("展開");
    expect(parts(row)).toBeNull();
    await click(row.querySelector("[data-history-head]")!);
    expect(parts(row)).not.toBeNull();
    expect(toggle(row)!.getAttribute("aria-expanded")).toBe("true");
    await click(row.querySelector("[data-history-head]")!);
    expect(parts(row)).toBeNull();
    expect(toggle(row)!.getAttribute("aria-expanded")).toBe("false");
  });

  it("時間、來源、一句話包在一顆按鈕裡（Enter 與空白鍵跟點那一列一樣），出處在按鈕外面", async () => {
    const { host } = await mount(loaded({ entries: [WITH_BODY] }));
    const row = rows(host)[0]!;
    const button = toggle(row)!;
    expect(button.tagName).toBe("BUTTON");
    expect(button.getAttribute("type")).toBe("button");
    expect(button.querySelector("a")).toBeNull();
    for (const s of ["[data-history-time]", "[data-history-source]", "[data-history-text]"]) expect(button.querySelector(s), s).not.toBeNull();
    // 鍵盤在按鈕上按 Enter 或空白鍵，瀏覽器送的就是按鈕的 click。
    await click(button);
    expect(parts(row)).not.toBeNull();
  });

  it("點出處連結不展開", async () => {
    const { host } = await mount(loaded({ entries: [WITH_BODY] }));
    const row = rows(host)[0]!;
    const link = row.querySelector<HTMLAnchorElement>("a[data-source-kind='github']")!;
    link.addEventListener("click", (ev) => ev.preventDefault());
    await click(link);
    expect(parts(row)).toBeNull();
  });

  it("沒有更多內容的列沒有箭頭、沒有按鈕、點了沒反應", async () => {
    const same = e(AT, "status", "任務關掉", { parts: [{ at: AT, text: "任務關掉", ref: gh(ISSUE) }, { at: AT, text: "任務關掉", ref: gh(ISSUE) }] });
    const { host } = await mount(loaded({ entries: [ENTRIES[0]!, same] }));
    for (const row of rows(host)) {
      expect(toggle(row)).toBeNull();
      expect(row.querySelector("[data-history-caret]")).toBeNull();
      await click(row.querySelector("[data-history-head]")!);
      expect(parts(row)).toBeNull();
    }
  });

  it("有全文的畫全文，HTML 不執行；併掉的紀錄不另列", async () => {
    const { host } = await mount(loaded({ entries: [WITH_BODY] }));
    const row = rows(host)[0]!;
    expect(row.querySelector("[data-history-caret]")).not.toBeNull();
    await click(toggle(row)!);
    expect(parts(row)!.textContent).toContain("路線：<script>alert(1)</script>");
    expect(parts(row)!.querySelector("script")).toBeNull();
    expect(parts(row)!.querySelector("[data-history-part]")).toBeNull();
  });

  const MARKDOWN = [
    "## 待釐清問題",
    "",
    "**選一個**，見 #9983 與 [說明](https://x.test/doc)。",
    "",
    "| 選項 | 做法 |",
    "|---|---|",
    "| A | 照現在 |",
    "",
    "> 照 A",
    "> —— 廠主，對話",
    "",
    "- 第一件",
    "",
    "```sh",
    "echo hi",
    "```",
    "",
    "<script>alert(1)</script>",
    "",
    "![外部](https://x.test/a.png)",
  ].join("\n");
  const WITH_MARKDOWN = e(AT, "status", "待釐清問題", { parts: [{ at: AT, text: "待釐清問題", ref: gh(ISSUE), body: MARKDOWN }] });

  const openMarkdown = async (): Promise<HTMLElement> => {
    const { host } = await mount(loaded({ entries: [WITH_MARKDOWN] }));
    await click(toggle(rows(host)[0]!)!);
    return rows(host)[0]!;
  };

  it("全文照 Markdown 畫：標題、粗體、表格、清單、程式碼、廠主名牌、任務連結", async () => {
    const full = (await openMarkdown()).querySelector("[data-history-body]")!;
    expect(full.querySelector("h2")?.textContent).toBe("待釐清問題");
    expect(full.querySelector("strong")?.textContent).toBe("選一個");
    expect([...full.querySelectorAll("table td")].map((c) => c.textContent)).toEqual(["A", "照現在"]);
    expect(full.querySelector("li")?.textContent).toBe("第一件");
    expect(full.querySelector("pre code")?.textContent).toBe("echo hi\n");
    expect(full.querySelector(".owner-quote-name")?.textContent).toBe("廠主");
    expect(full.querySelector('a[href="#/task/9983"]')?.textContent).toBe("#9983");
  });

  it("全文不畫原始 HTML，不載入外部圖片", async () => {
    const full = (await openMarkdown()).querySelector("[data-history-body]")!;
    expect(full.querySelector("script")).toBeNull();
    expect(full.textContent).toContain("<script>alert(1)</script>");
    expect(full.querySelector("img")).toBeNull();
    expect(full.textContent).toContain("［圖片未載入：外部］");
  });

  it("點全文裡的連結，那一列仍是展開的", async () => {
    const row = await openMarkdown();
    const link = row.querySelector<HTMLAnchorElement>('a[href="https://x.test/doc"]')!;
    link.addEventListener("click", (ev) => ev.preventDefault());
    await click(link);
    expect(parts(row)).not.toBeNull();
    expect(toggle(row)!.getAttribute("aria-expanded")).toBe("true");
  });

  it("併成一列的兩則留言，兩則全文都畫", async () => {
    const two = e(AT, "decision", "規格：代你核准需求", {
      parts: [
        { at: AT, text: "規格：代你核准需求", ref: gh(ISSUE), body: "決定：核准需求" },
        { at: AT, text: "代設核准", ref: gh(ISSUE), body: "代設核准：需求" },
      ],
    });
    const { host } = await mount(loaded({ entries: [two] }));
    await click(toggle(rows(host)[0]!)!);
    expect([...rows(host)[0]!.querySelectorAll("[data-history-body]")].map((p) => p.textContent)).toEqual(["決定：核准需求", "代設核准：需求"]);
  });

  it("沒有全文的畫併掉的那幾筆，不重複第一眼那一句", async () => {
    const { host } = await mount(loaded({ entries: [PASSED] }));
    await click(toggle(rows(host)[0]!)!);
    expect([...rows(host)[0]!.querySelectorAll("[data-history-part]")].map((p) => p.textContent)).toEqual(["factory-checks：成功"]);
  });

  it("失敗的 CI 展開才讀 log，讀到了看得到", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ lines: ["FAIL a.test.ts"] }), { status: 200 }));
    vi.stubGlobal("fetch", f);
    const { host } = await mount(loaded({ entries: [FAILED_CI] }));
    expect(f).not.toHaveBeenCalled();
    await click(toggle(rows(host)[0]!)!);
    await act(async () => {});
    expect(f).toHaveBeenCalledTimes(1);
    expect(f).toHaveBeenCalledWith("/api/ci/jobs/555/failure");
    expect(host.querySelector('[data-history-failure="ok"]')!.textContent).toBe("FAIL a.test.ts");
  });

  it("成功的 CI 展開時不去抓失敗紀錄", async () => {
    const f = vi.fn();
    vi.stubGlobal("fetch", f);
    const { host } = await mount(loaded({ entries: [PASSED] }));
    await click(toggle(rows(host)[0]!)!);
    expect(parts(rows(host)[0]!)).not.toBeNull();
    expect(f).not.toHaveBeenCalled();
  });

  it("只有一個失敗的 job 也展開得了", async () => {
    const one = e(AT, "ci", "test：失敗", { parts: [{ at: AT, text: "test：失敗", ref: gh("https://github.com/o/r/actions/runs/2/job/7") }] });
    const { host } = await mount(loaded({ entries: [one] }));
    expect(toggle(rows(host)[0]!)).not.toBeNull();
  });
});

describe("歷史頁：出處", () => {
  const one = async (href: string): Promise<HTMLElement> => {
    document.body.innerHTML = "";
    const { host } = await mount(loaded({ entries: [e(AT, "status", "x", { parts: [{ at: AT, text: "x", ref: gh(href) }] })] }));
    return host;
  };

  it("字依網址：任務、留言、commit、CI、PR", async () => {
    const hrefs: [string, string][] = [
      [ISSUE, "任務"],
      [`${ISSUE}#issuecomment-1`, "留言"],
      ["https://github.com/o/r/commit/80d91c6", "commit"],
      ["https://github.com/o/r/actions/runs/1/job/2", "CI"],
      ["https://github.com/o/r/pull/3293/checks", "CI"],
      ["https://github.com/o/r/pull/3293", "PR"],
    ];
    for (const [href, label] of hrefs) {
      const host = await one(href);
      const a = host.querySelector<HTMLAnchorElement>('a[data-source-kind="github"]')!;
      expect(a.textContent, href).toBe(label);
      expect(a.getAttribute("href")).toBe(href);
      expect(a.target).toBe("_blank");
    }
  });

  it("是文字連結，不是標籤", async () => {
    const host = await one(ISSUE);
    const a = host.querySelector('a[data-source-kind="github"]')!;
    expect(a.classList.contains("text-link")).toBe(true);
    expect(a.querySelector(".mantine-Badge-root")).toBeNull();
  });

  it("沒有出處就不畫；不寫「無出處」與「這台機器上沒有這一輪的紀錄」", async () => {
    const { host } = await mount(loaded({ entries: ENTRIES }));
    expect(host.querySelector("[data-source-kind]")).toBeNull();
    expect(host.textContent).not.toContain("無出處");
    expect(host.textContent).not.toContain("這台機器上沒有這一輪的紀錄");
  });

  it("run 的列有「看這一輪」文字連結，手機沒有", async () => {
    const desk = await mount(loaded({ entries: ENTRIES }));
    expect([...desk.host.querySelectorAll("[data-history-run]")].map((a) => a.getAttribute("href"))).toEqual(["#/task/5/run/1"]);
    document.body.innerHTML = "";
    const phone = await mount(loaded({ entries: ENTRIES }), { mobile: true });
    expect(phone.host.querySelector("[data-history-run]")).toBeNull();
    expect(phone.host.textContent).not.toContain("看這一輪");
  });
});

describe("歷史頁：省略的", () => {
  const extraToggle = (host: HTMLElement): HTMLElement => host.querySelector<HTMLElement>("[data-history-extra-toggle]")!;

  it("預設不列，勾了才列、標成省略的、照時間位置；件數寫在字裡", async () => {
    const { host } = await mount(loaded({ entries: [...ENTRIES.slice(0, 2), EXTRA, ...ENTRIES.slice(2)] }));
    expect(host.textContent).toContain("連省略的也列出來（1）");
    expect(host.textContent).not.toContain("原始資料");
    expect(texts(host)).not.toContain("略過 1 次");
    await click(extraToggle(host));
    expect(texts(host)).toEqual(["上線 abc1234，結果：success", "連到 PR #9", "實作站第 1 輪，成功", "略過 1 次", "驗證：自動決定", "任務關掉"]);
    expect(rows(host).filter((r) => r.hasAttribute("data-extra")).map((r) => r.querySelector("[data-history-text]")?.textContent)).toEqual(["略過 1 次"]);
  });

  it("沒有省略的時件數是 0", async () => {
    const { host } = await mount(loaded({ entries: ENTRIES }));
    expect(host.textContent).toContain("連省略的也列出來（0）");
  });
});

describe("歷史頁：篩選與狀態", () => {
  it("八個篩選：有列的來源只留該來源的列，沒有列的來源寫「這個來源沒有紀錄」", async () => {
    const { host } = await mount(loaded({ entries: ENTRIES }));
    const chips = [...host.querySelectorAll("[data-history-filter]")];
    expect(chips.map((c) => c.getAttribute("data-history-filter"))).toEqual(["all", "status", "run", "pr", "ci", "decision", "spec", "ship"]);
    for (const source of ["status", "run", "pr", "decision", "ship"]) {
      await click(host.querySelector(`[data-history-filter="${source}"]`)!);
      expect(sources(host)).toEqual([source]);
    }
    for (const source of ["ci", "spec"]) {
      await click(host.querySelector(`[data-history-filter="${source}"]`)!);
      expect(sources(host)).toEqual([]);
      expect(host.querySelector("[data-history-empty]")?.textContent).toBe("這個來源沒有紀錄");
    }
    await click(host.querySelector('[data-history-filter="all"]')!);
    expect(rows(host)).toHaveLength(5);
  });

  it("併進決定列的規格核准：篩「決定」與「規格」都列得到", async () => {
    const merged = e(at("2026-12-22", 10, 0), "decision", "規格：你核准需求", { also: ["spec"] });
    const { host } = await mount(loaded({ entries: [merged, ...ENTRIES] }));
    await click(host.querySelector('[data-history-filter="spec"]')!);
    expect(texts(host)).toEqual(["規格：你核准需求"]);
    await click(host.querySelector('[data-history-filter="decision"]')!);
    expect(rows(host)).toHaveLength(2);
  });

  it("點篩選、勾省略的、展開之後 location.hash 不變", async () => {
    window.location.hash = "#/task/5/history";
    const { host } = await mount(loaded({ entries: [WITH_BODY] }));
    await click(toggle(rows(host)[0]!)!);
    await click(host.querySelector('[data-history-filter="pr"]')!);
    await click(host.querySelector("[data-history-extra-toggle]")!);
    expect(window.location.hash).toBe("#/task/5/history");
  });

  it("回到連結", async () => {
    const a = await mount(loaded({ entries: ENTRIES }), { back: { href: "#/task/5/review", label: "審查站" } });
    expect(a.host.querySelector("[data-history-back]")?.getAttribute("href")).toBe("#/task/5/review");
    expect(a.host.querySelector("[data-history-back]")?.textContent).toContain("回到審查站");
  });

  it("三種狀態各寫各的：讀取中、讀不到附原因與重試、還沒有紀錄", async () => {
    const loading = await mount({ phase: "loading" });
    expect(loading.host.querySelector("[role=status]")?.textContent).toBe("讀取中");
    document.body.innerHTML = "";
    const failed = await mount({ phase: "failed", reason: "HTTP 500" });
    expect(failed.host.querySelector("[role=alert]")?.textContent).toBe("讀不到：HTTP 500");
    await click([...failed.host.querySelectorAll("button")].find((b) => b.textContent === "重試")!);
    expect(failed.retry).toHaveBeenCalledTimes(1);
    document.body.innerHTML = "";
    const none = await mount(loaded({}));
    expect(none.host.querySelector("[data-history-empty]")?.textContent).toBe("還沒有紀錄");
  });

  it("某來源讀不到：警告出現而其他列仍在", async () => {
    const { host } = await mount(loaded({ entries: ENTRIES, failed: [{ source: "pr", reason: "佇列逾時" }] }));
    expect(host.querySelector('[data-history-failed="pr"]')?.textContent).toBe("PR讀不到：佇列逾時");
    expect(rows(host)).toHaveLength(5);
  });

  it("全部都讀不到：整頁寫讀不到並給重試", async () => {
    const all = HISTORY_SOURCES.map((source) => ({ source, reason: "壞了" }));
    const { host, retry } = await mount(loaded({ failed: all }));
    expect(host.querySelector("[role=alert]")?.textContent).toBe("讀不到：壞了");
    await click([...host.querySelectorAll("button")].find((b) => b.textContent === "重試")!);
    expect(retry).toHaveBeenCalledTimes(1);
  });
});

describe("歷史頁：定位到一件", () => {
  const spy = (): string[] => {
    const seen: string[] = [];
    HTMLElement.prototype.scrollIntoView = function (this: HTMLElement) {
      seen.push(this.querySelector("[data-history-text]")?.textContent ?? "");
    };
    return seen;
  };

  it("那一件展開並捲到，別的不展開", async () => {
    const seen = spy();
    const { host } = await mount(loaded({ entries: [WITH_BODY, PASSED] }), { target: entryKey(PASSED) });
    const [passed, body] = [rows(host).find((r) => r.getAttribute("data-source") === "ci")!, rows(host).find((r) => r.getAttribute("data-source") === "status")!];
    expect(parts(passed)).not.toBeNull();
    expect(parts(body)).toBeNull();
    expect(seen).toEqual(["檢查通過"]);
  });

  it("沒有更多內容的只捲到", async () => {
    const seen = spy();
    const { host } = await mount(loaded({ entries: ENTRIES }), { target: entryKey(ENTRIES[3]!) });
    expect(host.querySelector("[data-history-parts]")).toBeNull();
    expect(seen).toEqual(["連到 PR #9"]);
  });

  it("展開之後收得起來，不會又自己打開", async () => {
    spy();
    const { host } = await mount(loaded({ entries: [PASSED] }), { target: entryKey(PASSED) });
    await click(toggle(rows(host)[0]!)!);
    expect(parts(rows(host)[0]!)).toBeNull();
  });
});

describe("歷史頁的樣式", () => {
  const css = readFileSync(resolve(__dirname, "history.module.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  const block = (name: string): string => new RegExp(`\\.${name}\\s*\\{([^}]*)\\}`).exec(css)?.[1] ?? "";

  it("chip、時間、出處不換行", () => {
    expect(block("chip")).toContain("white-space: nowrap");
    expect(block("time")).toContain("white-space: nowrap");
    expect(block("time")).toContain("tabular-nums");
    // 出處連結與「看這一輪」同一條規則。
    expect(css).toMatch(/\.srcLink,\s*\.runLink\s*\{[^}]*white-space: nowrap/);
  });
  it("平常沒有底線（原稿）：返回、出處、看這一輪", () => {
    expect(block("back")).toContain("text-decoration: none");
    expect(css).toMatch(/\.srcLink,\s*\.runLink\s*\{[^}]*text-decoration: none/);
  });
  it("一句話整句看得到，長字任意處斷行", () => {
    expect(block("text")).toContain("overflow-wrap: anywhere");
    expect(block("text")).not.toContain("ellipsis");
  });
  it("全文框不保留換行（Markdown 畫的），寬表格在框裡捲；兩則之間有線，頭尾不留外距", () => {
    expect(block("body")).not.toContain("pre-wrap");
    expect(block("body")).toContain("min-width: 0");
    expect(css).toMatch(/\.full\s*\+\s*\.full\s*\{[^}]*border-top:/);
    expect(css).toMatch(/\.full :global\(\.text\) > :first-child\s*\{[^}]*margin-top: 0/);
    expect(css).toMatch(/\.full :global\(\.text\) > :last-child\s*\{[^}]*margin-bottom: 0/);
  });
  it("全文框的底色跟程式碼原本的底色一樣，框裡的程式碼換成頁面底色才看得出來", () => {
    expect(css).toMatch(
      /\.full :global\(\.text pre\),\s*\.full :global\(\.text :not\(pre\) > code\)\s*\{[^}]*background: var\(--mantine-color-body/,
    );
  });
  it("讀不到的原因有兩行上限", () => {
    expect(block("warn")).toContain("-webkit-line-clamp: 2");
    expect(block("warn")).toContain("overflow-wrap: anywhere");
  });
  it("沒有粗體", () => {
    expect(css).not.toMatch(/font-weight:\s*(bold|[6-9]00)/);
  });
});
