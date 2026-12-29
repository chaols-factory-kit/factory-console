// @vitest-environment jsdom
import { join, resolve } from "node:path";
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Decision, PullRequest, SpecFeature, Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import type { SpecState } from "../detail/Now.tsx";
import { Providers } from "../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { ActionDock } from "./ActionDock.tsx";
import { ReviewDecided } from "./stations/ReviewDecide.tsx";
import { VerifyDecided } from "./stations/VerifyDecide.tsx";
import { TaskPage } from "./TaskPage.tsx";
import { Who } from "./Who.tsx";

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
  vi.restoreAllMocks();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const app = createApp({
  port: 4870,
  repo: "seed/example",
  source: "seed",
  hasCredential: () => false,
  webRoot: "/nonexistent",
  reader: createSeedSource(join(ROOT, "seed")),
  line: {
    table: loadDispatchTable(ROOT),
    account: "seed-owner",
    dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir: join(ROOT, "seed") })),
    traces: () => ({ get: () => [] }),
  },
});
const seed = ((await (await app.request("/api/tasks", { headers: { Host: "127.0.0.1:4870" } })).json()) as { tasks: Task[] }).tasks;

const note = (body: string, commit: string, at: string) => ({ body, at, commit });
const pull = (over: Partial<PullRequest> = {}): PullRequest => ({
  number: 900,
  branch: "task/900",
  state: "open",
  ci: "success",
  head_sha: "bbbbbbb",
  risk_note: null,
  evidence: null,
  evidence_valid: false,
  impersonated_notes: [],
  ...over,
});

// 一筆停在某個關卡的任務：從 seed 的一筆開著的任務改。
function atBox(box: string, over: Partial<Task> = {}): Task {
  const base = structuredClone(seed.find((x) => x.state === "open" && x.line != null && x.place !== null)!);
  base.place = { ...base.place!, box: box as never, state: "waiting" };
  base.status_labels = [];
  base.pulls = [];
  base.decisions = [];
  return { ...base, ...over };
}

// 審查、驗證的按鈕列要有狀態標籤才算得出退回去向
function gateLabel(box: string): Partial<Task> {
  const label = box === "審查關卡" ? "fac-review-clean" : box === "驗證關卡" ? "fac-evidence" : null;
  if (label === null) return {};
  return { status_labels: [label], line: { ...atBox(box).line!, previous_state: "fac-in-pr", anomaly: false } as never };
}

const feature = (): SpecFeature => ({
  name: "demo",
  issue: 1,
  spec_json: {
    sha: "s",
    content: JSON.stringify({
      approvals: {
        requirements: { generated: true, approved: true },
        design: { generated: true, approved: false },
        tasks: { generated: false, approved: false },
      },
    }),
  },
  files: {
    "requirements.md": { content: "需求全文 R", sha: "a" },
    "design.md": { content: "設計全文 D", sha: "b" },
    "ui/plan.html": { content: "<p>x</p>", sha: "c" },
  },
});

let root: Root;
async function mount(task: Task, extra: Partial<Parameters<typeof TaskPage>[0]> = {}, station: string = ""): Promise<HTMLElement> {
  window.location.hash = `#/task/${task.number}${station === "" ? "" : `/${station}`}`;
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers>
        <TaskPage
          number={task.number}
          raw={String(task.number)}
          tasks={[task]}
          now="2026-01-01T00:00:00Z"
          repo="seed-owner/example"
          station={(station || null) as never}
          {...extra}
        />
      </Providers>,
    );
  });
  await act(async () => {});
  return host;
}

// 有字的按鈕。沒有字的是說明圖示按鈕（標題旁的 ?），不是動作。
const buttons = (host: Element): string[] =>
  [...host.querySelectorAll("button")].map((b) => b.textContent ?? "").filter((s) => s !== "").sort();

describe("規格站", () => {
  const click = async (el: Element): Promise<void> => {
    await act(async () => {
      (el as HTMLElement).click();
    });
  };
  // 左欄規格底下的四份。
  const docEls = (host: HTMLElement): HTMLElement[] => [...host.querySelectorAll<HTMLElement>('[role="tablist"][aria-label="任務的站"] [data-step^="spec-"]')];
  const titleEl = (host: HTMLElement): HTMLElement => host.querySelector<HTMLElement>('[data-step="spec"]')!;
  // 中欄預設只展開最後一步（決定）；要看文件本身就把收著的步驟都展開。
  const expandAll = async (host: HTMLElement): Promise<void> => {
    for (const b of host.querySelectorAll<HTMLElement>('[data-block="spec-docs"] [data-stepper-title][aria-expanded="false"]')) await click(b);
  };

  it("左欄：規格是標題不能點，四份各寫狀態，還沒寫的不能點；中欄不畫分頁，只放等你核准的那一份", async () => {
    const t = atBox("規格關卡");
    const host = await mount(t, { spec: { phase: "loaded", feature: feature() } }, "spec");
    expect(titleEl(host).getAttribute("aria-disabled")).toBe("true");
    const docs = docEls(host);
    expect(docs.map((b) => b.textContent)).toEqual(["需求已核准", "畫面已核准", "設計等你核准", "任務還沒寫"]);
    expect(docs.find((b) => b.dataset.step === "spec-design")!.getAttribute("aria-selected")).toBe("true");
    expect(docs.find((b) => b.dataset.step === "spec-tasks")!.getAttribute("aria-disabled")).toBe("true");
    expect(host.querySelector('[data-block="spec-docs"] [role="tab"]')).toBeNull();
    await expandAll(host);
    const text = host.querySelector('[data-block="spec-docs"]')?.textContent ?? "";
    expect(text).toContain("設計全文 D");
    expect(text).not.toContain("需求全文 R");
    expect(host.textContent).not.toContain("問你什麼");
  });

  it("舊網址 spec：沒有等你核准的就開需求", async () => {
    const f = feature();
    f.spec_json.content = JSON.stringify({
      approvals: {
        requirements: { generated: true, approved: true },
        design: { generated: true, approved: true },
        tasks: { generated: false, approved: false },
      },
    });
    const host = await mount(atBox("規格關卡"), { spec: { phase: "loaded", feature: f } }, "spec");
    await expandAll(host);
    expect(host.querySelector('[data-block="spec-docs"]')?.textContent).toContain("需求全文 R");
    expect(docEls(host).find((b) => b.getAttribute("aria-selected") === "true")!.dataset.step).toBe("spec-requirements");
  });

  it("規格一份都還沒寫：開需求並寫還沒寫", async () => {
    const f = feature();
    f.spec_json.content = JSON.stringify({
      approvals: {
        requirements: { generated: false, approved: false },
        design: { generated: false, approved: false },
        tasks: { generated: false, approved: false },
      },
    });
    const host = await mount(atBox("規格關卡"), { spec: { phase: "loaded", feature: f } }, "spec");
    expect(host.querySelector('[data-block="spec-docs"]')?.textContent).toContain("還沒寫");
    expect(docEls(host).find((b) => b.getAttribute("aria-selected") === "true")!.dataset.step).toBe("spec-requirements");
  });

  it("網址指定那一份：點左欄的需求，中欄換成需求全文，不畫分頁", async () => {
    const host = await mount(atBox("規格關卡"), { spec: { phase: "loaded", feature: feature() } }, "spec-requirements");
    await expandAll(host);
    expect(host.querySelector('[data-block="spec-docs"]')?.textContent).toContain("需求全文 R");
    expect(host.querySelector('[data-block="spec-docs"]')?.textContent).not.toContain("設計全文 D");
  });

  it("任務頁的規格站不畫自己的目錄（目錄在右欄）", async () => {
    const host = await mount(atBox("規格關卡"), { spec: { phase: "loaded", feature: feature() } }, "spec");
    expect(host.querySelector('[data-block="spec-docs"] .spec-toc')).toBeNull();
  });

  it("核准列放在最後一輪的文件那一步裡、sticky，頁面上只有一組核准與退回", async () => {
    const host = await mount(atBox("規格關卡"), { spec: { phase: "loaded", feature: feature() } }, "spec");
    const bar = host.querySelector('[data-block="spec-bar"]')!;
    expect(bar).not.toBeNull();
    expect(bar.closest("[data-stepper-body]")).not.toBeNull();
    expect(bar.querySelector('[data-sticky="bottom"][data-rule="1px"]')).not.toBeNull();
    expect(buttons(host).filter((b) => b === "核准")).toHaveLength(1);
    expect(buttons(host).filter((b) => b === "退回")).toHaveLength(1);
  });

  it("核准列的線 1px、左右負外距碰到框、貼底時背景不透明、z-index 不降", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");
    const rule = /\.bar\s*\{([^}]*)\}/.exec(readFileSync(join(ROOT, "src/web/task/ReturnBar.module.css"), "utf8"))![1]!;
    expect(rule).toMatch(/border-top:\s*1px\s+solid/);
    expect(rule).toMatch(/margin:[^;]*-1\s*\*\s*var\(--return-bar-inset/);
    expect(rule).toMatch(/padding:[^;]*var\(--return-bar-inset/);
    expect(rule).toMatch(/position:\s*sticky/);
    expect(rule).toMatch(/bottom:\s*0/);
    expect(rule).toMatch(/background:\s*var\(--mantine-color-body\)/);
    expect(Number(/z-index:\s*(\d+)/.exec(rule)![1])).toBeGreaterThanOrEqual(6);
    // 規格頁的外殼把中欄框的內距交給 ReturnBar
    expect(css).toMatch(/\.spec-bar:not\([^)]*\)\s*\{[^}]*--return-bar-inset:\s*var\(--mid-pad\)/);
    // 內距放在一個變數，中欄框與核准列共用
    expect(css).toMatch(/\.three-col-mid\s*\{[^}]*--mid-pad:\s*12px;[^}]*padding:\s*var\(--mid-pad\)/);
  });

  it("核准列不在步驟裡（flat）：左外距只抵銷框的內距，不凸出中欄", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");
    const rule = /\.spec-bar\[data-flat="true"\][^{]*\{([^}]*)\}/.exec(css)![1]!;
    expect(rule).toMatch(/--return-bar-inset-left:\s*var\(--mid-pad\)/);
  });

  it("驗證頁與審查頁的外殼不佔版面（display: contents），貼底才有空間作用；左右碰到中欄框", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");
    for (const name of ["verify-decide", "review-decide"]) {
      const m = new RegExp(`\\.${name}:not\\(\\.m-shell \\.${name}\\)\\s*\\{([^}]*)\\}`).exec(css);
      expect(m, `styles.css 沒有 .${name}（桌面）的規則`).not.toBeNull();
      const rule = m![1]!;
      expect(rule).toMatch(/display:\s*contents/);
      expect(rule).toMatch(/--return-bar-inset:\s*var\(--mid-pad\)/);
      expect(rule).toMatch(/--return-bar-inset-left:\s*calc\(40px \+ var\(--mid-pad\)\)/);
    }
  });

  it("規格關卡不畫空的 action-dock，審查關卡有自己貼底的按鈕列", async () => {
    const dockHost = async (box: Parameters<typeof atBox>[0]): Promise<Element | null> => {
      const h = document.createElement("div");
      document.body.append(h);
      const r = createTestRoot(h);
      await act(async () => {
        r.render(<Providers><ActionDock task={atBox(box, { pulls: [pull()], ...gateLabel(box) })} /></Providers>);
      });
      const d = h.querySelector('[data-block="action-dock"], [data-block="return-bar"]');
      await act(async () => r.unmount());
      return d;
    };
    expect(await dockHost("規格關卡")).toBeNull();
    expect(await dockHost("審查關卡")).not.toBeNull();
  });

  it("按退回才出現原因欄；原因空白送出鈕不可按", async () => {
    const host = await mount(atBox("規格關卡"), { spec: { phase: "loaded", feature: feature() } }, "spec");
    expect(host.querySelector("textarea")).toBeNull();
    await click([...host.querySelectorAll("button")].find((b) => b.textContent === "退回")!);
    expect(host.querySelector("textarea")).not.toBeNull();
    const send = [...host.querySelectorAll("button")].find((b) => b.textContent === "送出退回")!;
    expect(send.disabled).toBe(true);
  });

  it("看別道的文件時沒有核准列，也沒有「看這一道的全文」", async () => {
    const host = await mount(atBox("規格關卡"), { spec: { phase: "loaded", feature: feature() } }, "spec-requirements");
    expect(host.querySelector('[data-block="spec-bar"]')).toBeNull();
    expect([...host.querySelectorAll("button")].some((b) => b.textContent === "看這一道的全文")).toBe(false);
  });

  it("等需求與畫面核准時，底部一列寫「需求與畫面：待核准」", async () => {
    const f = feature();
    f.spec_json.content = JSON.stringify({
      approvals: {
        requirements: { generated: true, approved: false },
        design: { generated: false, approved: false },
        tasks: { generated: false, approved: false },
      },
    });
    const host = await mount(atBox("規格關卡"), { spec: { phase: "loaded", feature: f } }, "spec");
    expect(host.querySelector('[data-block="spec-bar"]')?.textContent).toContain("需求與畫面：待核准");
  });

  it("工人失敗：執行紀錄連結只放在正在寫的那一份上面", async () => {
    const f = feature();
    f.spec_json.content = JSON.stringify({
      approvals: {
        requirements: { generated: true, approved: true },
        design: { generated: false, approved: false },
        tasks: { generated: false, approved: false },
      },
    });
    // 執行紀錄清單一直在讀：連結的位置寫「讀取中」。
    vi.stubGlobal("fetch", () => new Promise(() => {}));
    const failed = (): Task => {
      const t = atBox("規格關卡", { waiting_note: { code: "worker-failed" } as never });
      t.line = { ...t.line, current: "規格" };
      return t;
    };
    const writing = await mount(failed(), { spec: { phase: "loaded", feature: f } }, "spec-design");
    expect(writing.querySelector('[data-part="failed-run"]')).not.toBeNull();
    document.body.innerHTML = "";
    const other = await mount(failed(), { spec: { phase: "loaded", feature: f } }, "spec-requirements");
    expect(other.querySelector('[data-part="failed-run"]')).toBeNull();
  });

  it("跟隨走到規格：開正在寫的那一份", async () => {
    const f = feature();
    f.spec_json.content = JSON.stringify({
      approvals: {
        requirements: { generated: true, approved: true },
        design: { generated: false, approved: false },
        tasks: { generated: false, approved: false },
      },
    });
    const t = atBox("規格關卡");
    t.line = { ...t.line, current: "規格" };
    const host = await mount(t, { spec: { phase: "loaded", feature: f } });
    expect(host.querySelector('[data-block="spec-docs"]')?.textContent).toContain("還沒寫");
    expect(host.querySelector('[data-step="spec-design"]')?.getAttribute("aria-selected")).toBe("true");
  });

  it("不畫決定過的區塊", async () => {
    const decisions: Decision[] = [{ station: "spec", at: "2026-01-01T00:00:00Z", what: "q", result: "核准了", who: "owner" }];
    const host = await mount(atBox("規格關卡", { decisions }), { spec: { phase: "loaded", feature: feature() } }, "spec");
    expect(host.querySelector('[data-block="spec-decided"]')).toBeNull();
    expect(host.querySelector('[aria-label="決定過的"]')).toBeNull();
    expect(host.textContent).not.toContain("決定過的");
  });

  it("拆單分頁：全文，不寫子任務開著或關掉", async () => {
    const f = feature();
    f.spec_json.content = JSON.stringify({
      approvals: {
        requirements: { generated: true, approved: true },
        design: { generated: true, approved: true },
        tasks: { generated: true, approved: false },
      },
    });
    f.files["tasks.md"] = { content: "- [ ] 1. 甲\n  - 細項\n- [ ] 2. 乙\n- [ ] 3. 丙\n", sha: "t" };
    const kid = (n: number, title: string, state: "open" | "closed"): Task => ({ ...atBox("實作"), number: n, title, state });
    const kids = [kid(21, "demo 第 1 塊：甲", "open"), kid(22, "demo 第 2 塊：乙", "closed")];
    const rel = { status: "ok", parent: null, children: [21, 22], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [] } as never;
    const host = await mount(atBox("規格關卡"), { spec: { phase: "loaded", feature: f }, tasks: [atBox("規格關卡"), ...kids], relation: rel } as never, "spec");
    await expandAll(host);
    const doc = host.querySelector('[data-block="spec-docs"] [data-doc="tasks"]')!;
    expect([...doc.querySelectorAll("h2")].map((h) => h.textContent)).toEqual(["1. 甲", "2. 乙", "3. 丙"]);
    expect(doc.textContent).toContain("細項");
    for (const gone of ["#21", "開著", "已關掉"]) expect(doc.textContent).not.toContain(gone);
  });

  it("拆單最上面的分批圖：任務頁把關係傳下去", async () => {
    const f = feature();
    f.spec_json.content = JSON.stringify({
      approvals: {
        requirements: { generated: true, approved: true },
        design: { generated: true, approved: true },
        tasks: { generated: true, approved: false },
      },
    });
    f.files["tasks.md"] = { content: "- [ ] 1. 甲\n  - _Depends: none_\n- [ ] 2. 乙\n  - _Depends: 1_\n", sha: "t" };
    const task = atBox("規格關卡");
    const rel = { status: "ok", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [] };
    const relations = { phase: "loaded", status: "ok", relations: { [f.issue!]: rel } };
    const host = await mount(task, { spec: { phase: "loaded", feature: f }, relations } as never, "spec-tasks");
    await expandAll(host);
    const boxes = [...host.querySelectorAll('[data-block="spec-docs"] [data-part="wave-box"]')];
    expect(boxes.map((b) => b.textContent)).toEqual(["1. 甲", "2. 乙等 1"]);
  });

  it("畫面：有 ui/*.html 才列在左欄，沒有的寫跳過", async () => {
    const host = await mount(atBox("規格關卡"), { spec: { phase: "loaded", feature: feature() } }, "spec-ui");
    await expandAll(host);
    expect(host.querySelector('[data-block="spec-ui"]')).not.toBeNull();
    const f = feature();
    delete f.files["ui/plan.html"];
    document.body.innerHTML = "";
    const host2 = await mount(atBox("規格關卡"), { spec: { phase: "loaded", feature: f } }, "spec");
    const ui = host2.querySelector<HTMLElement>('[data-step="spec-ui"]')!;
    expect(ui.textContent).toContain("跳過");
    expect(ui.getAttribute("aria-disabled")).toBe("true");
  });
});

const byLabel = (host: Element, t: string): HTMLButtonElement | undefined =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === t);

// specs/pr-row：驗證站、審查站那一列。一個 PR 只有「看 diff」，兩個以上（含已關掉的）才寫編號。
describe("驗證站、審查站的 PR 那一列", () => {
  const rounds = [
    { commit: "bbbbbbb", risk_note: note("新的風險說明", "bbbbbbb", "2026-01-02T00:00:00Z"), evidence: note("新證據", "bbbbbbb", "2026-01-02T00:00:00Z"), evidence_valid: true },
    { commit: "aaaaaaa", risk_note: note("舊的風險說明", "aaaaaaa", "2026-01-01T00:00:00Z"), evidence: note("舊證據", "aaaaaaa", "2026-01-01T00:00:00Z"), evidence_valid: false },
  ];
  const main = pull({ rounds, risk_note: rounds[0]!.risk_note, evidence: rounds[0]!.evidence, evidence_valid: true });
  const closed = pull({ number: 800, state: "closed", branch: "task/800" });

  // 展開全部的輪次，拿每一列 PR 的字。
  async function lines(box: string, station: string, pulls: PullRequest[]): Promise<string[]> {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ files: [] }), { status: 200 }));
    const host = await mount(atBox(box, { pulls }), {}, station);
    for (const b of host.querySelectorAll<HTMLElement>('[data-stepper-title][aria-expanded="false"]')) {
      await act(async () => b.click());
    }
    return [...host.querySelectorAll('[data-block="pr-line"]')].map((l) => l.textContent ?? "");
  }

  for (const [name, box, station] of [
    ["審查站", "審查關卡", "review"],
    ["驗證站", "驗證關卡", "verify"],
  ] as const) {
    it(`${name}：一個 PR 時每一輪都只有「看 diff」，沒有版本`, async () => {
      expect(await lines(box, station, [main])).toEqual(["看 diff", "看 diff"]);
    });
    it(`${name}：兩個以上（含已關掉的）時每一輪都多 PR #<編號>，沒有版本`, async () => {
      expect(await lines(box, station, [closed, main])).toEqual(["PR #900看 diff", "PR #900看 diff"]);
    });
  }
});

describe("審查站", () => {
  const rounds = [
    { commit: "bbbbbbb", risk_note: note("新的風險說明", "bbbbbbb", "2026-01-02T00:00:00Z"), evidence: null, evidence_valid: false },
    { commit: "aaaaaaa", risk_note: note("舊的風險說明", "aaaaaaa", "2026-01-01T00:00:00Z"), evidence: null, evidence_valid: false },
  ];

  it("兩輪都標第 N 輪；只有最後一輪的風險說明展開，先是一行看 diff，接著全文", async () => {
    const t = atBox("審查關卡", { pulls: [pull({ rounds, risk_note: rounds[0]!.risk_note })] });
    const host = await mount(t, {}, "review");
    const heads = [...host.querySelectorAll("[data-stepper-round]")].map((e) => e.textContent?.trim());
    expect(heads).toHaveLength(2);
    expect(heads[0]).toMatch(/^第 1 輪/);
    expect(heads[1]).toMatch(/^第 2 輪/);
    // 停在關卡：最後一步是第 2 輪的風險說明，預設展開的只有它。
    expect(host.querySelectorAll("[data-stepper-body]")).toHaveLength(1);
    const risk = [...host.querySelectorAll<HTMLElement>("[data-stepper-title]")].filter((e) => e.textContent === "程式檢查結果");
    expect(risk).toHaveLength(2);
    const bodies = [...host.querySelectorAll('[data-stepper-body]')].filter((b) => b.querySelector('[data-block="pr-line"]'));
    expect(bodies).toHaveLength(1);
    const line = bodies[0]!.querySelector('[data-block="pr-line"]')!;
    expect(line.textContent).toBe("看 diff");
    const a = line.querySelector("a")!;
    expect(a.getAttribute("href")).toBe("https://github.com/seed-owner/example/pull/900/files");
    expect(a.getAttribute("target")).toBe("_blank");
    expect(bodies[0]!.textContent).toContain("新的風險說明");
    expect(host.textContent).not.toContain("舊的風險說明");
    expect(host.querySelector("pre.diff")).toBeNull();
    expect(byLabel(host, "送出評論")).toBeUndefined();
  });

  it("停在審查關卡：風險說明展開、底部有按鈕、沒有「決定」那一步；沒有底部列", async () => {
    const t = atBox("審查關卡", { pulls: [pull({ rounds, risk_note: rounds[0]!.risk_note })] });
    const host = await mount(t, {}, "review");
    const titles = [...host.querySelectorAll("[data-stepper-title]")].map((e) => e.textContent);
    expect(titles.at(-1)).toBe("程式檢查結果");
    expect(titles).not.toContain("決定");
    const body = host.querySelector('[data-stepper-body]');
    expect(body?.querySelector('[data-block="review-decide"]')).not.toBeNull();
    expect(body?.querySelector('[data-block="pr-line"]')).not.toBeNull();
    expect(host.querySelector('[data-block="action-dock"]')).toBeNull();
  });

  it("請求預算：沒有目前的執行紀錄步驟時，不打單輪紀錄的路由", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ runs: [] }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const t = atBox("審查關卡", { pulls: [pull({ rounds, risk_note: rounds[0]!.risk_note })] });
    await mount(t, {}, "review");
    const urls = fetchMock.mock.calls.map((c) => String((c as unknown[])[0]));
    expect(urls.filter((u) => /\/api\/tasks\/\d+\/runs\/\d+/.test(u))).toHaveLength(0);
  });

  it("決定過的：寫誰決定了什麼", async () => {
    const decisions: Decision[] = [{ station: "review", at: "2026-01-03T00:00:00Z", what: "q", result: "退回了", who: "owner" }];
    const t = atBox("驗證關卡", { pulls: [pull()], decisions });
    const host = document.createElement("div");
    document.body.append(host);
    root = createTestRoot(host);
    await act(async () => root.render(<Providers><ReviewDecided task={t} /></Providers>));
    expect(host.querySelector('[data-part="review-decided"]')?.textContent).toContain("退回了");
  });

  it("中欄「決定」：代決定寫代你決定、代你合併，結論空的不畫那一行", async () => {
    const decisions: Decision[] = [{ station: "review", at: "2026-01-03T00:00:00Z", what: "q", result: "", who: "proxy", action: "決定" }];
    const verify: Decision = { station: "verify", at: "2026-01-03T01:00:00Z", what: "q", result: "", who: "proxy", action: "合併" };
    const host = document.createElement("div");
    document.body.append(host);
    root = createTestRoot(host);
    await act(async () =>
      root.render(
        <Providers>
          <ReviewDecided task={atBox("驗證關卡", { pulls: [pull()], decisions })} />
          <VerifyDecided decision={verify} />
        </Providers>,
      ),
    );
    expect(host.querySelector('[data-part="review-decided"] .decided-meta')?.textContent).toContain("代你決定");
    expect(host.querySelector('[data-part="verify-decided"] .decided-meta')?.textContent).toContain("代你合併");
    expect(host.querySelector(".decided-result")).toBeNull();
  });
});

describe("驗證站", () => {
  const rounds = [
    { commit: "bbbbbbb", risk_note: null, evidence: note("新證據", "bbbbbbb", "2026-01-02T00:00:00Z"), evidence_valid: true },
    { commit: "aaaaaaa", risk_note: null, evidence: note("舊證據", "aaaaaaa", "2026-01-01T00:00:00Z"), evidence_valid: false },
  ];

  const index = { files: [{ name: "shot.png", kind: "image" }, { name: "plan/design.png", kind: "image" }] };

  const evidenceTitles = (host: Element): HTMLElement[] =>
    [...host.querySelectorAll<HTMLElement>("[data-stepper-title]")].filter((e) => e.textContent === "證據");
  const evidenceBodies = (host: Element): Element[] =>
    [...host.querySelectorAll("[data-stepper-body]")].filter((b) => b.querySelector('[data-block="pr-line"]'));

  // a 在 b 前面
  const before = (a: Element, b: Element): boolean => Boolean(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  // 一輪證據裡由上到下：一行 PR、全文、其他截圖與錄影，全文前面沒有縮圖
  const expectOrder = (body: Element): void => {
    const line = body.querySelector('[data-block="pr-line"]')!;
    const text = body.querySelector(".text")!;
    const others = body.querySelector('[data-block="verify-thumbs"]')!;
    expect(before(line, text)).toBe(true);
    expect(before(text, others)).toBe(true);
    expect([...body.querySelectorAll(".ul-thumbs")].every((t) => before(text, t))).toBe(true);
  };

  it("兩輪都標第 N 輪；停在關卡只展開「決定」；證據展開依序是一行 PR、全文、其他截圖與錄影；舊輪不請求證據檔", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify(index), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const t = atBox("驗證關卡", { pulls: [pull({ rounds, evidence: rounds[0]!.evidence, evidence_valid: true })] });
    const host = await mount(t, {}, "verify");
    const heads = [...host.querySelectorAll("[data-stepper-round]")].map((e) => e.textContent?.trim().slice(0, 5));
    expect(heads).toEqual(["第 1 輪", "第 2 輪"]);
    // 停在關卡：最後一步是證據，預設展開，按鈕在它底部，沒有「決定」那一步
    expect(host.querySelectorAll("[data-stepper-body]")).toHaveLength(1);
    const titles = evidenceTitles(host);
    expect(titles).toHaveLength(2);
    expect([...host.querySelectorAll("[data-stepper-title]")].some((e) => e.textContent === "決定")).toBe(false);
    const [cur] = evidenceBodies(host);
    const line = cur!.querySelector('[data-block="pr-line"]')!;
    expect(line.textContent).toBe("看 diff");
    expect(cur!.textContent).toContain("新證據");
    // 展開第 1 輪的證據：多一次請求，網址帶那一輪的 commit
    await act(async () => titles[0]!.click());
    const old = evidenceBodies(host).find((b) => b.textContent?.includes("舊證據"))!;
    // 舊的輪次同樣的順序
    expectOrder(old);
    expectOrder(evidenceBodies(host).find((b) => b.textContent?.includes("新證據"))!);
    const urls = fetchMock.mock.calls.map((c) => String((c as unknown[])[0])).filter((u) => u.includes("evidence-index"));
    expect(urls).toEqual(["/api/pulls/900/evidence-index", "/api/pulls/900/evidence-index?commit=aaaaaaa"]);
  });

  it("兩個 PR：每一個 PR 那一段各自是全文在前、其他截圖與錄影在後，用到的各算各的", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(index), { status: 200 })));
    const one = note("第一個 PR 的證據\n\n![圖](shot.png)", "bbbbbbb", "2026-01-02T00:00:00Z");
    const two = note("第二個 PR 的證據", "ccccccc", "2026-01-03T00:00:00Z");
    const t = atBox("驗證關卡", {
      pulls: [
        pull({ rounds: [{ commit: "bbbbbbb", risk_note: null, evidence: one, evidence_valid: true }], evidence: one, evidence_valid: true }),
        pull({
          number: 901,
          head_sha: "ccccccc",
          rounds: [{ commit: "ccccccc", risk_note: null, evidence: two, evidence_valid: true }],
          evidence: two,
          evidence_valid: true,
        }),
      ],
    });
    const host = await mount(t, {}, "verify");
    // 停在關卡只展開最後一步；另一個 PR 那一輪點開
    await act(async () => evidenceTitles(host)[0]!.click());
    const bodies = evidenceBodies(host);
    expect(bodies).toHaveLength(2);
    for (const body of bodies) expectOrder(body);
    const summaries = bodies.map((b) => b.querySelector('[data-block="verify-thumbs"] summary')!.textContent);
    expect(summaries).toEqual(["其他截圖與錄影（1）", "其他截圖與錄影（2）"]);
  });

  it("最新一輪：文章用到的不列在其他截圖與錄影裡", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(index), { status: 200 })));
    const ev = note("新證據\n\n![圖](shot.png)", "bbbbbbb", "2026-01-02T00:00:00Z");
    const t = atBox("驗證關卡", {
      pulls: [pull({ rounds: [{ commit: "bbbbbbb", risk_note: null, evidence: ev, evidence_valid: true }], evidence: ev, evidence_valid: true })],
    });
    const host = await mount(t, {}, "verify");
    const [cur] = evidenceBodies(host);
    const others = cur!.querySelector('[data-block="verify-thumbs"]')!;
    expect(others.querySelector("summary")!.textContent).toBe("其他截圖與錄影（1）");
    expect([...others.querySelectorAll("button.ul-thumb")].map((b) => b.getAttribute("aria-label"))).toEqual(["截圖：plan/design.png"]);
  });

  it("舊輪收合再展開不再請求；舊輪空清單寫檔案沒有留下來；取列表失敗只剩文字說明", async () => {
    const fetchMock = vi.fn(async (u: unknown) =>
      String(u).includes("commit=")
        ? new Response(JSON.stringify({ files: [] }), { status: 200 })
        : new Response(JSON.stringify(index), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const t = atBox("驗證關卡", { pulls: [pull({ rounds, evidence: rounds[0]!.evidence, evidence_valid: true })] });
    const host = await mount(t, {}, "verify");
    const count = (): number => fetchMock.mock.calls.filter((c) => String((c as unknown[])[0]).includes("commit=")).length;
    expect(count()).toBe(0);
    await act(async () => evidenceTitles(host)[0]!.click());
    expect(count()).toBe(1);
    const old = evidenceBodies(host).find((b) => b.textContent?.includes("舊證據"))!;
    expect(old.querySelector(".evidence-missing")?.textContent).toContain("檔案沒有留下來");
    await act(async () => evidenceTitles(host)[0]!.click());
    await act(async () => evidenceTitles(host)[0]!.click());
    expect(evidenceBodies(host).some((b) => b.textContent?.includes("舊證據"))).toBe(true);
    expect(count()).toBe(1);
  });

  it("舊輪取列表失敗：只剩文字說明，沒有縮圖也沒有「檔案沒有留下來」", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (u: unknown) =>
        String(u).includes("commit=") ? new Response("x", { status: 502 }) : new Response(JSON.stringify(index), { status: 200 }),
      ),
    );
    const t = atBox("驗證關卡", { pulls: [pull({ rounds, evidence: rounds[0]!.evidence, evidence_valid: true })] });
    const host = await mount(t, {}, "verify");
    await act(async () => evidenceTitles(host)[0]!.click());
    const old = evidenceBodies(host).find((b) => b.textContent?.includes("舊證據"))!;
    expect(old.querySelector('[data-block="verify-thumbs"]')).toBeNull();
    expect(old.querySelector(".evidence-missing")).toBeNull();
  });

  it("證據全文在前，其他截圖與錄影在後、預設收合；清單裡的方案圖也列，點縮圖開燈箱", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(index), { status: 200 })));
    const t = atBox("驗證關卡", { pulls: [pull({ rounds, evidence: rounds[0]!.evidence, evidence_valid: true })] });
    const host = await mount(t, {}, "verify");
    const [cur] = evidenceBodies(host);
    const thumbs = cur!.querySelector('[data-block="verify-thumbs"]');
    const text = cur!.querySelector(".text");
    expect(thumbs).not.toBeNull();
    expect(before(text!, thumbs!)).toBe(true);
    expect((thumbs as HTMLDetailsElement).open).toBe(false);
    // 決定按鈕照舊在最後
    expect(before(thumbs!, cur!.querySelector('[data-block="verify-decide"]')!)).toBe(true);
    const cells = [...thumbs!.querySelectorAll("button.ul-thumb")];
    expect(cells.map((b) => b.getAttribute("aria-label"))).toEqual(["截圖：shot.png", "截圖：plan/design.png"]);
    await act(async () => {
      (cells[1] as HTMLElement).click();
    });
    expect(document.body.querySelector('[role="dialog"]')?.getAttribute("aria-label")).toContain("證據");
  });

  it("沒有檔案：寫檔案沒有留下來", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ files: [] }), { status: 200 })));
    const t = atBox("驗證關卡", { pulls: [pull({ rounds, evidence: rounds[0]!.evidence, evidence_valid: true })] });
    const host = await mount(t, {}, "verify");
    await act(async () => evidenceTitles(host)[0]!.click());
    const old = evidenceBodies(host).find((b) => b.textContent?.includes("舊證據"))!;
    expect(old.querySelector(".evidence-missing")?.textContent).toContain("檔案沒有留下來");
  });

  it("停在關卡：「決定」展開有合併與退回，沒有底部列；不在等你決定時沒有", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(index), { status: 200 })));
    const ev = note("新證據", "bbbbbbb", "2026-01-02T00:00:00Z");
    const t = atBox("驗證關卡", {
      pulls: [pull({ rounds, evidence: ev, evidence_valid: true })],
      status_labels: ["fac-evidence"],
      line: { ...atBox("驗證關卡").line!, previous_state: "fac-in-pr", anomaly: false } as never,
    });
    const host = await mount(t, {}, "verify");
    expect(host.querySelector('[data-block="action-dock"]')).toBeNull();
    const decide = host.querySelector('[data-block="verify-decide"]')!;
    expect(buttons(decide).some((b) => b.includes("合併"))).toBe(true);
    expect(buttons(decide)).toContain("退回");
    // 平常沒有原因欄，按「退回」才有
    expect(decide.querySelector('textarea[aria-label="退回原因"]')).toBeNull();
    expect(decide.querySelector('[data-sticky="bottom"][data-rule="1px"]')).not.toBeNull();
    await act(async () => [...decide.querySelectorAll("button")].find((b) => b.textContent === "退回")!.click());
    expect(decide.querySelector('textarea[aria-label="退回原因"]')).not.toBeNull();
    await act(async () => root.unmount());
    document.body.innerHTML = "";
    const other = await mount(t, {}, "triage");
    expect(other.querySelector('[data-block="action-dock"]')).toBeNull();
  });

  it("請求預算：沒有目前的執行紀錄步驟時，不打單輪紀錄的路由；證據清單一個 PR 最多 1 次", async () => {
    const fetchMock = vi.fn(async (u: unknown) =>
      new Response(String(u).includes("evidence-index") ? JSON.stringify(index) : JSON.stringify({ runs: [] }), { status: 200 }),
    );
    vi.stubGlobal("fetch", fetchMock);
    const t = atBox("驗證關卡", { pulls: [pull({ rounds, evidence: rounds[0]!.evidence, evidence_valid: true })] });
    const host = await mount(t, {}, "verify");
    await act(async () => evidenceTitles(host)[1]!.click());
    await act(async () => evidenceTitles(host)[0]!.click());
    const urls = fetchMock.mock.calls.map((c) => String((c as unknown[])[0]));
    expect(urls.filter((u) => /\/api\/tasks\/\d+\/runs\/\d+/.test(u))).toHaveLength(0);
    // 載入時只打最新一輪；展開一個舊輪多一次；再展開不重請求
    expect(urls.filter((u) => u.includes("evidence-index"))).toHaveLength(2);
    expect(urls.filter((u) => u.includes("commit="))).toHaveLength(1);
    await act(async () => evidenceTitles(host)[0]!.click());
    await act(async () => evidenceTitles(host)[0]!.click());
    const after = fetchMock.mock.calls.map((c) => String((c as unknown[])[0]));
    expect(after.filter((u) => u.includes("evidence-index"))).toHaveLength(2);
    expect(urls.length).toBeLessThanOrEqual(10);
  });

  it("沒有證據：不畫合併，寫「沒有證據，不能合併」", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ files: [] }), { status: 200 })));
    // 另一個開著的 PR 有證據，才會有「決定」那一步；沒有證據的那個 PR 寫不能合併。
    const t = atBox("驗證關卡", {
      pulls: [pull({ rounds, evidence: rounds[0]!.evidence, evidence_valid: true }), pull({ number: 901, head_sha: "ccccccc" })],
      status_labels: ["fac-evidence"],
      line: { ...atBox("驗證關卡").line!, previous_state: "fac-in-pr", anomaly: false } as never,
    });
    const host = await mount(t, {}, "verify");
    const decide = host.querySelector('[data-block="verify-decide"]')!;
    expect(decide.textContent).toContain("PR #901：沒有證據，不能合併");
    expect(buttons(decide).filter((b) => b.includes("合併"))).toHaveLength(1);
  });
});

describe("底部動作列", () => {
  it("只在選中的站就是等你決定的那一站才出現；看別的站沒有", async () => {
    // 審查站與驗證站的決定都在 stepper 裡（task-stepper-review、task-verify-stepper），兩站都沒有底部列。
    const ev = note("新證據", "bbbbbbb", "2026-01-02T00:00:00Z");
    const t = atBox("驗證關卡", { pulls: [pull({ evidence: ev, evidence_valid: true })] });
    const verifyHost = await mount(t, {}, "verify");
    expect(verifyHost.querySelector('[data-block="action-dock"]')).toBeNull();
    expect(verifyHost.querySelector('[data-block="verify-decide"]')).not.toBeNull();
    await act(async () => root.unmount());
    document.body.innerHTML = "";
    const other = await mount(t, {}, "triage");
    expect(other.querySelector('[data-block="action-dock"]')).toBeNull();
  });

  it("驗證站與右欄都沒有「其他動作」", async () => {
    const t = atBox("驗證關卡", { pulls: [pull()] });
    const host = await mount(t, {}, "verify");
    expect(host.querySelector('[data-block="other-actions"]')).toBeNull();
    expect(host.querySelector('[data-info="actions"]')).toBeNull();
  });

  it("按鈕集合與舊的「目前」完全相同，沒有新增", async () => {
    const { Now } = await import("../detail/Now.tsx");
    // 審查站的底部改成看過了與退回（task-middle-column 6.6），這一條改看驗證站。
    const t = atBox("驗證關卡", { pulls: [pull()] });
    const spec: SpecState = { phase: "idle" };
    const hostNow = document.createElement("div");
    const hostDock = document.createElement("div");
    document.body.append(hostNow, hostDock);
    const a = createTestRoot(hostNow);
    const b = createTestRoot(hostDock);
    await act(async () => {
      a.render(<Providers><Now task={t} spec={spec} onSpecDone={() => {}} /></Providers>);
      b.render(<Providers><ActionDock task={t} spec={spec} onSpecDone={() => {}} /></Providers>);
    });
    expect(buttons(hostDock)).toEqual(buttons(hostNow));
  });

  it("固定在畫面底部的樣式在", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");
    expect(css).toMatch(/\.action-dock\s*\{[^}]*position:\s*sticky;[^}]*bottom:\s*0/);
  });

  it("等決定時固定列帶 data-flow，審查與驗證關卡不帶", async () => {
    const dockOf = async (box: Parameters<typeof atBox>[0]): Promise<Element | null> => {
      const t = atBox(box, { pulls: [pull()], ...gateLabel(box) });
      const h = document.createElement("div");
      document.body.append(h);
      const r = createTestRoot(h);
      await act(async () => {
        r.render(<Providers><ActionDock task={t} /></Providers>);
      });
      const d = h.querySelector(".action-dock, [data-block='return-bar']");
      await act(async () => r.unmount());
      return d;
    };
    for (const box of ["待補充", "待裁決"] as const) {
      expect((await dockOf(box))?.getAttribute("data-flow")).toBe("true");
    }
    // 審查與驗證是 ReturnBar：自己貼底，不是 action-dock，也不帶 data-flow
    for (const box of ["審查關卡", "驗證關卡"] as const) {
      const d = await dockOf(box);
      expect(d).not.toBeNull();
      expect(d?.getAttribute("data-sticky")).toBe("bottom");
      expect(d?.hasAttribute("data-flow")).toBe(false);
    }
  });

  it("等決定的固定列不貼底，回答列與既有固定列仍貼底", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");
    expect(css).toMatch(/\.action-dock\[data-flow="true"\]\s*\{[^}]*position:\s*static/);
    expect(css).toMatch(/\.answer-bar\s*\{[^}]*position:\s*sticky;[^}]*bottom:\s*0/);
    expect(css).toMatch(/\.action-dock\s*\{[^}]*position:\s*sticky;[^}]*bottom:\s*0/);
  });

  it("待裁決、待補充的線在中欄框裡左右碰到框，1px", async () => {
    const { readFileSync } = await import("node:fs");
    const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");
    const rule = (sel: string): string => {
      const m = css.match(new RegExp(`${sel}\\s*\\{([^}]*)\\}`));
      expect(m, sel).not.toBeNull();
      return m?.[1] ?? "";
    };
    // 兩個選擇器同一條規則，所以兩條都吃到同樣的線
    {
      const body = rule('\\.three-col-mid \\.answer-bar,\\s*\\.three-col-mid \\.action-dock\\[data-flow="true"\\]');
      expect(body).toMatch(/border-top:\s*1px solid/);
      expect(body).toMatch(/margin-left:\s*calc\(-1 \* var\(--three-col-mid-pad\)\)/);
      expect(body).toMatch(/margin-right:\s*calc\(-1 \* var\(--three-col-mid-pad\)\)/);
      expect(body).toMatch(/padding-left:\s*calc\(var\(--three-col-mid-pad\)\s*\+\s*12px\)/);
    }
    expect(rule("\\.three-col-mid")).toMatch(/--three-col-mid-pad:\s*12px/);
  });

  it("前端這幾支不含 token，也不寫 localStorage", async () => {
    const { readFileSync } = await import("node:fs");
    for (const f of ["ActionDock", "Who", "Ask", "stations/Spec", "stations/Review", "stations/Verify"]) {
      const src = readFileSync(join(ROOT, "src/web/task", `${f}.tsx`), "utf8");
      expect(src).not.toMatch(/localStorage|sessionStorage|Authorization|token/i);
    }
  });
});

// 退回要填原因的鎖定（decide-bottom-bar 3.1）。
describe("退回要先填原因", () => {
  const click = async (el: Element): Promise<void> => {
    await act(async () => {
      (el as HTMLElement).click();
    });
  };
  const type = async (ta: HTMLTextAreaElement, v: string): Promise<void> => {
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(ta, v);
      ta.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };
  const byText = (host: Element, t: string): HTMLButtonElement | undefined =>
    [...host.querySelectorAll("button")].find((b) => b.textContent === t);

  it("規格站：沒按退回看不到原因欄、也沒有送出鈕", async () => {
    const host = await mount(atBox("規格關卡"), { spec: { phase: "loaded", feature: feature() } }, "spec");
    expect(host.querySelector("textarea")).toBeNull();
    expect(byText(host, "送出退回")).toBeUndefined();
  });

  it("規格站：原因空白或只有空白不能送出，有字才能", async () => {
    const host = await mount(atBox("規格關卡"), { spec: { phase: "loaded", feature: feature() } }, "spec");
    await click(byText(host, "退回")!);
    const ta = host.querySelector("textarea")!;
    expect(byText(host, "送出退回")!.disabled).toBe(true);
    await type(ta, "   \n ");
    expect(byText(host, "送出退回")!.disabled).toBe(true);
    await type(ta, "範圍太大");
    expect(byText(host, "送出退回")!.disabled).toBe(false);
  });

  it("任務頁上所有有「退回」字樣的按鈕都在清單裡；新增一顆會在這裡紅，要先補原因的斷言", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ files: [] }), { status: 200 })));
    // 規格站的「退回」「送出退回」由上面兩條斷言要原因。「從 X 退回 Y」是退回上一個標籤，
    // 不是對一份產出打回重做，設計明定不帶原因欄（design.md 第 11 節）。
    const known = (s: string): boolean => s === "退回" || s === "送出退回" || /^從 \S+ 退回 \S+$/.test(s);
    const cases: [string, string, Partial<Parameters<typeof TaskPage>[0]>][] = [
      ["規格關卡", "spec", { spec: { phase: "loaded", feature: feature() } }],
      ["審查關卡", "review", {}],
      ["驗證關卡", "verify", {}],
    ];
    for (const [box, station, extra] of cases) {
      const t = atBox(box, { pulls: [pull({ risk_note: note("x", "bbbbbbb", "2026-01-02T00:00:00Z") })] });
      const host = await mount(t, extra, station);
      // 規格站另外按開原因欄，讓「送出退回」也進到清單。
      const open = byText(host, "退回");
      if (station === "spec") await click(open!);
      const found = [...host.querySelectorAll("button")].map((b) => b.textContent ?? "").filter((s) => s.includes("退回"));
      for (const s of found) expect(known(s), `${station} 站有一顆沒有要求原因斷言的退回按鈕：${s}`).toBe(true);
      if (station === "review") expect(found).toEqual([]);
      await act(async () => root.unmount());
      document.body.innerHTML = "";
    }
  });
});

describe("Who", () => {
  const render = async (who: "auto" | "owner" | "unknown"): Promise<HTMLElement> => {
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => createTestRoot(host).render(<Who who={who} />));
    return host;
  };

  it("自動：寫自動，沒有頭像", async () => {
    const host = await render("auto");
    expect(host.textContent).toContain("自動");
    expect(host.querySelector("img")).toBeNull();
  });

  it("廠主：寫「你」，不寫帳號或組織名稱，沒有頭像", async () => {
    const host = await render("owner");
    expect(host.textContent).toBe("誰決定的：你");
    expect(host.querySelector("img")).toBeNull();
  });

  it("不知道：照寫，沒有頭像", async () => {
    const host = await render("unknown");
    expect(host.textContent).toContain("不知道");
    expect(host.querySelector("img")).toBeNull();
  });
});
