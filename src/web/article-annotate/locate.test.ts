// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { pickFromSelection, toAnnotation } from "./locate.ts";

const MD = [
  "# 標題", // 1
  "", // 2
  "第一段。有兩句。", // 3
  "", // 4
  "> 引用的第一行", // 5
  "> 引用的第二行", // 6
  "", // 7
  "| 欄 | 值 |", // 8
  "|---|---|", // 9
  "| a | 1 |", // 10
  "| b | 2 |", // 11
  "", // 12
  "## 錯誤處理", // 13
  "", // 14
  "重複的一句。", // 15
  "", // 16
  "重複的一句。", // 17
].join("\n");

const mk = (lines: [number, number], selected: string | null = null, doc = "triage") =>
  toAnnotation(MD, { lines, selected }, doc, "筆記", { id: "x" });

describe("toAnnotation", () => {
  it("整段：quote 是那一行，selected 為 null", () => {
    const a = mk([3, 3]);
    expect(a).toMatchObject({ kind: "text", quote: "第一段。有兩句。", selected: null, lines: [3, 3], nth: 1, stale: false });
  });
  it("半句：selected 是選的字，quote 仍是整行", () => {
    const a = mk([3, 3], "有兩句");
    expect(a.quote).toBe("第一段。有兩句。");
    expect(a.selected).toBe("有兩句");
  });
  it("跨多行：quote 保留換行，不含 > 前綴", () => {
    const a = mk([5, 6]);
    expect(a.quote).toBe("引用的第一行\n引用的第二行");
    expect(a.lines).toEqual([5, 6]);
  });
  it("表格：選到的列前面補表頭與分隔列", () => {
    const a = mk([11, 11]);
    expect(a.quote).toBe("| 欄 | 值 |\n|---|---|\n| b | 2 |");
  });
  it("表格：選到表頭起的列就不重複補", () => {
    expect(mk([8, 10]).quote).toBe("| 欄 | 值 |\n|---|---|\n| a | 1 |");
  });
  it("同一句出現兩次：第二處 nth 是 2", () => {
    expect(mk([15, 15]).nth).toBe(1);
    expect(mk([17, 17]).nth).toBe(2);
  });
  it("位置：最近的標題", () => {
    expect(mk([3, 3]).place).toBe("標題");
    expect(mk([15, 15]).place).toBe("錯誤處理");
  });
  it("規格位置寫明哪一份：設計 › 標題", () => {
    expect(mk([15, 15], null, "spec:f:design").place).toBe("設計 › 錯誤處理");
    expect(mk([15, 15], null, "spec:f:requirements").place).toBe("需求 › 錯誤處理");
    expect(mk([15, 15], null, "spec:f:tasks").place).toBe("拆單 › 錯誤處理");
  });
  it("審查與驗證的位置前面寫 PR 編號", () => {
    expect(mk([15, 15], null, "review:12").place).toBe("PR #12 › 錯誤處理");
  });
  it("標題在選取之前沒有：位置是文章開頭；規格只寫那一份", () => {
    const a = toAnnotation("沒有標題的字", { lines: [1, 1], selected: null }, "triage", "n");
    expect(a.place).toBe("文章開頭");
    expect(toAnnotation("沒有標題", { lines: [1, 1], selected: null }, "spec:f:design", "n").place).toBe("設計");
  });
  it("標題本身被選：位置是那個標題", () => {
    expect(mk([13, 13]).place).toBe("錯誤處理");
  });
  it("行號超出文章：夾回範圍", () => {
    expect(mk([16, 99]).lines).toEqual([16, 17]);
  });
  it("沒給 id 會自己產生，每次不同", () => {
    const p = { lines: [3, 3] as [number, number], selected: null };
    expect(toAnnotation(MD, p, "triage", "n").id).not.toBe(toAnnotation(MD, p, "triage", "n").id);
  });
});

function setup() {
  document.body.innerHTML = `
    <div id="head">說明</div>
    <div id="root">
      <h1 data-src="1-1">標題</h1>
      <p data-src="3-3">第一段。有兩句。</p>
      <ul><li data-src="5-5"><p data-src="5-5">項目</p></li></ul>
    </div>`;
  const root = document.getElementById("root") as HTMLElement;
  return root;
}
function select(a: Node, ao: number, b: Node, bo: number): Selection {
  const sel = window.getSelection() as Selection;
  sel.setBaseAndExtent(a, ao, b, bo);
  return sel;
}

describe("pickFromSelection", () => {
  it("選整段：selected 為 null", () => {
    const root = setup();
    const t = root.querySelector("p")!.firstChild!;
    expect(pickFromSelection(root, select(t, 0, t, t.textContent!.length))).toEqual({ lines: [3, 3], selected: null });
  });
  it("選半句：selected 是選的字", () => {
    const root = setup();
    const t = root.querySelector("p")!.firstChild!;
    expect(pickFromSelection(root, select(t, 4, t, 8))).toEqual({ lines: [3, 3], selected: "有兩句。" });
  });
  it("跨多個區塊：取最小起行與最大迄行", () => {
    const root = setup();
    const a = root.querySelector("h1")!.firstChild!;
    const b = root.querySelector("p")!.firstChild!;
    expect(pickFromSelection(root, select(a, 0, b, 3))?.lines).toEqual([1, 3]);
  });
  it("終點在可標範圍外（說明）：回 null", () => {
    const root = setup();
    const a = root.querySelector("p")!.firstChild!;
    const b = document.getElementById("head")!.firstChild!;
    expect(pickFromSelection(root, select(a, 0, b, 1))).toBeNull();
  });
  it("起點在可標範圍外：回 null", () => {
    const root = setup();
    const a = document.getElementById("head")!.firstChild!;
    const b = root.querySelector("p")!.firstChild!;
    expect(pickFromSelection(root, select(a, 0, b, 3))).toBeNull();
  });
  it("沒有選取：回 null", () => {
    const root = setup();
    window.getSelection()!.removeAllRanges();
    expect(pickFromSelection(root, window.getSelection()!)).toBeNull();
  });
});
