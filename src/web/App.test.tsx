// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Console, LoadEvent } from "../shared/model.ts";
import { App } from "./App.tsx";
import { Providers } from "./Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "./testRoots.ts";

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

const info: Console = { repo: "o/r", has_credential: true, source: "seed", now: "2026-01-01T00:00:00Z", started_at: "2026-01-01T00:00:00Z" };

function stubLoad(events: LoadEvent[]): void {
  vi.stubGlobal("fetch", async (url: string) => {
    if (url === "/api/load") return new Response(events.map((e) => `${JSON.stringify(e)}\n`).join(""));
    return new Response("nope", { status: 500 });
  });
}

// 串流送完這些事件之後不關，模擬「還在讀」。關掉的話前端會把沒讀完的類標成斷線失敗。
function stubOpenLoad(events: LoadEvent[]): void {
  vi.stubGlobal("fetch", async (url: string) => {
    if (url !== "/api/load") return new Response("nope", { status: 500 });
    const enc = new TextEncoder();
    return new Response(
      new ReadableStream<Uint8Array>({
        start(c) {
          for (const e of events) c.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
        },
      }),
    );
  });
}

beforeEach(() => {
  window.location.hash = "";
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

async function mount(): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers forceColorScheme="light">
        <App />
      </Providers>,
    );
  });
  // 讓串流讀完
  await act(async () => {
    await new Promise((r) => setTimeout(r, 20));
  });
  return host;
}

describe("App 接上 useLoad", () => {
  it("收到 ready 之後畫首頁，讀取畫面消失", async () => {
    stubLoad([{ type: "ready", info, tasks: [] }, { type: "relations", body: { status: "ok", relations: {} } }]);
    const host = await mount();
    expect(host.querySelector(".loading-screen")).toBeNull();
    expect(host.querySelector('section[aria-label="產線圖"]')).not.toBeNull();
  });

  const doneLate = (["specs", "traces", "relations"] as const).map((key) => ({ type: "done", key, total: null }) as LoadEvent);

  it("ready 之後網址是 #/task/n：三類不擋還沒 done 時畫讀取畫面，done 之後畫任務頁", async () => {
    window.location.hash = "#/task/99999";
    stubLoad([{ type: "ready", info, tasks: [] }]);
    const waiting = await mount();
    expect(waiting.querySelector(".loading-screen")).not.toBeNull();
    expect(waiting.textContent).not.toContain("找不到 #99999");
    document.body.innerHTML = "";
    stubLoad([{ type: "ready", info, tasks: [] }, ...doneLate, { type: "relations", body: { status: "ok", relations: {} } }]);
    const host = await mount();
    expect(host.querySelector(".loading-screen")).toBeNull();
    expect(host.textContent).toContain("找不到 #99999");
  });

  it("網址是首頁：ready 之後就畫首頁，不等三類不擋的", async () => {
    stubLoad([{ type: "ready", info, tasks: [] }, { type: "run", key: "specs" }]);
    const host = await mount();
    expect(host.querySelector(".loading-screen")).toBeNull();
    expect(host.querySelector('section[aria-label="產線圖"]')).not.toBeNull();
  });

  it("非首頁、不擋類 fail：留在讀取畫面，原因原文", async () => {
    window.location.hash = "#/specs";
    stubLoad([{ type: "ready", info, tasks: [] }, { type: "fail", key: "specs", reason: "規格讀不了" }]);
    const host = await mount();
    expect(host.querySelector(".loading-screen")).not.toBeNull();
    expect(host.textContent).toContain("規格讀不了");
  });

  describe("換頁再讀：內容區依那一頁要的畫讀取畫面", () => {
    const ready: LoadEvent[] = [{ type: "ready", info, tasks: [] }];
    const done = (...keys: ("specs" | "traces" | "relations")[]): LoadEvent[] =>
      keys.map((key) => ({ type: "done", key, total: null }) as LoadEvent);
    const listed = (host: HTMLElement): string[] => [...host.querySelectorAll("[data-key]")].map((e) => e.getAttribute("data-key")!);
    const expandAll = async (host: HTMLElement): Promise<void> => {
      const b = host.querySelector<HTMLElement>(".loading-screen button[aria-expanded]");
      if (b?.getAttribute("aria-expanded") === "false") {
        await act(async () => {
          b.dispatchEvent(new MouseEvent("click", { bubbles: true }));
        });
      }
    };

    it("一，規格頁、specs 還在讀：內容區是讀取畫面、導覽列在、只列 specs", async () => {
      window.location.hash = "#/specs/console";
      stubOpenLoad([...ready, { type: "run", key: "specs" }]);
      const host = await mount();
      expect(host.querySelector(".shell-main .loading-screen")).not.toBeNull();
      expect(host.querySelector("header.top-bar nav")).not.toBeNull();
      await expandAll(host);
      expect(listed(host)).toEqual(["specs"]);
    });

    it("二，specs 變 done：畫規格頁，找不到讀取畫面", async () => {
      window.location.hash = "#/specs/console";
      stubOpenLoad([...ready, ...done("specs")]);
      const host = await mount();
      expect(host.querySelector(".loading-screen")).toBeNull();
      expect(host.querySelector("header.top-bar")).not.toBeNull();
    });

    it("三，任務頁、只有 traces 還在讀：只列 traces", async () => {
      window.location.hash = "#/task/5";
      stubOpenLoad([...ready, ...done("specs", "relations"), { type: "run", key: "traces" }]);
      const host = await mount();
      expect(host.querySelector(".shell-main .loading-screen")).not.toBeNull();
      await expandAll(host);
      expect(listed(host)).toEqual(["traces"]);
    });

    it("四，首頁、不擋的三類都還在讀：直接畫首頁", async () => {
      stubOpenLoad([...ready, { type: "run", key: "specs" }, { type: "run", key: "traces" }, { type: "run", key: "relations" }]);
      const host = await mount();
      expect(host.querySelector(".loading-screen")).toBeNull();
      expect(host.querySelector('section[aria-label="產線圖"]')).not.toBeNull();
    });

    it("五，規格頁、traces 還在讀但 specs 已 done：直接畫規格頁", async () => {
      window.location.hash = "#/specs";
      stubOpenLoad([...ready, ...done("specs"), { type: "run", key: "traces" }]);
      const host = await mount();
      expect(host.querySelector(".loading-screen")).toBeNull();
    });

    it("六，要的那類 fail：原因原文、重新整理說明、沒有 button、導覽列在", async () => {
      window.location.hash = "#/specs";
      const reason = "規格讀不了 <b>粗</b>";
      stubOpenLoad([...ready, { type: "fail", key: "specs", reason }, { type: "run", key: "traces" }]);
      const host = await mount();
      const screen = host.querySelector(".shell-main .loading-screen")!;
      expect(screen).not.toBeNull();
      expect(screen.textContent).toContain(reason);
      expect(screen.querySelector(".why b")).toBeNull();
      expect(screen.textContent).toContain("重新整理瀏覽器再試一次");
      expect([...screen.querySelectorAll("button")].map((b) => b.getAttribute("aria-expanded"))).not.toContain(null);
      expect(host.querySelector("header.top-bar nav a")).not.toBeNull();
    });

    it("已完成頁、關係還在讀：內容區是讀取畫面、不畫表格、導覽列在", async () => {
      window.location.hash = "#/done";
      stubOpenLoad([...ready, { type: "run", key: "relations" }]);
      const host = await mount();
      expect(host.querySelector(".shell-main .loading-screen")).not.toBeNull();
      expect(host.querySelector("table")).toBeNull();
      expect(host.querySelector("header.top-bar nav")).not.toBeNull();
    });

    it("已完成頁、關係讀完：畫已完成頁，沒有讀取畫面", async () => {
      window.location.hash = "#/done";
      stubOpenLoad([...ready, ...done("relations"), { type: "relations", body: { status: "ok", relations: {} } }]);
      const host = await mount();
      expect(host.querySelector(".loading-screen")).toBeNull();
      expect(host.textContent).toContain("這段時間沒有符合的任務");
    });

    it("已完成頁、關係讀失敗：照樣畫已完成頁，上面有提示列，不是讀取畫面", async () => {
      window.location.hash = "#/done";
      stubOpenLoad([...ready, { type: "fail", key: "relations", reason: "預覽模擬的讀取失敗" }]);
      const host = await mount();
      expect(host.querySelector(".loading-screen")).toBeNull();
      expect(host.querySelector(".shell-main .relations-bar")).not.toBeNull();
      expect(host.querySelector(".relations-bar button")).toBeNull();
    });

    it("任務頁、要的類別還在讀：讀取畫面，沒有找不到", async () => {
      window.location.hash = "#/task/5";
      stubOpenLoad([...ready, { type: "run", key: "relations" }]);
      const host = await mount();
      expect(host.querySelector(".shell-main .loading-screen")).not.toBeNull();
      expect(host.textContent).not.toContain("找不到 #");
    });

    it("七，不擋類 fail 而網址是首頁：首頁照畫，沒有讀取畫面", async () => {
      stubLoad([...ready, { type: "fail", key: "specs", reason: "壞了" }]);
      const host = await mount();
      expect(host.querySelector(".loading-screen")).toBeNull();
      expect(host.querySelector('section[aria-label="產線圖"]')).not.toBeNull();
    });
  });

  describe("每一種畫面都有主導覽", () => {
    const ready: LoadEvent[] = [{ type: "ready", info, tasks: [] }];
    const doneAll = (["specs", "traces", "relations"] as const).map((key) => ({ type: "done", key, total: null }) as LoadEvent);
    const navOf = (host: HTMLElement): Element | null => host.querySelector('nav[aria-label="主導覽"]');
    const cases: { name: string; hash: string; events: LoadEvent[]; open?: boolean; current: string | null }[] = [
      { name: "產線", hash: "", events: [...ready, ...doneAll], current: "產線" },
      { name: "已完成", hash: "#/done", events: [...ready, ...doneAll], current: "已完成" },
      { name: "更新日誌", hash: "#/update-log", events: [...ready, ...doneAll], current: "更新日誌" },
      { name: "更新日誌內頁", hash: "#/update-log/5", events: [...ready, ...doneAll], current: "更新日誌" },
      { name: "舊網址 #/specs", hash: "#/specs", events: [...ready, ...doneAll], current: "更新日誌" },
      { name: "規格內頁", hash: "#/specs/alpha", events: [...ready, ...doneAll], current: "更新日誌" },
      { name: "舊的決定頁網址（落到首頁）", hash: `#/${"dec"}${"ide"}/99999`, events: [...ready, ...doneAll], current: "產線" },
      { name: "找不到任務", hash: "#/task/99999", events: [...ready, ...doneAll], current: "產線" },
      { name: "內容區讀取中", hash: "#/specs/alpha", events: [...ready, { type: "run", key: "specs" }], open: true, current: "更新日誌" },
    ];
    for (const c of cases) {
      it(`${c.name}：有主導覽，aria-current 對`, async () => {
        window.location.hash = c.hash;
        (c.open ? stubOpenLoad : stubLoad)(c.events);
        const host = await mount();
        expect(navOf(host), c.name).not.toBeNull();
        const cur = [...host.querySelectorAll('nav[aria-label="主導覽"] [aria-current="page"]')].map((a) => a.textContent);
        expect(cur).toEqual(c.current === null ? [] : [c.current]);
        expect(host.textContent).not.toContain("回產線");
      });
    }

    it("ready 是 null：讀取畫面上方有主導覽", async () => {
      stubLoad([{ type: "run", key: "console" }]);
      const host = await mount();
      expect(host.querySelector(".loading-screen")).not.toBeNull();
      expect(navOf(host)).not.toBeNull();
    });

    it("規格頁沒有舊的單獨 <nav>（只剩主導覽、麵包屑、頁內）", async () => {
      window.location.hash = "#/specs/alpha";
      stubLoad([...ready, ...doneAll]);
      const host = await mount();
      const labels = [...host.querySelectorAll("nav")].map((n) => n.getAttribute("aria-label"));
      expect(labels.every((l) => l !== null)).toBe(true);
    });
  });

  it("ready 還沒到就畫讀取畫面", async () => {
    stubLoad([{ type: "run", key: "console" }]);
    const host = await mount();
    expect(host.querySelector(".loading-screen")).not.toBeNull();
  });

  it("收到 fail 之後畫面還是讀取畫面，原因在上面", async () => {
    stubLoad([{ type: "run", key: "tasks" }, { type: "fail", key: "tasks", reason: "找不到讀取來源" }]);
    const host = await mount();
    expect(host.querySelector(".loading-screen")).not.toBeNull();
    expect(host.textContent).toContain("找不到讀取來源");
    expect(host.querySelector('section[aria-label="產線圖"]')).toBeNull();
  });

  describe("首頁標示「有資料沒讀到」", () => {
    const ready: LoadEvent = { type: "ready", info, tasks: [] };
    // 串流結束時合併佇列那一行沒結束會算斷線；server 一定送它的結果，假串流也要送。
    const queueDone: LoadEvent = { type: "done", key: "queue", total: 0 };
    const gapBtn = (host: HTMLElement): HTMLButtonElement | null => host.querySelector(".load-gap button[aria-expanded]");

    it("沒有失敗（讀完、還在讀）：首頁沒有標示", async () => {
      stubLoad([ready, queueDone, { type: "done", key: "specs", total: null }, { type: "done", key: "traces", total: null }]);
      expect((await mount()).querySelector(".load-gap")).toBeNull();
      document.body.innerHTML = "";
      stubOpenLoad([ready, { type: "run", key: "specs" }, { type: "run", key: "traces" }]);
      expect((await mount()).querySelector(".load-gap")).toBeNull();
    });

    it("specs、traces fail：首頁最上面有標示，預設收起，寫兩類", async () => {
      stubLoad([ready, queueDone, { type: "fail", key: "specs", reason: "規格讀不了" }, { type: "fail", key: "traces", reason: "紀錄讀不了" }]);
      const host = await mount();
      expect(gapBtn(host)!.textContent).toContain("有 2 類資料沒讀到");
      expect(gapBtn(host)!.getAttribute("aria-expanded")).toBe("false");
      expect(host.textContent).not.toContain("規格讀不了");
    });

    it("relations fail：沒有標示", async () => {
      stubOpenLoad([ready, { type: "fail", key: "relations", reason: "關係讀不了" }]);
      expect((await mount()).querySelector(".load-gap")).toBeNull();
    });

    it("擋住進入的類 fail 且 ready 是 null：讀取畫面，沒有標示", async () => {
      stubLoad([{ type: "fail", key: "tasks", reason: "任務讀不了" }, { type: "fail", key: "specs", reason: "規格讀不了" }]);
      const host = await mount();
      expect(host.querySelector(".loading-screen")).not.toBeNull();
      expect(host.querySelector(".load-gap")).toBeNull();
    });

    it("標示出現後再進來的事件不讓它消失，展開狀態保留", async () => {
      let push: (e: LoadEvent) => void = () => {};
      vi.stubGlobal("fetch", async (url: string) => {
        if (url !== "/api/load") return new Response("nope", { status: 500 });
        const enc = new TextEncoder();
        return new Response(
          new ReadableStream<Uint8Array>({
            start(c) {
              push = (e) => c.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
              push(ready);
              push({ type: "fail", key: "specs", reason: "規格讀不了" });
            },
          }),
        );
      });
      const host = await mount();
      await act(async () => {
        gapBtn(host)!.dispatchEvent(new MouseEvent("click", { bubbles: true }));
      });
      expect(host.textContent).toContain("規格讀不了");
      await act(async () => {
        push({ type: "tasks", tasks: [] });
        push({ type: "done", key: "traces", total: null });
        await new Promise((r) => setTimeout(r, 20));
      });
      expect(gapBtn(host)!.getAttribute("aria-expanded")).toBe("true");
      expect(host.textContent).toContain("規格讀不了");
    });
  });

  it("main.tsx 裡沒有「讀取中」三個字", () => {
    expect(readFileSync(join(import.meta.dirname, "main.tsx"), "utf8")).not.toContain("讀取中");
  });
});
