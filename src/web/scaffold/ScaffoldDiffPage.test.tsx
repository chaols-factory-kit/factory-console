// @vitest-environment jsdom
// 「與腳手架差異」頁。specs/scaffold-diff 子任務 3。
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { ScaffoldView } from "../../shared/scaffold-diff.ts";
import { parseUpgradeFile } from "../../server/local/scaffold-upgrade.ts";
import { buildScaffoldView } from "../../server/scaffold/view.ts";
import type { SeedScaffold, SeedScaffoldName } from "../../server/source/seed-scaffold.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { ScaffoldDiffPage } from "./ScaffoldDiffPage.tsx";

let width = 1280;
let visibility: DocumentVisibilityState = "visible";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
  window.matchMedia = ((query: string) => {
    const m = /^\(max-width:\s*([\d.]+)px\)$/.exec(query);
    return {
      get matches() {
        return m ? width <= Number(m[1]) : false;
      },
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    };
  }) as typeof window.matchMedia;
});

beforeEach(() => {
  width = 1280;
  visibility = "visible";
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => visibility });
  window.history.replaceState(null, "", "/");
});

afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
  vi.useRealTimers();
  vi.unstubAllGlobals();
  window.history.replaceState(null, "", "/");
});

// 畫面資料用預覽的初始資料，跟伺服器同一支推導。
function seedView(name: SeedScaffoldName): ScaffoldView {
  const path = join(import.meta.dirname, "..", "..", "..", "seed", "scaffold-diff", `${name}.json`);
  const seed = JSON.parse(readFileSync(path, "utf8")) as SeedScaffold;
  return buildScaffoldView({ file: parseUpgradeFile(seed.upgrade), installed: seed.installed, requests: { ok: true, list: seed.requests } });
}

type OpenView = Extract<ScaffoldView, { changes: unknown }>;
const openView = (name: SeedScaffoldName): OpenView => seedView(name) as OpenView;

interface Server {
  // 每一次讀回什麼。測試中途可以換。
  view: ScaffoldView;
  // 送出回什麼。
  result: { ok: true } | { ok: false; error: string };
  reads: string[];
  sends: { path: string; body: unknown }[];
}

function serve(view: ScaffoldView): Server {
  const server: Server = { view, result: { ok: true }, reads: [], sends: [] };
  vi.stubGlobal("fetch", async (input: unknown, init?: RequestInit) => {
    const url = String(input);
    if (init?.method === "POST") {
      server.sends.push({ path: url, body: JSON.parse(String(init.body)) });
      return new Response(JSON.stringify(server.result));
    }
    server.reads.push(url);
    return new Response(JSON.stringify(server.view));
  });
  return server;
}

async function flush(): Promise<void> {
  for (let i = 0; i < 5; i += 1) await act(async () => {});
}

async function mount(node: ReactNode = <ScaffoldDiffPage />): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<Providers forceColorScheme="light">{node}</Providers>);
  });
  await flush();
  return host;
}

const h1 = (host: HTMLElement): string => host.querySelector("h1")?.textContent ?? "";
const buttons = (root: ParentNode = document.body): HTMLButtonElement[] => [...root.querySelectorAll("button")];
const button = (label: string, root?: ParentNode): HTMLButtonElement | undefined => buttons(root).find((b) => b.textContent === label);
const rows = (host: HTMLElement): HTMLButtonElement[] => [...host.querySelectorAll<HTMLButtonElement>("button[aria-expanded]")];
const actions = (host: HTMLElement): string[] => buttons(host).filter((b) => !b.hasAttribute("aria-expanded")).map((b) => b.textContent ?? "");
const dialog = (): HTMLElement | null => document.querySelector('[role="dialog"]');
// 三列檢查：每一列的記號（過、沒過）與字。
const checkRows = (host: HTMLElement): [string, string][] =>
  [...host.querySelectorAll('svg[role="img"]')].map((svg) => [svg.getAttribute("aria-label") ?? "", svg.closest("li")?.textContent ?? ""]);

async function click(el: Element | undefined | null): Promise<void> {
  if (!el) throw new Error("找不到要按的東西");
  await act(async () => {
    (el as HTMLElement).click();
  });
  await flush();
}

describe("每一種狀態的標題與按鈕", () => {
  it.each([
    ["available", "可以升級，有 2 項改動", ["升級", "略過"]],
    ["blocked", "可以升級，有 2 項改動", ["升級", "略過"]],
    ["skipped", "可以升級，有 2 項改動", ["升級"]],
    ["upgrading", "正在升級", []],
    ["waiting", "可以升級，有 3 項改動", ["升級", "略過"]],
    ["stopped", "可以升級，有 2 項改動", ["略過"]],
    ["latest", "已經是最新的", []],
    ["unknown", "查不到", []],
  ] as const)("%s", async (name, title, labels) => {
    const view = seedView(name);
    // 項數照那一份初始資料算，避免寫死的數字跟資料對不上。
    const expected = view.ok && view.state !== "latest" && view.state !== "upgrading" ? `可以升級，有 ${view.changes.length} 項改動` : title;
    serve(view);
    const host = await mount();
    expect(h1(host)).toBe(expected);
    expect(actions(host)).toEqual(labels);
  });

  it("讀回來之前寫讀取中，沒有任何結果", async () => {
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    const host = await mount();
    expect(h1(host)).toBe("讀取中");
    expect(actions(host)).toEqual([]);
    expect(host.textContent).not.toContain("可以升級");
    expect(host.textContent).not.toContain("已經是最新的");
  });

  it("連不上或 HTTP 錯誤寫查不到與原因", async () => {
    vi.stubGlobal("fetch", async () => new Response("壞了", { status: 500 }));
    const host = await mount();
    expect(h1(host)).toBe("查不到");
    expect(host.textContent).toContain("HTTP 500");
    expect(host.textContent).not.toContain("已經是最新的");
    expect(host.textContent).not.toContain("可以升級");
  });

  it("查不到寫原因與查的時間", async () => {
    serve({ ok: false, reason: "讀不到 GitHub：逾時", checkedAt: "2026-12-04T11:00:00Z", card: null });
    const host = await mount();
    expect(host.textContent).toContain("讀不到 GitHub：逾時");
    expect(host.textContent).toContain("12-04");
    expect(host.textContent).toContain("查的");
  });

  it("可以直接升級：三列打勾、兩版的日期、要一起裝", async () => {
    serve(seedView("available"));
    const host = await mount();
    expect(host.textContent).toContain("這座工廠裝的是 12-02 的版本，最新是 12-03。");
    expect(host.textContent).toContain("可以直接升級");
    expect(checkRows(host)).toEqual([
      ["過", "這座工廠沒有改過腳手架的檔案，不會蓋掉東西"],
      ["過", "你設定要停的關卡不變"],
      ["過", "沒有要另外手動改的檔案"],
    ]);
    expect(host.textContent).toContain("2 項要一起裝，不能只挑一項。");
    expect(button("升級", host)?.disabled).toBe(false);
  });

  it("只有 1 項時不寫要一起裝", async () => {
    const view = openView("available");
    serve({ ...view, changes: view.changes.slice(0, 1) });
    const host = await mount();
    expect(host.textContent).not.toContain("要一起裝");
  });

  it("兩版同一天時日期後面有時間", async () => {
    serve(seedView("long"));
    const host = await mount();
    expect(host.textContent).toMatch(/裝的是 \d\d-\d\d \d\d:\d\d 的版本，最新是 \d\d-\d\d \d\d:\d\d。/);
  });

  it("版本沒有日期時寫版本號", async () => {
    const view = openView("available");
    serve({ ...view, current: { ...view.current, date: null } });
    const host = await mount();
    expect(host.textContent).toContain("這座工廠裝的是 a1b2c3d 的版本");
  });

  it("改過共用檔案、有要手動改的檔案：升級不能按，略過能按", async () => {
    serve(seedView("blocked"));
    const host = await mount();
    expect(checkRows(host).map(([mark]) => mark)).toEqual(["沒過", "過", "沒過"]);
    expect(host.textContent).toContain("不能直接升級");
    expect(host.textContent).toContain(".factory/dispatch.py");
    expect(host.textContent).toContain(".factory/evidence-helpers.py");
    expect(button("升級", host)?.disabled).toBe(true);
    expect(button("略過", host)?.disabled).toBe(false);
  });

  it.each(["untouched", "manual"] as const)("只有 %s 沒過：升級不能按，略過能按", async (key) => {
    const view = openView("available");
    serve({ ...view, checks: { ...view.checks, [key]: { ok: false, files: ["甲.py"] } } });
    const host = await mount();
    expect(button("升級", host)?.disabled).toBe(true);
    expect(button("略過", host)?.disabled).toBe(false);
  });

  it("只有關卡那一項沒過：升級能按，寫放掉哪幾格，用設定選單上的名稱", async () => {
    serve(seedView("loosen"));
    const host = await mount();
    expect(host.textContent).toContain("不能直接升級");
    expect(host.textContent).toContain("只改文字的任務，不用再看風險說明：放掉審查、驗證");
    expect(host.textContent).toContain("預先核准過的規格，寫完不再停：腳手架沒有寫是哪幾格");
    expect(button("升級", host)?.disabled).toBe(false);
  });

  it("停下來的寫原因；沒有原因的等確認也寫得出來", async () => {
    serve(seedView("stopped"));
    const stopped = await mount();
    expect(stopped.textContent).toContain("停下來的原因：升級的 PR 的 CI 紅了");
    cleanupTestRoots();
    document.body.innerHTML = "";
    serve(seedView("waiting"));
    const waiting = await mount();
    expect(waiting.textContent).toContain("停下來的原因：這一版要你確認才會升級");
    expect(waiting.textContent).toContain("分不出關卡會不會變鬆");
  });

  it("略過過的寫這一版已略過", async () => {
    serve(seedView("skipped"));
    const host = await mount();
    expect(host.textContent).toContain("這一版已略過");
  });

  it("正在升級：兩句說明、保留改動清單、沒有檢查區", async () => {
    serve(seedView("upgrading"));
    const host = await mount();
    expect(host.textContent).toContain("正在換檔案、跑測試");
    expect(host.textContent).toContain("全過就自動生效，並記進外迴圈紀錄。測試沒過或要你看，會停在待決定。");
    expect(rows(host)).toHaveLength(2);
    expect(host.textContent).not.toContain("直接升級");
    expect(host.textContent).not.toContain("要一起裝");
  });

  it.each([
    ["latest", false],
    ["latest-docs", true],
  ] as const)("%s：已經是最新的，看外迴圈紀錄", async (name, docs) => {
    serve(seedView(name));
    const host = await mount();
    expect(host.textContent).toContain("查的。這座工廠裝的是");
    expect(host.textContent).toContain("工人的做法跟腳手架一樣");
    expect(host.textContent).toContain("有新的會出現在「外迴圈紀錄」最上面。");
    expect(host.textContent?.includes("腳手架之後只改了自己的說明，不影響這座工廠。")).toBe(docs);
    const link = [...host.querySelectorAll("a")].find((a) => a.textContent === "看外迴圈紀錄");
    expect(link?.getAttribute("href")).toBe("#/outer-loop-log");
  });

  it("手機的看外迴圈紀錄連手機版，路徑三段由頁面畫", async () => {
    width = 390;
    serve(seedView("latest"));
    const host = await mount(<ScaffoldDiffPage mobile />);
    const hrefs = [...host.querySelectorAll("a")].map((a) => [a.textContent, a.getAttribute("href")]);
    expect(hrefs).toContainEqual(["看外迴圈紀錄", "#/m/outer-loop-log"]);
    expect(hrefs).toContainEqual(["產線", "#/m/line"]);
    expect(hrefs).toContainEqual(["外迴圈紀錄", "#/m/outer-loop-log"]);
    expect(hrefs.map(([, href]) => href)).not.toContain("#/m/outer-loop");
    expect(host.textContent).toContain("與腳手架差異");
  });
});

describe("改動清單", () => {
  it("打開時第一項展開，按一列收起與展開，各自獨立", async () => {
    serve(seedView("available"));
    const host = await mount();
    const open = (): (string | null)[] => rows(host).map((r) => r.getAttribute("aria-expanded"));
    expect(open()).toEqual(["true", "false"]);
    expect(host.textContent).toContain("改前驗證站說沒有畫面");
    await click(rows(host)[1]);
    expect(open()).toEqual(["true", "true"]);
    await click(rows(host)[0]);
    expect(open()).toEqual(["false", "true"]);
    expect(host.textContent).not.toContain("改前驗證站說沒有畫面");
  });

  it("每一列有標題與影響哪幾站，關卡變動在右邊貼標籤", async () => {
    serve(seedView("loosen"));
    const host = await mount();
    expect(rows(host)[0]?.textContent).toContain("只改文字的任務，不用再看風險說明");
    expect(rows(host)[0]?.textContent).toContain("審查站、派工");
    expect(rows(host)[0]?.textContent).toContain("會少停下來等你");
    expect(rows(host)[2]?.textContent).not.toContain("停下來等你");
  });

  it("會多停下來的貼會多停下來等你", async () => {
    serve(seedView("available"));
    const host = await mount();
    expect(rows(host)[0]?.textContent).toContain("會多停下來等你");
  });

  it("沒有白話說明的照樣列出並寫明", async () => {
    serve(seedView("waiting"));
    const host = await mount();
    await click(rows(host)[2]);
    expect(host.textContent).toContain("這一項沒有白話說明");
  });

  it("腳手架給的字照字面顯示", async () => {
    const view = openView("available");
    serve({ ...view, changes: [{ ...view.changes[0]!, title: "<b>粗</b>", before: "<img src=x>" }] });
    const host = await mount();
    expect(rows(host)[0]?.textContent).toContain("<b>粗</b>");
    expect(host.textContent).toContain("<img src=x>");
    expect(host.querySelector("img")).toBeNull();
  });
});

describe("請求次數", () => {
  it("打開讀 1 次、展開 0 次，不是正在升級不重讀", async () => {
    vi.useFakeTimers();
    const server = serve(seedView("available"));
    const host = await mount();
    expect(server.reads).toEqual(["/api/scaffold-diff"]);
    await click(rows(host)[1]);
    expect(server.reads).toHaveLength(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(server.reads).toHaveLength(1);
  });

  it("正在升級每 10 秒重讀一次，分頁看不見時不讀，升級完就停", async () => {
    vi.useFakeTimers();
    const server = serve(seedView("upgrading"));
    const host = await mount();
    const pass = async (ms: number): Promise<void> => {
      await act(async () => {
        await vi.advanceTimersByTimeAsync(ms);
      });
      await flush();
    };
    const hide = async (next: DocumentVisibilityState): Promise<void> => {
      visibility = next;
      await act(async () => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await flush();
    };
    expect(server.reads).toHaveLength(1);
    await pass(30_000);
    expect(server.reads).toHaveLength(4);
    await hide("hidden");
    await pass(60_000);
    expect(server.reads).toHaveLength(4);
    server.view = seedView("latest");
    await hide("visible");
    expect(server.reads).toHaveLength(5);
    expect(h1(host)).toBe("已經是最新的");
    await pass(60_000);
    expect(server.reads).toHaveLength(5);
  });

  it("預覽網址的 seed-scaffold 帶給讀取與送出", async () => {
    window.history.replaceState(null, "", "/?seed-scaffold=waiting&seed-action=ok");
    const server = serve(seedView("available"));
    const host = await mount();
    expect(server.reads).toEqual(["/api/scaffold-diff?seed-scaffold=waiting"]);
    await click(button("略過", host));
    expect(server.sends[0]?.path).toBe("/api/scaffold-diff/skip?seed-scaffold=waiting&seed-action=ok");
  });
});

describe("升級與略過", () => {
  it("升級送出畫面上那一版，成功先換成正在升級", async () => {
    const view = openView("available");
    const server = serve(view);
    const host = await mount();
    await click(button("升級", host));
    expect(server.sends).toEqual([{ path: "/api/scaffold-diff/upgrade", body: { target: view.latest.commit } }]);
    expect(dialog()).toBeNull();
    // 路由還回原本的狀態：畫面不退回去。
    expect(h1(host)).toBe("正在升級");
    expect(actions(host)).toEqual([]);
  });

  it("路由回別的狀態就蓋掉", async () => {
    vi.useFakeTimers();
    const server = serve(seedView("available"));
    const host = await mount();
    await click(button("升級", host));
    server.view = seedView("latest");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(10_000);
    });
    await flush();
    expect(h1(host)).toBe("已經是最新的");
  });

  it("略過成功換成這一版已略過，保留升級", async () => {
    const view = openView("available");
    const server = serve(view);
    const host = await mount();
    await click(button("略過", host));
    expect(server.sends).toEqual([{ path: "/api/scaffold-diff/skip", body: { target: view.latest.commit } }]);
    expect(host.textContent).toContain("這一版已略過");
    expect(actions(host)).toEqual(["升級"]);
  });

  it.each(["升級", "略過"])("%s 送出失敗寫原因，畫面不換", async (label) => {
    const server = serve(seedView("available"));
    server.result = { ok: false, error: "預覽模擬的送出失敗" };
    const host = await mount();
    await click(button(label, host));
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("預覽模擬的送出失敗");
    expect(host.textContent).not.toContain("正在升級");
    expect(host.textContent).not.toContain("這一版已略過");
    expect(actions(host)).toEqual(["升級", "略過"]);
  });

  it("送出失敗而內容換了：重讀，畫出新的", async () => {
    const server = serve(seedView("available"));
    server.result = { ok: false, error: "內容變了，請重新看一次" };
    const host = await mount();
    server.view = seedView("blocked");
    await click(button("升級", host));
    expect(host.textContent).toContain("內容變了，請重新看一次");
    expect(button("升級", host)?.disabled).toBe(true);
  });
});

describe("確認視窗", () => {
  it("停下來等確認的按升級先開視窗，列每一項、改前改後與放掉的格", async () => {
    const server = serve(seedView("waiting"));
    const host = await mount();
    await click(button("升級", host));
    expect(server.sends).toEqual([]);
    const box = dialog()!;
    expect(box.textContent).toContain("只改文字的任務，不用再看風險說明");
    expect(box.textContent).toContain("放掉審查、驗證");
    expect(box.textContent).toContain("改前審查標出風險就停下來等你看");
    expect(box.textContent).toContain("改後只改文字的任務直接往下走");
    expect(box.textContent).toContain("腳手架沒有寫是哪幾格");
    expect(box.textContent).toContain("派工的重試次數改了");
    expect(box.textContent).toContain("沒有說明，分不出關卡會不會變鬆");
  });

  it("有寫格子的項目不寫腳手架沒有寫", async () => {
    const view = openView("waiting");
    serve({
      ...view,
      checks: { ...view.checks, gates: { ok: false, looser: [{ title: view.changes[0]!.title, gates: ["requirements", "design", "tasks"] }], unknown: [] } },
    });
    const host = await mount();
    await click(button("升級", host));
    expect(dialog()?.textContent).toContain("放掉需求與畫面、技術設計、拆任務");
    expect(dialog()?.textContent).not.toContain("腳手架沒有寫是哪幾格");
  });

  it("按取消 0 次送出", async () => {
    const server = serve(seedView("waiting"));
    const host = await mount();
    await click(button("升級", host));
    await click(button("取消", dialog()!));
    expect(dialog()).toBeNull();
    expect(server.sends).toEqual([]);
    expect(h1(host)).toContain("可以升級");
  });

  it("按我了解送 1 次確認，帶畫面上那一版與放掉的東西", async () => {
    const view = openView("waiting");
    const server = serve(view);
    const host = await mount();
    await click(button("升級", host));
    await click(button("我了解", dialog()!));
    expect(server.sends).toEqual([
      {
        path: "/api/scaffold-diff/confirm",
        body: { target: view.latest.commit, issue: view.confirmIssue, released: [...view.checks.gates.looser, ...view.checks.gates.unknown] },
      },
    ]);
    expect(dialog()).toBeNull();
    expect(h1(host)).toBe("正在升級");
  });

  it("確認送出失敗看不到正在升級", async () => {
    const server = serve(seedView("waiting"));
    server.result = { ok: false, error: "沒有憑證，按鈕不會送出" };
    const host = await mount();
    await click(button("升級", host));
    await click(button("我了解", dialog()!));
    expect(host.textContent).toContain("沒有憑證，按鈕不會送出");
    expect(host.textContent).not.toContain("正在升級");
  });

  it("手機的返回鍵只關視窗", async () => {
    width = 390;
    const server = serve(seedView("waiting"));
    const host = await mount(<ScaffoldDiffPage mobile />);
    window.history.replaceState(null, "", "/#/m/scaffold-diff");
    await click(button("升級", host));
    expect(dialog()).not.toBeNull();
    await act(async () => {
      window.history.back();
      await new Promise((r) => setTimeout(r, 50));
    });
    await flush();
    expect(dialog()).toBeNull();
    expect(window.location.hash).toBe("#/m/scaffold-diff");
    expect(server.sends).toEqual([]);
  });
});
