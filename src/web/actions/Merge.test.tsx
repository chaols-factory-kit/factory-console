// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { PullRequest, Task } from "../../shared/model.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { TestShell } from "../testing.tsx";
import { Merge } from "./Merge.tsx";
import { applyQueuedLocal, clearQueuedLocal } from "./queuedLocal.ts";
import { clearSentDecisions } from "./sentDecision.ts";

const pull = { number: 203, state: "open", evidence_valid: true, ci: "success", head_sha: "abc", queue: null } as unknown as PullRequest;
const task = { number: 10, status_labels: ["fac-review-clean"], pulls: [pull] } as unknown as Task;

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
  // 已送出的決定與按鈕鎖是模組層級的：上一條送出的不帶到下一條。
  clearSentDecisions();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  clearQueuedLocal();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

async function mount(reply: () => Promise<Response>, onDone = vi.fn()) {
  const fetchMock = vi.fn(reply);
  vi.stubGlobal("fetch", fetchMock);
  const host = document.createElement("div");
  document.body.append(host);
  await act(async () => {
    createTestRoot(host).render(
      <TestShell>
        <Merge task={task} pull={pull} onDone={onDone} />
      </TestShell>,
    );
  });
  const button = (): HTMLButtonElement => host.querySelector("button") as HTMLButtonElement;
  return { host, fetchMock, onDone, button };
}
const json = (body: unknown): (() => Promise<Response>) => async () => new Response(JSON.stringify(body), { status: 200 });

describe("合併按鈕的回饋", () => {
  it("成功有位置：寫「已送進合併佇列，第 N 位」，不重讀頁面", async () => {
    const m = await mount(json({ ok: true, queued: true, position: 3 }));
    await act(async () => m.button().click());
    expect(m.host.textContent).toContain("已送進合併佇列，第 3 位");
    expect(m.onDone).not.toHaveBeenCalled();
    expect(m.fetchMock).toHaveBeenCalledTimes(1);
    expect(m.button().disabled).toBe(true);
  });

  it("成功沒有位置：只寫「已送進合併佇列」，不寫位置", async () => {
    const m = await mount(json({ ok: true, queued: true }));
    await act(async () => m.button().click());
    expect(m.host.textContent).toContain("已送進合併佇列");
    expect(m.host.textContent).not.toMatch(/第 \d+ 位/);
  });

  it("失敗：顯示原文、不顯示成功、按鈕可再按", async () => {
    const m = await mount(json({ ok: false, error: "Pull request is not mergeable 原文" }));
    await act(async () => m.button().click());
    expect(m.host.textContent).toContain("Pull request is not mergeable 原文");
    expect(m.host.textContent).not.toContain("已送進合併佇列");
    expect(m.button().disabled).toBe(false);
  });

  it("送出中按鈕停用，回應回來才放開", async () => {
    let release: (r: Response) => void = () => {};
    const m = await mount(() => new Promise<Response>((res) => (release = res)));
    await act(async () => m.button().click());
    expect(m.button().disabled).toBe(true);
    await act(async () => release(new Response(JSON.stringify({ ok: false, error: "x" }), { status: 200 })));
    expect(m.button().disabled).toBe(false);
  });

  it("直接合併（沒走佇列）成功：照舊交給 onDone 重讀", async () => {
    const m = await mount(json({ ok: true }));
    await act(async () => m.button().click());
    expect(m.onDone).toHaveBeenCalledTimes(1);
  });

  it("成功之後本機把那一筆 pulls[].queue 補上，卡片讀得到；沒送的不補", async () => {
    const other = { ...pull, number: 204 } as PullRequest;
    const t = { ...task, pulls: [pull, other] } as Task;
    expect(applyQueuedLocal([t])).toEqual([t]);
    const m = await mount(json({ ok: true, queued: true, position: 2 }));
    await act(async () => m.button().click());
    const patched = (await import("./queuedLocal.ts")).applyQueuedLocal([t]);
    expect(patched[0]!.pulls[0]!.queue).toEqual({ position: 2, state: "QUEUED" });
    expect(patched[0]!.pulls[1]!.queue).toBeNull();
    expect(t.pulls[0]!.queue).toBeNull();
  });

  it("PR 已經關掉就不補", async () => {
    const m = await mount(json({ ok: true, queued: true, position: 1 }));
    await act(async () => m.button().click());
    const closed = { ...task, pulls: [{ ...pull, state: "merged" }] } as unknown as Task;
    expect(applyQueuedLocal([closed])[0]!.pulls[0]!.queue).toBeNull();
  });
});
