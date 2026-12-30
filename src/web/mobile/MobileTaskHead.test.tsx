// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { MantineProvider } from "@mantine/core";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Relations, Task } from "../../shared/model.ts";
import type { RelationsState } from "../relations/useRelations.ts";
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
});

async function render(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createTestRoot(host);
  await act(async () => root.render(<MantineProvider>{node}</MantineProvider>));
  return host;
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

const loaded = (r: Record<number, Relations>): RelationsState => ({ phase: "loaded", status: "ok", relations: r });

function props(over: Partial<MobileTaskProps> & { task?: Task; rel?: Relations } = {}): MobileTaskProps {
  const task = over.task ?? mk(5);
  const r = over.rel ?? rel();
  const relations = over.relations ?? loaded({ [task.number]: r });
  const { task: _t, rel: _r, ...rest } = over;
  return {
    tasks: [task],
    number: task.number,
    raw: String(task.number),
    failure: null,
    relations,
    repo: "acme/widgets",
    onRetry: () => {},
    specs: [],
    now: "2026-01-10T09:30:00Z",
    relation: r,
    ...rest,
  };
}

const head = (host: HTMLElement): HTMLElement => host.querySelector<HTMLElement>("[data-part='task-head']")!;

describe("手機任務頁頂端", () => {
  it("編號、標題、狀態那一行、GitHub 圖示", async () => {
    const host = await render(<MobileTask {...props({ task: mk(5, { title: "改按鈕" }) })} />);
    const h = head(host);
    expect(h.querySelector(".crumb-num-self")!.textContent).toBe("5");
    expect(h.querySelector(".crumb-self-title")!.textContent).toBe("改按鈕");
    expect(h.querySelector("[data-part='status']")!.textContent).toContain("分辨");
    const gh = h.querySelector<HTMLAnchorElement>("a[data-part='github']")!;
    expect(gh.closest(".m-task-title")).not.toBeNull();
    expect(gh.textContent).toBe("");
    expect(gh.getAttribute("aria-label")).toBe("在 GitHub 開啟");
    expect(gh.getAttribute("target")).toBe("_blank");
    expect(gh.getAttribute("href")).toBe("https://github.com/acme/widgets/issues/5");
  });

  it("repo 空字串不畫 GitHub 連結", async () => {
    const host = await render(<MobileTask {...props({ repo: "" })} />);
    expect(head(host).querySelector("[data-part='github']")).toBeNull();
  });

  it("很長的標題完整出現在文件裡", async () => {
    const long = "很長的標題".repeat(80);
    const host = await render(<MobileTask {...props({ task: mk(5, { title: long }) })} />);
    expect(head(host).textContent).toContain(long);
  });

  it("六行小字清單：沒有值的四行各寫各的", async () => {
    const task = mk(5, { severity: { level: null, labels: [], conflict: false } });
    const host = await render(<MobileTask {...props({ task })} />);
    const facts = head(host).querySelector("dl")!;
    expect(facts.querySelectorAll("dt")).toHaveLength(6);
    const t = facts.textContent!;
    expect(t).toContain("還沒分級");
    expect(t).toContain("還沒分類");
    expect(t).toContain("還沒有 PR");
    expect(t).toMatch(/被擋住沒有/);
  });

  it("有值的寫值：等級、類型、PR", async () => {
    const task = mk(5, {
      kind_labels: ["fac-kind-bug"],
      pulls: [{ number: 12, state: "open", ci: "success", head_sha: "abcdef1234" }] as never,
    });
    const host = await render(<MobileTask {...props({ task })} />);
    const t = head(host).querySelector("dl")!.textContent!;
    expect(t).toContain("一般");
    expect(t).toContain("#12");
    expect(t).toContain("通過");
    expect(t).not.toContain("還沒有 PR");
  });

  // specs/pr-row：PR 那一列換成 PR、CI、commit 三列，內容跟電腦右欄一樣。
  describe("PR、CI、commit 三列", () => {
    const pr = (number: number, over: Record<string, unknown> = {}) => ({ number, state: "open", ci: "success", head_sha: "abcdef1234567", ...over });
    const show = async (pulls: unknown[], over: Partial<MobileTaskProps> = {}): Promise<HTMLElement> =>
      head(await render(<MobileTask {...props({ task: mk(5, { pulls: pulls as never }), ...over })} />)).querySelector<HTMLElement>("dl")!;
    const cell = (dl: HTMLElement, row: string): HTMLElement | null => dl.querySelector<HTMLElement>(`dd[data-row="${row}"]`);
    const chips = (dl: HTMLElement, row: string): string[] => [...cell(dl, row)!.querySelectorAll(".chip")].map((c) => c.textContent ?? "");
    const labels = (dl: HTMLElement): string[] => [...dl.querySelectorAll("dt")].map((d) => d.textContent ?? "");

    it("有 PR：三列在原本 PR 那一列的位置，其他列照舊", async () => {
      const dl = await show([pr(12)]);
      expect(labels(dl)).toEqual(["等級", "類型", "誰處理", "決定模式", "PR", "CI", "commit", "被擋住"]);
      for (const row of ["pr", "ci", "sha"]) expect(dl.querySelector(`dt[data-row="${row}"]`)).not.toBeNull();
      expect(cell(dl, "pr")!.textContent).toBe("#12開著");
      expect(chips(dl, "pr")).toEqual(["開著"]);
      expect(chips(dl, "ci")).toEqual(["通過"]);
      expect(cell(dl, "sha")!.textContent).toBe("abcdef1");
    });

    it("PR 編號與 commit 七碼是開新分頁的文字連結", async () => {
      const dl = await show([pr(12)]);
      const link = (row: string): HTMLAnchorElement => cell(dl, row)!.querySelector<HTMLAnchorElement>("a")!;
      expect(link("pr").textContent).toBe("#12");
      expect(link("pr").getAttribute("href")).toBe("https://github.com/acme/widgets/pull/12");
      expect(link("sha").textContent).toBe("abcdef1");
      expect(link("sha").getAttribute("href")).toBe("https://github.com/acme/widgets/commit/abcdef1234567");
      for (const row of ["pr", "sha"]) {
        expect(link(row).getAttribute("target"), row).toBe("_blank");
        expect(link(row).getAttribute("rel"), row).toContain("noopener");
        expect(link(row).classList.contains("text-link"), row).toBe(true);
        expect(link(row).querySelector(".chip"), row).toBeNull();
        expect(cell(dl, row)!.querySelectorAll("a"), row).toHaveLength(1);
      }
      expect(cell(dl, "ci")!.querySelector("a, button")).toBeNull();
    });

    it("沒有 repo 名稱：編號與七碼照寫但不能點", async () => {
      const dl = await show([pr(12)], { repo: "" });
      expect(cell(dl, "pr")!.textContent).toBe("#12開著");
      expect(cell(dl, "sha")!.textContent).toBe("abcdef1");
      expect(cell(dl, "pr")!.querySelector("a")).toBeNull();
      expect(cell(dl, "sha")!.querySelector("a")).toBeNull();
    });

    it.each([
      ["open", "開著"],
      ["merged", "已合併"],
      ["closed", "已關掉"],
    ])("PR 狀態 %s 寫 %s", async (state, name) => {
      expect((await show([pr(12, { state })])).querySelector('dd[data-row="pr"]')!.textContent).toBe(`#12${name}`);
    });

    it.each([
      ["success", "通過"],
      ["failure", "失敗"],
      ["pending", "跑著"],
      ["none", "沒有"],
    ])("CI %s 寫 %s", async (ci, name) => {
      expect(chips(await show([pr(12, { ci })]), "ci")).toEqual([name]);
    });

    it("兩個以上的 PR：寫最後一個開著的，沒有開著的寫最後一個", async () => {
      const open = await show([pr(11), pr(12, { state: "closed" })]);
      expect(cell(open, "pr")!.textContent).toBe("#11開著");
      const none = await show([pr(11, { state: "merged" }), pr(12, { state: "closed" })]);
      expect(cell(none, "pr")!.textContent).toBe("#12已關掉");
    });

    it("沒有 PR：PR 列寫「還沒有 PR」，沒有 CI 與 commit 兩列", async () => {
      const dl = await show([]);
      expect(cell(dl, "pr")!.textContent).toBe("還沒有 PR");
      expect(labels(dl)).toEqual(["等級", "類型", "誰處理", "決定模式", "PR", "被擋住"]);
    });

    it("mobile.css：「看 diff」、PR 與 commit 連結高 44px", () => {
      const css = readFileSync("src/web/mobile/mobile.css", "utf8");
      for (const selector of [".m-task .pr-line-diff", ".m-task .m-task-pr-link", ".m-task .m-task-sha-link"]) {
        const rule = css.split("}").find((r) => r.split("{")[0]!.split(",").some((s) => s.trim().endsWith(selector)));
        expect(rule, `mobile.css 沒有 ${selector}`).toBeDefined();
        expect(rule).toMatch(/min-height:\s*44px/);
      }
    });
  });

  // specs/mobile-task-info Requirement 1：停下來的原因寫在「誰處理」旁邊。
  describe("誰處理與停下來的原因", () => {
    const who = async (task: Task): Promise<HTMLElement> => head(await render(<MobileTask {...props({ task })} />)).querySelector<HTMLElement>('dd[data-row="who"]')!;
    const chips = (dd: HTMLElement): string[] => [...dd.querySelectorAll("span.chip")].map((c) => c.textContent ?? "");
    const waiting = (code: string): Task => mk(5, { status_labels: ["fac-needs-decision"], waiting_note: { code } as never });

    it.each([
      ["worker-failed", "工人失敗"],
      ["worker-stopped", "工人停了"],
      ["advanced-stuck", "標籤沒變"],
    ])("%s：多一個寫著%s的標籤，兩個都不能點", async (code, name) => {
      const dd = await who(waiting(code));
      expect(chips(dd)).toHaveLength(2);
      expect(chips(dd)[1]).toBe(name);
      expect(dd.querySelector("a, button")).toBeNull();
    });

    it("連續被砍掉：同一套判法", async () => {
      const task = mk(5, { status_labels: ["fac-needs-decision"] });
      const body = "<!-- fac-station: dispatch -->\n派工：工人跑到一半被砍掉";
      task.line = { ...task.line, stations: [{ comments: [{ at: "2026-01-10T09:00:00Z", body }] }] } as unknown as Task["line"];
      const dd = await who(task);
      expect(chips(dd)[1]).toBe("連續被砍掉");
      expect(dd.querySelector("a, button")).toBeNull();
    });

    it("沒停下來：只有誰處理那一個標籤", async () => {
      const dd = await who(mk(5));
      expect(chips(dd)).toHaveLength(1);
      expect(dd.textContent).toBe(chips(dd)[0]);
      expect(dd.querySelector("a, button")).toBeNull();
    });
  });

  // specs/mobile-task-info Requirement 2：提示放在清單下面。內容與經過見 MobileStuckNote.test.tsx。
  describe("PR 卡住的提示", () => {
    const show = async (pulls: unknown[]): Promise<HTMLElement> => head(await render(<MobileTask {...props({ task: mk(5, { pulls: pulls as never }) })} />));
    const red = (number: number, over: Record<string, unknown> = {}) => ({ number, state: "open", ci: "failure", head_sha: "abcdef1234567", ...over });

    it("放在頂端清單下面，剛打開是收著的，不發請求", async () => {
      const fetchMock = vi.fn();
      vi.stubGlobal("fetch", fetchMock);
      const h = await show([red(12)]);
      const note = h.querySelector<HTMLElement>("[data-part='stuck']")!;
      expect(note.previousElementSibling).toBe(h.querySelector("dl"));
      expect(note.querySelector("[aria-expanded]")!.getAttribute("aria-expanded")).toBe("false");
      // 任務頁自己讀一次歷史（最下面的入口）；提示收著的時候不多讀。
      expect(fetchMock.mock.calls.filter(([url]) => !String(url).endsWith("/history"))).toEqual([]);
    });

    it("看的是 PR 那一列寫的那一個", async () => {
      const h = await show([red(11), red(12, { ci: "success" })]);
      expect(h.querySelector("[data-part='stuck']")).toBeNull();
    });

    it("沒有 PR 沒有提示", async () => {
      expect((await show([])).querySelector("[data-part='stuck']")).toBeNull();
    });
  });

  it("等級與類型用跟中欄一樣的標籤元件", async () => {
    const task = mk(5, { kind_labels: ["fac-kind-feature"] });
    const host = await render(<MobileTask {...props({ task })} />);
    const facts = head(host).querySelector("dl")!;
    expect(facts.querySelector("[data-tag='severity'] .chip.tag-sev[data-sev='normal']")).not.toBeNull();
    expect(facts.querySelector("[data-tag='severity'] .tag-note")).not.toBeNull();
    expect(facts.querySelector("[data-tag='kind'] .chip")!.textContent).toContain("新功能");
  });

  it("等級標籤互相矛盾", async () => {
    const task = mk(5, { severity: { level: null, labels: ["a", "b"], conflict: true } });
    const host = await render(<MobileTask {...props({ task })} />);
    expect(head(host).textContent).toContain("標籤互相矛盾");
  });

  it("被擋住每筆一個連結；讀不到寫讀不到", async () => {
    const blocker = mk(3);
    const task = mk(5);
    const host = await render(<MobileTask {...props({ task, tasks: [task, blocker], rel: rel({ blocked_by: [3], blocked_by_unlisted: [8] }) })} />);
    const links = [...head(host).querySelectorAll<HTMLAnchorElement>("a[data-part='blocked-by']")];
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["#/m/task/3", "#/m/task/8"]);
    const bad = await render(<MobileTask {...props({ rel: rel({ status: "unreadable", reason: "逾時" }) })} />);
    expect(head(bad).textContent).toContain("讀不到：逾時");
    expect(head(bad).textContent).not.toMatch(/被擋住沒有/);
  });

  it("有主任務才有主任務連結", async () => {
    const parent = mk(1, { title: "母" });
    const task = mk(5);
    const withParent = await render(<MobileTask {...props({ task, tasks: [task, parent], rel: rel({ parent: 1 }) })} />);
    const a = head(withParent).querySelector<HTMLAnchorElement>("a.crumb-parent")!;
    expect(a.getAttribute("href")).toBe("#/m/task/1");
    expect(head(withParent).textContent).not.toContain("主任務：");
    const without = await render(<MobileTask {...props()} />);
    expect(head(without).querySelector(".crumb-parent")).toBeNull();
  });

  it("讀不到而退回舊資料才有提示，平常沒有；提醒裡沒有會送出的按鈕", async () => {
    const cached = await render(<MobileTask {...props({ task: mk(5, { cached_at: "2026-01-10T09:10:00Z" }) })} />);
    expect(head(cached).textContent).toContain("GitHub 讀不到，這是 20 分鐘前的資料");
    expect([...head(cached).querySelectorAll("button")].map((b) => b.getAttribute("data-part"))).toEqual(["status", "gate-mode"]);
    const fresh = await render(<MobileTask {...props()} />);
    expect(head(fresh).textContent).not.toContain("分鐘前");
  });

  it("頂端的 button 只有狀態那一行與決定模式，而且不送出任何東西", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const host = await render(<MobileTask {...props()} />);
    const buttons = [...head(host).querySelectorAll("button")];
    expect(buttons.map((b) => b.getAttribute("data-part"))).toEqual(["status", "gate-mode"]);
    expect(buttons.map((b) => b.getAttribute("type"))).toEqual(["button", "button"]);
    const before = fetchMock.mock.calls.length;
    await act(async () => buttons[0]!.click());
    expect(fetchMock.mock.calls.length).toBe(before);
    // 決定模式只讀一次關卡狀態：GET，沒有帶任何內容。
    await act(async () => buttons[1]!.click());
    expect(fetchMock.mock.calls.slice(before)).toEqual([["/api/tasks/5/gate-state"]]);
  });

  it("請求預算：開著的任務進頁只讀 1 次歷史", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    await render(<MobileTask {...props()} />);
    expect(fetchMock.mock.calls).toEqual([["/api/tasks/5/history"]]);
  });

  it("剛移走：現在的站換了而廠主沒在看它，寫移走提醒", async () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const root = createTestRoot(host);
    const at = (current: string): Task => {
      const t = mk(5);
      t.line = { ...t.line, current } as Task["line"];
      return t;
    };
    const first = at("實作");
    await act(async () => root.render(<MantineProvider><MobileTask {...props({ task: first })} /></MantineProvider>));
    expect(host.querySelector("[data-moved]")).toBeNull();
    const moved = at("審查");
    await act(async () => root.render(<MantineProvider><MobileTask {...props({ task: moved })} /></MantineProvider>));
    expect(host.querySelector("[data-moved]")).not.toBeNull();
  });
});
