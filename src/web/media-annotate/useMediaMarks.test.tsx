// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { mediaDoc, verifyScope } from "../article-annotate/gateDoc.ts";
import { anyWriting, draftKey, readDraft, resetStoreForTest, writeDraft } from "../article-annotate/store.ts";
import type { MediaAnnotation } from "../article-annotate/types.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { useMediaMarks, type UseMediaMarks } from "./useMediaMarks.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
beforeEach(() => {
  localStorage.clear();
  resetStoreForTest();
});
afterEach(() => {
  expect(cleanupTestRoots()).toBe(0);
  document.body.innerHTML = "";
});

const KEY = draftKey(verifyScope(5), mediaDoc(7));
// 改版前就存在瀏覽器裡的那種草稿（原樣的 JSON）
const OLD = {
  kind: "media",
  id: "m1",
  doc: "media:7",
  place: "a.png",
  file: "a.png",
  rect: { x: 1, y: 2, w: 30, h: 40 },
  size: { w: 1000, h: 500 },
  t: null,
  note: "舊的字",
} satisfies MediaAnnotation;

async function probe(): Promise<() => UseMediaMarks> {
  let last: UseMediaMarks | null = null;
  const Probe = (): ReactNode => {
    last = useMediaMarks(5, 7, "a.png");
    return null;
  };
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<Probe />);
  });
  return () => last!;
}

describe("useMediaMarks：打開直接改字", () => {
  it("先放進草稿的舊標註打得開", async () => {
    localStorage.setItem(KEY, JSON.stringify({ v: 1, list: [OLD] }));
    const m = await probe();
    await act(async () => m().open("m1"));
    expect(m().card).toEqual({ mode: "view", id: "m1" });
    expect(m().marks).toEqual([OLD]);
  });

  it("editNote 直接寫草稿；標註的欄位沒有變多也沒有變少", async () => {
    const other = { ...OLD, id: "m2", note: "別則" };
    writeDraft(KEY, [OLD, other]);
    const m = await probe();
    await act(async () => m().open("m1"));
    await act(async () => m().editNote("m1", "新的字"));
    expect(readDraft(KEY)).toEqual([{ ...OLD, note: "新的字" }, other]);
    expect(Object.keys(readDraft(KEY)[0]!).sort()).toEqual(Object.keys(OLD).sort());
  });

  it("setSpan 只改結尾；沒有那一則就不寫", async () => {
    const timed = { ...OLD, t: { start: 3, end: 3 } };
    writeDraft(KEY, [timed]);
    const m = await probe();
    await act(async () => m().setSpan("m1", 8));
    expect(readDraft(KEY)).toEqual([{ ...timed, t: { start: 3, end: 8 } }]);
    const set = vi.spyOn(Storage.prototype, "setItem");
    await act(async () => m().setSpan("沒有這一則", 9));
    expect(set).not.toHaveBeenCalled();
    set.mockRestore();
  });

  it("打開一則不算寫到一半", async () => {
    writeDraft(KEY, [OLD]);
    const m = await probe();
    await act(async () => m().open("m1"));
    expect(m().composing).toBe(false);
    expect(anyWriting([KEY])).toBe(false);
    await act(async () => m().begin({ x: 0, y: 0, w: 10, h: 10 }, { w: 1000, h: 500 }));
    // 虛線框還不算寫到一半
    expect(m().composing).toBe(false);
    await act(async () => m().write());
    expect(m().composing).toBe(true);
  });

  it("虛線框不寫草稿；寫字中 begin、open、reshape、dropDraft 都不做事", async () => {
    writeDraft(KEY, [OLD]);
    const m = await probe();
    const set = vi.spyOn(Storage.prototype, "setItem");
    const size = { w: 1000, h: 500 };
    await act(async () => m().begin({ x: 0, y: 0, w: 10, h: 10 }, size, { start: 3, end: 3 }, { w: 48, h: 48 }));
    expect(m().card).toEqual({ mode: "draft", rect: { x: 0, y: 0, w: 48, h: 48 }, size, t: { start: 3, end: 3 } });
    await act(async () => m().retime(9));
    await act(async () => m().write());
    const writing = { mode: "new", rect: { x: 0, y: 0, w: 48, h: 48 }, size, t: { start: 9, end: 9 }, note: "" };
    expect(m().card).toEqual(writing);
    await act(async () => {
      m().begin({ x: 100, y: 100, w: 10, h: 10 }, size);
      m().open("m1");
      m().reshape({ x: 100, y: 100, w: 100, h: 100 });
      m().retime(20);
      m().dropDraft();
    });
    expect(m().card).toEqual(writing);
    // 空的不加
    await act(async () => m().setNote("  \n "));
    await act(async () => m().commit());
    expect(m().card?.mode).toBe("new");
    expect(set).not.toHaveBeenCalled();
    set.mockRestore();
  });
});
