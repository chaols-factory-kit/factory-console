// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { HistoryEntry } from "../../../shared/history.ts";
import type { Task } from "../../../shared/model.ts";
import { WithFeed } from "../../feedback/WithFeed.tsx";
import { Providers } from "../../Providers.tsx";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { DraftProvider } from "../DraftStore.tsx";
import type { HistoryState } from "../history/useTaskHistory.ts";
import { DecideScene } from "../stations/TriageScene.tsx";
import { redLine } from "./redLine.ts";

const NOTE = "<!-- fac-station: dispatch -->";
const JOB = "https://github.com/o/r/actions/runs/11/job/22";

const FULL = [
  NOTE,
  "## 要廠主決定",
  "",
  "CI 紅了，但紅的檔案不是這一筆改的",
  "",
  "規則不准改檢查，每一條路都被擋住",
  "",
  "工人說：本機重跑 6 條全過",
  "",
  `紅的 job：${JOB}#step:7:41`,
  "",
  "### 問題 1：怎麼辦",
  "| 選項 | 做法 | 影響 |",
  "|---|---|---|",
  "| A | 重跑 | 慢 |",
  "| B | 退回 | 快 |",
  "",
  "建議：A。",
].join("\n");

const PARTIAL = [NOTE, "## 要廠主決定", "", "- 一件事", "", "### 問題 1：怎麼辦", "| 選項 | 做法 | 影響 |", "|---|---|---|", "| A | 重跑 | 慢 |"].join("\n");

function task(body: string, ci: "failure" | "success" = "failure"): Task {
  return {
    number: 7,
    title: "t",
    body: "內文",
    state: "open",
    status_labels: ["fac-needs-decision"],
    kind_labels: [],
    line: {
      current: "實作",
      anomaly: false,
      stations: [{ station: "實作", visited: true, current: true, label_events: [], comments: [{ body, at: "2026-12-24T04:29:00Z", station: "實作", presumed: false, impersonated: false }] }],
      edges: [],
      waiting: [],
      unknown_labels: [],
    },
    place: { box: "待裁決", state: "waiting", since: null },
    pulls: [{ number: 9, state: "open", ci, head_sha: "d7373d7aaaa", evidence: null }],
  } as unknown as Task;
}

const entry = (text: string, at: string, extra: Partial<HistoryEntry> = {}): HistoryEntry =>
  ({ at, source: "status", text, parts: [{ at, text, ref: { kind: "github", href: "https://github.com/o/r/issues/7#event-1" } }], ...extra }) as HistoryEntry;

const loaded: HistoryState = {
  phase: "loaded",
  response: { entries: [entry("換成待裁決，派工不再派", "2026-12-24T04:29:18Z"), entry("實作站第 2 輪跑了 22 秒", "2026-12-24T04:28:00Z")], failed: [] },
};

beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({ matches: false, media: q, addEventListener: () => {}, removeEventListener: () => {}, addListener: () => {}, removeListener: () => {}, dispatchEvent: () => false })) as typeof window.matchMedia;
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  globalThis.ResizeObserver ??= class {
    observe(): void {}
    unobserve(): void {}
    disconnect(): void {}
  };
});

afterEach(() => {
  vi.unstubAllGlobals();
  cleanupTestRoots();
  document.body.innerHTML = "";
});

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <WithFeed>
          <DraftProvider>{node}</DraftProvider>
        </WithFeed>
      </Providers>,
    );
  });
  return host;
}

const NOW = "2026-12-24T10:29:00Z";
const order = (host: HTMLElement, selectors: string[]): number[] =>
  selectors.map((s) => {
    const el = host.querySelector(s);
    expect(el, s).not.toBeNull();
    return [...host.querySelectorAll("*")].indexOf(el!);
  });

describe("DecideScene：認得出的工人的字", () => {
  it("由上而下：字頭、標題、副標、虛線框、工人說、題目、回答、每一輪", async () => {
    const host = await mount(
      <DecideScene task={task(FULL)} now={NOW} history={loaded}>
        <div data-test="rounds">第 2 輪</div>
      </DecideScene>,
    );
    const at = order(host, ["[data-part=decide-head]", "[data-part=decide-title]", "[data-part=decide-subtitle]", "[data-block=decide-passage]", "[data-part=decide-said]", ".decide-answer", "[data-part=decide-rounds]"]);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(host.querySelector("[data-part=decide-head]")!.textContent).toContain("等了 6 小時");
    expect(host.querySelector("[data-part=decide-title]")!.textContent).toBe("CI 紅了，但紅的檔案不是這一筆改的");
    expect(host.querySelector("[data-part=decide-said]")!.textContent).toBe("工人說：本機重跑 6 條全過");
    // 標題、副標、工人說只畫一次
    expect(host.textContent!.split("規則不准改檢查").length).toBe(2);
    expect(host.textContent!.split("本機重跑 6 條全過").length).toBe(2);
  });

  it("設計稿 0.2 拿掉的都不在", async () => {
    const host = await mount(<DecideScene task={task(FULL)} now={NOW} history={loaded} />);
    for (const gone of ["問你什麼", "停在：", "決定送回分辨或判定不做", "待決定", "工人問的題目"]) {
      expect(host.textContent, gone).not.toContain(gone);
    }
  });

  it("經過由舊到新；紅的那一條帶 job 網址與行號", async () => {
    const host = await mount(<DecideScene task={task(FULL)} now={NOW} history={loaded} />);
    const rows = [...host.querySelectorAll("[data-passage-row]")].map((r) => r.textContent ?? "");
    expect(rows[0]).toContain("實作站第 2 輪");
    expect(rows[1]).toContain("換成待裁決");
    const first = host.querySelector("[data-part=red-first] a")!;
    expect(first.getAttribute("href")).toBe(`${JOB}#step:7:41`);
    expect(first.textContent).toContain("第 41 行");
  });

  it("沒有 job 網址與行號：不畫紅的第一行，其他行照畫", async () => {
    const body = FULL.replace(/紅的 job：.*\n/, "");
    const host = await mount(<DecideScene task={task(body)} now={NOW} history={loaded} />);
    expect(host.querySelector("[data-part=red-line]")).not.toBeNull();
    expect(host.querySelector("[data-part=red-first]")).toBeNull();
    expect(host.querySelector("[data-part=red-pr]")!.textContent).toContain("#9");
  });

  it("沒有 CI 紅：不畫紅的那一條", async () => {
    const host = await mount(<DecideScene task={task(FULL, "success")} now={NOW} history={loaded} />);
    expect(host.querySelector("[data-part=red-line]")).toBeNull();
  });

  it("/history 還沒回來：標題、副標、題目已經畫出，經過寫讀取中", async () => {
    const host = await mount(<DecideScene task={task(FULL)} now={NOW} history={{ phase: "loading" }} />);
    expect(host.querySelector("[data-part=decide-title]")).not.toBeNull();
    expect(host.querySelector("[data-part=decide-subtitle]")).not.toBeNull();
    expect(host.querySelector(".decide-answer")).not.toBeNull();
    expect(host.querySelectorAll("[data-passage-row]")).toHaveLength(0);
    expect(host.querySelector("[data-part=passage-loading]")).not.toBeNull();
  });
});

describe("DecideScene：資料不齊", () => {
  it("認不出：不畫標題、副標與工人說；全文從頭顯示，虛線框在全文上面", async () => {
    const host = await mount(<DecideScene task={task(`${PARTIAL}\n\n執行紀錄全文`)} now={NOW} history={loaded} />);
    expect(host.querySelector("[data-part=decide-title]")).toBeNull();
    expect(host.querySelector("[data-part=decide-subtitle]")).toBeNull();
    expect(host.querySelector("[data-part=decide-said]")).toBeNull();
    expect(host.querySelector(".decide-answer")).not.toBeNull();
  });

  it("認不出而且有前文：虛線框在前文上面", async () => {
    const body = [NOTE, "前文一句", "", "## 要廠主決定", "", "### 問題 1：怎麼辦", "| 選項 | 做法 |", "|---|---|", "| A | 重跑 |"].join("\n");
    const host = await mount(<DecideScene task={task(body)} now={NOW} history={loaded} />);
    expect(host.querySelector("[data-part=decide-title]")).toBeNull();
    const full = host.querySelector("[data-part=decide-full]")!;
    expect(full.textContent).toContain("前文一句");
    const [box, text] = order(host, ["[data-block=decide-passage]", "[data-part=decide-full] > :last-child"]);
    expect(box!).toBeLessThan(text!);
  });
});

describe("redLine", () => {
  it("開著的 PR 不是 CI 紅：沒有", () => {
    expect(redLine(task(FULL, "success"))).toBeNull();
  });
  it("網址有、行號沒有：第一行不畫", () => {
    expect(redLine(task(FULL.replace("#step:7:41", "")))!.failure).toBeNull();
  });
  it("「第 N 行」也認", () => {
    const got = redLine(task(FULL.replace("#step:7:41", " 第 41 行")))!;
    expect(got.failure).toEqual({ href: JOB, line: 41 });
  });
});
