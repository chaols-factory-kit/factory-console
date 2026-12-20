// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { draftKey, resetStoreForTest, type StoredAnnotation } from "./store.ts";
import { useAnnotationCount, useAnnotations, type UseAnnotations } from "./useAnnotations.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

let fetchSpy: ReturnType<typeof vi.fn>;
beforeEach(() => {
  localStorage.clear();
  resetStoreForTest();
  fetchSpy = vi.fn();
  vi.stubGlobal("fetch", fetchSpy);
});
afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  expect(fetchSpy).not.toHaveBeenCalled();
});

const A = { task: 1, station: "triage" };
const item = (id: string, note = "字"): StoredAnnotation => ({
  kind: "text",
  id,
  doc: "triage",
  quote: "原文",
  selected: null,
  lines: [1, 1],
  place: "位置",
  nth: 1,
  note,
});

let api: UseAnnotations;
let count = -1;

function Probe({ scope, doc }: { scope: { task: number; station: string }; doc: string }): ReactNode {
  api = useAnnotations(scope, doc);
  return <span>{api.list.length}</span>;
}
function Counter({ docs }: { docs: string[] }): ReactNode {
  count = useAnnotationCount(A, docs);
  return null;
}

async function mount(node: ReactNode): Promise<ReturnType<typeof createTestRoot>> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(node);
  });
  return root;
}

describe("useAnnotations", () => {
  it("不同任務、站、文章各自一份", async () => {
    await mount(<Probe scope={A} doc="triage" />);
    act(() => api.add(item("a")));
    expect(Object.keys(localStorage)).toEqual([draftKey(A, "triage")]);

    for (const [scope, doc] of [
      [{ task: 2, station: "triage" }, "triage"],
      [{ task: 1, station: "review" }, "triage"],
      [A, "spec:x:design"],
    ] as const) {
      const root = await mount(<Probe scope={scope} doc={doc} />);
      expect(api.list).toEqual([]);
      act(() => root.unmount());
    }
  });

  it("加、改、刪、清", async () => {
    await mount(<Probe scope={A} doc="triage" />);
    act(() => api.add(item("a")));
    act(() => api.add(item("b")));
    expect(api.list.map((x) => x.id)).toEqual(["a", "b"]);
    expect(api.list.every((x) => x.stale === false)).toBe(true);
    act(() => api.update("a", "改過"));
    expect(api.list[0].note).toBe("改過");
    act(() => api.remove("a"));
    expect(api.list.map((x) => x.id)).toEqual(["b"]);
    act(() => api.clear());
    expect(api.list).toEqual([]);
  });

  it("重新掛載後草稿還在", async () => {
    const root = await mount(<Probe scope={A} doc="triage" />);
    act(() => api.add(item("a")));
    act(() => root.unmount());
    resetStoreForTest(); // 模擬重新整理：記憶體沒了，只剩 localStorage
    await mount(<Probe scope={A} doc="triage" />);
    expect(api.list.map((x) => x.id)).toEqual(["a"]);
  });

  it("刪光最後一則後鍵不存在", async () => {
    await mount(<Probe scope={A} doc="triage" />);
    act(() => api.add(item("a")));
    expect(localStorage.getItem(draftKey(A, "triage"))).not.toBeNull();
    act(() => api.remove("a"));
    expect(localStorage.getItem(draftKey(A, "triage"))).toBeNull();
  });

  it("壞掉的 JSON 與不認得的版本當成沒有草稿", async () => {
    const key = draftKey(A, "triage");
    for (const raw of [
      "{oops",
      "null",
      "[]",
      JSON.stringify({ v: 2, list: [item("a")] }),
      JSON.stringify({ v: 1, list: "x" }),
      JSON.stringify({ v: 1, list: [{ id: "a" }] }),
    ]) {
      localStorage.setItem(key, raw);
      resetStoreForTest();
      const root = await mount(<Probe scope={A} doc="triage" />);
      expect(api.list).toEqual([]);
      act(() => root.unmount());
    }
  });

  it("localStorage 丟錯時元件不倒，畫面照常用", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("關掉了");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("滿了");
    });
    vi.spyOn(Storage.prototype, "removeItem").mockImplementation(() => {
      throw new Error("關掉了");
    });
    const host = await mount(<Probe scope={A} doc="triage" />);
    expect(host).toBeTruthy();
    expect(api.list).toEqual([]);
    act(() => api.add(item("a")));
    expect(api.list.map((x) => x.id)).toEqual(["a"]);
    act(() => api.remove("a"));
    expect(api.list).toEqual([]);
  });

  it("另一個分頁寫入後這邊讀得到", async () => {
    await mount(<Probe scope={A} doc="triage" />);
    expect(api.list).toEqual([]);
    localStorage.setItem(draftKey(A, "triage"), JSON.stringify({ v: 1, list: [item("遠端")] }));
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: draftKey(A, "triage") }));
    });
    expect(api.list.map((x) => x.id)).toEqual(["遠端"]);
  });

  it("文章內容換了，草稿一則都不少", async () => {
    // 草稿的鍵與內容都不含文章內容：換版本只會讓 relocate 標 stale，不動草稿
    await mount(<Probe scope={A} doc="review:7" />);
    act(() => api.add({ ...item("a"), doc: "review:7" }));
    const before = localStorage.getItem(draftKey(A, "review:7"));
    await mount(<Probe scope={A} doc="review:7" />);
    expect(api.list).toHaveLength(1);
    expect(localStorage.getItem(draftKey(A, "review:7"))).toBe(before);
  });

});

describe("useAnnotationCount", () => {
  it("加總這幾份，含標舊版的，刪光回 0", async () => {
    await mount(
      <>
        <Probe scope={A} doc="spec:x:design" />
        <Counter docs={["spec:x:requirements", "spec:x:design"]} />
      </>,
    );
    expect(count).toBe(0);
    act(() => api.add(item("a")));
    act(() => api.add(item("b")));
    expect(count).toBe(2);
    act(() => api.clear());
    expect(count).toBe(0);
  });
});
