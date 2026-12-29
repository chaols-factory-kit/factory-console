import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import Markdown from "react-markdown";
import remarkGfm from "remark-gfm";
import { describe, expect, it } from "vitest";
import { type Criterion, type Range, splitCriterion, splitStory } from "./criteria.ts";
import { remarkSpecCriteria } from "./remarkSpecCriteria.ts";

const cut = (s: string, r: Range | null): string | null => (r === null ? null : s.slice(r[0], r[1]));

/** 拆出來的各段換回字，比較好讀。 */
function parts(s: string) {
  const c: Criterion | null = splitCriterion(s);
  if (c === null) return null;
  return {
    kind: c.kind,
    cond: cut(s, c.cond),
    inner: c.inner.map((i) => ({ kind: i.kind, word: cut(s, i.at) })),
    subject: cut(s, c.subject),
    result: cut(s, c.result),
    source: c.source === null ? null : { at: cut(s, c.source.at), files: c.source.files, tail: s.slice(c.source.at[1]) },
  };
}

describe("splitCriterion：每一種開頭", () => {
  it.each([
    ["When 廠主打開首頁, the 畫面 shall 排序。", "when", "廠主打開首頁"],
    ["If 讀不到, then the 畫面 shall 排序。", "if", "讀不到"],
    ["While 工人在跑, the 畫面 shall 排序。", "while", "工人在跑"],
    ["Where 任務有子任務, the 畫面 shall 排序。", "where", "任務有子任務"],
    ["In 手機版, the 畫面 shall 排序。", "where", "手機版"],
  ])("%s", (s, kind, cond) => {
    expect(parts(s)).toEqual({ kind, cond, inner: [], subject: "畫面", result: "排序。", source: null });
  });

  it("The 開頭沒有條件", () => {
    expect(parts("The 左右對照 shall 用到整欄。")).toEqual({ kind: "always", cond: null, inner: [], subject: "左右對照", result: "用到整欄。", source: null });
  });

  it("全形逗號，後面不空格", () => {
    expect(parts("When 一筆任務換了站，the 畫面 shall 移到新框。")).toMatchObject({ cond: "一筆任務換了站", subject: "畫面", result: "移到新框。" });
  });

  it("沒有 then、全形逗號的 then", () => {
    expect(parts("If 任務沒有狀態標籤，the 畫面 shall 放在分辨框。")).toMatchObject({ kind: "if", cond: "任務沒有狀態標籤" });
    expect(parts("If 讀不到 GitHub，then the 畫面 shall 不清掉。")).toMatchObject({ kind: "if", cond: "讀不到 GitHub", result: "不清掉。" });
  });

  it("條件裡有逗號：分界是 shall 之前最後一個「, the」", () => {
    expect(parts("When 廠主選了 A, the 第一項，也選了 B, the 畫面 shall 排序。")).toMatchObject({ cond: "廠主選了 A, the 第一項，也選了 B", subject: "畫面" });
  });

  it("多行的一條照樣拆", () => {
    expect(parts("When 廠主打開首頁,\nthe 畫面 shall\n排序。")).toMatchObject({ cond: "廠主打開首頁", subject: "畫面", result: "排序。" });
  });
});

describe("splitCriterion：第二個關鍵字", () => {
  it("條件裡單獨的 when、if、while，不分大小寫", () => {
    expect(parts("When 派工停手 while 任務開著 If 有理由 and WHEN x, the 畫面 shall 寫出理由。")?.inner).toEqual([
      { kind: "while", word: "while" },
      { kind: "if", word: "If" },
      { kind: "when", word: "WHEN" },
    ]);
  });
  it("黏在中文旁邊也認；別的字的一部分不認", () => {
    expect(parts("When 甲而且if乙 whenever 丙 diff 丁, the 畫面 shall 排序。")?.inner).toEqual([{ kind: "if", word: "if" }]);
  });
  it("結果裡的不認", () => {
    expect(parts("The 畫面 shall 顯示 when 與 if。")?.inner).toEqual([]);
  });
});

describe("splitCriterion：原稿", () => {
  it("在句號後：句號前的字是結果，沒有尾巴", () => {
    expect(parts("The 畫面 shall 排序。（原稿：light.png）")).toMatchObject({
      result: "排序。",
      source: { at: "（原稿：light.png）", files: "light.png", tail: "" },
    });
  });
  it("在句號前：括號後面的句號留著", () => {
    expect(parts("The 畫面 shall 排序（原稿：a.png、b.png）。")).toMatchObject({
      result: "排序",
      source: { at: "（原稿：a.png、b.png）", files: "a.png、b.png", tail: "。" },
    });
  });
  it("檔名裡有全形括號", () => {
    expect(parts("The 畫面 shall 排序。（原稿：b（手機）.png）")?.source?.files).toBe("b（手機）.png");
  });
  it("只認句尾那一個", () => {
    expect(parts("The 畫面 shall 照（原稿：a.png）的樣子排序。")).toMatchObject({ result: "照（原稿：a.png）的樣子排序。", source: null });
    expect(parts("The 畫面 shall 照（原稿：a.png）排序。（原稿：b.png）")).toMatchObject({ result: "照（原稿：a.png）排序。", source: { files: "b.png" } });
  });
});

describe("splitCriterion：拆不開", () => {
  it.each([
    "卡住的任務要停在同一個位置。",
    "Given 甲, the 畫面 shall 排序。",
    "when 甲, the 畫面 shall 排序。",
    "Whenever 甲, the 畫面 shall 排序。",
    "When 甲, the 畫面 要排序。",
    "When 甲 the 畫面 shall 排序。",
    "The 畫面 shall not 顯示憑證。",
    "When 甲, the 畫面 shall not 顯示憑證。",
    "When 甲 shall 乙, the 畫面 shall 排序。",
    "When , the 畫面 shall 排序。",
    "The shall 排序。",
    "When 甲, the shall 排序。",
    "The 畫面 shall ",
    "The 畫面 shall （原稿：a.png）",
  ])("%s", (s) => {
    expect(splitCriterion(s)).toBeNull();
  });
  it("shall 後面是 nothing 這類字，不算 shall not", () => {
    expect(splitCriterion("The 畫面 shall nothing。")).not.toBeNull();
  });
});

describe("splitStory", () => {
  const story = (s: string) => {
    const r = splitStory(s);
    return r === null ? null : { want: cut(s, r.want), why: cut(s, r.why) };
  };
  it("拆得開：句尾的句號不畫", () => {
    expect(story("User Story: 身為廠主，我希望一打開就看到，以便不用找。")).toEqual({ want: "一打開就看到", why: "不用找" });
  });
  it("半形逗號、沒有句號、跨行", () => {
    expect(story("User Story: 身為廠主,我希望甲,\n以便乙")).toEqual({ want: "甲", why: "乙" });
  });
  it.each([
    "User Story: 廠主想一眼看出哪一筆卡住了。",
    "User Story: As a user, I want x, so that y.",
    "User Story: 身為廠主，我希望看到。",
    "User Story: 身為廠主，我希望，以便乙。",
    "User Story: 身為廠主，我希望甲，以便。",
    "身為廠主，我希望甲，以便乙。",
  ])("拆不開：%s", (s) => {
    expect(splitStory(s)).toBeNull();
  });
});

describe("splitCriterion：行內程式碼裡的逗號（畫出來的那一條）", () => {
  const html = (md: string): string => renderToStaticMarkup(createElement(Markdown, { remarkPlugins: [remarkGfm, remarkSpecCriteria] }, md));
  const md = (line: string): string => `## Requirement 1\n\n#### Acceptance Criteria\n\n1. ${line}\n`;
  it("程式碼裡的「, the」與 shall 不當分界", () => {
    const out = html(md("When 網址是 `a, the b shall not`, the 畫面 shall 排序。"));
    expect(out).toContain('data-criteria-row="split"');
    expect(out).toContain("<code>a, the b shall not</code>");
  });
  it("只有程式碼裡有逗號的拆不開", () => {
    expect(html(md("When 網址是 `甲, the 乙` 的時候 the 畫面 shall 排序。"))).toContain('data-criteria-row="whole"');
  });
});

// 全部規格整份解析要十幾秒，超過逾時。這裡只取驗收條件那幾行，行內記號照畫面的樣子換掉。
function criteriaOf(markdown: string): string[] {
  const items: string[] = [];
  let inside = false;
  let open = false;
  for (const line of markdown.split(/\r?\n/)) {
    if (/^#{1,6}\s/.test(line)) {
      inside = /^#{1,6}\s+Acceptance Criteria\s*#*\s*$/.test(line);
      open = false;
      continue;
    }
    if (!inside) continue;
    const item = /^\d+[.)]\s+(.*)$/.exec(line);
    if (item) {
      items.push(item[1]!);
      open = true;
    } else if (open && /^\s+\S/.test(line) && !/^\s*([-*+]|\d+[.)])\s/.test(line)) {
      items[items.length - 1] += `\n${line.trim()}`;
    } else open = false;
  }
  return items.map((s) =>
    s
      .replace(/`([^`]*)`/g, (_m, code: string) => "\uFFFC".repeat(code.length))
      .replace(/\*\*/g, "")
      .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1"),
  );
}

describe("現有的規格", () => {
  it("拆不開的驗收條件不超過全部的 1%", () => {
    const specs = join(import.meta.dirname, "../../../specs");
    const all = readdirSync(specs)
      .map((name) => join(specs, name, "requirements.md"))
      .filter((file) => existsSync(file))
      .flatMap((file) => criteriaOf(readFileSync(file, "utf8")));
    const whole = all.filter((s) => splitCriterion(s) === null);
    expect(all.length).toBeGreaterThan(1000);
    expect(whole.length / all.length, whole.slice(0, 20).join("\n")).toBeLessThanOrEqual(0.01);
  });
});
