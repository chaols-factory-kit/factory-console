// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { LegacyTaskPage as TaskPage } from "../task/LegacyTaskPage.tsx";
import { FactoryPanel } from "./FactoryPanel.tsx";
import type { GlossaryState } from "./useGlossary.ts";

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

afterEach(() => {
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const seedDir = join(ROOT, "seed");
const app = createApp({
  port: 4870,
  repo: "seed/example",
  source: "seed",
  hasCredential: () => false,
  webRoot: "/nonexistent",
  reader: createSeedSource(seedDir),
  line: {
    table: loadDispatchTable(ROOT),
    account: "seed-owner",
    dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir })),
    traces: () => ({ get: () => [] }),
  },
});
const tasks = ((await (await app.request("/api/tasks", { headers: { Host: "127.0.0.1:4870" } })).json()) as { tasks: Task[] }).tasks;
const now = (await (await app.request("/api/console", { headers: { Host: "127.0.0.1:4870" } })).json()).now as string;
const impl = tasks.find((t) => t.place?.box === "實作")!;

const ok: GlossaryState = {
  phase: "ok",
  entries: [
    { term: "工人", definition: "工人是執行一站工作的那一方。", source: "CONTEXT.md" },
    { term: "fac-ready", definition: "簡單，可以直接實作", source: "CLAUDE.md" },
  ],
  missing: [],
};

async function mount(glossary: GlossaryState, task: Task = impl): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <FactoryPanel task={task} glossary={glossary} />
      </Providers>,
    );
  });
  return host;
}
const toggle = (host: HTMLElement): HTMLButtonElement => host.querySelector("button[data-factory-toggle]")!;
const rows = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>("[data-factory-row]")];
const infos = (host: HTMLElement): HTMLButtonElement[] => [...host.querySelectorAll<HTMLButtonElement>("button[data-info]")];
const click = async (el: HTMLElement): Promise<void> => {
  await act(async () => el.click());
};

describe("工廠底層：收合（R8.2、R8.3、R8.8）", () => {
  it("預設收起來：aria-expanded 是 false，沒有任何一列", async () => {
    const host = await mount(ok);
    expect(toggle(host).tagName).toBe("BUTTON");
    expect(toggle(host).getAttribute("aria-expanded")).toBe("false");
    expect(rows(host)).toHaveLength(0);
  });
  it("點開之後 aria-expanded 是 true，六列；再點收起來", async () => {
    const host = await mount(ok);
    await click(toggle(host));
    expect(toggle(host).getAttribute("aria-expanded")).toBe("true");
    expect(rows(host)).toHaveLength(6);
    await click(toggle(host));
    expect(toggle(host).getAttribute("aria-expanded")).toBe("false");
    expect(rows(host)).toHaveLength(0);
  });
  it("收起來時，整頁的動作按鈕跟沒有這一塊時一樣多、順序一樣（沒有推開或遮住）", async () => {
    const host = await mount(ok);
    // 收起來時這一塊只有一顆按鈕：開關本身。
    expect([...host.querySelectorAll("button:not(.help-button)")]).toHaveLength(1);
  });
});

describe("工廠底層：內容（R8.4–R8.7）", () => {
  it("展開後第一列是狀態標籤，值是任務身上的標籤", async () => {
    const host = await mount(ok);
    await click(toggle(host));
    expect(rows(host)[0]!.textContent).toContain("fac-ready");
    expect(rows(host)[3]!.textContent).toContain("fac-implement");
  });
  it("fac-needs-decision 的現在的 skill 寫「待裁決」", async () => {
    const t: Task = {
      ...impl,
      status_labels: ["fac-needs-decision"],
      line: { ...impl.line, current: "fac-needs-decision" },
      place: { box: "待裁決", state: "waiting", since: null, blocker_station: false, stopped_from: "來源不明" },
    };
    const host = await mount(ok, t);
    await click(toggle(host));
    expect(rows(host)[3]!.textContent).toContain("待裁決");
  });
  it("沒有狀態標籤那一列寫「沒有」", async () => {
    const host = await mount(ok, { ...impl, status_labels: [], place: { box: "入口", state: "queued", since: null, blocker_station: false, stopped_from: null } });
    await click(toggle(host));
    expect(rows(host)[0]!.textContent).toContain("沒有");
  });
});

describe("i（R9.1–R9.3、R9.5–R9.7）", () => {
  it("展開後每一列有一顆 i，是 <button aria-expanded>，預設收起來", async () => {
    const host = await mount(ok);
    await click(toggle(host));
    const list = infos(host);
    expect(list).toHaveLength(6);
    for (const b of list) {
      expect(b.tagName).toBe("BUTTON");
      expect(b.getAttribute("aria-expanded")).toBe("false");
      expect(b.getAttribute("aria-label")).toMatch(/^說明：/);
    }
  });
  it("點 i 在那一列下面展開定義，再點收起來", async () => {
    const host = await mount(ok);
    await click(toggle(host));
    const first = infos(host)[0]!;
    await click(first);
    expect(first.getAttribute("aria-expanded")).toBe("true");
    expect(rows(host)[0]!.textContent).toContain("簡單，可以直接實作");
    await click(first);
    expect(first.getAttribute("aria-expanded")).toBe("false");
    expect(host.textContent).not.toContain("簡單，可以直接實作");
  });
  it("定義裡的粗體與反引號畫成 strong 與 code，不留星號與反引號", async () => {
    const marked: GlossaryState = {
      phase: "ok",
      entries: [{ term: "fac-ready", definition: "**簡單**，跑 `npm test`", source: "CLAUDE.md" }],
      missing: [],
    };
    const host = await mount(marked);
    await click(toggle(host));
    await click(infos(host)[0]!);
    const def = rows(host)[0]!.querySelector(".definition")!;
    expect(def.querySelector("strong")?.textContent).toBe("簡單");
    expect(def.querySelector("code")?.textContent).toBe("npm test");
    expect(def.textContent).not.toContain("*");
    expect(def.textContent).not.toContain("`");
  });
  it("查不到的詞寫「這個詞還沒有定義」，不自己編（R9.5）", async () => {
    const host = await mount(ok);
    await click(toggle(host));
    await click(infos(host)[2]!); // 站 = 實作，glossary 沒有這個詞
    expect(rows(host)[2]!.textContent).toContain("這個詞還沒有定義");
  });
  it("glossary 回 unreadable：其他五列照畫，i 裡寫原因（R9.6）", async () => {
    const host = await mount({ phase: "unreadable", reason: "兩份都讀不到" });
    await click(toggle(host));
    expect(rows(host)).toHaveLength(6);
    await click(infos(host)[0]!);
    expect(rows(host)[0]!.textContent).toContain("讀不到定義：兩份都讀不到");
  });
  it("glossary 還在讀：i 寫讀取中", async () => {
    const host = await mount({ phase: "loading" });
    await click(toggle(host));
    await click(infos(host)[0]!);
    expect(rows(host)[0]!.textContent).toContain("定義讀取中");
  });
  it("缺了一份來源檔時，i 照樣查得到，另外註明哪一份讀不到", async () => {
    const host = await mount({ ...ok, missing: ["CLAUDE.md"] });
    await click(toggle(host));
    await click(infos(host)[2]!);
    expect(rows(host)[2]!.textContent).toContain("這個詞還沒有定義");
    expect(rows(host)[2]!.textContent).toContain("CLAUDE.md 讀不到");
  });
});

describe("i 的定義浮起來，同時只開一個（overlay-float 3.1）", () => {
  const defs = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>(".definition")];
  it("按第一顆 i 出現一個定義；按第二顆之後只剩第二個；再按同一顆之後沒有", async () => {
    const host = await mount(ok);
    await click(toggle(host));
    await click(infos(host)[0]!);
    expect(defs(host)).toHaveLength(1);
    expect(defs(host)[0]!.textContent).toContain("簡單，可以直接實作");
    await click(infos(host)[1]!);
    expect(defs(host)).toHaveLength(1);
    expect(infos(host)[0]!.getAttribute("aria-expanded")).toBe("false");
    expect(infos(host)[1]!.getAttribute("aria-expanded")).toBe("true");
    expect(defs(host)[0]!.textContent).not.toContain("簡單，可以直接實作");
    await click(infos(host)[1]!);
    expect(defs(host)).toHaveLength(0);
  });
  it("收起專有名詞再展開，沒有定義自己開著", async () => {
    const host = await mount(ok);
    await click(toggle(host));
    await click(infos(host)[0]!);
    expect(defs(host)).toHaveLength(1);
    await click(toggle(host));
    await click(toggle(host));
    expect(defs(host)).toHaveLength(0);
    for (const b of infos(host)) expect(b.getAttribute("aria-expanded")).toBe("false");
  });
  it("styles.css：.definition 是 absolute、z-index 70、max-height 240px；.factory-panel 的卡 overflow: visible", () => {
    const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");
    const rule = (sel: string): string => {
      const m = css.match(new RegExp(`(?:^|\\n)${sel.replace(/[.\s]/g, (c) => `\\${c}`)}\\s*\\{([^}]*)\\}`));
      expect(m, `找不到規則 ${sel}`).not.toBeNull();
      return m![1]!;
    };
    const def = rule(".definition");
    expect(def).toMatch(/position:\s*absolute/);
    expect(def).toMatch(/z-index:\s*70\b/);
    expect(def).toMatch(/max-height:\s*240px/);
    expect(def).toMatch(/overflow:\s*auto/);
    expect(rule(".factory-panel .mantine-Card-root")).toMatch(/overflow:\s*visible/);
    expect(rule(".factory-row")).toMatch(/position:\s*relative/);
  });
});

describe("展開、收起、點 i 不打任何請求（R8.9、R9.7）", () => {
  it("FactoryPanel 自己不打 fetch", async () => {
    const f = vi.fn(async () => new Response("{}"));
    vi.stubGlobal("fetch", f);
    const host = await mount(ok);
    await click(toggle(host));
    for (const b of infos(host)) await click(b);
    for (const b of infos(host)) await click(b);
    await click(toggle(host));
    expect(f).not.toHaveBeenCalled();
  });
  it("整頁掛起來之後，展開與點 i 攔到的 fetch 只有 /api/glossary", async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        calls.push(String(url));
        return new Response(JSON.stringify({ status: "ok", entries: ok.phase === "ok" ? ok.entries : [], missing: [] }));
      }),
    );
    const { useGlossary } = await import("./useGlossary.ts");
    function Page(): React.ReactNode {
      const g = useGlossary();
      return <TaskPage number={impl.number} raw={String(impl.number)} tasks={tasks} now={now} glossary={g} initialTab="task" />;
    }
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(
        <Providers>
          <Page />
        </Providers>,
      );
    });
    await click(toggle(host));
    for (const b of infos(host)) await click(b);
    await click(toggle(host));
    // 容器那一塊掛上就自己輪詢（#111），合併佇列的經過掛上就讀一次，那都不是展開或點 i 引起的。
    expect(calls.filter((c) => !c.endsWith("/containers") && !c.endsWith("/queue"))).toEqual(["/api/glossary"]);
  });
});
