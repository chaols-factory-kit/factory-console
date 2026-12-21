// @vitest-environment jsdom
// 證據標註（media）的草稿、送出文字與文章份。見 specs/media-annotate/design.md 6.1、6.5。
import { beforeEach, describe, expect, it } from "vitest";
import { annotationsBlock, withAnnotations } from "./format.ts";
import { mediaDoc, mediaDocs, verifyDoc, verifyDocs } from "./gateDoc.ts";
import { clearDraft, draftKey, readDraft, resetStoreForTest, writeDraft } from "./store.ts";
import type { Annotation, MediaAnnotation, TextAnnotation } from "./types.ts";

const media = (over: Partial<MediaAnnotation> = {}): MediaAnnotation => ({
  kind: "media",
  id: "m1",
  doc: "media:7",
  place: "video.webm",
  file: "video.webm",
  rect: { x: 160, y: 94, w: 432, h: 130 },
  size: { w: 800, h: 450 },
  t: { start: 4.5, end: 14 },
  note: "灰塊停了快 10 秒，太久了。",
  ...over,
});

const text = (over: Partial<TextAnnotation> = {}): TextAnnotation => ({
  kind: "text",
  id: "t1",
  doc: "verify:7",
  quote: "引用",
  selected: null,
  lines: [1, 1],
  place: "位置",
  nth: 1,
  note: "筆記",
  stale: false,
  ...over,
});

const scope = { task: 2226, station: "驗證" };
const key = draftKey(scope, "media:7");

beforeEach(() => {
  localStorage.clear();
  resetStoreForTest();
});

describe("草稿存放", () => {
  it("一則 media 存進去再讀回來，內容一樣", () => {
    const a = media();
    writeDraft(key, [a]);
    expect(readDraft(key)).toEqual([a]);
    // 真的過了 JSON，不是同一個物件
    resetStoreForTest();
    expect(readDraft(key)).toEqual([a]);
    expect(readDraft(key)[0]).not.toBe(a);
  });

  it("圖片的 t 是 null，也讀得回來", () => {
    writeDraft(key, [media({ t: null })]);
    expect(readDraft(key)[0]).toMatchObject({ kind: "media", t: null });
  });

  it("文章與證據是兩份鍵", () => {
    expect(draftKey(scope, mediaDoc(7))).not.toBe(draftKey(scope, verifyDoc(7)));
    expect(key).toBe("factory-console:annotate:2226:驗證:media:7");
  });

  it("欄位不對的那一則讓整份當沒有草稿", () => {
    const bad: unknown[] = [
      { ...media(), rect: { x: 1, y: 2, w: "3", h: 4 } },
      { ...media(), rect: null },
      { ...media(), size: undefined },
      { ...media(), t: { start: 1 } },
      { ...media(), t: undefined },
      { ...media(), file: 3 },
      { ...media(), note: undefined },
      { ...media(), rect: { x: Number.NaN, y: 0, w: 1, h: 1 } },
    ];
    for (const b of bad) {
      localStorage.setItem(key, JSON.stringify({ v: 1, list: [media({ id: "ok" }), b] }));
      resetStoreForTest();
      expect(readDraft(key)).toEqual([]);
    }
  });

  it("文字與證據可以放在同一份，空陣列移除鍵", () => {
    const { stale: _s, ...t } = text();
    writeDraft(key, [t, media()]);
    expect(readDraft(key)).toHaveLength(2);
    clearDraft(key);
    expect(localStorage.getItem(key)).toBeNull();
  });
});

describe("gateDoc", () => {
  const task = { pulls: [{ number: 7 }, { number: 9 }] } as Parameters<typeof verifyDocs>[0];
  it("mediaDoc、mediaDocs", () => {
    expect(mediaDoc(7)).toBe("media:7");
    expect(mediaDocs(task)).toEqual(["media:7", "media:9"]);
  });
  it("verifyDocs 回文章與證據兩份", () => {
    expect(verifyDocs(task)).toEqual(["verify:7", "verify:9", "media:7", "media:9"]);
  });
});

describe("送出文字", () => {
  it("沒有 media 時輸出不變", () => {
    expect(annotationsBlock([text()])).toBe(annotationsBlock([text({ doc: "verify:7" })]));
    expect(withAnnotations("字", [])).toBe("字");
  });

  it("一段時間：設計稿的範例一字不差，兩個圖片連結", () => {
    const out = annotationsBlock([media()]);
    expect(out).toBe(
      [
        "## 標註（共 1 個）",
        "",
        "### 標註 1",
        "",
        "**位置：** video.webm",
        "**時間：** 0:04.5 到 0:14.0",
        "**框的範圍：** x 160、y 94、寬 432、高 130（原圖 800×450）",
        "![標註-1](annot-1.png)",
        "![標註-1-結束](annot-1-end.png)",
        "",
        "**廠主說：**",
        "",
        "灰塊停了快 10 秒，太久了。",
      ].join("\n"),
    );
    expect(out.match(/!\[/g)).toHaveLength(2);
  });

  it("一個時刻只寫一個時間、一個圖片連結", () => {
    const out = annotationsBlock([media({ t: { start: 4.5, end: 4.5 } })]);
    expect(out).toContain("**時間：** 0:04.5\n");
    expect(out).not.toContain("到");
    expect(out.match(/!\[/g)).toHaveLength(1);
  });

  it("圖片沒有時間那一行，也只有一個連結", () => {
    const out = annotationsBlock([media({ t: null, place: "shot.png" })]);
    expect(out).not.toContain("**時間：**");
    expect(out.match(/!\[/g)).toHaveLength(1);
  });

  it("連結路徑可以由送出處指定", () => {
    const out = annotationsBlock([media()], { markPath: (n, at) => `feedback/2226/20261220-101500/annot-${n}${at === "end" ? "-end" : ""}.png` });
    expect(out).toContain("![標註-1](feedback/2226/20261220-101500/annot-1.png)");
    expect(out).toContain("![標註-1-結束](feedback/2226/20261220-101500/annot-1-end.png)");
  });

  it("廠主說底下開頭的符號被跳脫", () => {
    const out = annotationsBlock([media({ note: "# 標題\n> 引用\n- 清單\n1. 一\n```\n=======" })]);
    const said = out.split("**廠主說：**\n\n")[1];
    expect(said.split("\n")).toEqual(["\\# 標題", "\\> 引用", "\\- 清單", "1\\. 一", "\\```", "\\======="]);
  });

  it("文章與證據混在一起：先文章再證據，編號接續", () => {
    const list: Annotation[] = [
      media({ id: "m2", place: "video.webm", t: { start: 9, end: 9 }, note: "證據二" }),
      media({ id: "m1", place: "shot.png", t: null, note: "證據一" }),
      text({ id: "t1", doc: "verify:7", note: "文章一" }),
      text({ id: "t0", doc: "triage", note: "提問" }),
    ];
    const out = annotationsBlock(list);
    expect(out).toContain("共 4 個");
    const heads = [...out.matchAll(/### 標註 (\d+)/g)].map((m) => m[1]);
    expect(heads).toEqual(["1", "2", "3", "4"]);
    const order = ["提問", "文章一", "證據一", "證據二"].map((s) => out.indexOf(s));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order.every((i) => i >= 0)).toBe(true);
    // 證據一（shot.png）排在 video.webm 前面：同一份內照檔名
    expect(out).toContain("![標註-3](annot-3.png)");
    expect(out).toContain("![標註-4](annot-4.png)");
  });

  it("不同 PR 的證據照 PR 編號", () => {
    const out = annotationsBlock([media({ id: "b", doc: "media:9", note: "九" }), media({ id: "a", doc: "media:7", note: "七" })]);
    expect(out.indexOf("七")).toBeLessThan(out.indexOf("九"));
  });

  it("接在原字後面", () => {
    expect(withAnnotations("原字", [media()])).toMatch(/^原字\n\n## 標註（共 1 個）/);
  });
});
