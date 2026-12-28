// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { EventResult } from "../../shared/model.ts";
import { all, button, click, mount, settings, stubMatchMedia, task, text } from "../settings/gateTestKit.tsx";
import { clearSentDecisions } from "../actions/sentDecision.ts";
import { cleanupTestRoots } from "../testRoots.ts";
import { Reviewed } from "./Reviewed.tsx";

beforeAll(stubMatchMedia);
afterEach(() => {
  // 已送出的決定與按鈕鎖是模組層級的：上一條送出的不帶到下一條。
  clearSentDecisions();
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
});

const flagged = (over = {}) => task(7, { status_labels: ["fac-review-flagged"], ...over });
const shown = (): boolean => button("看過了") !== undefined;
const mk = () => vi.fn(async (_p: string, _b: unknown): Promise<EventResult> => ({ ok: true }));

describe("決定頁的看過了", () => {
  it("review 停而且沒有 reviewed_label 時出現", async () => {
    await mount(<Reviewed task={flagged()} settings={settings()} />);
    expect(shown()).toBe(true);
  });

  it("clean 也出現", async () => {
    await mount(<Reviewed task={task(7, { status_labels: ["fac-review-clean"] })} settings={settings()} />);
    expect(shown()).toBe(true);
  });

  it("已帶 reviewed_label 時不出現", async () => {
    await mount(<Reviewed task={flagged({ gate_labels: ["fac-gate-reviewed"] })} settings={settings()} />);
    expect(shown()).toBe(false);
  });

  it("review 是自動時不出現", async () => {
    await mount(<Reviewed task={flagged()} settings={settings({ cells: { ...all("stop"), review: "auto" } })} />);
    expect(shown()).toBe(false);
  });

  it("沿用主任務的模式是自動時不出現", async () => {
    await mount(
      <Reviewed
        task={flagged()}
        parent={task(1, { gate_labels: ["fac-gate-autopilot"] })}
        settings={settings()}
      />,
    );
    expect(shown()).toBe(false);
  });

  it("不是審查標籤的任務、已關的任務不出現", async () => {
    await mount(<Reviewed task={task(7, { status_labels: ["fac-in-pr"] })} settings={settings()} />);
    expect(shown()).toBe(false);
    document.body.innerHTML = "";
    await mount(<Reviewed task={flagged({ state: "closed" })} settings={settings()} />);
    expect(shown()).toBe(false);
  });

  it("設定讀不到或沒有設定時不出現", async () => {
    await mount(<Reviewed task={flagged()} settings={null} />);
    expect(shown()).toBe(false);
    document.body.innerHTML = "";
    await mount(<Reviewed task={flagged()} settings={settings({ status: "unreadable", reviewed_label: "" })} />);
    expect(shown()).toBe(false);
  });

  it("說明寫出貼什麼與派驗證站", async () => {
    await mount(<Reviewed task={flagged()} settings={settings()} />);
    expect(text()).toContain("fac-gate-reviewed");
    expect(text()).toContain("派工下一次排任務時派驗證站");
  });

  it("說明裡「驗證站」的站名前面有圖示", async () => {
    await mount(<Reviewed task={flagged()} settings={settings()} />);
    const name = document.querySelector(".decide-reviewed .station-name")!;
    expect(name.firstElementChild!.tagName.toLowerCase()).toBe("svg");
    expect(name.textContent).toBe("驗證站");
  });

  it("按一次只送這一筆一次", async () => {
    const send = mk();
    const onDone = vi.fn();
    await mount(<Reviewed task={flagged()} settings={settings()} send={send} onDone={onDone} />);
    await click(button("看過了"));
    expect(send).toHaveBeenCalledTimes(1);
    expect(send).toHaveBeenCalledWith("/api/tasks/7/reviewed", {});
    expect(onDone).toHaveBeenCalled();
  });

  it("失敗顯示原因，不顯示成功", async () => {
    const send = vi.fn(async (): Promise<EventResult> => ({ ok: false, error: "GitHub 說不行" }));
    const onDone = vi.fn();
    await mount(<Reviewed task={flagged()} settings={settings()} send={send} onDone={onDone} />);
    await click(button("看過了"));
    expect(text()).toContain("GitHub 說不行");
    expect(text()).not.toContain("已貼上");
    expect(onDone).not.toHaveBeenCalled();
  });
});
