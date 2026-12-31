// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Relations, SpecFeature, Task } from "../../shared/model.ts";
import { DOC_STALE } from "../../shared/model.ts";
import { clearSpecDecisions } from "../actions/decidedSpec.ts";
import type { RelationsState } from "../relations/useRelations.ts";
import { asSpecLoad, withSpecLoad } from "../load/specLoadStub.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { MobileSpec } from "./MobileSpec.tsx";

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
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  clearSpecDecisions();
});

function feature(over: Partial<SpecFeature> = {}, approvals?: Record<string, { generated: boolean; approved: boolean }>): SpecFeature {
  const a = approvals ?? {
    requirements: { generated: true, approved: true },
    design: { generated: true, approved: false },
    tasks: { generated: false, approved: false },
  };
  return {
    name: "console",
    issue: 7,
    spec_json: { content: JSON.stringify({ approvals: a }), sha: "SJ" },
    files: {
      "requirements.md": { content: "需求全文", sha: "R1" },
      "design.md": { content: "設計全文 <b>不是 HTML</b>", sha: "D1" },
    },
    ...over,
  };
}

const task = { number: 7, title: "很長的標題" + "字".repeat(100) } as unknown as Task;
const relOk: Relations = { status: "ok", parent: 3, children: [8], blocked_by: [4], blocked_by_unlisted: [], blocks: [9], mentioned_by: [] };
const stateOf = (r: Relations | null): RelationsState =>
  r === null ? { phase: "loading" } : r.status === "no-credential" ? { phase: "loaded", status: "no-credential", relations: {} } : { phase: "loaded", status: "ok", relations: { 7: r } };

interface Call {
  url: string;
  method: string;
  body: unknown;
}

// GET 回 feature，POST 回 post。
function stubFetch(f: SpecFeature | "fail", post: () => Promise<Response> | Response) {
  const calls: Call[] = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? "GET";
      calls.push({ url, method, body: init?.body ? JSON.parse(String(init.body)) : undefined });
      if (method === "POST") return post();
      return withSpecLoad(() => (f === "fail" ? new Response("x", { status: 404 }) : new Response(JSON.stringify(f), { status: 200 })))(url, init);
    }),
  );
  return calls;
}

const json = (b: unknown, status = 200): Response => new Response(JSON.stringify(b), { status });

async function mount(rel: Relations | null = relOk): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(
      <TestShell>
        <MobileSpec name="console" tasks={[task]} relations={stateOf(rel)} />
      </TestShell>,
    );
  });
  return host;
}

const btn = (h: HTMLElement, text: string): HTMLButtonElement | undefined => [...h.querySelectorAll("button")].find((b) => b.textContent === text);
const type = async (el: HTMLTextAreaElement, v: string): Promise<void> => {
  await act(async () => {
    const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
    set.call(el, v);
    el.dispatchEvent(new Event("input", { bubbles: true }));
  });
};
const click = async (el: HTMLElement): Promise<void> => {
  await act(async () => {
    el.click();
  });
};

describe("手機規格關卡", () => {
  it("顯示編號、標題、這一道、三道狀態、字數；全文是純文字且在核准按鈕之前", async () => {
    stubFetch(feature(), () => json({ ok: true }));
    const host = await mount();
    expect(host.textContent).toContain("#7");
    expect(host.textContent).toContain(task.title);
    expect(host.textContent).toContain("設計");
    const doc = host.querySelector("[role='tabpanel'][data-doc='design']") as HTMLElement;
    expect(doc.textContent).toContain("設計全文");
    expect(doc.querySelector("b")).toBeNull();
    const steps = [...host.querySelectorAll("[data-testid='steps'] p")].map((l) => l.textContent);
    expect(steps).toHaveLength(3);
    expect(steps[0]).toContain("需求");
    expect(steps[0]).toContain("已核准");
    const approve = btn(host, "核准")!;
    expect(doc.compareDocumentPosition(approve) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("第一個內容元素是連到 #/m 的「‹ 待決定」", async () => {
    stubFetch(feature(), () => json({ ok: true }));
    const host = await mount();
    const first = host.querySelector("section")!.firstElementChild as HTMLAnchorElement;
    expect(first.tagName).toBe("A");
    expect(first.getAttribute("href")).toBe("#/m");
    expect(first.textContent).toBe("‹ 待決定");
  });

  it("關聯預設收起；展開列出父、子、擋住它的、它擋住的", async () => {
    stubFetch(feature(), () => json({ ok: true }));
    const host = await mount();
    const d = host.querySelector("details") as HTMLDetailsElement;
    expect(d.open).toBe(false);
    for (const t of ["父任務", "#3", "子任務", "#8", "被擋住", "#4", "擋住", "#9"]) expect(d.textContent).toContain(t);
  });

  it("關聯不是 ok：寫沒有憑證或讀不到，不列清單", async () => {
    stubFetch(feature(), () => json({ ok: true }));
    const host = await mount({ ...relOk, status: "no-credential" });
    expect(host.textContent).toContain("沒有憑證");
    expect(host.querySelector("[data-testid='relation-list']")).toBeNull();
    document.body.innerHTML = "";
    const h2 = await mount({ status: "unreadable", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [], reason: "壞了" });
    expect(h2.textContent).toContain("讀不到");
    expect(h2.querySelector("[data-testid='relation-list']")).toBeNull();
  });

  it("關聯還在讀：畫占位，不寫關聯讀取中", async () => {
    stubFetch(feature(), () => json({ ok: true }));
    const host = await mount(null);
    const d = host.querySelector("details.m-relations")!;
    expect(d.textContent).not.toContain("讀取中");
    expect(d.querySelector('[role="status"] .skel')).not.toBeNull();
  });

  it("規格還沒讀到：整頁占位，不寫讀取中", async () => {
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>(() => {})));
    const host = await mount();
    expect(host.textContent).not.toContain("讀取中");
    expect(host.querySelector('[role="status"] .skel')).not.toBeNull();
  });

  it("用 SpecDocs 放文件（窄版，目錄放上方），核准列是 SpecBar，在文件之後", async () => {
    stubFetch(feature(), () => json({ ok: true }));
    const host = await mount();
    const docs = host.querySelector(".spec-docs") as HTMLElement;
    expect(docs.getAttribute("data-narrow")).toBe("true");
    const bar = host.querySelector(".spec-bar") as HTMLElement;
    expect(bar.getAttribute("data-block")).toBe("spec-bar");
    expect(docs.compareDocumentPosition(bar) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  });

  it("需求畫成左右對照", async () => {
    const md = "### Requirement 1: 甲\n\n#### Acceptance Criteria\n\n1. When 甲, the 畫面 shall 乙。\n";
    const f = feature(
      { files: { "requirements.md": { content: md, sha: "R1" } } },
      { requirements: { generated: true, approved: false }, design: { generated: false, approved: false }, tasks: { generated: false, approved: false } },
    );
    stubFetch(f, () => json({ ok: true }));
    const host = await mount();
    expect(host.querySelector("[data-doc='requirements'] [data-criteria-row='split']")).not.toBeNull();
  });

  // 兩個頂層項目加 _Depends:，全文上面才畫得出分批圖（它的「先後順序」不該進目錄）。
  const TASKS =
    "# 大標題\n\n前面的話\n\n- [ ] 1. 甲\n  - _Depends: none_\n- [ ] 1.1 乙\n  - 細項\n- [ ] 2. 丙\n  - _Depends: 1_\n\n## 後面的節\n";
  const tasksGate = { requirements: { generated: true, approved: true }, design: { generated: true, approved: true }, tasks: { generated: true, approved: false } };
  const tocButton = (): HTMLElement | null => document.querySelector<HTMLElement>("[data-toc-button]");
  const settle = (): Promise<void> => act(async () => new Promise((r) => setTimeout(r, 40)));
  const tocItems = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(".reading-toc-item")];
  const openToc = async (): Promise<string[]> => {
    await settle();
    await click(tocButton()!);
    return tocItems().map((b) => b.textContent ?? "");
  };

  it("拆單是全文，目錄按鈕的選單依序列出項目與後面的節，不列「先後順序」", async () => {
    const f = feature({ files: { "tasks.md": { content: TASKS, sha: "T1" } } }, tasksGate);
    stubFetch(f, () => json({ ok: true }));
    const host = await mount({ ...relOk, parent: null, children: [] });
    const doc = host.querySelector("[role='tabpanel'][data-doc='tasks']")!;
    expect(doc.querySelector("details, input, [data-task-row]")).toBeNull();
    expect(doc.querySelector("h3")?.textContent).toBe("1.1 乙");
    expect(doc.textContent).toContain("前面的話");
    expect(doc.textContent).toContain("細項");
    expect(doc.querySelector(".annotate-host")).not.toBeNull();
    expect(doc.textContent).toContain("先後順序");
    // 文章上面沒有收合的「目錄」
    expect(host.querySelector(".spec-toc")).toBeNull();
    const titles = ["1. 甲", "1.1 乙", "2. 丙", "後面的節"];
    expect(await openToc()).toEqual(titles);
    expect(tocItems().map((b) => document.getElementById(b.dataset.tocId!)?.textContent)).toEqual(titles);
  });

  it("換分頁後選單換成那一份的標題；標題不到 3 個的那一份沒有按鈕", async () => {
    const f = feature(
      {
        files: {
          "requirements.md": { content: "## 需求甲\n\n字\n\n## 需求乙\n\n字\n\n## 需求丙\n\n字\n", sha: "R1" },
          "design.md": { content: "## 只有一節\n\n字\n", sha: "D1" },
          "tasks.md": { content: TASKS, sha: "T1" },
        },
      },
      tasksGate,
    );
    stubFetch(f, () => json({ ok: true }));
    const host = await mount({ ...relOk, parent: null, children: [] });
    const tab = (name: string): HTMLElement => [...host.querySelectorAll<HTMLElement>("[role='tab']")].find((t) => t.textContent!.startsWith(name))!;

    await click(tab("需求"));
    expect(host.querySelector(".spec-toc")).toBeNull();
    expect(await openToc()).toEqual(["需求甲", "需求乙", "需求丙"]);

    await click(tab("設計"));
    await settle();
    expect(host.querySelector(".spec-toc")).toBeNull();
    expect(tocButton()).toBeNull();

    await click(tab("拆單"));
    await settle();
    expect(tocButton()).not.toBeNull();
    if (tocItems().length === 0) await click(tocButton()!);
    expect(tocItems().map((b) => b.textContent)).toEqual(["1. 甲", "1.1 乙", "2. 丙", "後面的節"]);
  });

  it("核准列在手機固定在底部（分頁列上方）", () => {
    const css = readFileSync(resolve(process.cwd(), "src/web/mobile/mobile.css"), "utf8");
    const rule = /\.m-shell \.spec-bar\s*\{([^}]*)\}/.exec(css);
    expect(rule, "mobile.css 沒有 .m-shell .spec-bar").not.toBeNull();
    expect(rule![1]).toMatch(/position:\s*fixed/);
    expect(rule![1]).toMatch(/bottom:/);
    expect(rule![1]).toMatch(/left:\s*0/);
    expect(rule![1]).toMatch(/right:\s*0/);
    const maxH = /max-height:\s*(\d+)vh/.exec(rule![1]);
    expect(maxH, "核准列沒有 max-height（vh）").not.toBeNull();
    // 文件底部留白不小於核准列最高的高度，最後一行不會被蓋住。
    const doc = /\.m-doc\s*\{([^}]*)\}/.exec(css);
    expect(doc, "mobile.css 沒有 .m-doc").not.toBeNull();
    const pad = /padding-bottom:\s*([^;]+);/.exec(doc![1]);
    expect(pad, ".m-doc 沒有 padding-bottom").not.toBeNull();
    expect(pad![1]).toContain(`${maxH![1]}vh`);
  });

  it("按鈕列（R8）：平常兩顆沒有原因欄；按退回有原因欄、沒有核准；貼底與 1px 線", async () => {
    stubFetch(feature(), () => json({ ok: true }));
    const host = await mount();
    const bar = host.querySelector('[data-block="return-bar"]') as HTMLElement;
    const labels = (): string[] => [...bar.querySelectorAll("button")].map((b) => b.textContent ?? "");
    expect(labels()).toEqual(["核准", "退回"]);
    expect(bar.querySelector("textarea")).toBeNull();
    expect(bar.getAttribute("data-sticky")).toBe("bottom");
    expect(bar.getAttribute("data-rule")).toBe("1px");
    await click(btn(host, "退回")!);
    expect(bar.querySelector('textarea[aria-label="退回原因"]')).not.toBeNull();
    expect(labels()).not.toContain("核准");
    expect(btn(host, "送出退回")!.disabled).toBe(true);
  });

  it("手機核准列的決定按鈕帶 decide（44px）", async () => {
    stubFetch(feature(), () => json({ ok: true }));
    const host = await mount();
    const bar = host.querySelector(".spec-bar") as HTMLElement;
    for (const label of ["核准", "退回"]) {
      expect(btn(bar, label)!.className, label).toMatch(/decide/);
    }
    await click(btn(host, "退回")!);
    expect(btn(host, "送出退回")!.className).toMatch(/decide/);
  });

  it("原因空時送出退回停用；填了就可以按", async () => {
    stubFetch(feature(), () => json({ ok: true }));
    const host = await mount();
    await click(btn(host, "退回")!);
    expect(btn(host, "送出退回")!.disabled).toBe(true);
    await type(host.querySelector("textarea")!, "  ");
    expect(btn(host, "送出退回")!.disabled).toBe(true);
    await type(host.querySelector("textarea")!, "不清楚");
    expect(btn(host, "送出退回")!.disabled).toBe(false);
  });

  it("核准的請求只有 gate、sha、doc_sha", async () => {
    const calls = stubFetch(feature(), () => json({ ok: true }));
    const host = await mount();
    await click(btn(host, "核准")!);
    const post = calls.find((c) => c.method === "POST")!;
    expect(post.url).toBe("/api/specs/console/approve");
    expect(post.body).toEqual({ gate: "design", sha: "SJ", doc_sha: "D1" });
  });

  it("退回的請求多一個 reason", async () => {
    const calls = stubFetch(feature(), () => json({ ok: true }));
    const host = await mount();
    await click(btn(host, "退回")!);
    await type(host.querySelector("textarea")!, "不清楚");
    await click(btn(host, "送出退回")!);
    const post = calls.find((c) => c.method === "POST")!;
    expect(post.url).toBe("/api/specs/console/return");
    expect(post.body).toEqual({ gate: "design", sha: "SJ", doc_sha: "D1", reason: "不清楚" });
  });

  it("送出中兩顆都停用", async () => {
    let release: (r: Response) => void = () => {};
    stubFetch(feature(), () => new Promise<Response>((res) => (release = res)));
    const host = await mount();
    await click(btn(host, "核准")!);
    // 按下去的那顆變成「已送出」，另一顆鎖住
    const sentBtn = [...host.querySelectorAll("button")].find((b) => b.textContent?.includes("已送出"));
    expect(sentBtn!.disabled).toBe(true);
    expect(btn(host, "退回")!.disabled).toBe(true);
    await act(async () => {
      release(json({ ok: true }));
    });
  });

  it("失敗：畫面有 GitHub 原文，沒有成功字樣，按鈕還在", async () => {
    stubFetch(feature(), () => json({ ok: false, error: "GitHub 回 422 Validation Failed" }, 422));
    const host = await mount();
    await click(btn(host, "核准")!);
    expect(host.textContent).toContain("GitHub 回 422 Validation Failed");
    expect(host.textContent).not.toContain("成功");
    expect(btn(host, "核准")).toBeDefined();
  });

  it("成功：有成功字樣與回待決定的連結", async () => {
    // 送出之後重讀：設計已核准，這一道換成別的。
    const after = feature({}, {
      requirements: { generated: true, approved: true },
      design: { generated: true, approved: true },
      tasks: { generated: false, approved: false },
    });
    let posted = false;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        withSpecLoad((_url, init) => (init?.method === "POST" ? ((posted = true), json({ ok: true })) : json(posted ? after : feature()))),
      ),
    );
    const host = await mount();
    await click(btn(host, "核准")!);
    expect(host.textContent).toContain("成功");
    expect(host.querySelector("a[href='#/m']")).not.toBeNull();
    expect(host.querySelector("a[href='#/m']")!.textContent).toContain("待決定");
    expect(btn(host, "核准")).toBeUndefined();
  });

  const barLook = (h: HTMLElement): [string, boolean][] =>
    [...h.querySelectorAll<HTMLButtonElement>('[data-block="return-bar"] button')].map((b) => [(b.textContent ?? "").trim(), b.disabled]);

  it("核准成功而新資料還沒讀到：寫成功，不寫文件被改過，按鈕不能按", async () => {
    // GET 一直回送出前那一版。
    stubFetch(feature(), () => json({ ok: true }));
    const host = await mount();
    await click(btn(host, "核准")!);
    expect(host.textContent).toContain("成功");
    expect(host.textContent).not.toContain("被改過");
    expect(barLook(host)).toEqual([
      ["已核准 設計", true],
      ["退回", true],
    ]);
  });

  it("退回成功而新資料還沒讀到：寫成功，不寫文件被改過，按鈕不能按", async () => {
    stubFetch(feature(), () => json({ ok: true }));
    const host = await mount();
    await click(btn(host, "退回")!);
    await type(host.querySelector("textarea")!, "不清楚");
    await click(btn(host, "送出退回")!);
    expect(host.textContent).toContain("成功");
    expect(host.textContent).not.toContain("被改過");
    expect(barLook(host)).toEqual([
      ["核准", true],
      ["已退回 設計", true],
    ]);
  });

  it("退回送出失敗：兩顆回來，原因還在", async () => {
    stubFetch(feature(), () => json({ ok: false, error: "GitHub 回 500" }, 500));
    const host = await mount();
    await click(btn(host, "退回")!);
    await type(host.querySelector("textarea")!, "寫過的原因");
    await click(btn(host, "送出退回")!);
    expect(host.querySelector("textarea")!.value).toBe("寫過的原因");
    expect(host.textContent).not.toContain("成功");
    expect(host.textContent).not.toContain("被改過");
    await click(btn(host, "取消")!);
    expect(barLook(host)).toEqual([
      ["核准", false],
      ["退回", false],
    ]);
  });

  it("文件被改過：重新載入那一道，並請廠主重讀", async () => {
    const calls = stubFetch(feature(), () => json({ ok: false, error: DOC_STALE }, 409));
    const host = await mount();
    const before = calls.filter((c) => c.method === "GET").length;
    await click(btn(host, "核准")!);
    expect(calls.filter((c) => c.method === "GET").length).toBe(before + 1);
    expect(host.textContent).toContain("重讀");
    expect(host.textContent).not.toContain("成功");
  });

  it("全文讀不到：寫讀不到，沒有按鈕", async () => {
    const f = feature();
    delete f.files["design.md"];
    stubFetch(f, () => json({ ok: true }));
    const host = await mount();
    expect(host.textContent).toContain("讀不到");
    expect(host.querySelectorAll("button:not(.help-button)")).toHaveLength(0);
  });

  it("整個功能讀不到：寫讀不到，沒有按鈕", async () => {
    stubFetch("fail", () => json({ ok: true }));
    const host = await mount();
    expect(host.textContent).toContain("讀不到");
    expect(host.querySelectorAll("button")).toHaveLength(0);
  });

  it("沒有任何一道可核准：寫現在沒有要核准的，附連結，沒有按鈕", async () => {
    const all = { requirements: { generated: true, approved: true }, design: { generated: true, approved: true }, tasks: { generated: true, approved: true } };
    stubFetch(feature({}, all), () => json({ ok: true }));
    const host = await mount();
    expect(host.textContent).toContain("這一筆現在沒有要核准的");
    expect(host.querySelector("a[href='#/m']")).not.toBeNull();
    expect(host.querySelectorAll("button:not(.help-button)")).toHaveLength(0);
  });
});

describe("手機規格頁跟著重讀", () => {
  type Reply = SpecFeature | "fail";
  const stamp = (n: number) => (n === 0 ? null : (`2026-01-01T00:00:0${n}Z` as never));
  async function mountRe(replies: Reply[]): Promise<{ host: HTMLElement; reread: (n: number) => Promise<void> }> {
    let i = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(
        withSpecLoad(() => {
          const r = replies[Math.min(i++, replies.length - 1)]!;
          return r === "fail" ? new Response("x", { status: 500 }) : json(r);
        }),
      ),
    );
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    const view = (n: number) => (
      <TestShell>
        <MobileSpec name="console" tasks={[task]} relations={stateOf(relOk)} banners={{}} readAt={stamp(n)} />
      </TestShell>
    );
    await act(async () => {
      root.render(view(0));
    });
    return {
      host,
      reread: async (n) => {
        await act(async () => {
          root.render(view(n));
        });
      },
    };
  }
  const reasonBox = (h: HTMLElement): HTMLTextAreaElement => h.querySelector("textarea")!;
  const newer = (): SpecFeature => feature({ files: { "requirements.md": { content: "需求全文", sha: "R1" }, "design.md": { content: "新的設計全文", sha: "D2" } } });

  it("重讀成功後換資料，退回原因框的字還在，不回到讀取中", async () => {
    const m = await mountRe([feature(), newer()]);
    await click(btn(m.host, "退回")!);
    await type(reasonBox(m.host), "打到一半");
    await m.reread(1);
    expect(m.host.textContent).not.toContain("讀取中");
    expect(m.host.textContent).toContain("新的設計全文");
    expect(reasonBox(m.host).value).toBe("打到一半");
  });

  it("成功、失敗、成功：失敗時保留舊資料與字並出橫幅，成功後橫幅消失", async () => {
    const m = await mountRe([feature(), "fail", newer()]);
    await click(btn(m.host, "退回")!);
    await type(reasonBox(m.host), "字");
    await m.reread(1);
    expect(m.host.querySelector("[aria-label='重讀失敗']")).not.toBeNull();
    expect(m.host.querySelector(".stale-banner")!.parentElement!.classList.contains("m-spec-banners")).toBe(true);
    expect(m.host.textContent).toContain("設計全文");
    expect(m.host.textContent).not.toContain("讀不到：");
    expect(reasonBox(m.host).value).toBe("字");
    await m.reread(2);
    expect(m.host.querySelector("[aria-label='重讀失敗']")).toBeNull();
    expect(m.host.querySelector(".m-spec-banners")?.childElementCount ?? 0).toBe(0);
    expect(m.host.textContent).toContain("新的設計全文");
    expect(reasonBox(m.host).value).toBe("字");
  });

  it("沒讀到過就失敗：照舊寫讀不到", async () => {
    const m = await mountRe(["fail"]);
    expect(m.host.textContent).toContain("讀不到：");
    expect(m.host.textContent).toContain("500");
  });

  it("重讀回來那一道已核准：寫現在沒有要核准的，不顯示核准", async () => {
    const all = { generated: true, approved: true };
    const m = await mountRe([feature(), feature({}, { requirements: all, design: all, tasks: all })]);
    expect(btn(m.host, "核准")).toBeDefined();
    await m.reread(1);
    expect(m.host.textContent).toContain("這一筆現在沒有要核准的");
    expect(btn(m.host, "核准")).toBeUndefined();
  });

  it("第一次讀只打 /load，不打原路由", async () => {
    const urls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        urls.push(url);
        return asSpecLoad(json(feature()));
      }),
    );
    const host = await mount();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(urls).toEqual(["/api/specs/console/load"]);
    expect(host.textContent).toContain("設計全文");
  });

  it("讀超過一秒：畫讀取畫面（一項細節、關鍵詞說明）；之前是占位", async () => {
    // 串流只送 run，一直不結束
    const body = new ReadableStream<Uint8Array>({
      start(ctl) {
        ctl.enqueue(new TextEncoder().encode(`${JSON.stringify({ type: "run", key: "specs" })}\n`));
      },
    });
    vi.stubGlobal("fetch", vi.fn(() => Promise.resolve(new Response(body))));
    const host = await mount();
    expect(host.querySelector(".loading-screen")).toBeNull();
    await act(async () => {
      await new Promise((r) => setTimeout(r, 1100));
    });
    const screen = host.querySelector(".loading-screen.compact");
    expect(screen).not.toBeNull();
    expect(screen!.textContent).toContain("規格");
  });

  it("先發的請求後回，不蓋掉新的", async () => {
    const resolvers: ((r: Response) => void)[] = [];
    // 第一次讀走 /load，立刻回；之後兩次重讀走原路由，先發的後回。
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => (/\/load/.test(url) ? asSpecLoad(json(feature())) : new Promise<Response>((res) => resolvers.push(res)))),
    );
    const host = document.createElement("div");
    document.body.append(host);
    const root = createTestRoot(host);
    const view = (n: number) => (
      <TestShell>
        <MobileSpec name="console" tasks={[task]} relations={stateOf(relOk)} readAt={stamp(n)} />
      </TestShell>
    );
    await act(async () => {
      root.render(view(0));
    });
    await act(async () => {
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(host.textContent).toContain("設計全文");
    await act(async () => {
      root.render(view(1));
    });
    await act(async () => {
      root.render(view(2));
    });
    expect(resolvers).toHaveLength(2);
    await act(async () => {
      resolvers[1]!(json(newer()));
    });
    await act(async () => {
      resolvers[0]!(json(feature()));
    });
    expect(host.textContent).toContain("新的設計全文");
    expect(host.textContent).not.toContain("設計全文 <b>");
  });
});
