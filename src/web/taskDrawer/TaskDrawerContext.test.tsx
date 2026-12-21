// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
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

  it("close 把焦點還給剛才點的連結", () => {
    const d = mount(true);
    const link = document.createElement("a");
    link.href = "#/task/1";
    document.body.appendChild(link);
    act(() => d.value?.open(1, link));
    expect(document.activeElement).not.toBe(link);
    act(() => d.value?.close());
    expect(document.activeElement).toBe(link);
  });
});
