// @vitest-environment jsdom
import { act } from "react";
import type { Root } from "react-dom/client";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Task } from "../../../shared/model.ts";
import { WithFeed } from "../../feedback/WithFeed.tsx";
import { Providers } from "../../Providers.tsx";
import { clearSentDecisions } from "../../actions/sentDecision.ts";
import { cleanupTestRoots, createTestRoot } from "../../testRoots.ts";
import { TriageButtons } from "./TriageButtons.tsx";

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

let root: Root;
let sent: { path: string; body: unknown }[];
let reply: { ok: boolean; error?: string };

beforeEach(() => {
  sent = [];
  reply = { ok: true };
  vi.stubGlobal("fetch", async (input: unknown, init?: { body?: string }) => {
    sent.push({ path: String(input), body: init?.body === undefined ? null : JSON.parse(init.body) });
    return new Response(JSON.stringify(reply));
  });
});

afterEach(() => {
  // 已送出的決定與按鈕鎖是模組層級的：上一條送出的不帶到下一條。
  clearSentDecisions();
  vi.unstubAllGlobals();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

const task = { number: 7, status_labels: ["fac-needs-decision"] } as unknown as Task;

async function mount(scene: "parked" | "failed" | "asking" | "deciding", onDone = (): void => {}): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  root = createTestRoot(host);
  await act(async () => {
    root.render(
      <Providers>
        <WithFeed>
          <TriageButtons task={task} scene={scene} onDone={onDone} submit={{ key: "submit", label: "送出回答", primary: true, onClick: () => {} }} />
        </WithFeed>
      </Providers>,
    );
  });
  return host;
}

const texts = (host: HTMLElement): string[] => [...host.querySelectorAll("button")].map((b) => b.textContent ?? "");
const click = async (host: HTMLElement, label: string): Promise<void> => {
  const b = [...host.querySelectorAll("button")].find((x) => x.textContent === label)!;
  await act(async () => {
    b.click();
  });
  await act(async () => {});
};

describe("TriageButtons", () => {
  it("每一種情境的按鈕：先放著 2、工人失敗 1、待補充與待裁決 3", async () => {
    expect(texts(await mount("parked"))).toEqual(["開始", "判定不做"]);
    document.body.innerHTML = "";
    expect(texts(await mount("failed"))).toEqual(["重新派工", "判定不做"]);
    document.body.innerHTML = "";
    expect(texts(await mount("asking"))).toEqual(["送出回答", "送回分辨", "判定不做"]);
    document.body.innerHTML = "";
    expect(texts(await mount("deciding"))).toEqual(["送出回答", "送回分辨", "判定不做"]);
  });

  it("三顆一樣大並排：同一列、同一個樣式，主要實心其他框線", async () => {
    const host = await mount("deciding");
    const row = host.querySelector('[data-part="triage-buttons"]')!;
    expect(row.querySelectorAll(":scope > button")).toHaveLength(3);
    // 主要實心（pri）、其他框線（sec）；樣式是 ActionButton 的 module
    const looks = [...row.querySelectorAll("button")].map((b) => (b.className.includes("pri") ? "pri" : b.className.includes("sec") ? "sec" : "?"));
    expect(looks).toEqual(["pri", "sec", "sec"]);
  });

  it("沒有舊的字：不做（fac-wont-do）、送回分辨（fac-triage）", async () => {
    const host = await mount("deciding");
    expect(host.textContent).not.toContain("fac-wont-do");
    expect(host.textContent).not.toContain("fac-triage");
  });

  it("開始打 start 路由，帶畫面上的狀態標籤", async () => {
    const done = vi.fn();
    const host = await mount("parked", done);
    await click(host, "開始");
    expect(sent).toHaveLength(1);
    expect(sent[0]!.path).toBe("/api/tasks/7/start");
    expect(sent[0]!.body).toEqual({ seen: ["fac-needs-decision"] });
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("開始失敗：畫面顯示失敗與原因，不當成做完", async () => {
    reply = { ok: false, error: "改內文失敗" };
    const done = vi.fn();
    const host = await mount("parked", done);
    await click(host, "開始");
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("送出失敗");
    expect(host.textContent).toContain("改內文失敗");
    expect(done).not.toHaveBeenCalled();
  });

  it("只有工人失敗那一格有重新派工，而且跟判定不做一樣大、並排", async () => {
    for (const scene of ["parked", "asking", "deciding"] as const) {
      document.body.innerHTML = "";
      expect(texts(await mount(scene))).not.toContain("重新派工");
    }
    document.body.innerHTML = "";
    const host = await mount("failed");
    const row = host.querySelector('[data-part="triage-buttons"]')!;
    expect(row.querySelectorAll(":scope > button")).toHaveLength(2);
    expect([...row.querySelectorAll("button")].map((b) => (b.className.includes("pri") ? "pri" : "sec"))).toEqual(["pri", "sec"]);
  });

  it("重新派工請求預算：按一次只打一次 rerun，一次完成回呼（重讀），沒有別的請求", async () => {
    const done = vi.fn();
    const host = await mount("failed", done);
    await click(host, "重新派工");
    expect(sent).toHaveLength(1);
    expect(sent[0]!.path).toBe("/api/tasks/7/rerun");
    expect(sent[0]!.body).toEqual({ seen: ["fac-needs-decision"] });
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("已重新派工（讀到標籤）：重新派工停用寫「已重新派工」，判定不做照舊可按", async () => {
    const host = document.createElement("div");
    document.body.append(host);
    root = createTestRoot(host);
    await act(async () => {
      root.render(
        <Providers>
          <WithFeed>
            <TriageButtons task={{ ...task, rerun_queued: true }} scene="failed" />
          </WithFeed>
        </Providers>,
      );
    });
    const [rerun, wontDo] = [...host.querySelectorAll("button")];
    expect(rerun!.textContent!.trim()).toBe("已重新派工");
    expect(rerun!.disabled).toBe(true);
    expect(wontDo!.disabled).toBe(false);
  });

  it("重新派工失敗：顯示原因，不重讀", async () => {
    reply = { ok: false, error: "沒有憑證，按鈕不會送出" };
    const done = vi.fn();
    const host = await mount("failed", done);
    await click(host, "重新派工");
    expect(host.querySelector('[role="alert"]')?.textContent).toContain("沒有憑證，按鈕不會送出");
    expect(done).not.toHaveBeenCalled();
  });

  it("送出中兩顆按鈕都停用", async () => {
    let release: () => void = () => {};
    vi.stubGlobal("fetch", () => new Promise<Response>((r) => (release = () => r(new Response(JSON.stringify({ ok: true }))))));
    const host = await mount("failed");
    const b = [...host.querySelectorAll("button")].find((x) => x.textContent === "重新派工")!;
    await act(async () => {
      b.click();
    });
    expect([...host.querySelectorAll("button")].every((x) => x.disabled)).toBe(true);
    await act(async () => release());
  });

  it("判定不做與送回分辨打既有的 status 路由", async () => {
    // 成功之後結果字樣停留、同一排鎖住，所以兩顆各按各的
    let host = await mount("deciding");
    await click(host, "判定不做");
    document.body.innerHTML = "";
    // 兩顆各是一次獨立的決定：上一顆的按鈕鎖不帶過來。
    clearSentDecisions();
    host = await mount("deciding");
    await click(host, "送回分辨");
    expect(sent.map((s) => s.path)).toEqual(["/api/tasks/7/status", "/api/tasks/7/status"]);
    expect(sent.map((s) => (s.body as { to: string }).to)).toEqual(["fac-wont-do", "fac-triage"]);
  });
});
