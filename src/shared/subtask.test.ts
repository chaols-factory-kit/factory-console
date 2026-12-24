import { describe, expect, it } from "vitest";
import type { Relations } from "./model.ts";
import { splitBlockTitle, subtaskView, titleIndex } from "./subtask.ts";
import type { RelationsInput } from "./waiting-on.ts";

const rel = (over: Partial<Relations> = {}): Relations => ({
  status: "ok",
  parent: null,
  children: [],
  blocked_by: [],
  blocked_by_unlisted: [],
  blocks: [],
  mentioned_by: [],
  ...over,
});
const loaded = (relations: Record<number, Relations>): RelationsInput => ({ phase: "loaded", status: "ok", relations });

const PARENT = { number: 10, title: "主任務標題" };
const child = (title: string): { number: number; title: string } => ({ number: 11, title });
const withParent = loaded({ 11: rel({ parent: 10 }) });

describe("splitBlockTitle", () => {
  it.each([
    ["foo-bar 第 3 塊：清單畫面", { block: 3, name: "清單畫面" }],
    ["foo-bar 第 3 塊: 清單畫面", { block: 3, name: "清單畫面" }],
    ["action-feedback 子任務 8：手機的按鈕換過去", { block: 8, name: "手機的按鈕換過去" }],
    ["action-feedback 子任務 8: 手機的按鈕換過去", { block: 8, name: "手機的按鈕換過去" }],
    ["foo 子任務8：緊貼", { block: 8, name: "緊貼" }],
    ["foo 子任務 1：   ", { block: 1, name: "foo 子任務 1：   " }],
    ["foo 子任務 2：<b>粗</b>", { block: 2, name: "<b>粗</b>" }],
    ["foo 子任務 X：不是數字", { block: null, name: "foo 子任務 X：不是數字" }],
    ["隨便一個標題", { block: null, name: "隨便一個標題" }],
    ["foo 第 1 塊：   ", { block: 1, name: "foo 第 1 塊：   " }],
    ["foo 第 12 塊：", { block: 12, name: "foo 第 12 塊：" }],
  ])("%s", (title, expected) => {
    expect(splitBlockTitle(title)).toEqual(expected);
  });
});

describe("subtaskView：什麼時候不寫 of", () => {
  const c = child("foo-bar 第 2 塊：算法");
  const expectPlain = (v: ReturnType<typeof subtaskView>): void => {
    expect(v).toEqual({ of: null, shown: c.title, full: c.title });
  };
  it("關係 loading", () => expectPlain(subtaskView(c, [PARENT, c], { phase: "loading" })));
  it("關係 failed", () => expectPlain(subtaskView(c, [PARENT, c], { phase: "failed", reason: "x" })));
  it("最上層 no-credential", () => expectPlain(subtaskView(c, [PARENT, c], { phase: "loaded", status: "no-credential", relations: {} })));
  it("這一筆 unreadable", () => expectPlain(subtaskView(c, [PARENT, c], loaded({ 11: rel({ status: "unreadable", parent: 10 }) }))));
  it("回應裡沒有這一筆", () => expectPlain(subtaskView(c, [PARENT, c], loaded({}))));
  it("parent 是 null", () => expectPlain(subtaskView(c, [PARENT, c], loaded({ 11: rel() }))));
  it("parent 不在清單", () => expectPlain(subtaskView(c, [c], withParent)));
});

describe("subtaskView：寫 of 與去代號", () => {
  it("parent 在清單：of 帶編號與主任務標題，標題去掉代號", () => {
    const c = child("foo-bar 第 12 塊：算法");
    expect(subtaskView(c, [PARENT, c], withParent)).toEqual({ of: { number: 10, title: "主任務標題" }, shown: "算法", full: c.title });
  });
  it("新寫法：有主任務 #2614 時顯示拿掉開頭的名稱，舊寫法同結果", () => {
    const p = { number: 2614, title: "主" };
    const rels = loaded({ 11: rel({ parent: 2614 }) });
    const a = subtaskView(child("action-feedback 子任務 8：手機的按鈕換過去"), [p], rels);
    const b = subtaskView(child("action-feedback 第 8 塊：手機的按鈕換過去"), [p], rels);
    expect(a.shown).toBe("手機的按鈕換過去");
    expect(a.of).toEqual({ number: 2614, title: "主" });
    expect(b.shown).toBe(a.shown);
    expect(b.of).toEqual(a.of);
  });
  it("主任務標題空字串：title 是 null", () => {
    const c = child("foo 第 1 塊：算法");
    expect(subtaskView(c, [{ number: 10, title: "" }, c], withParent).of).toEqual({ number: 10, title: null });
  });
  it("半形冒號", () => {
    const c = child("foo 第 3 塊: 算法");
    expect(subtaskView(c, [PARENT], withParent).shown).toBe("算法");
  });
  it("代號含連字號與數字", () => {
    const c = child("sub-task2-of-x 第 4 塊：畫面");
    expect(subtaskView(c, [PARENT], withParent).shown).toBe("畫面");
  });
  it("不是這個格式：shown 是原標題，仍有 of", () => {
    const c = child("隨便一個標題");
    expect(subtaskView(c, [PARENT], withParent)).toEqual({ of: { number: 10, title: "主任務標題" }, shown: c.title, full: c.title });
  });
  it("去掉之後是空字串：shown 是原標題", () => {
    const c = child("foo 第 1 塊：   ");
    const v = subtaskView(c, [PARENT], withParent);
    expect(v.shown).toBe(c.title);
    expect(v.of).not.toBeNull();
  });
  it("只有代號沒有後文：shown 是原標題", () => {
    const c = child("foo 第 1 塊：");
    expect(subtaskView(c, [PARENT], withParent).shown).toBe(c.title);
  });
  it("只動開頭那一段，後文裡的同樣格式不動", () => {
    const c = child("foo 第 1 塊：bar 第 2 塊：x");
    expect(subtaskView(c, [PARENT], withParent).shown).toBe("bar 第 2 塊：x");
  });
  it("標題含 <script> 字樣原樣回傳", () => {
    const c = child("foo 第 1 塊：<script>alert(1)</script>");
    const v = subtaskView(c, [PARENT], withParent);
    expect(v.shown).toBe("<script>alert(1)</script>");
    expect(v.full).toBe(c.title);
  });
  it("傳 Map 與傳陣列結果相同", () => {
    const c = child("foo 第 1 塊：算法");
    expect(subtaskView(c, titleIndex([PARENT, c]), withParent)).toEqual(subtaskView(c, [PARENT, c], withParent));
  });
});
