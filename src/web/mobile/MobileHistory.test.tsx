// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { MantineProvider } from "@mantine/core";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { HistoryResponse } from "../../shared/history.ts";
import type { Task } from "../../shared/model.ts";
import { relationOf, type RelationsState } from "../relations/useRelations.ts";
import { SubtaskProvider } from "../relations/SubtaskContext.tsx";
import { parseRoute } from "../route.ts";
import css from "../task/history/history.module.css";
import type { HistoryState } from "../task/history/useTaskHistory.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { MobileHistory } from "./MobileHistory.tsx";
import { MobileTask } from "./MobileTask.tsx";

// 手機歷史頁（specs/mobile-task-history）。

const RESPONSE: HistoryResponse = {
  entries: [{ at: "2026-12-22T09:30:00Z", source: "status", text: "任務開了", parts: [{ at: "2026-12-22T09:30:00Z", text: "opened", ref: { kind: "none" } }] }],
  failed: [],
};

let urls: string[] = [];
const historyCalls = (): number => urls.filter((u) => u.includes("/history")).length;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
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
});

beforeEach(() => {
  urls = [];
  window.scrollTo = vi.fn() as typeof window.scrollTo;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => (urls.push(url), { ok: true, status: 200, json: async () => RESPONSE })),
  );
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const mk = (number: number, over: Partial<Task> = {}): Task =>
  ({
    number,
    title: `任務${number}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [], waiting_items: [], stations: [], edges: [], current: null, previous_state: null, anomaly: false, anomaly_reasons: [], unknown_labels: [] },
    label_events: [],
    place: { box: "實作", state: "running", since: "2026-01-10T09:00:00Z" },
    pulls: [],
    severity: { level: "normal", labels: ["fac-sev-normal"], conflict: false },
    ...over,
  }) as Task;

const relationsOf = (n: number): RelationsState => ({
  phase: "loaded",
  status: "ok",
  relations: { [n]: { status: "ok", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [] } },
});

// 照 App 的接法：網址解析出來的東西傳給 MobileTask。
function Page({ hash, tasks }: { hash: string; tasks: Task[] }): ReactNode {
  const route = parseRoute(hash);
  if (route.page !== "m-task") return <p>不是任務頁</p>;
  const relations = relationsOf(route.number ?? 0);
  return (
    <SubtaskProvider tasks={tasks} relations={relations}>
      <MobileTask
        tasks={tasks}
        number={route.number}
        raw={route.raw}
        history={route.history === true}
        failure={null}
        relations={relations}
        relation={route.number === null ? undefined : relationOf(relations, route.number)}
        repo="acme/widgets"
        specs={[]}
        now="2026-01-10T09:30:00Z"
        onRetry={() => {}}
      />
    </SubtaskProvider>
  );
}

async function open(hash: string, tasks: Task[] = [mk(12)]) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const go = async (next: string, list: Task[] = tasks): Promise<void> => {
    await act(async () => {
      root.render(
        <MantineProvider>
          <Page hash={next} tasks={list} />
        </MantineProvider>,
      );
    });
  };
  await go(hash);
  return { host, go };
}

const at = (m: number): string => `2026-12-22T09:${String(m).padStart(2, "0")}:00Z`;
const local = { kind: "local" as const, file: "3027/run-1.jsonl", lines: [12, 13] };
const RUN_AND_PR: HistoryResponse = {
  entries: [
    { at: at(30), source: "run", text: "實作站第 1 輪：做完", run: 1, parts: [{ at: at(30), text: "做完", ref: local }] },
    { at: at(0), source: "pr", text: "開了 PR #9", parts: [{ at: at(0), text: "opened", ref: { kind: "github", href: "https://github.com/acme/widgets/pull/9" } }] },
  ],
  failed: [],
  runsDir: "/w/.factory/runs",
};

async function mountHistory(state: HistoryState, target: string | null = null) {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const retry = vi.fn();
  await act(async () => {
    root.render(
      <MantineProvider>
        <MobileHistory number={12} title="範例任務" history={{ ...state, retry }} target={target} />
      </MantineProvider>,
    );
  });
  return { host, retry };
}

const loaded = (response: HistoryResponse): HistoryState => ({ phase: "loaded", response });
const section = (host: HTMLElement): HTMLElement => host.querySelector<HTMLElement>("[data-history]")!;
const click = async (el: Element | null): Promise<void> => {
  await act(async () => (el as HTMLElement).click());
};
const sources = (host: HTMLElement): string[] => [...host.querySelectorAll("[data-history-row]")].map((r) => r.getAttribute("data-source") ?? "");

describe("手機歷史頁：排版與拿掉的兩樣", () => {
  it("讀取中、讀不到、讀到三種狀態都套手機的樣式", async () => {
    for (const state of [{ phase: "loading" }, { phase: "failed", reason: "HTTP 500" }, loaded(RUN_AND_PR)] as HistoryState[]) {
      const { host } = await mountHistory(state);
      expect(section(host).classList.contains(css.mobile!)).toBe(true);
      document.body.innerHTML = "";
    }
  });

  it("沒有「看這一輪」", async () => {
    const { host } = await mountHistory(loaded(RUN_AND_PR));
    expect(sources(host)).toEqual(["pr", "run"]);
    expect(host.querySelector("[data-history-run]")).toBeNull();
    expect(host.textContent).not.toContain("看這一輪");
  });

  it.each([["有 runsDir", RUN_AND_PR], ["沒有 runsDir", { entries: RUN_AND_PR.entries, failed: [] }]])(
    "本機紀錄只有標籤與行號，沒有複製鈕（%s）",
    async (_name, response) => {
      const { host } = await mountHistory(loaded(response));
      const refs = [...host.querySelectorAll('[data-source-kind^="local"]')];
      expect(refs.map((r) => r.textContent)).toEqual(["本機紀錄第 12、13 行"]);
      expect(host.querySelector("[data-source-copy]")).toBeNull();
      expect(host.textContent).not.toContain("複製");
      expect(host.textContent).not.toContain("這台機器上沒有");
    },
  );

  it("最上面寫是哪一筆，接著是返回連結與「N 件事，舊的在上面」", async () => {
    const { host } = await mountHistory(loaded(RUN_AND_PR));
    const task = host.querySelector("[data-history-task]")!;
    expect(task.textContent).toBe("#12範例任務");
    expect(task.compareDocumentPosition(host.querySelector("[data-history-back]")!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(host.querySelector("[data-history-count]")?.textContent).toBe("2 件事，舊的在上面");
  });

  it("要展開哪一件傳得進歷史頁", async () => {
    const two: HistoryResponse = {
      entries: [{ at: at(5), source: "status", text: "進到審查站", parts: [{ at: at(5), text: "進到審查站", ref: { kind: "none" }, body: "全文一行" }] }],
      failed: [],
    };
    const { host } = await mountHistory(loaded(two), `${at(5)}|status|進到審查站`);
    expect(host.querySelector("[data-history-parts]")?.textContent).toBe("全文一行");
  });

  it("篩選與「連省略的也列出來」照作用，不改網址", async () => {
    window.location.hash = "#/m/task/12/history";
    const extra = { at: at(40), source: "ci" as const, text: "略過 1 次", extra: true as const, parts: [{ at: at(40), text: "略過 1 次", ref: { kind: "none" as const } }] };
    const { host } = await mountHistory(loaded({ ...RUN_AND_PR, entries: [extra, ...RUN_AND_PR.entries] }));
    await click(host.querySelector('[data-history-filter="pr"]'));
    expect(sources(host)).toEqual(["pr"]);
    await click(host.querySelector('[data-history-filter="all"]'));
    expect(sources(host)).toEqual(["pr", "run"]);
    await click(host.querySelector("[data-history-extra-toggle]"));
    expect(sources(host)).toEqual(["pr", "run", "ci"]);
    await click(host.querySelector('[data-history-filter="decision"]'));
    expect(host.querySelector("[data-history-empty]")?.textContent).toBe("這個來源沒有紀錄");
    expect(window.location.hash).toBe("#/m/task/12/history");
    window.location.hash = "";
  });

  it("沒有紀錄、部分讀不到、全部讀不到加重試", async () => {
    const none = await mountHistory(loaded({ entries: [], failed: [] }));
    expect(none.host.querySelector("[data-history-empty]")?.textContent).toBe("還沒有紀錄");
    document.body.innerHTML = "";
    const part = await mountHistory(loaded({ ...RUN_AND_PR, failed: [{ source: "ci", reason: "502" }] }));
    expect(part.host.querySelector('[data-history-failed="ci"]')?.textContent).toBe("CI讀不到：502");
    expect(sources(part.host)).toEqual(["pr", "run"]);
    document.body.innerHTML = "";
    const all = await mountHistory({ phase: "failed", reason: "HTTP 500" });
    expect(all.host.textContent).toContain("讀不到：HTTP 500");
    await click([...all.host.querySelectorAll("button")].find((b) => b.textContent === "重試")!);
    expect(all.retry).toHaveBeenCalledTimes(1);
  });
});

describe("手機歷史頁的樣式", () => {
  const text = readFileSync(resolve(__dirname, "../task/history/history.module.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  // 只看 .mobile 底下的規則：選擇器含那一段的宣告。
  const under = (selector: string): string => {
    const rules = [...text.matchAll(/([^{}]+)\{([^}]*)\}/g)];
    return rules.filter(([, list]) => list!.split(",").some((s) => s.trim() === selector)).map(([, , body]) => body).join(";");
  };

  it("第一行時間、來源、出處，白話排第二行", () => {
    expect(under(".mobile .main")).toContain("grid-template-rows: 44px auto");
    expect(under(".mobile .text")).toContain("grid-area: 2 / 1 / 3 / -1");
    expect(under(".mobile .tail")).toContain("grid-area: 1 / 1");
    expect(under(".mobile .body")).toContain("margin-left: 6px");
  });
  it("時間不換行、等寬數字", () => {
    expect(under(".mobile .time")).toContain("white-space: nowrap");
    expect(under(".mobile .time")).toContain("tabular-nums");
  });
  it("出處與省略的開關不低於 44 像素", () => {
    expect(under(".mobile .tail")).toContain("min-height: 44px");
    expect(under(".mobile .extraToggle label")).toContain("min-height: 44px");
  });
  it("長字任意處斷行", () => {
    expect(under(".mobile")).toContain("overflow-wrap: anywhere");
  });
});

describe("手機歷史頁：預覽情境", () => {
  it("contract.json 是合法 JSON，有「手機完整歷史頁」，三個欄位都不空", () => {
    const contract = JSON.parse(readFileSync(resolve(__dirname, "../../../.factory/contract.json"), "utf8")) as { preview: { scenarios: { name: string; how: string; from: string }[] } };
    const scenario = contract.preview.scenarios.find((s) => s.name === "手機完整歷史頁");
    expect(scenario?.how).toContain("#/m/task/2381/history");
    expect(scenario?.from).toBe("specs/mobile-task-history/");
  });
});

describe("手機歷史頁：展開與省略不多讀", () => {
  it("展開、勾省略的之後 /history 仍是 1 次", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        urls.push(url);
        const entries = [{ at: at(5), source: "status", text: "進到審查站", parts: [{ at: at(5), text: "進到審查站", ref: { kind: "none" }, body: "全文一行" }] }];
        return { ok: true, status: 200, json: async () => ({ entries, failed: [] }) };
      }),
    );
    const { host } = await open("#/m/task/12/history");
    await click(host.querySelector("[data-history-toggle]"));
    expect(host.querySelector("[data-history-parts]")).not.toBeNull();
    await click(host.querySelector("[data-history-extra-toggle]"));
    expect(host.querySelector("[data-history-task]")?.textContent).toBe("#12任務12");
    expect(historyCalls()).toBe(1);
  });
});

describe("手機歷史頁：進得去、回得去", () => {
  it("有「‹ 回到任務」連到任務頁、標題「完整歷史」，不畫任務頁", async () => {
    const { host } = await open("#/m/task/12/history");
    const back = host.querySelector<HTMLAnchorElement>("[data-history-back]")!;
    expect(back.textContent).toBe("‹ 回到任務");
    expect(back.getAttribute("href")).toBe("#/m/task/12");
    expect(host.querySelector("h2")?.textContent).toBe("完整歷史");
    expect(host.querySelector("[data-part='task-head']")).toBeNull();
    expect(host.querySelectorAll("[data-history-row]")).toHaveLength(1);
  });

  it("找不到的編號寫「找不到 #<編號>」，不讀歷史", async () => {
    const { host } = await open("#/m/task/999999/history");
    expect(host.textContent).toContain("找不到 #999999");
    expect(historyCalls()).toBe(0);
  });

  it("掛上時把視窗捲回最上面", async () => {
    await open("#/m/task/12/history");
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
  });
});

describe("手機歷史頁：scrollTo 有回傳值的瀏覽器", () => {
  it("回任務頁不會整頁壞掉", async () => {
    // 新版 Chromium 的 scrollTo 回傳 Promise。effect 把它交出去的話，卸載時 React 會拿它當清除函式呼叫。
    window.scrollTo = vi.fn(() => Promise.resolve()) as unknown as typeof window.scrollTo;
    const { host, go } = await open("#/m/task/12/history");
    await go("#/m/task/12");
    expect(host.querySelector("[data-part='task-head']")).not.toBeNull();
  });
});

describe("手機歷史頁：何時讀", () => {
  it("假時鐘走 60 秒，/history 剛好 1 次", async () => {
    vi.useFakeTimers();
    await open("#/m/task/12/history");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(historyCalls()).toBe(1);
    expect(urls).toContain("/api/tasks/12/history");
  });

  it("任務頁（沒有 history）也讀 1 次，給最下面的入口", async () => {
    await open("#/m/task/12");
    expect(urls).toEqual(["/api/tasks/12/history"]);
  });

  it("歷史頁、任務頁、歷史頁來回只讀 1 次", async () => {
    const { host, go } = await open("#/m/task/12/history");
    await go("#/m/task/12");
    expect(host.querySelector("[data-part='task-head']")).not.toBeNull();
    await go("#/m/task/12/history");
    expect(host.querySelector("h2")?.textContent).toBe("完整歷史");
    expect(historyCalls()).toBe(1);
  });

  it("已關任務：完整版還在讀的時候不讀歷史，讀好之後讀 1 次", async () => {
    let finish: (r: Response) => void = () => {};
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        urls.push(url);
        // 讀取畫面另外讀名詞表：只接住單筆讀取那一個。
        if (url.includes("/load")) return new Promise<Response>((r) => (finish = r));
        return Promise.resolve({ ok: true, status: 200, json: async () => RESPONSE });
      }),
    );
    const slim = mk(12, { state: "closed", place: null, slim: true } as never);
    const { host } = await open("#/m/task/12/history", [slim]);
    expect(historyCalls()).toBe(0);
    await act(async () => finish(new Response(`${JSON.stringify({ type: "task", task: mk(12) })}\n`)));
    await act(async () => void (await new Promise((r) => setTimeout(r, 50))));
    expect(historyCalls()).toBe(1);
    expect(host.querySelector("h2")?.textContent).toBe("完整歷史");
  });

  it("完整版讀失敗照樣畫歷史頁", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => {
        urls.push(url);
        if (url.includes("/history")) return { ok: true, status: 200, json: async () => RESPONSE };
        return new Response(`${JSON.stringify({ type: "fail", key: "specs", reason: "爆了" })}\n`);
      }),
    );
    const slim = mk(12, { state: "closed", place: null, slim: true } as never);
    const { host } = await open("#/m/task/12/history", [slim]);
    expect(host.querySelectorAll("[data-history-row]")).toHaveLength(1);
  });
});
