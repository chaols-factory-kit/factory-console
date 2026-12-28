// @vitest-environment jsdom
import { join, resolve } from "node:path";
import { act, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { WontDoActions, wontDoReason } from "./WontDo.tsx";
import type { Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { DispatchView } from "../dispatch/DispatchButton.tsx";
import { LineView } from "../line/LineView.tsx";
import { Home } from "../Home.tsx";
import { TestShell } from "../testing.tsx";
import { Merge, mergeBlockers } from "./Merge.tsx";
import { NewTask } from "./NewTask.tsx";
import { Review, riskCell } from "./Review.tsx";
import { clearSentDecisions } from "./sentDecision.ts";
import { returnTargetOf, stepBackOf } from "./StepBack.tsx";
import { Triage } from "./Triage.tsx";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const seedDir = join(ROOT, "seed");

async function loadSeedTasks(): Promise<Task[]> {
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
  const res = await app.request("/api/tasks", { headers: { Host: "127.0.0.1:4870" } });
  return ((await res.json()) as { tasks: Task[] }).tasks;
}

// 已送出的決定與按鈕鎖是模組層級的：上一條送出的不帶到下一條。
afterEach(() => clearSentDecisions());

const tasks = await loadSeedTasks();
const task = (n: number): Task => tasks.find((t) => t.number === n) as Task;
const render = (el: ReactNode): string => renderToStaticMarkup(<TestShell>{el}</TestShell>);
const panel = (n: number, station: string): string =>
  render(<LineView task={task(n)} initialSelected={station} />).split('class="station-panel"')[1] ?? "";
// Mantine 的按鈕裡面有子元素，取文字時把標籤拿掉。
const buttons = (html: string): string[] =>
  [...html.matchAll(/<button[^>]*>([\s\S]*?)<\/button>/g)].map((m) => (m[1] as string).replace(/<[^>]*>/g, ""));

describe("6.1 控件是 Mantine 的", () => {
  it("按鈕、輸入框、文字區、下拉都帶 Mantine 的 class", () => {
    const form = render(<NewTask />);
    expect(form).toContain("mantine-Button-root");
    expect(form).toContain("mantine-TextInput-input");
    expect(form).toContain("mantine-Textarea-input");
    expect(render(<LineView task={task(102)} initialSelected="分辨" />)).toContain("mantine-NativeSelect-input");
    expect(render(<Review pull={task(110).pulls[0]!} diff="" />)).toContain("mantine-Textarea-input");
    const dispatch = render(<DispatchView run={null} onRun={() => {}} />);
    expect(dispatch).toContain("mantine-Button-root");
  });
});

describe("7.3 退回上一個標籤", () => {
  it("剛開的任務沒有退回按鈕", () => {
    expect(stepBackOf(task(101))).toBeNull();
    expect(buttons(panel(101, "實作")).join("")).not.toContain("退回");
  });

  it("帶兩個狀態標籤的那筆沒有退回按鈕", () => {
    expect(stepBackOf(task(111))).toBeNull();
    for (const s of ["分辨", "實作", "審查", "驗證", "上線", "監控"]) {
      expect(buttons(panel(111, s)).join(""), s).not.toContain("退回");
    }
  });

  it("按鈕寫「從 X 退回 Y」，X 是現在的狀態標籤，Y 是上一個", () => {
    expect(stepBackOf(task(112))).toEqual({ from: "fac-ready", to: "fac-review-flagged" });
    expect(buttons(panel(112, "實作"))).toEqual(["從 fac-ready 退回 fac-review-flagged"]);
  });

  it("關掉的任務沒有退回按鈕", () => {
    expect(stepBackOf(task(113))).toBeNull();
  });

  it("returnTargetOf：驗證、審查回 fac-ready，其他回上一個，沒有狀態標籤回 null", () => {
    expect(returnTargetOf(task(110))).toEqual({ from: "fac-evidence", to: "fac-ready" });
    expect(returnTargetOf(task(401))).toEqual({ from: "fac-review-clean", to: "fac-ready" });
    expect(returnTargetOf(task(112))).toEqual({ from: "fac-ready", to: "fac-review-flagged" });
    expect(returnTargetOf(task(113))).toBeNull();
    expect(returnTargetOf(task(111))).toBeNull();
  });

  it("實作、上線、監控三站的資訊面板裡 button 只有退回那一顆", () => {
    for (const s of ["實作", "上線", "監控"]) {
      const b = buttons(panel(112, s));
      expect(b, s).toHaveLength(1);
      expect(b[0], s).toContain("退回");
    }
  });
});

describe("7.1 新任務與分辨", () => {
  it("首頁有開新任務的表單，表單裡沒有標籤欄位", () => {
    const html = render(<NewTask />);
    expect(html).toContain("開任務");
    expect(html).not.toContain("fac-");
  });

  it("fac-needs-info 的任務在分辨站旁顯示提問與回答", () => {
    const html = panel(104, "分辨");
    expect(html).toContain("分辨站的提問");
    expect(buttons(html)).toContain("送出回答");
  });

  it("提問有選項時畫每題單選，沒有選項時保留輸入框", () => {
    const withBody = (body: string): Task => {
      const t = structuredClone(task(104));
      t.line.stations = t.line.stations.map((s) =>
        s.station === "分辨" ? { ...s, comments: [{ ...(s.comments.at(-1) as Task["line"]["stations"][number]["comments"][number]), body }] } : s,
      );
      return t;
    };
    const asked = render(
      <Triage
        task={withBody("### 選項 1：甲\n\n| 代號 | 做法 | 選了會怎樣 |\n|---|---|---|\n| A | 做法一 | 好 |\n| B | 做法二 | 壞 |\n\n推薦：A。\n\n### 選項 2：乙\n\n| 代號 | 做法 | 選了會怎樣 |\n|---|---|---|\n| A | 做法三 | 好 |\n| B | 做法四 | 壞 |\n\n推薦：B。")}
      />,
    );
    expect(asked).toContain('type="radio"');
    expect(asked).toContain("每一題都要選一個");
    expect(asked).toContain("補充說明");
    const plain = render(<Triage task={withBody("請再說明一下")} />);
    expect(plain).not.toContain('type="radio"');
    expect(plain).toContain("<textarea");
    expect(plain).not.toContain("補充說明");
  });

  it("待補充的提問只畫一份：選項換在文章裡，取最新的提問，不是路線說明", () => {
    const t = structuredClone(task(104));
    const base = t.line.stations.find((s) => s.station === "分辨")!.comments.at(-1)!;
    const ask = "背景一句。\n\n| 代號 | 做法 | 選了會怎樣 |\n|---|---|---|\n| A | 做法一 | 好 |\n| B | 做法二 | 壞 |\n\n推薦：A。";
    t.line.stations = t.line.stations.map((s) =>
      s.station === "分辨" ? { ...s, comments: [{ ...base, body: ask }, { ...base, body: "路線：fac-needs-info" }] } : s,
    );
    const html = render(<Triage task={t} />);
    expect(html.split("做法一").length - 1).toBe(1);
    expect(html.split("背景一句。").length - 1).toBe(1);
    expect(html).not.toContain("路線：fac-needs-info");
    // 補充說明預設收起：只有連結，沒有輸入框
    expect(html).toMatch(/class="[^"]*answer-bar-link[^"]*"/);
    expect(html).not.toContain("<textarea");
    expect(html).not.toContain("可以不填");
  });

  it("待補充：底部列是回答容器的最後一個孩子，提問在它外面", () => {
    const t = structuredClone(task(104));
    const base = t.line.stations.find((s) => s.station === "分辨")!.comments.at(-1)!;
    const ask = "背景一句。\n\n| 代號 | 做法 | 選了會怎樣 |\n|---|---|---|\n| A | 做法一 | 好 |\n| B | 做法二 | 壞 |\n\n推薦：A。";
    t.line.stations = t.line.stations.map((s) => (s.station === "分辨" ? { ...s, comments: [{ ...base, body: ask }] } : s));
    const doc = new DOMParser().parseFromString(render(<Triage task={t} />), "text/html");
    const answer = doc.querySelector(".answer")!;
    expect(answer.lastElementChild?.classList.contains("answer-bar")).toBe(true);
    expect(answer.querySelector(".answer-bar .article-question")).toBeNull();
  });

  it("分辨站的提問標題：圖示在站名的字前面", () => {
    const html = panel(104, "分辨");
    const h4 = [...html.matchAll(/<h4>([\s\S]*?)<\/h4>/g)].map((m) => m[1] as string).find((s) => s.replace(/<[^>]*>/g, "") === "分辨站的提問") ?? "";
    expect(h4).toContain("station-name");
    expect(h4.indexOf("<svg")).toBeGreaterThanOrEqual(0);
    expect(h4.indexOf("<svg")).toBeLessThan(h4.indexOf("分辨"));
    expect(h4.replace(/<[^>]*>/g, "")).toBe("分辨站的提問");
  });

  it("fac-needs-decision 只給送回分辨與判定不做兩個決定，沒有五選一的改判", () => {
    const html = panel(105, "分辨");
    expect(html).toContain("送回分辨");
    expect(html).toContain("判定不做");
    expect(html).not.toContain("fac-wont-do");
    expect(html).not.toContain("fac-ready");
    expect(html).not.toContain("改判狀態");
  });

  it("改判的狀態選項只有五個、類型選項只有四個", () => {
    const html = panel(102, "分辨");
    const select = (label: string): string[] => {
      // Mantine 的標籤與 <select> 之間隔著包裝元素。
      const m = new RegExp(`${label}[\\s\\S]*?<select[^>]*>([\\s\\S]*?)</select>`).exec(html);
      return [...(m?.[1] ?? "").matchAll(/<option value="([^"]+)"/g)].map((x) => x[1] as string);
    };
    // 現在是 fac-ready，所以五個裡剩四個可選；沒有 fac-in-pr 之類的。
    expect(select("改判狀態")).toEqual(["fac-needs-spec", "fac-needs-info", "fac-needs-decision", "fac-wont-do"]);
    // 現在是 fac-kind-copy，四個裡剩三個。
    expect(select("改判類型")).toEqual(["fac-kind-bug", "fac-kind-feature", "fac-kind-chore"]);
  });
});

describe("7.2 審查與驗證", () => {
  it("證據 commit 過期的 PR（任務 108）畫面上沒有合併按鈕", () => {
    const html = panel(108, "驗證");
    expect(html).toContain("不算數");
    expect(buttons(html).some((b) => b.includes("合併"))).toBe(false);
  });

  describe("合併按鈕的條件", () => {
    const base = task(110);
    const pull = base.pulls[0]!;
    const withStatus = (status: string[]): Task => ({ ...base, status_labels: status });
    const withCi = (ci: "success" | "failure" | "pending" | "none") => ({ ...pull, ci });

    it("審查做過、CI 綠、證據算數：沒有任何擋的理由", () => {
      expect(mergeBlockers(withStatus(["fac-review-clean"]), pull)).toEqual([]);
      expect(mergeBlockers(withStatus(["fac-review-flagged"]), pull)).toEqual([]);
    });
    it("任務還沒審查：寫出這一件，沒有按鈕", () => {
      const t = withStatus(["fac-in-pr"]);
      expect(mergeBlockers(t, pull)).toEqual(["任務還沒有審查"]);
      const html = render(<Merge task={t} pull={pull} />);
      expect(html).toContain("任務還沒有審查");
      expect(html).not.toContain("<button");
    });
    it("CI 紅：寫出這一件，沒有按鈕", () => {
      const html = render(<Merge task={withStatus(["fac-review-clean"])} pull={withCi("failure")} />);
      expect(html).toContain("CI 是紅的");
      expect(html).not.toContain("<button");
    });
    it("沒有 CI：有按鈕，而且標出「沒有 CI」", () => {
      const html = render(<Merge task={withStatus(["fac-review-clean"])} pull={withCi("none")} />);
      expect(html).toContain("沒有 CI");
      expect(html).toContain("<button");
    });
    it("兩件都不成立時兩件都寫", () => {
      expect(mergeBlockers(withStatus(["fac-in-pr"]), withCi("failure"))).toEqual(["任務還沒有審查", "CI 是紅的"]);
    });
  });

  it("證據算數的 PR（任務 110）有合併按鈕，而且證據不點就展開", () => {
    const html = panel(110, "驗證");
    expect(buttons(html).some((b) => b.includes("合併 PR #203"))).toBe(true);
    expect(html).toMatch(/<details open="">/);
    expect(html).toContain("/api/pulls/203/evidence/shots/shot.png");
  });

  it("審查頁最上面一行是風險說明的「落在哪一格」", () => {
    const pull = task(110).pulls[0]!;
    expect(riskCell(pull)).toBe("落在哪一格：好撤銷 × 大範圍。看風險說明與證據。");
    const html = render(<Review pull={pull} diff={"diff --git a b"} />);
    expect(html.indexOf("落在哪一格")).toBeGreaterThan(-1);
    expect(html.indexOf("落在哪一格")).toBeLessThan(html.indexOf("只動文字"));
    expect(html.indexOf("只動文字")).toBeLessThan(html.indexOf("diff --git a b"));
    expect(html.indexOf("diff --git a b")).toBeLessThan(html.indexOf("<textarea"));
  });

  it("diff 還在讀畫占位、讀不到寫字、讀到畫 diff", () => {
    const pull = task(110).pulls[0]!;
    const loading = render(<Review pull={pull} diff={null} />);
    expect(loading).toContain('role="status"');
    expect(loading).toContain("skel");
    expect(loading).not.toContain("diff 讀不到");
    expect(loading).not.toContain("載入中");
    const failed = render(<Review pull={pull} diff={null} diffFailed="500 壞了" />);
    expect(failed).toContain("diff 讀不到：500 壞了");
    expect(failed).not.toContain("skel");
    const ok = render(<Review pull={pull} diff="diff --git a b" />);
    expect(ok).toContain("diff --git a b");
    expect(ok).not.toContain("skel");
  });

  it("審查站的面板有審查區，沒有再畫一份「風險說明」區塊，而且「落在哪一格」是審查區第一行", () => {
    const html = panel(110, "審查");
    expect(html).not.toContain('class="risk-note"');
    expect(html).toMatch(/<section[^>]*class="review"[^>]*><p class="risk-cell">落在哪一格/);
  });

  it("review 表單只有「送出評論」，沒有核准與要求修改", () => {
    const html = render(<Review pull={task(110).pulls[0]!} diff="" />);
    expect(buttons(html)).toEqual(["送出評論"]);
    expect(html).not.toMatch(/核准|要求修改|APPROVE|REQUEST_CHANGES|<select|type="radio"/);
  });
});

describe("wont-do-box 3.1 WontDoActions", () => {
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

  const comment = (body: string, at: string, station: "分辨" | "實作" | null) => ({
    body,
    at,
    station,
    presumed: false,
    impersonated: false,
  });
  const wontDo = (n: number, over: Partial<Task> = {}): Task => {
    const base = task(102);
    return {
      ...base,
      number: n,
      state: "open",
      status_labels: ["fac-wont-do"],
      line: {
        ...base.line,
        stations: base.line.stations.map((s) => ({
          ...s,
          comments: s.station === "分辨" ? [comment("舊的", "2026-01-01T00:00:00Z", "分辨"), comment("不做，因為重複", "2026-01-02T00:00:00Z", "分辨")] : [],
        })),
      },
      ...over,
    };
  };

  async function mount(t: Task, fetchImpl: (url: string, init: RequestInit) => Promise<Response>, onDone = vi.fn()) {
    const fetchMock = vi.fn(fetchImpl);
    vi.stubGlobal("fetch", fetchMock);
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(
        <TestShell>
          <WontDoActions task={t} onDone={onDone} />
        </TestShell>,
      );
    });
    return { host, fetchMock, onDone };
  }
  const ok = async (): Promise<Response> => new Response(JSON.stringify({ ok: true }), { status: 200 });
  const click = async (host: HTMLElement, label: string): Promise<void> => {
    const b = [...host.querySelectorAll("button")].find((x) => x.textContent === label);
    expect(b, label).toBeDefined();
    await act(async () => {
      b!.click();
    });
  };

  it("理由取分辨站最後一則；沒有就取所有站最後一則；都沒有回 null", () => {
    expect(wontDoReason(wontDo(1))).toBe("不做，因為重複");
    const noTriage = wontDo(2);
    noTriage.line.stations = noTriage.line.stations.map((s) => ({
      ...s,
      comments:
        s.station === "實作"
          ? [comment("較晚", "2026-02-02T00:00:00Z", "實作"), comment("較早", "2026-02-01T00:00:00Z", "實作")]
          : [],
    }));
    expect(wontDoReason(noTriage)).toBe("較晚");
    noTriage.line.stations = noTriage.line.stations.map((s) => ({ ...s, comments: [] }));
    expect(wontDoReason(noTriage)).toBeNull();
  });

  it("畫出理由，沒有留言時寫「沒有寫理由」，沒有 checkbox", async () => {
    const a = await mount(wontDo(7), ok);
    expect(a.host.textContent).toContain("不做，因為重複");
    expect(a.host.querySelector('input[type="checkbox"]')).toBeNull();
    const bare = wontDo(8);
    bare.line.stations = bare.line.stations.map((s) => ({ ...s, comments: [] }));
    const b = await mount(bare, ok);
    expect(b.host.textContent).toContain("沒有寫理由");
  });

  it("按「關掉」只送這一筆的 /close", async () => {
    const { host, fetchMock, onDone } = await mount(wontDo(7), ok);
    await click(host, "關掉");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/tasks/7/close");
    expect(JSON.parse(init.body as string)).toEqual({ seen: ["fac-wont-do"] });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  it("按「送回分辨」送 /retriage；欄位空的時候不帶 reason", async () => {
    const { host, fetchMock } = await mount(wontDo(7), ok);
    await click(host, "送回分辨");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/tasks/7/retriage");
    expect(JSON.parse(init.body as string)).toEqual({ seen: ["fac-wont-do"] });
  });

  it("輸入欄有字就帶 reason", async () => {
    const { host, fetchMock } = await mount(wontDo(7), ok);
    const ta = host.querySelector("textarea")!;
    await act(async () => {
      const set = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!;
      set.call(ta, "其實要做");
      ta.dispatchEvent(new Event("input", { bubbles: true }));
    });
    await click(host, "送回分辨");
    const [, init] = fetchMock.mock.calls[0]!;
    expect(JSON.parse(init.body as string)).toEqual({ seen: ["fac-wont-do"], reason: "其實要做" });
  });

  it("送出失敗時顯示原因、不呼叫 onDone", async () => {
    const { host, onDone } = await mount(
      wontDo(7),
      async () => new Response(JSON.stringify({ ok: false, error: "標籤已經變了" }), { status: 409 }),
    );
    await click(host, "關掉");
    expect(host.textContent).toContain("標籤已經變了");
    expect(onDone).not.toHaveBeenCalled();
  });

  it("狀態標籤不是剛好 fac-wont-do，或任務已關掉，什麼都不畫", async () => {
    for (const over of [
      { status_labels: ["fac-ready"] },
      { status_labels: ["fac-wont-do", "fac-ready"] },
      { status_labels: [] },
      { state: "closed" as const },
    ]) {
      const { host } = await mount(wontDo(7, over), ok);
      expect(host.innerHTML, JSON.stringify(over)).toBe("");
    }
  });
});

describe("decide-answer 4.1 決定分頁", () => {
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

  const QUESTION = [
    "## 做了什麼",
    "跑完了",
    "## 要廠主決定",
    "| 代號 | 選項 | 會怎樣 |",
    "|---|---|---|",
    "| A | 照舊 | 不動 |",
    "| B | 改掉 | 會動到畫面 |",
    "我推薦 B。",
  ].join("\n");
  const decide = (n: number, commentBody: string | null, over: Partial<Task> = {}): Task => {
    const base = task(105);
    return {
      ...base,
      number: n,
      state: "open",
      body: "內文",
      status_labels: ["fac-needs-decision"],
      line: {
        ...base.line,
        anomaly: false,
        previous_state: "fac-ready",
        stations: base.line.stations.map((s, i) => ({
          ...s,
          comments:
            i === 0 && commentBody !== null
              ? [{ body: `<!-- fac-station: dispatch -->\n${commentBody}`, at: "2026-01-01T00:00:00Z", station: null, presumed: false, impersonated: false, from_account: true }]
              : [],
        })),
      } as Task["line"],
      ...over,
    };
  };

  async function mount(t: Task, fetchImpl: (url: string, init: RequestInit) => Promise<Response>) {
    const fetchMock = vi.fn(fetchImpl);
    vi.stubGlobal("fetch", fetchMock);
    const host = document.createElement("div");
    document.body.append(host);
    const onDone = vi.fn();
    await act(async () => {
      createTestRoot(host).render(
        <TestShell>
          <Triage task={t} onDone={onDone} />
        </TestShell>,
      );
    });
    return { host, fetchMock, onDone };
  }
  const ok = async (): Promise<Response> => new Response(JSON.stringify({ ok: true }), { status: 200 });
  const submit = (host: HTMLElement): HTMLButtonElement =>
    [...host.querySelectorAll("button")].find((b) => b.textContent === "送出回答") as HTMLButtonElement;
  const radios = (host: HTMLElement): HTMLInputElement[] => [...host.querySelectorAll<HTMLInputElement>('input[type="radio"]')];
  const pick = async (host: HTMLElement, i: number): Promise<void> => {
    await act(async () => {
      radios(host)[i]!.click();
    });
  };
  const type = async (host: HTMLElement, v: string): Promise<void> => {
    // 補充說明預設收起，要先點連結展開
    if (host.querySelector("textarea") === null) {
      await act(async () => host.querySelector<HTMLButtonElement>(".answer-bar-link")!.click());
    }
    const ta = host.querySelector("textarea")!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(ta, v);
      ta.dispatchEvent(new Event("input", { bubbles: true }));
    });
  };

  it("沒有預選；沒選送出鈕不能按並寫要選一個；兩顆舊按鈕還在", async () => {
    const { host, fetchMock } = await mount(decide(1, QUESTION), ok);
    expect(radios(host)).toHaveLength(3);
    expect(radios(host).some((r) => r.checked)).toBe(false);
    expect(submit(host).disabled).toBe(true);
    expect(host.textContent).toContain("要選一個");
    expect(host.textContent).not.toContain("工人推薦");
    expect(host.textContent).toContain("送出後會換成 fac-ready");
    expect(host.textContent).toContain("送回分辨");
    expect(host.textContent).toContain("判定不做");
    expect(host.textContent).not.toContain("不做（fac-wont-do）");
    expect(host.querySelector("details")?.textContent).toContain("跑完了");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("選項送「選 B：改掉」，有補充就空一行接補充", async () => {
    const a = await mount(decide(1, QUESTION), ok);
    await pick(a.host, 1);
    expect(submit(a.host).disabled).toBe(false);
    await act(async () => {
      submit(a.host).click();
    });
    expect(a.fetchMock.mock.calls[0]![0]).toBe("/api/tasks/1/answer");
    expect(JSON.parse(a.fetchMock.mock.calls[0]![1].body as string)).toEqual({ body: "選 B：改掉", seen: ["fac-needs-decision"] });
    const b = await mount(decide(2, QUESTION), ok);
    await pick(b.host, 0);
    await type(b.host, "請小心");
    await act(async () => {
      submit(b.host).click();
    });
    expect(JSON.parse(b.fetchMock.mock.calls[0]![1].body as string).body).toBe("選 A：照舊\n\n請小心");
  });

  it("自己寫：補充空白不能按，有字只送補充", async () => {
    const { host, fetchMock } = await mount(decide(1, QUESTION), ok);
    await pick(host, 2);
    expect(submit(host).disabled).toBe(true);
    await type(host, "都不要");
    expect(submit(host).disabled).toBe(false);
    await act(async () => {
      submit(host).click();
    });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body as string).body).toBe("都不要");
  });

  it("認不出選項：顯示原文與輸入框，只送輸入框的字", async () => {
    const { host, fetchMock } = await mount(decide(1, "## 要廠主決定\n要不要做？"), ok);
    expect(radios(host)).toHaveLength(0);
    expect(host.textContent).toContain("要不要做？");
    expect(submit(host).disabled).toBe(true);
    await type(host, "做");
    await act(async () => {
      submit(host).click();
    });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body as string).body).toBe("做");
  });

  it("沒有留言寫找不到題目", async () => {
    const { host } = await mount(decide(1, null), ok);
    expect(host.textContent).toContain("找不到題目");
  });

  it("失敗顯示原因、不呼叫 onDone", async () => {
    const { host, onDone } = await mount(
      decide(1, QUESTION),
      async () => new Response(JSON.stringify({ ok: false, error: "畫面過期" }), { status: 409 }),
    );
    await pick(host, 0);
    await act(async () => {
      submit(host).click();
    });
    expect(host.textContent).toContain("畫面過期");
    expect(onDone).not.toHaveBeenCalled();
  });

  it("題目含 <script> 字樣只當文字", async () => {
    const { host } = await mount(decide(1, "## 要廠主決定\n<script>window.__x=1</script> 要不要？"), ok);
    expect(host.querySelector("script")).toBeNull();
    expect((window as unknown as { __x?: number }).__x).toBeUndefined();
  });

  it("待開工不顯示題目區與輸入框，兩顆按鈕是開始與判定不做", async () => {
    const { host } = await mount(decide(1, QUESTION, { body: "先放著，等廠主說開始。\n其他" }), ok);
    expect(host.querySelector("textarea")).toBeNull();
    expect(host.textContent).not.toContain("找不到題目");
    expect(host.textContent).not.toContain("工人問的題目");
    expect([...host.querySelectorAll('[data-part="triage-buttons"] button')].map((b) => b.textContent)).toEqual(["開始", "判定不做"]);
  });

  it("渲染不新增請求", async () => {
    const { fetchMock } = await mount(decide(1, QUESTION), ok);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
