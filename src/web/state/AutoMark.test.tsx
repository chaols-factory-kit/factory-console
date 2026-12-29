// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { GateSettings, Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { Header } from "../decide/Header.tsx";
import { MobileHome } from "../mobile/MobileHome.tsx";
import { Providers } from "../Providers.tsx";
import { GateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { StatusRow } from "../standing/StatusRow.tsx";
import { WaitingList } from "../standing/WaitingList.tsx";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { anomalyWaitingItems } from "../../server/line/waiting.ts";
import { anomalyNote, HANDLING_NAME, HandlingNote, noteText, SECTIONS } from "./AutoMark.tsx";

const NOW = "2026-01-10T12:00:00Z";
const settings = {
  status: "ok",
  gates: [],
  presets: [],
  cells: { requirements: "stop", design: "auto", tasks: "stop", review: "stop", verify: "auto" },
  reviewed_label: "fac-gate-reviewed",
} as unknown as GateSettings;

const LONG = "很長的標題".repeat(20);

function task(n: number, cell: "design" | "requirements", title = `任務 ${n}`): Task {
  return {
    number: n,
    title,
    body: "",
    state: "open",
    status_labels: [],
    gate_labels: [],
    kind_labels: [],
    line: { waiting: ["核准"], edges: [], waiting_items: [{ kind: "spec-gate", text: "核准", gate: cell, cell }] },
    label_events: [],
    place: { box: "規格關卡", state: "waiting", since: "2026-01-09T00:00:00Z" },
    pulls: [],
    severity: deriveSeverity(["fac-sev-normal"]),
  } as unknown as Task;
}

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
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  document.head.innerHTML = "";
});

async function mount(node: ReactNode): Promise<HTMLElement> {
  vi.stubGlobal("fetch", vi.fn(async () => new Response("[]", { status: 200 })));
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <GateSettingsContext.Provider value={settings}>{node}</GateSettingsContext.Provider>
      </Providers>,
    );
  });
  return host;
}

function parked(n: number): Task {
  return { ...task(n, "design"), status_labels: ["fac-needs-decision"], body: "先放著，等廠主說開始。\n其他", line: { waiting: ["待裁決"], edges: [], waiting_items: [] } } as unknown as Task;
}

describe("HandlingNote", () => {
  it("auto 寫停在哪一關，等派工", async () => {
    const host = await mount(<HandlingNote handling="auto" gate="設計" />);
    expect(host.textContent).toContain("停在設計，等派工");
    expect(host.querySelectorAll("[data-auto-mark]")).toHaveLength(1);
  });

  it("parked 什麼都不畫", async () => {
    const host = await mount(<HandlingNote handling="parked" />);
    expect(host.textContent).toBe("");
    expect(host.querySelector("[data-handling-note]")).toBeNull();
  });

  it("owner 寫要做什麼", async () => {
    const host = await mount(<HandlingNote handling="owner" what="回答分辨站的提問" />);
    expect(host.textContent).toBe("回答分辨站的提問");
    expect(host.querySelector('[data-handling-note="owner"]')).not.toBeNull();
  });

  it("三段名字一處定義", () => {
    expect(HANDLING_NAME).toEqual({ owner: "親自決定", parked: "待開工", auto: "自動" });
    expect(SECTIONS.map((s) => s.title)).toEqual(["親自決定", "待開工", "自動"]);
  });
});

describe("noteText（design 6.1 表，每一列）", () => {
  const withLabels = (labels: string[]): Task => ({ ...task(1, "design"), status_labels: labels, line: { waiting: [], edges: [], waiting_items: [] } }) as unknown as Task;
  const withWaiting = (text: string): Task => ({ ...withLabels([]), line: { waiting: [text], edges: [], waiting_items: [{ kind: "other", text }] } }) as unknown as Task;

  it("fac-needs-info", () => expect(noteText(withLabels(["fac-needs-info"])).what).toBe("回答分辨站的提問"));
  it("fac-needs-decision", () => expect(noteText(withLabels(["fac-needs-decision"])).what).toBe("決定要做還是不做"));
  it("fac-wont-do", () => expect(noteText(withLabels(["fac-wont-do"])).what).toBe("確認不做，關掉任務"));
  it("fac-evidence", () => expect(noteText(withLabels(["fac-evidence"])).what).toBe("看證據，合併或退回"));
  it("規格三道", () => {
    expect(noteText(task(1, "requirements")).what).toBe("看需求，核准或退回");
    expect(noteText(task(1, "design")).what).toBe("看設計，核准或退回");
    const tasks = task(1, "design");
    tasks.line.waiting_items = [{ kind: "spec-gate", text: "核准", gate: "tasks", cell: "tasks" }];
    expect(noteText(tasks).what).toBe("看拆任務，核准或退回");
  });
  it("fac-review-flagged", () => expect(noteText(withLabels(["fac-review-flagged"])).what).toBe("看程式檢查結果，決定要不要往下走"));
  it("異常三句", () => {
    expect(noteText(withWaiting("異常：多狀態（同時帶兩個以上狀態標籤）")).what).toBe("同時帶兩個以上狀態標籤");
    expect(noteText(withWaiting("異常：多PR（對到兩個以上的 PR）")).what).toBe("對到兩個以上的 PR");
    expect(noteText(withWaiting("異常：例外（狀態標籤不在派工表裡）")).what).toBe("狀態標籤不在派工表裡");
  });
  it("異常三句：server 產的整句取出括號裡的字，不留整句", () => {
    const multi = anomalyWaitingItems(["a", "b"], 0, []).map((i) => i.text);
    const pr = anomalyWaitingItems(["a"], 2, []).map((i) => i.text);
    const other = anomalyWaitingItems([], 0, []).map((i) => i.text);
    for (const s of [...multi, ...pr, ...other]) {
      const note = anomalyNote(s);
      expect(note).toBe(s.slice(s.indexOf("（") + 1, s.lastIndexOf("）")));
      expect(note).not.toContain("異常：");
    }
  });
  it("開頭是「異常：」而形狀對不上時顯示整句；不是異常句不處理", () => {
    expect(anomalyNote("異常：沒有括號")).toBe("異常：沒有括號");
    expect(anomalyNote("異常：空括號（）")).toBe("異常：空括號（）");
    expect(anomalyNote("等審查")).toBeUndefined();
    expect(noteText(withWaiting("異常：沒有括號")).what).toBe("異常：沒有括號");
  });
  it("保底", () => {
    expect(noteText(withLabels([])).what).toBe("在規格關卡等你");
    expect(noteText({ ...withLabels([]), place: undefined } as unknown as Task).what).toBe("要你處理");
  });
  it("auto 的關卡名五種", () => {
    for (const [cell, name] of [["requirements", "需求"], ["design", "設計"], ["tasks", "拆任務"], ["review", "審查"], ["verify", "驗證"]] as const) {
      const t = withLabels([]);
      t.line.waiting_items = [{ kind: "other", text: "x", cell }];
      expect(noteText(t).gate).toBe(name);
    }
  });
  it("標籤優先於規格關卡", () => {
    expect(noteText({ ...task(1, "design"), status_labels: ["fac-needs-info"] } as Task).what).toBe("回答分辨站的提問");
  });
});

describe("noteText：派工停手", () => {
  const stopped = (reason: string | null): Task =>
    ({ ...task(1, "design"), status_labels: ["fac-evidence"], dispatch_stopped: { at: NOW, reason } }) as Task;
  it("有理由寫理由", () => expect(noteText(stopped("驗證站兩次比對不一致")).what).toBe("驗證站兩次比對不一致"));
  it("沒有理由寫「派工停手，等你」", () => expect(noteText(stopped(null)).what).toBe("派工停手，等你"));
  it("沒有該欄位照舊", () => expect(noteText({ ...task(1, "design"), status_labels: ["fac-evidence"] } as Task).what).toBe("看證據，合併或退回"));
  it("有 merged_at 不用停手理由", () => {
    const t = { ...stopped("驗證站兩次比對不一致"), dispatch_stopped: { at: NOW, reason: "驗證站兩次比對不一致", merged_at: NOW } } as Task;
    expect(noteText(t, "auto").what).toBe("看證據，合併或退回");
  });
});

describe("舊字掃描", () => {
  it("src/web 非測試檔、CONTEXT.md、seed-verify.mjs 沒有舊字", async () => {
    const { readdirSync, readFileSync, statSync } = await import("node:fs");
    const { join } = await import("node:path");
    const files: string[] = [];
    const walk = (d: string): void => {
      for (const n of readdirSync(d)) {
        const p = join(d, n);
        if (statSync(p).isDirectory()) walk(p);
        else if (!/\.test\.[tj]sx?$/.test(n)) files.push(p);
      }
    };
    walk(join(process.cwd(), "src/web"));
    files.push(join(process.cwd(), "CONTEXT.md"), join(process.cwd(), "scripts/seed-verify.mjs"));
    const old = ["要你介入", "代處理", "等你說開始", "不用管"];
    const hits = files.flatMap((f) => {
      const text = readFileSync(f, "utf8");
      return old.filter((w) => text.includes(w)).map((w) => `${f}: ${w}`);
    });
    expect(hits).toEqual([]);
  });
});

describe("三處分三段", () => {
  const tasks = [task(1, "requirements"), parked(3), task(2, "design")];
  const titles = (host: HTMLElement): string[] => [...host.querySelectorAll('[role="tab"]')].map((e) => e.textContent ?? "");
  const tab = (host: HTMLElement, i: number): HTMLElement => host.querySelectorAll<HTMLElement>('[role="tab"]')[i]!;
  async function click(el: HTMLElement): Promise<void> {
    await act(async () => {
      el.dispatchEvent(new MouseEvent("click", { bubbles: true }));
    });
  }

  it("待決定那一區：三個 tab 與筆數，預設親自決定，點了只列那一段", async () => {
    const host = await mount(<WaitingList tasks={tasks} now={NOW} />);
    expect(titles(host)).toEqual(["親自決定 1", "待開工 1", "自動 1"]);
    expect(host.querySelectorAll("[data-handling-section]")).toHaveLength(0);
    const of = (): (string | null)[] => [...host.querySelectorAll(".waiting-card")].map((c) => c.getAttribute("data-handling-of"));
    expect(of()).toEqual(["owner"]);
    await click(tab(host, 1));
    expect(of()).toEqual(["parked"]);
    expect(host.querySelector(".waiting-card .waiting-what")).toBeNull();
    await click(tab(host, 2));
    expect(of()).toEqual(["auto"]);
    expect(host.querySelector(".waiting-card")!.textContent).toContain("停在設計，等派工");
  });

  it("某一段 0 筆時 tab 與筆數 0 仍在，選中那段寫「0 筆」", async () => {
    const host = await mount(<WaitingList tasks={[task(2, "design")]} now={NOW} />);
    expect(titles(host)).toEqual(["親自決定 0", "待開工 0", "自動 1"]);
    expect(host.querySelector('[role="tabpanel"]')!.textContent).toBe("沒有任務");
  });

  it("三段合計 0 筆：只有「沒有」，沒有 tablist", async () => {
    const host = await mount(<WaitingList tasks={[]} now={NOW} />);
    expect(host.querySelector(".waiting-empty")?.textContent).toBe("沒有任務待決定");
    expect(host.querySelector('[role="tablist"]')).toBeNull();
    const m = await mount(<MobileHome tasks={[]} now={NOW} failure={null} specs={[]} />);
    expect(m.textContent).toContain("沒有任務待決定");
    expect(m.querySelector('[role="tablist"]')).toBeNull();
  });

  it("請求預算：渲染兩處、切換三個 tab、輪詢重畫三輪，fetch 次數不增加", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    const fetchMock = vi.fn(async () => new Response("[]", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const root = createTestRoot(host);
    const el = (ts: Task[]): ReactNode => (
      <Providers>
        <GateSettingsContext.Provider value={settings}>
          <WaitingList tasks={ts} now={NOW} />
          <MobileHome tasks={ts} now={NOW} failure={null} specs={[]} />
        </GateSettingsContext.Provider>
      </Providers>
    );
    await act(async () => {
      root.render(el(tasks));
    });
    const base = fetchMock.mock.calls.length;
    for (const el2 of host.querySelectorAll<HTMLElement>('[role="tab"]')) await click(el2);
    for (let i = 0; i < 3; i++) {
      await act(async () => {
        root.render(el([...tasks]));
      });
    }
    expect(fetchMock.mock.calls.length - base).toBe(0);
  });

  it("一百字標題下每一筆說明完整，待開工不畫說明", async () => {
    const host = await mount(<WaitingList tasks={[task(1, "requirements", LONG), parked(3)]} now={NOW} />);
    const notes = [...host.querySelectorAll<HTMLElement>(".waiting-card .handling-note")];
    expect(notes.map((n) => n.textContent)).toEqual(["看需求，核准或退回"]);
    expect(host.querySelector(".waiting-title")?.getAttribute("title")).toBe(LONG);
  });

  it("手機首頁同樣三段", async () => {
    const host = await mount(<MobileHome tasks={tasks} now={NOW} failure={null} specs={[]} />);
    expect(titles(host)).toEqual(["親自決定 1", "待開工 1", "自動 1"]);
    expect(host.querySelectorAll(".m-card")).toHaveLength(1);
    await click(tab(host, 1));
    expect(host.querySelectorAll(".m-card")).toHaveLength(1);
    expect(host.querySelector(".m-card [data-handling-note]")).toBeNull();
    await click(tab(host, 2));
    expect(host.querySelector(".m-card [data-auto-mark]")?.textContent).toContain("停在設計，等派工");
  });

  it("手機首頁 0 筆的 tab 也寫", async () => {
    const host = await mount(<MobileHome tasks={[parked(3)]} now={NOW} failure={null} specs={[]} />);
    expect(titles(host)).toEqual(["親自決定 0", "待開工 1", "自動 0"]);
  });

  it("待決定卡的輪播：自動短標，沒有圖示，親自決定不畫", async () => {
    const host = await mount(<StatusRow tasks={[task(2, "design")]} now={NOW} gaps={[]} />);
    const mark = host.querySelector('[data-cell="waiting"] .status-item [data-auto-mark]')!;
    expect(mark.textContent).toBe("自動");
    expect(mark.querySelector("svg")).toBeNull();
    const owner = await mount(<StatusRow tasks={[task(1, "requirements")]} now={NOW} gaps={[]} />);
    expect(owner.querySelector('[data-cell="waiting"] [data-auto-mark]')).toBeNull();
  });

  it("決定頁頭：關掉的任務不寫還在等的字", async () => {
    const closed = { ...task(2, "design"), state: "closed", place: null } as unknown as Task;
    const p = await mount(<Header task={closed} now={NOW} handling="auto" />);
    expect(p.textContent).not.toContain("等派工");
    expect(p.querySelector("[data-handling-note]")).toBeNull();
  });

  it("決定頁頭：種類與同一句", async () => {
    const p = await mount(<Header task={parked(3)} now={NOW} handling="parked" />);
    const head = p.querySelector("[data-block='decide-header']")!;
    expect(head.querySelector("[data-handling-kind]")?.textContent).toBe("待開工");
    expect(head.querySelector("[data-handling-note]")).toBeNull();
    document.body.innerHTML = "";
    const a = await mount(<Header task={task(2, "design")} now={NOW} handling="auto" />);
    expect(a.querySelector("[data-handling-kind]")?.textContent).toBe("自動");
    expect(a.textContent).toContain("停在設計，等派工");
    document.body.innerHTML = "";
    const o = await mount(<Header task={task(1, "requirements")} now={NOW} handling="owner" />);
    expect(o.querySelector("[data-handling-kind]")?.textContent).toBe("親自決定");
    expect(o.querySelector('[data-handling-note="owner"]')?.textContent).toBe("看需求，核准或退回");
  });
});

describe("長標題", () => {
  it("標記文字仍在 DOM，且標記不被縮（flex-shrink: 0）", async () => {
    const host = await mount(<StatusRow tasks={[task(2, "design", LONG)]} now={NOW} gaps={[]} />);
    const mark = host.querySelector<HTMLElement>("[data-auto-mark]")!;
    expect(mark.textContent).toContain("自動");
    // jsdom 不載入 styles.css：標記自己要帶 class，樣式表另由下面這條檢查。
    expect(mark.className).toContain("auto-mark");
  });

  it("styles.css 裡 .auto-mark 是 flex-shrink: 0 且不換行", async () => {
    const { readFileSync } = await import("node:fs");
    const { join } = await import("node:path");
    const css = readFileSync(join(process.cwd(), "src/web/styles.css"), "utf8");
    const block = /\.auto-mark\s*\{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(block).toMatch(/flex-shrink:\s*0|flex:\s*none/);
    expect(block).toMatch(/white-space:\s*nowrap/);
  });
});
