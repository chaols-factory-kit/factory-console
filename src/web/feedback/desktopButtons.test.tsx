// @vitest-environment jsdom
// F1：桌面的送出點全部走共用的 hook。
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import { useDispatch } from "../dispatch/DispatchButton.tsx";
import { Providers } from "../Providers.tsx";
import { TriageButtons } from "../task/stations/TriageButtons.tsx";
import { clearSentDecisions } from "../actions/sentDecision.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { WithFeed } from "./WithFeed.tsx";

// 桌面的送出點。每一個都要用共用的 hook，也不再整頁重讀。
const FILES = [
  "actions/Merge.tsx",
  "actions/Triage.tsx",
  "actions/StepBack.tsx",
  "actions/Review.tsx",
  "actions/WontDo.tsx",
  "actions/NewTask.tsx",
  "actions/AnswerBar.tsx",
  "decide/Reviewed.tsx",
  "actions/useReturnSubmit.ts",
  "task/ReturnBar.tsx",
  "task/stations/SpecBar.tsx",
  "task/stations/TriageButtons.tsx",
  "specs/ApprovalBar.tsx",
  "settings/GateCard.tsx",
  "settings/SettingsContent.tsx",
  "dispatch/DispatchButton.tsx",
];

describe("桌面送出點換過去", () => {
  for (const f of FILES) {
    it(`${f}：用共用的按鈕或 hook，不整頁重讀`, () => {
      const src = readFileSync(resolve(__dirname, "..", f), "utf8");
      expect(/useSend\(|ActionButton/.test(src), "要用 useSend 或 ActionButton").toBe(true);
      expect(src.includes("reloadPage"), "不再整頁重讀").toBe(false);
      expect(src.includes("window.location.reload"), "不再整頁重讀").toBe(false);
    });
  }

  it("帶 meta 的送出點都給了 actionKey 與白話動作名", () => {
    for (const f of FILES) {
      const src = readFileSync(resolve(__dirname, "..", f), "utf8");
      if (!src.includes("useSend(")) continue;
      expect(src, f).toMatch(/actionKey/);
      expect(src, f).toMatch(/label:/);
    }
  });
});

const task = { number: 7, status_labels: ["fac-needs-decision"] } as unknown as Task;

beforeAll(() => {
  window.matchMedia ??= ((q: string) => ({
    matches: false,
    media: q,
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
  // 已送出的決定與按鈕鎖是模組層級的：上一條送出的不帶到下一條。
  clearSentDecisions();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  cleanupTestRoots();
  document.body.innerHTML = "";
});

async function mount(node: ReactNode): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <Providers>
        <WithFeed>{node}</WithFeed>
      </Providers>,
    );
  });
  return host;
}

const buttons = (host: HTMLElement): HTMLButtonElement[] => [...host.querySelectorAll("button")];
const byText = (host: HTMLElement, t: string): HTMLButtonElement | undefined => buttons(host).find((b) => (b.textContent ?? "").includes(t));

describe("按下去的那一刻", () => {
  let release: (r: Response) => void = () => {};
  beforeEach(() => {
    vi.stubGlobal("fetch", () => new Promise<Response>((res) => (release = res)));
  });

  it("按的那顆是「已送出」，同一排其他顆鎖住，沒有「送出中」", async () => {
    const host = await mount(<TriageButtons task={task} scene="deciding" />);
    await act(async () => {
      byText(host, "判定不做")!.click();
    });
    const sent = buttons(host).filter((b) => b.getAttribute("data-state") === "sent");
    expect(sent).toHaveLength(1);
    expect(sent[0]!.textContent).toContain("已送出");
    expect(sent[0]!.disabled).toBe(true);
    expect(buttons(host).every((b) => b.disabled)).toBe(true);
    expect(host.textContent).not.toContain("送出中");
    await act(async () => release(new Response(JSON.stringify({ ok: true }))));
  });

  it("成功：先換成結果字樣；失敗：回到可按，失敗列有統一的前綴", async () => {
    const host = await mount(<TriageButtons task={task} scene="deciding" />);
    await act(async () => {
      byText(host, "送回分辨")!.click();
    });
    await act(async () => release(new Response(JSON.stringify({ ok: true }))));
    expect(buttons(host).some((b) => b.getAttribute("data-state") === "ok" && (b.textContent ?? "").includes("已送回分辨"))).toBe(true);
    expect(host.querySelector('[data-feed-row="ok"]')).not.toBeNull();
  });

  it("失敗：按鈕回到可按，失敗列寫「送出失敗：…」", async () => {
    const host = await mount(<TriageButtons task={task} scene="deciding" />);
    await act(async () => {
      byText(host, "判定不做")!.click();
    });
    await act(async () => release(new Response(JSON.stringify({ ok: false, error: "GitHub 說不行" }))));
    expect(buttons(host).every((b) => !b.disabled)).toBe(true);
    const row = host.querySelector('[data-feed-row="fail"]')!;
    expect(row.textContent).toBe("送出失敗：GitHub 說不行");
    expect(row.getAttribute("data-label")).toBe("判定不做");
  });
});

describe("跑派工", () => {
  function Probe(): ReactNode {
    const d = useDispatch();
    return (
      <div>
        <button type="button" onClick={d.onRun}>
          跑
        </button>
        <span data-running={String(d.run?.running ?? false)} />
      </div>
    );
  }

  it("按下去同一個 tick 就算進行中，不等輪詢回報 running", async () => {
    vi.stubGlobal("fetch", (input: unknown) => {
      // 讀 /api/dispatch 的回「沒在跑」；POST 一直不回
      if (String(input) === "/api/dispatch") return Promise.resolve(new Response(JSON.stringify({ running: false, jobs: [], others: [], stdout: "", stderr: "" })));
      return new Promise<Response>(() => {});
    });
    const host = await mount(<Probe />);
    expect(host.querySelector("[data-running]")!.getAttribute("data-running")).toBe("false");
    await act(async () => {
      host.querySelector("button")!.click();
    });
    expect(host.querySelector("[data-running]")!.getAttribute("data-running")).toBe("true");
  });
});
