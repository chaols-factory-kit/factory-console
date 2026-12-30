// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { readFileSync } from "node:fs";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Comment, Relations, Task } from "../../shared/model.ts";
import { RelationsNoticeContext } from "../relations/RelationsNoticeContext.ts";
import { relationOf, type RelationsState } from "../relations/useRelations.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { SubtaskProvider } from "../relations/SubtaskContext.tsx";
import { MobileTask as RawMobileTask, type MobileTaskProps } from "./MobileTask.tsx";

// App 在外面包了 SubtaskProvider，標題列靠它認出主任務。
function MobileTask(p: MobileTaskProps): ReactNode {
  return (
    <SubtaskProvider tasks={p.tasks ?? []} relations={p.relations}>
      <RawMobileTask {...p} />
    </SubtaskProvider>
  );
}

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

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

async function render(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createTestRoot(host);
  await act(async () => root.render(<MantineProvider>{node}</MantineProvider>));
  return host;
}

const ndjson = (...events: unknown[]): Response => new Response(events.map((e) => JSON.stringify(e)).join("\n") + "\n");

function comment(body: string, at: string, station: Comment["station"] = "實作"): Comment {
  return { body, at, station, presumed: false, impersonated: false };
}

function mk(number: number, over: Partial<Task> = {}): Task {
  return {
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
  } as Task;
}

function rel(over: Partial<Relations> = {}): Relations {
  return { status: "ok", parent: null, children: [], blocked_by: [], blocked_by_unlisted: [], blocks: [], mentioned_by: [], ...over };
}

const LOADING: RelationsState = { phase: "loading" };
const loaded = (r: Record<number, Relations>): RelationsState => ({ phase: "loaded", status: "ok", relations: r });

function props(over: Partial<MobileTaskProps> & { task?: Task } = {}): MobileTaskProps {
  const task = over.task ?? mk(5);
  const relations = over.relations ?? loaded({ [task.number]: rel() });
  return {
    tasks: [task],
    number: task.number,
    raw: String(task.number),
    failure: null,
    relations,
    relation: relationOf(relations, task.number),
    repo: "acme/widgets",
    specs: [],
    now: "2026-01-10T09:30:00Z",
    onRetry: () => {},
    ...over,
  };
}

const sec = (host: HTMLElement, k: string): HTMLDetailsElement => host.querySelector<HTMLDetailsElement>(`details[data-section="${k}"]`)!;

describe("手機任務頁：關係提示列", () => {
  it("有提示就在頁頂畫一條", async () => {
    const host = await render(
      <RelationsNoticeContext.Provider value="failed">
        <MobileTask {...props()} />
      </RelationsNoticeContext.Provider>,
    );
    expect(host.querySelectorAll(".relations-bar")).toHaveLength(1);
    expect(host.textContent).toContain("會自動重讀");
  });
});

describe("手機任務頁：第一屏", () => {
  it("頂端有編號、標題、等級、狀態那一行（頂端的細節在 MobileTaskHead.test.tsx）", async () => {
    const host = await render(<MobileTask {...props({ task: mk(5, { title: "改按鈕" }) })} />);
    const t = host.textContent!;
    expect(host.querySelector(".m-task-title .crumb-num-self")!.textContent).toBe("5");
    expect(t).toContain("改按鈕");
    expect(t).toContain("一般");
    expect(host.querySelector("[data-part='task-head'] [data-part='status']")).not.toBeNull();
    expect(host.querySelector(".handling-kind, .age-badge")).toBeNull();
  });

  it("等級是 null 與 conflict 各寫各的", async () => {
    const none = await render(<MobileTask {...props({ task: mk(5, { severity: { level: null, labels: [], conflict: false } }) })} />);
    expect(none.textContent).toContain("還沒分級");
    const bad = await render(<MobileTask {...props({ task: mk(6, { severity: { level: null, labels: ["a", "b"], conflict: true } }) })} />);
    expect(bad.textContent).toContain("標籤互相矛盾");
  });

  it("很長的標題完整出現在文件裡", async () => {
    const long = "很長的標題".repeat(80);
    const host = await render(<MobileTask {...props({ task: mk(5, { title: long }) })} />);
    expect(host.textContent).toContain(long);
  });

  it("返回連結是內容區第一個元素：開著連產線", async () => {
    const host = await render(<MobileTask {...props()} />);
    const first = host.querySelector(".m-task")!.firstElementChild as HTMLAnchorElement;
    expect(first.textContent).toBe("‹ 產線");
    expect(first.getAttribute("href")).toBe("#/m/line");
  });

  it("已關的狀態那一行寫已關掉，返回連已完成", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ndjson({ type: "task", task: mk(5) })));
    const task = mk(5, { state: "closed", place: null, slim: true } as never);
    task.line.waiting = ["不該出現"];
    const host = await render(<MobileTask {...props({ task })} />);
    const back = host.querySelector(".m-task")!.firstElementChild as HTMLAnchorElement;
    expect(back.textContent).toBe("‹ 已完成");
    expect(back.getAttribute("href")).toBe("#/m/done");
    expect(host.querySelector("[data-part='status']")!.textContent).toBe("已關掉");
  });
});

describe("手機任務頁：GitHub 連結", () => {
  it("新分頁、noopener", async () => {
    const host = await render(<MobileTask {...props()} />);
    const a = host.querySelector<HTMLAnchorElement>(".m-task-title a.crumb-gh")!;
    expect(a.getAttribute("href")).toBe("https://github.com/acme/widgets/issues/5");
    expect(a.getAttribute("target")).toBe("_blank");
    expect(a.getAttribute("rel")).toContain("noreferrer");
    expect(a.getAttribute("aria-label")).toBe("在 GitHub 開啟");
    expect(host.querySelector(".m-task-head-line a")).toBeNull();
  });

  it("repo 空時不畫", async () => {
    const host = await render(<MobileTask {...props({ repo: "" })} />);
    expect(host.querySelector("a.crumb-gh")).toBeNull();
  });

  it("子任務：標題列有主任務連結指向手機版，沒有「主任務：」字樣", async () => {
    const task = mk(5);
    const tasks = [task, mk(1, { title: "母" })];
    const host = await render(<MobileTask {...props({ task, tasks, relations: loaded({ 5: rel({ parent: 1 }) }) })} />);
    const a = host.querySelector<HTMLAnchorElement>(".m-task-title a.crumb-parent")!;
    expect(a.getAttribute("href")).toBe("#/m/task/1");
    expect(host.textContent).not.toContain("主任務：");
  });

  it("非子任務：標題列沒有斜線與主任務段", async () => {
    const host = await render(<MobileTask {...props()} />);
    expect(host.querySelector(".m-task-title .crumb-parent, .m-task-title .crumb-sep")).toBeNull();
  });

  it("mobile.css：標題列連結與 GitHub 圖示可點範圍 44px", () => {
    const css = readFileSync("src/web/mobile/mobile.css", "utf8");
    expect(css).toMatch(/\.m-task-title \.crumb-parent,\s*\.m-task-title \.crumb-gh\s*\{[^}]*min-height:\s*44px/);
  });
});

describe("手機任務頁：關係後到時的預設選中", () => {
  it("直接開主任務：關係還沒讀到時選中的站，讀到之後落在「子任務」", async () => {
    const base = mk(5);
    const task = mk(5, { line: { ...base.line, current: "實作" } });
    const tasks = [task, mk(8, { title: "子" })];
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createTestRoot(host);
    const show = async (relations: RelationsState): Promise<void> => {
      await act(async () =>
        root.render(
          <MantineProvider>
            <MobileTask {...props({ task, tasks, relations })} />
          </MantineProvider>,
        ),
      );
    };
    await show(LOADING);
    await show(loaded({ 5: rel({ children: [8] }), 8: rel({ parent: 5 }) }));
    const current = host.querySelectorAll('[aria-current="true"]');
    expect(current).toHaveLength(1);
    expect(current[0]!.textContent).toContain("子任務");
  });
});

describe("手機任務頁：收合區塊與子任務、決定", () => {
  it("決定預設沒有 open；舊的內文、留言、關聯區塊拿掉了", async () => {
    const host = await render(<MobileTask {...props()} />);
    expect(sec(host, "decisions").open).toBe(false);
    expect(host.querySelector('details[data-section="body"], details[data-section="comments"], details[data-section="relations"]')).toBeNull();
    await act(async () => {
      sec(host, "decisions").open = true;
    });
    expect(sec(host, "decisions").open).toBe(true);
  });

  it("空的各寫沒有決定、沒有子任務", async () => {
    const host = await render(<MobileTask {...props()} />);
    expect(sec(host, "decisions").textContent).toContain("沒有決定");
    expect(host.textContent).toContain("沒有子任務");
  });

  it("父、子、被擋住、擋住別人的編號連結在整頁各只出現一次", async () => {
    const task = mk(5);
    const tasks = [task, mk(1, { title: "母" }), mk(8, { title: "子" }), mk(7, { title: "擋我" }), mk(9, { title: "被我擋" })];
    const host = await render(
      <MobileTask {...props({ task, tasks, relations: loaded({ 5: rel({ parent: 1, children: [8], blocked_by: [7], blocks: [9] }) }) })} />,
    );
    for (const n of [1, 7, 8, 9]) expect(host.querySelectorAll(`a[href="#/m/task/${n}"]`)).toHaveLength(1);
  });

  it("關聯讀不到寫讀不到，不寫沒有子任務；讀取中用骨架", async () => {
    const un = await render(<MobileTask {...props({ relations: loaded({ 5: rel({ status: "unreadable", reason: "逾時" }) }) })} />);
    expect(un.textContent).toContain("讀不到：逾時");
    expect(un.textContent).not.toContain("沒有子任務");
    const nc = await render(<MobileTask {...props({ relations: { phase: "loaded", status: "no-credential", relations: {} } })} />);
    expect(nc.textContent).toContain("讀不到：沒有原因文字");
    expect(nc.textContent).not.toContain("沒有子任務");
    const ld = await render(<MobileTask {...props({ relations: LOADING })} />);
    expect(ld.textContent).not.toContain("沒有子任務");
    expect(ld.querySelector('[data-part="children"] [role="status"] .skel')).not.toBeNull();
  });

});

describe("手機任務頁：只讀", () => {
  it("button 只有頂端狀態那一行與決定模式、步驟、決定；沒有 form、textarea、input；不 import 動作紀錄與 log", async () => {
    const task = mk(5, { decisions: [{ station: "verify", at: "2026-01-02T03:04:05Z", what: "問", result: "合併了", who: "owner" }] });
    const host = await render(<MobileTask {...props({ task })} />);
    expect(host.querySelector("form, textarea, input, select")).toBeNull();
    // 展開的那一站是電腦版同一個元件，裡面的說明按鈕不算；其餘的 button 只有狀態那一行、決定模式、步驟、決定。
    const parts = new Set([...host.querySelectorAll("button")].filter((b) => b.closest(".m-step-content") === null).map((b) => b.getAttribute("data-part")));
    expect([...parts].sort()).toEqual(["decision", "gate-mode", "status", "step"]);
    const src = readFileSync("src/web/mobile/MobileTask.tsx", "utf8");
    for (const name of ["StationTabs", "Ask", "ActionDock", "ContainerLog"]) expect(src, name).not.toMatch(new RegExp(`import[^\\n]*\\b${name}\\b`));
  });
});

// 停下來的任務：派工的等待代號是工人失敗，停在 over 給的那一站（沒給是實作）。
function stoppedTask(number = 5, over: Partial<Task> = {}, station: Comment["station"] = "實作"): Task {
  const base = mk(number);
  const body = ["<!-- fac-station: dispatch -->", "派工：工人結束，結束碼 1。", "", "~~~~text", "Error: 無法讀取", "~~~~"].join("\n");
  return mk(number, {
    status_labels: ["fac-ready"],
    line: {
      ...base.line,
      current: station,
      stations: [{ station, visited: true, current: true, label_events: [], trace: null, comments: [comment(body, "2026-01-10T09:00:00Z", station)] }],
    } as never,
    place: { box: station, state: "waiting", since: "2026-01-10T09:00:00Z" } as never,
    waiting_note: { code: "worker-failed", reason: "工人結束" } as never,
    ...over,
  });
}

const content = (host: HTMLElement): HTMLElement => host.querySelector<HTMLElement>("#m-step-content")!;
const stoppedBlock = (host: HTMLElement): HTMLElement | null => host.querySelector<HTMLElement>('[data-part="mobile-stopped"]');
const selectedStep = (host: HTMLElement): string =>
  host.querySelector('.m-stepper [aria-current="true"]')!.closest("[data-step]")!.getAttribute("data-step")!;
const pickStep = async (host: HTMLElement, key: string): Promise<void> => {
  await act(async () => host.querySelector<HTMLButtonElement>(`#m-step-${key}`)!.click());
};

describe("手機任務頁：設計稿收起來的狀態（design-preview-open 2.2）", () => {
  it("收起第一個資料夾，換到別步再回內文，還是收著", async () => {
    vi.stubGlobal("fetch", vi.fn(async (url: string) => (String(url).startsWith("/api/design-dir") ? Response.json({ entries: [] }) : new Response("x", { status: 500 }))));
    const host = await render(<MobileTask {...props({ task: mk(5, { body: "## 廠主附的設計稿\n\n- 在哪：docs/design/f/\n" }) })} />);
    const folder = (): HTMLElement => host.querySelector<HTMLElement>("[data-design-toggle]")!;
    const start = selectedStep(host);
    await pickStep(host, "body");
    expect(folder().getAttribute("aria-expanded")).toBe("true");
    await act(async () => folder().click());
    await pickStep(host, start);
    expect(host.querySelector('[data-block="design-preview"]')).toBeNull();
    await pickStep(host, "body");
    expect(folder().getAttribute("aria-expanded")).toBe("false");
  });
});

describe("手機任務頁：停下來的說明", () => {
  it("一進頁就選著停下來的那一站，說明在原本內容之上，原本內容照舊在", async () => {
    const host = await render(<MobileTask {...props({ task: stoppedTask() })} />);
    expect(selectedStep(host)).toBe("implement");
    const block = stoppedBlock(host)!;
    expect(block.textContent).toContain("工人失敗了，任務的狀態沒有往前");
    expect(block.parentElement).toBe(content(host));
    // 前面只可能是浮動目錄；後面是實作站原本的內容。
    expect(block.previousElementSibling?.textContent ?? "").toBe("");
    const after: string[] = [];
    for (let el = block.nextElementSibling; el !== null; el = el.nextElementSibling) after.push(el.textContent ?? "");
    expect(after.join("")).toContain("第 1 輪");
    expect(after.join("")).toContain("執行紀錄");
  });

  it("停在審查站：選著審查站，也畫", async () => {
    const host = await render(<MobileTask {...props({ task: stoppedTask(5, {}, "審查") })} />);
    expect(selectedStep(host)).toBe("review");
    expect(stoppedBlock(host)).not.toBeNull();
  });

  it("停在待裁決（連續被砍掉）：掛在停下來的那一站", async () => {
    const t = stoppedTask(5, {
      status_labels: ["fac-needs-decision"],
      place: { box: "待裁決", state: "waiting", since: "2026-01-10T09:00:00Z", stopped_from: "實作" } as never,
      waiting_note: { code: "needs-decision", reason: "待裁決" } as never,
    });
    t.line.stations[0]!.comments![0]!.body = "<!-- fac-station: dispatch -->\n派工：同一筆連續兩次跑到一半被砍掉。";
    const host = await render(<MobileTask {...props({ task: t })} />);
    expect(selectedStep(host)).toBe("implement");
    expect(stoppedBlock(host)!.getAttribute("data-stopped")).toBe("cut");
  });

  it("選著別的步驟（內文、別的站）不畫，選回來又畫", async () => {
    const task = stoppedTask();
    task.line.stations.unshift({ station: "分辨", visited: true, comments: [] } as never);
    const host = await render(<MobileTask {...props({ task })} />);
    for (const key of ["body", "triage"]) {
      await pickStep(host, key);
      expect(selectedStep(host)).toBe(key);
      expect(stoppedBlock(host), key).toBeNull();
    }
    await pickStep(host, "implement");
    expect(stoppedBlock(host)).not.toBeNull();
  });

  it("停在規格站：規格那一站畫，底下四步不畫", async () => {
    const host = await render(<MobileTask {...props({ task: stoppedTask(5, {}, "規格") })} />);
    expect(selectedStep(host)).toBe("spec");
    expect(stoppedBlock(host)).not.toBeNull();
    await pickStep(host, "spec-requirements");
    expect(selectedStep(host)).toBe("spec-requirements");
    expect(stoppedBlock(host)).toBeNull();
  });

  it("停在分辨站照現在畫", async () => {
    // 第二筆的 place.box 不是分辨（異常框掛在最後走過的站），只靠站別擋。
    for (const over of [{}, { place: { box: "異常", state: "waiting", since: null } as never }]) {
      const host = await render(<MobileTask {...props({ task: stoppedTask(5, over, "分辨") })} />);
      expect(selectedStep(host)).toBe("triage");
      expect(stoppedBlock(host)).toBeNull();
      document.body.innerHTML = "";
    }
  });

  it("停下來的那一站由子任務代表：不畫", async () => {
    const task = stoppedTask();
    const tasks = [task, mk(1, { title: "母" }), mk(8, { title: "子" })];
    // 主任務：步驟列只有「子任務」那一格。
    const main = await render(<MobileTask {...props({ task, tasks, relations: loaded({ 5: rel({ children: [8] }), 8: rel({ parent: 5 }) }) })} />);
    expect(selectedStep(main)).toBe("subtasks");
    expect(stoppedBlock(main)).toBeNull();
    document.body.innerHTML = "";
    // 自己是子任務又有子任務：步驟列有實作站，但那一站由子任務代表。
    const both = await render(<MobileTask {...props({ task, tasks, relations: loaded({ 5: rel({ parent: 1, children: [8] }) }) })} />);
    await pickStep(both, "implement");
    expect(selectedStep(both)).toBe("implement");
    expect(stoppedBlock(both)).toBeNull();
  });

  it("還在等派工、已經關掉，都不畫", async () => {
    const queued = await render(<MobileTask {...props({ task: stoppedTask(5, { waiting_note: { code: "slots-full", reason: "忙線" } as never }) })} />);
    expect(stoppedBlock(queued)).toBeNull();
    document.body.innerHTML = "";
    const task = stoppedTask(5, { state: "closed", place: null });
    vi.stubGlobal("fetch", vi.fn(async () => ndjson({ type: "task", task })));
    const closed = await render(<MobileTask {...props({ task })} />);
    await pickStep(closed, "implement");
    expect(stoppedBlock(closed)).toBeNull();
  });

  it("整頁會送出的按鈕只有「重新派工」一顆", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ ok: false, error: "沒有憑證，按鈕不會送出" })));
    vi.stubGlobal("fetch", f);
    const host = await render(<MobileTask {...props({ task: stoppedTask() })} />);
    expect(host.querySelector("form, textarea, input, select")).toBeNull();
    const posts = (): string[] =>
      (f.mock.calls as unknown as [string, RequestInit?][]).filter(([, init]) => (init?.method ?? "GET") !== "GET").map(([url]) => url);
    // 步驟列的按鈕只換畫面；其餘每一顆都按一次。
    for (const b of [...host.querySelectorAll("button")].filter((x) => x.closest(".m-stepper") === null)) {
      if (b.getAttribute("data-part") === "status") continue;
      await act(async () => b.click());
    }
    expect(posts()).toEqual(["/api/tasks/5/rerun"]);
  });
});

describe("手機任務頁：讀取中、失敗、找不到", () => {
  it("tasks 還沒讀完", async () => {
    const host = await render(<MobileTask {...props({ tasks: null })} />);
    expect(host.textContent).not.toContain("讀取中");
    expect(host.querySelector('[role="status"] .skel')).not.toBeNull();
    expect((host.querySelector(".m-task")!.firstElementChild as HTMLAnchorElement).getAttribute("href")).toBe("#/m/line");
  });

  it("失敗寫原因、有重試、不寫找不到；重試只呼叫 onRetry", async () => {
    const onRetry = vi.fn();
    const host = await render(<MobileTask {...props({ tasks: null, failure: "壞了", onRetry })} />);
    expect(host.textContent).toContain("讀取失敗：壞了");
    expect(host.textContent).not.toContain("找不到");
    const buttons = host.querySelectorAll("button");
    expect(buttons).toHaveLength(1);
    await act(async () => buttons[0]!.click());
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect((host.querySelector(".m-task")!.firstElementChild as HTMLAnchorElement).getAttribute("href")).toBe("#/m/line");
  });

  it("編號不在清單、網址不是編號：找不到", async () => {
    const a = await render(<MobileTask {...props({ number: 99999, raw: "99999" })} />);
    expect(a.textContent).toContain("找不到 #99999");
    const b = await render(<MobileTask {...props({ number: null, raw: "abc" })} />);
    expect(b.textContent).toContain("找不到 #abc");
  });
});

describe("手機任務頁：請求預算", () => {
  const closedTask = (): Task => mk(7, { state: "closed", place: null, slim: true } as never);

  beforeEach(() => {
    vi.useFakeTimers();
  });

  it("開著的任務只讀 1 次歷史，推進 60 秒也不增加", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ entries: [], failed: [] })));
    vi.stubGlobal("fetch", f);
    await render(<MobileTask {...props()} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(f.mock.calls.map((c) => (c as unknown as [string])[0])).toEqual(["/api/tasks/5/history"]);
  });

  it("已關任務讀完整版與歷史各 1 次，推進 60 秒不增加，內文與留言換成完整版", async () => {
    const full = mk(7, { body: "完整內文" });
    full.line.stations = [{ station: "實作", comments: [comment("完整留言", "2026-01-01T00:00:00Z")] }] as never;
    const f = vi.fn(async () => ndjson({ type: "task", task: full }));
    vi.stubGlobal("fetch", f);
    const host = await render(<MobileTask {...props({ task: closedTask() })} />);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    // 讀取畫面的關鍵詞說明另外讀 /api/glossary，不算任務的請求。
    const urls = f.mock.calls.map((c) => (c as unknown as [string])[0]).filter((u) => u.startsWith("/api/tasks/"));
    // 已關任務一進頁預設展開上線；這一筆沒走過上線，不畫佇列，也不讀它。
    expect(urls).toEqual(["/api/tasks/7/load", "/api/tasks/7/history"]);
    // 已關任務預設展開上線；內文那一步按開來看。
    await act(async () => host.querySelector<HTMLButtonElement>("#m-step-body")!.click());
    expect(host.textContent).toContain("完整內文");
  });

  it("讀取中：Back 之下只有一個讀取畫面，有進度條、百分比、秒數，沒有各節的占位", async () => {
    const enc = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start: (c) => {
        c.enqueue(enc.encode(`${JSON.stringify({ type: "run", key: "tasks" })}\n`));
      },
    });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(body)));
    const pending = await render(<MobileTask {...props({ task: closedTask() })} />);
    expect(pending.querySelectorAll(".loading-screen").length).toBe(1);
    expect(pending.querySelector(".progress")).not.toBeNull();
    expect(pending.querySelector(".pct strong")!.textContent).toMatch(/%$/);
    expect(pending.querySelector(".pct span")!.textContent).toMatch(/秒$/);
    expect(pending.querySelector("details.m-task-sec")).toBeNull();
    expect((pending.querySelector(".m-task")!.firstElementChild as HTMLElement).className).toBe("m-back");
  });

  it("失敗在原處寫讀不到並可重試；not-found 寫找不到、沒有讀取失敗", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ndjson({ type: "fail", key: "specs", reason: "爆了" })));
    const failed = await render(<MobileTask {...props({ task: closedTask() })} />);
    expect(failed.textContent).toContain("讀不到：爆了");
    expect(failed.querySelector(".m-task-retry")!.textContent).toBe("重試");
    document.body.innerHTML = "";
    vi.stubGlobal("fetch", vi.fn(async () => ndjson({ type: "not-found" })));
    const gone = await render(<MobileTask {...props({ task: closedTask() })} />);
    expect(gone.textContent).toContain("找不到 #7");
    expect(gone.textContent).not.toContain("讀不到");
    expect(gone.textContent).not.toContain("讀取失敗");
  });
});

describe("手機任務頁：樣式表", () => {
  it("可按的東西 44px、折行、等寬數字", () => {
    const css = readFileSync("src/web/mobile/mobile.css", "utf8");
    expect(css).toMatch(/\.m-task-sec > summary\s*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/\.m-task \.m-task-retry\s*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/\.m-task-ref\s*\{[^}]*min-height:\s*44px/);
    expect(css).toMatch(/\.m-task-title\s*\{[^}]*overflow-wrap:\s*anywhere/);
    expect(css).toMatch(/\.m-task-num\s*\{[^}]*tabular-nums/);
  });
});
