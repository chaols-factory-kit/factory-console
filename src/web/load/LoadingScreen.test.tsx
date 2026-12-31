// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { GlossaryResponse } from "../../shared/model.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { currentLine, LoadingScreen, percentOf } from "./LoadingScreen.tsx";
import { initialLoad, reduceLoad, type LoadAction, type LoadLine, type LoadState } from "./useLoad.ts";
import type { LoadKey } from "../../shared/model.ts";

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

let glossary: GlossaryResponse | "down" = "down";

beforeEach(() => {
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === "/api/glossary" && glossary !== "down") return new Response(JSON.stringify(glossary));
    return new Response("nope", { status: 500 });
  });
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
  glossary = "down";
});

function apply(actions: LoadAction[], at = 1000): LoadState {
  return actions.reduce((s, a) => reduceLoad(s, a, at), initialLoad(0));
}

async function show(state: LoadState): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <LoadingScreen state={state} />
      </Providers>,
    );
  });
  return host;
}

const rows = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>("[data-key]")];
const row = (host: HTMLElement, key: string): HTMLElement => host.querySelector<HTMLElement>(`[data-key="${key}"]`)!;
const expand = async (host: HTMLElement): Promise<void> => {
  const b = host.querySelector<HTMLElement>("button[aria-expanded]")!;
  if (b.getAttribute("aria-expanded") === "true") return;
  await act(async () => {
    b.dispatchEvent(new MouseEvent("click", { bubbles: true }));
  });
};

const line = (key: LoadKey, over: Partial<LoadLine>): LoadLine => ({
  key, state: "wait", done: null, total: null, runAt: null, endAt: null, reason: null, ...over,
});

describe("currentLine", () => {
  it("多項在讀：取 LOAD_KEYS 順序的第一項", () => {
    const lines = [line("console", { state: "done", endAt: 5 }), line("pulls", { state: "run" }), line("tasks", { state: "run" })];
    expect(currentLine(lines)?.key).toBe("tasks");
  });
  it("一項在讀：取它", () => {
    expect(currentLine([line("console", { state: "done", endAt: 9 }), line("specs", { state: "run" })])?.key).toBe("specs");
  });
  it("沒有在讀：取 endAt 最大的 done", () => {
    const lines = [
      line("console", { state: "done", endAt: 5 }),
      line("tasks", { state: "done", endAt: 30 }),
      line("pulls", { state: "done", endAt: 12 }),
      line("specs", { state: "wait" }),
    ];
    expect(currentLine(lines)?.key).toBe("tasks");
  });
  it("空的回 undefined", () => {
    expect(currentLine([])).toBeUndefined();
  });
});

describe("LoadingScreen 預設畫面", () => {
  it("看得到進度、一行正在讀（名稱、說明、筆數）、名詞提示；七行列不在 DOM 裡", async () => {
    glossary = { status: "ok", missing: [], entries: [{ term: "關卡", definition: "d", source: "CONTEXT.md" }] };
    const s = apply([{ type: "count", key: "pulls", done: 48, total: 120 }]);
    const host = await show(s);
    expect(host.querySelector(".progress")).not.toBeNull();
    expect(host.textContent).toMatch(/\d+%/);
    expect(host.textContent).toMatch(/\d+\.\d 秒/);
    const now = host.querySelector(".now")!;
    expect(now.textContent).toContain("PR 與 CI 狀態");
    expect(now.textContent).toContain("每個 PR 的審查、留言、CI");
    expect(now.textContent).toContain("48／120");
    expect(host.querySelector(".tip")).not.toBeNull();
    expect(rows(host)).toHaveLength(0);
    expect(host.querySelector(".load-row")).toBeNull();
  });

  it("lines 是空的：那一行不畫，其他照舊", async () => {
    const host = await show({ ...initialLoad(0), lines: [] });
    expect(host.querySelector(".now")).toBeNull();
    expect(host.querySelector(".progress")).not.toBeNull();
  });
});

describe("LoadingScreen", () => {
  it("外層 class 是 loading-screen，八行，名稱與說明照 ui/loading.html", async () => {
    const host = await show(initialLoad(0));
    await expand(host);
    expect(host.querySelector(".loading-screen")).not.toBeNull();
    expect(rows(host)).toHaveLength(8);
    const text = host.textContent ?? "";
    for (const w of [
      "控制台設定", "看哪個 repo、有沒有 GitHub 權杖",
      "任務清單", "GitHub 上的每一筆任務",
      "PR 與 CI 狀態", "每個 PR 的審查、留言、CI",
      "規格檔案", "specs/ 底下的每一份文件",
      "每筆任務走過的路", "每一筆任務的標籤與留言",
      "動作紀錄", "筆電上的動作紀錄檔",
      "任務之間的關係", "拆分、先後、衍生",
    ]) expect(text).toContain(w);
  });

  it("四種狀態各有圖示", async () => {
    const s = apply([
      { type: "done", key: "console", total: null, repo: "o/r" },
      { type: "run", key: "tasks" },
      { type: "fail", key: "pulls", reason: "壞了" },
    ]);
    const host = await show(s);
    await expand(host);
    const shape = (k: Parameters<typeof row>[1]) =>
      row(host, k).querySelector(".ic svg.tabler-icon")?.getAttribute("class")?.split(" ")[1];
    expect(shape("console")).toBe("tabler-icon-check");
    expect(shape("tasks")).toBe("tabler-icon-loader-2");
    expect(shape("pulls")).toBe("tabler-icon-x");
    expect(shape("specs")).toBe("tabler-icon-circle-dashed");
    expect(row(host, "specs").className).toContain("wait");
    expect(row(host, "pulls").className).toContain("fail");
  });

  it("筆數寫成「48／120」，讀完寫「N 筆」，repo 一開始就顯示", async () => {
    const s = apply([
      { type: "done", key: "console", total: null, repo: "ChaoLiou/factory-console" },
      { type: "count", key: "pulls", done: 48, total: 120 },
      { type: "done", key: "specs", total: 46 },
    ]);
    const host = await show(s);
    await expand(host);
    expect(row(host, "pulls").textContent).toContain("48／120");
    expect(row(host, "specs").textContent).toContain("46 筆");
    expect(host.textContent).toContain("ChaoLiou/factory-console");
  });

  it("每一行的秒數：讀完的是 endAt - runAt", async () => {
    let s = reduceLoad(initialLoad(0), { type: "run", key: "tasks" }, 100);
    s = reduceLoad(s, { type: "done", key: "tasks", total: 3 }, 1350);
    const host = await show(s);
    await expand(host);
    expect(row(host, "tasks").textContent).toContain("1.3s");
  });

  it("後四行有「不擋進入」，前四行沒有", async () => {
    const host = await show(initialLoad(0));
    await expand(host);
    expect(row(host, "relations").textContent).toContain("不擋進入");
    expect(row(host, "console").textContent).not.toContain("不擋進入");
    expect(host.textContent?.match(/不擋進入/g)).toHaveLength(4);
  });

  it("百分比只算擋住進入的四行", () => {
    expect(percentOf(initialLoad(0))).toBe(0);
    const s = apply([
      { type: "done", key: "console", total: null },
      { type: "done", key: "tasks", total: 1 },
      { type: "count", key: "pulls", done: 60, total: 120 },
    ]);
    // (1 + 1 + 0.5) / 4 = 62.5%
    expect(percentOf(s)).toBe(62);
    // specs、traces、relations 讀完不影響
    expect(percentOf(reduceLoad(s, { type: "done", key: "relations", total: 3 }, 1))).toBe(62);
    expect(percentOf(reduceLoad(s, { type: "done", key: "specs", total: 3 }, 1))).toBe(62);
    const all = apply(["console", "tasks", "pulls", "timeline"].map((key) => ({ type: "done", key, total: null }) as LoadAction));
    expect(percentOf(all)).toBe(100);
  });

  it("畫面顯示百分比與總秒數", async () => {
    const s = apply([{ type: "done", key: "console", total: null }]);
    const host = await show(s);
    expect(host.textContent).toContain("25%");
    expect(host.textContent).toMatch(/\d+\.\d 秒/);
  });

  it("失敗：那一行變紅、原因原樣顯示（<b> 不變成 HTML）、有失敗說明、沒有 button", async () => {
    const reason = "GitHub 回 403 <b>bold</b>\n第二行";
    const host = await show(apply([{ type: "run", key: "pulls" }, { type: "fail", key: "pulls", reason }]));
    const why = row(host, "pulls").querySelector(".why")!;
    expect(why.textContent).toBe(reason);
    expect(why.querySelector("b")).toBeNull();
    expect(host.textContent).toContain("有一項讀失敗，控制台停在這裡。原因在紅色那一行下面。修好之後，重新整理瀏覽器再試一次。");
    expect(host.textContent).toContain("讀取失敗");
    // 這裡名詞讀不到所以沒有暫停鍵；只有展開收合那一顆，它不送出動作
    expect([...host.querySelectorAll("button")].map((b) => b.getAttribute("aria-expanded"))).toEqual(["true"]);
    expect(host.querySelectorAll("button")).toHaveLength(1);
    expect(host.querySelector("[role=button]")).toBeNull();
    expect(host.querySelector("a")).toBeNull();
  });

  it("沒有失敗時沒有失敗說明，只有展開收合那一顆 button", async () => {
    const host = await show(initialLoad(0));
    expect(host.textContent).not.toContain("重新整理瀏覽器再試一次");
    expect([...host.querySelectorAll("button")].map((b) => b.getAttribute("aria-expanded"))).toEqual(["false"]);
  });

  it("名詞提示只出現 CONTEXT.md 的條目", async () => {
    glossary = {
      status: "ok",
      missing: [],
      entries: [
        { term: "只在規則檔", definition: "不該出現", source: "CLAUDE.md" },
        { term: "關卡", definition: "人說對不對的那個點", source: "CONTEXT.md" },
      ],
    };
    const host = await show(initialLoad(0));
    const tip = host.querySelector(".tip")!;
    expect(tip.textContent).toContain("關卡");
    expect(tip.textContent).toContain("人說對不對的那個點");
    expect(host.textContent).not.toContain("只在規則檔");
  });

  it("名詞提示每 6 秒換一個", async () => {
    glossary = {
      status: "ok",
      missing: [],
      tip_order: "fixed",
      entries: [
        { term: "甲", definition: "d1", source: "CONTEXT.md" },
        { term: "乙", definition: "d2", source: "CONTEXT.md" },
      ],
    };
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const host = await show(initialLoad(0));
    expect(host.querySelector(".tip")?.textContent).toContain("甲");
    await act(async () => {
      vi.advanceTimersByTime(6000);
    });
    expect(host.querySelector(".tip")?.textContent).toContain("乙");
  });

  it("同一條定義的中文與英文合成一筆", async () => {
    glossary = {
      status: "ok",
      missing: [],
      tip_order: "fixed",
      entries: [
        { term: "站", definition: "d1", source: "CONTEXT.md" },
        { term: "station", definition: "d1", source: "CONTEXT.md" },
        { term: "關卡", definition: "d2", source: "CONTEXT.md" },
        { term: "gate", definition: "d2", source: "CONTEXT.md" },
      ],
    };
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"] });
    const host = await show(initialLoad(0));
    expect(host.querySelector(".tip .w")?.textContent).toBe("站（station）");
    await act(async () => {
      vi.advanceTimersByTime(6000);
    });
    expect(host.querySelector(".tip .w")?.textContent).toBe("關卡（gate）");
  });

  it("名詞提示的定義裡的粗體標記畫成 strong，不留星號", async () => {
    glossary = {
      status: "ok",
      missing: [],
      entries: [{ term: "工人", definition: "**它不是人。** 其餘", source: "CONTEXT.md" }],
    };
    const host = await show(initialLoad(0));
    const tip = host.querySelector(".tip")!;
    expect(tip.querySelector("strong")?.textContent).toBe("它不是人。");
    expect(tip.textContent).not.toContain("*");
    expect(tip.textContent).toContain("其餘");
  });

  it("useGlossary 回 unreadable 時沒有提示那一行", async () => {
    glossary = { status: "unreadable", reason: "讀不到" };
    const host = await show(initialLoad(0));
    expect(host.querySelector(".tip")).toBeNull();
  });

  it("沒有 CONTEXT.md 的條目時沒有提示那一行", async () => {
    glossary = { status: "ok", missing: [], entries: [{ term: "x", definition: "y", source: "CLAUDE.md" }] };
    const host = await show(initialLoad(0));
    expect(host.querySelector(".tip")).toBeNull();
  });
});
