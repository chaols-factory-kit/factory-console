// @vitest-environment jsdom
// 標註的清空與復原。見 specs/return-bar/design.md 第 6 節 B2、tasks 2.1。
import { act } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { draftKey, readDraft, resetStoreForTest, type StoredText, writeDraft } from "./store.ts";
import { type AnnotationSubmit, useAnnotationSubmit } from "./useAnnotationSubmit.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  localStorage.clear();
  resetStoreForTest();
});
afterEach(() => {
  cleanupTestRoots();
  document.body.innerHTML = "";
});

const scope = { task: 7, station: "verify" };
const note = (doc: string, id: string): StoredText => ({
  kind: "text",
  id,
  doc,
  quote: "第一點",
  selected: null,
  lines: [2, 2],
  place: "文章開頭",
  nth: 1,
  note: `註 ${id}`,
});

function mount(docs: string[]): { current: () => AnnotationSubmit } {
  let latest: AnnotationSubmit | null = null;
  function Probe(): null {
    latest = useAnnotationSubmit(scope, docs);
    return null;
  }
  const host = document.createElement("div");
  document.body.append(host);
  act(() => createTestRoot(host).render(<Probe />));
  return { current: () => latest as AnnotationSubmit };
}

describe("clearAll、restore", () => {
  it("清空之後 count 是 0，復原之後回到清空之前", () => {
    const a = draftKey(scope, "a");
    const b = draftKey(scope, "b");
    act(() => {
      writeDraft(a, [note("a", "1"), note("a", "2")]);
      writeDraft(b, [note("b", "3")]);
    });
    const h = mount(["a", "b"]);
    expect(h.current().count).toBe(3);

    let snap!: ReturnType<AnnotationSubmit["clearAll"]>;
    act(() => {
      snap = h.current().clearAll();
    });
    expect(h.current().count).toBe(0);
    expect(readDraft(a)).toEqual([]);

    act(() => h.current().restore(snap));
    expect(h.current().count).toBe(3);
    expect(readDraft(a).map((x) => x.id)).toEqual(["1", "2"]);
    expect(readDraft(b).map((x) => x.id)).toEqual(["3"]);
  });

  it("沒有標註時清空回空的 snapshot", () => {
    const h = mount(["a"]);
    let snap!: ReturnType<AnnotationSubmit["clearAll"]>;
    act(() => {
      snap = h.current().clearAll();
    });
    expect(snap).toEqual({});
  });
});
