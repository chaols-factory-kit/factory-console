// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { isPlainClick } from "./drawerLink.ts";
import { TaskDrawerProvider, useTaskDrawer, type TaskDrawerValue } from "./TaskDrawerContext.tsx";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
});

function Probe({ out }: { out: { value: TaskDrawerValue | null } }): ReactNode {
  out.value = useTaskDrawer();
  return null;
}

function mount(withProvider: boolean): { value: TaskDrawerValue | null } {
  const out: { value: TaskDrawerValue | null } = { value: null };
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createTestRoot(host);
  act(() => {
    root.render(
      withProvider ? (
        <TaskDrawerProvider repo="acme/factory">
          <Probe out={out} />
        </TaskDrawerProvider>
      ) : (
        <Probe out={out} />
      ),
    );
  });
  return out;
}

describe("TaskDrawerContext", () => {
  it("沒有 Provider 時回 null", () => {
    expect(mount(false).value).toBeNull();
  });

  it("一開始 stack 空、current 是 null、canBack 為假", () => {
    const d = mount(true);
    expect(d.value?.stack).toEqual([]);
    expect(d.value?.current).toBeNull();
    expect(d.value?.canBack).toBe(false);
    expect(d.value?.repo).toBe("acme/factory");
  });

  it("open 同一筆不重複進堆疊", () => {
    const d = mount(true);
    act(() => d.value?.open(1));
    act(() => d.value?.open(1));
    expect(d.value?.stack).toEqual([1]);
    act(() => d.value?.open(2));
    act(() => d.value?.open(2));
    expect(d.value?.stack).toEqual([1, 2]);
  });

  it("back 一次退一步；只剩一筆時 canBack 為假、back 不動", () => {
    const d = mount(true);
    act(() => d.value?.open(1));
    act(() => d.value?.open(2));
    act(() => d.value?.open(3));
    expect(d.value?.canBack).toBe(true);
    act(() => d.value?.back());
    expect(d.value?.stack).toEqual([1, 2]);
    expect(d.value?.current).toBe(2);
    act(() => d.value?.back());
    expect(d.value?.stack).toEqual([1]);
    expect(d.value?.canBack).toBe(false);
    act(() => d.value?.back());
    expect(d.value?.stack).toEqual([1]);
  });

  it("可以回到之前看過的那一筆再開一次", () => {
    const d = mount(true);
    act(() => d.value?.open(1));
    act(() => d.value?.open(2));
    act(() => d.value?.open(1));
    expect(d.value?.stack).toEqual([1, 2, 1]);
  });

  it("close 之後再 open 從新的一筆開始", () => {
    const d = mount(true);
    act(() => d.value?.open(1));
    act(() => d.value?.open(2));
    act(() => d.value?.close());
    expect(d.value?.stack).toEqual([]);
    expect(d.value?.current).toBeNull();
    act(() => d.value?.open(3));
    expect(d.value?.stack).toEqual([3]);
    expect(d.value?.canBack).toBe(false);
  });

  it("close 把焦點還給剛才點的連結，不捲動底下那一頁", () => {
    const d = mount(true);
    const link = document.createElement("a");
    link.href = "#/task/1";
    document.body.appendChild(link);
    const focus = vi.spyOn(link, "focus");
    act(() => d.value?.open(1, link));
    expect(document.activeElement).not.toBe(link);
    act(() => d.value?.close());
    expect(document.activeElement).toBe(link);
    expect(focus).toHaveBeenCalledWith({ preventScroll: true });
  });
});

describe("更新日誌那一種", () => {
  const view = { href: "#/update-log/1", title: "一則" };
  const other = { href: "#/update-log/1?q=a", title: "一則" };

  it("一開始不是更新日誌；openLog 開了之後 current 是編號、currentLog 是傳進去的", () => {
    const d = mount(true);
    expect(d.value?.currentLog).toBeNull();
    act(() => d.value?.openLog(1, view));
    expect(d.value?.current).toBe(1);
    expect(d.value?.currentLog).toEqual(view);
  });

  it("同一個編號的任務再開任務：照舊", () => {
    const d = mount(true);
    act(() => d.value?.open(1));
    act(() => d.value?.open(1));
    expect(d.value?.stack).toEqual([1]);
    expect(d.value?.currentLog).toBeNull();
  });

  it("同一個編號的更新日誌再開更新日誌：換掉那一格，不疊", () => {
    const d = mount(true);
    act(() => d.value?.openLog(1, view));
    act(() => d.value?.openLog(1, other));
    expect(d.value?.stack).toEqual([1]);
    expect(d.value?.currentLog).toEqual(other);
  });

  it("同一個編號、另一種：疊一格，上一筆回得去", () => {
    const d = mount(true);
    act(() => d.value?.openLog(1, view));
    act(() => d.value?.open(1));
    expect(d.value?.stack).toEqual([1, 1]);
    expect(d.value?.currentLog).toBeNull();
    expect(d.value?.canBack).toBe(true);
    act(() => d.value?.back());
    expect(d.value?.currentLog).toEqual(view);
    act(() => d.value?.close());
    act(() => d.value?.open(1));
    act(() => d.value?.openLog(1, view));
    expect(d.value?.stack).toEqual([1, 1]);
  });

  it("別的編號：疊一格", () => {
    const d = mount(true);
    act(() => d.value?.openLog(1, view));
    act(() => d.value?.openLog(2, { href: "#/update-log/2", title: "兩則" }));
    act(() => d.value?.open(3));
    expect(d.value?.stack).toEqual([1, 2, 3]);
    expect(d.value?.currentLog).toBeNull();
  });
});

describe("drawerLink", () => {
  it("isPlainClick：左鍵、沒按修飾鍵、還沒被處理過", () => {
    const base = { button: 0, ctrlKey: false, metaKey: false, shiftKey: false, altKey: false, defaultPrevented: false };
    expect(isPlainClick(base)).toBe(true);
    for (const over of [{ button: 1 }, { ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }, { defaultPrevented: true }]) {
      expect(isPlainClick({ ...base, ...over })).toBe(false);
    }
  });
});
