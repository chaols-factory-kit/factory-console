import { describe, expect, it } from "vitest";
import type { Task } from "../../shared/model.js";
import {
  articleSegments,
  askedStation,
  classifyComment,
  decisionQuestions,
  inlineQuestions,
  lastOutput,
  latestQuestion,
  parseDecision,
  parseQuestions,
  pickSource,
} from "./decision.js";

type C = { body: string; from_account?: boolean; at?: string; note?: string | null };

const DISPATCH = "<!-- fac-station: dispatch -->";

// 預設：有「要廠主決定」標題的留言補上派工的站名註記，跟真的派工留言一樣。note: null 不補。
function noted(c: C): string {
  if (c.note === null || c.body.startsWith("<!--") || !c.body.includes("要廠主決定")) return c.body;
  return `${c.note ?? DISPATCH}\n${c.body}`;
}

function task(body: string, comments: C[]): Task {
  return {
    body,
    line: {
      stations: [
        {
          comments: comments.map((c) => ({
            body: noted(c),
            at: c.at ?? "2026-12-15T00:00:00Z",
            station: null,
            presumed: false,
            impersonated: false,
            ...(c.from_account === undefined ? {} : { from_account: c.from_account }),
          })),
        },
      ],
    },
  } as unknown as Task;
}

const TABLE = [
  "## 執行紀錄",
  "跑了三輪。",
  "",
  "## 要廠主決定",
  "要選哪一條？",
  "",
  "| 選項 | 做法 | 選了會怎樣 |",
  "|---|---|---|",
  "| A | 照規格 | 多一輪 |",
  "| B | 換寫法 | 快 |",
  "",
  "我推薦 B。",
  "",
  "## 工廠回饋",
  "沒有",
].join("\n");

describe("parseDecision", () => {
  it("認得表格選項、問題與推薦，其餘部分留在 rest", () => {
    const d = parseDecision(task("內文", [{ body: TABLE, from_account: true }]));
    expect(d.parked).toBe(false);
    expect(d.question).toContain("要選哪一條？");
    expect(d.question).not.toContain("工廠回饋");
    expect(d.options.map((o) => o.id)).toEqual(["A", "B"]);
    expect(d.options[0]).toEqual({ id: "A", text: "照規格", effect: "多一輪" });
    expect(d.recommended).toBe("B");
    expect(d.rest).toContain("執行紀錄");
    expect(d.rest).toContain("工廠回饋");
    expect(d.rest).not.toContain("要選哪一條");
  });

  it("認得條列選項（A. A) A： 1.）", () => {
    const body = ["## 要廠主決定", "A. 第一條", "B) 第二條", "C：第三條", "1. 第四條"].join("\n");
    const d = parseDecision(task("x", [{ body, from_account: true }]));
    expect(d.options.map((o) => o.id)).toEqual(["A", "B", "C", "1"]);
    expect(d.options[1].text).toBe("第二條");
    expect(d.options[1].effect).toBe("");
  });

  it("兩個「要廠主決定」取最後一個", () => {
    const body = [
      "## 要廠主決定",
      "A. 舊的",
      "## 別的",
      "x",
      "## 要廠主決定",
      "A. 新的",
    ].join("\n");
    const d = parseDecision(task("x", [{ body, from_account: true }]));
    expect(d.options).toHaveLength(1);
    expect(d.options[0].text).toBe("新的");
  });

  it("沒有派工那一則（沒有「要廠主決定」標題）：source 是 null", () => {
    const d = parseDecision(task("x", [{ body: `${DISPATCH}\n## 別的\n內容`, from_account: true }]));
    expect(d.question).toBeNull();
    expect(d.source).toBeNull();
    expect(d.options).toEqual([]);
    expect(d.recommended).toBeNull();
  });

  it("站名註記不是 dispatch、或沒有註記：不挑", () => {
    const body = "## 要廠主決定\nA. 甲";
    expect(parseDecision(task("x", [{ body, note: "<!-- fac-station: fac-verify -->" }])).source).toBeNull();
    expect(parseDecision(task("x", [{ body, note: null }])).source).toBeNull();
  });

  it("證據留言比派工留言晚貼，仍挑派工那一則", () => {
    const ask = "## 要廠主決定\nA. 派工的";
    const evidence = "<!-- fac-station: fac-verify -->\n## 證據 — 驗證\n## 要廠主決定\nA. 證據裡的";
    const d = parseDecision(
      task("x", [
        { body: ask, at: "2026-12-15T00:00:00Z" },
        { body: evidence, at: "2026-12-16T00:00:00Z", note: null },
      ]),
    );
    expect(d.options[0].text).toBe("派工的");
  });

  it("多則派工提問取最新一則", () => {
    const d = parseDecision(
      task("x", [
        { body: "## 要廠主決定\nA. 舊", at: "2026-12-15T00:00:00Z" },
        { body: "## 要廠主決定\nA. 新", at: "2026-12-16T00:00:00Z" },
      ]),
    );
    expect(d.options[0].text).toBe("新");
  });

  it("沒有留言：source 是 null", () => {
    const d = parseDecision(task("x", []));
    expect(d.source).toBeNull();
    expect(d.question).toBeNull();
  });

  it("待開工：parked 為 true", () => {
    expect(parseDecision(task("  先放著，等廠主說開始。\n其他", [])).parked).toBe(true);
    expect(parseDecision(task("其他\n先放著", [])).parked).toBe(false);
  });

  it("推薦只標一個；推薦的代號不在選項裡就不算", () => {
    const ok = ["## 要廠主決定", "A. 一", "B. 二", "推薦 A，不推薦 B。"].join("\n");
    expect(parseDecision(task("x", [{ body: ok, from_account: true }])).recommended).toBe("A");
    const bad = ["## 要廠主決定", "A. 一", "B. 二", "我推薦 Z。"].join("\n");
    expect(parseDecision(task("x", [{ body: bad, from_account: true }])).recommended).toBeNull();
  });

  it("認不出選項回空陣列", () => {
    const body = ["## 要廠主決定", "請自己想想要怎麼辦。"].join("\n");
    const d = parseDecision(task("x", [{ body, from_account: true }]));
    expect(d.question).toContain("自己想想");
    expect(d.options).toEqual([]);
  });

  it("同一時間的兩則：取後面那一則", () => {
    const mine = "## 要廠主決定\nA. 派工的";
    const other = "## 要廠主決定\nA. 別人的";
    const d = parseDecision(task("x", [{ body: mine, from_account: true }, { body: other, from_account: false }]));
    expect(d.options[0].text).toBe("別人的");
  });
});

describe("parseQuestions", () => {
  const TWO = [
    "## 要廠主決定",
    "背景一句。",
    "",
    "### 選項 1：要不要換寫法",
    "",
    "| 代號 | 做法 | 選了會怎樣 |",
    "|---|---|---|",
    "| A | 換 | 快 |",
    "| B | 不換 | 慢 |",
    "",
    "推薦：A。因為快。",
    "",
    "### 選項 2：要不要多一輪",
    "",
    "| 代號 | 做法 | 選了會怎樣 |",
    "|---|---|---|",
    "| A | 多一輪 | 穩 |",
    "| B | 不多 | 快 |",
    "",
    "推薦：B。",
  ].join("\n");

  it("兩題各有 A、B 時互不干擾", () => {
    const qs = parseQuestions(TWO);
    expect(qs).toHaveLength(2);
    expect(qs[0].title).toContain("要不要換寫法");
    expect(qs[1].title).toContain("要不要多一輪");
    expect(qs[0].options.map((o) => o.text)).toEqual(["換", "不換"]);
    expect(qs[1].options.map((o) => o.text)).toEqual(["多一輪", "不多"]);
  });

  it("各題推薦各自標出", () => {
    const qs = parseQuestions(TWO);
    expect(qs[0].recommended).toBe("A");
    expect(qs[1].recommended).toBe("B");
  });

  it("認不出選項的題 options 為空", () => {
    const md = ["### 題 1：隨便說", "你覺得呢？", "### 題 2：選", "A. 好", "B. 壞"].join("\n");
    const qs = parseQuestions(md);
    expect(qs).toHaveLength(2);
    expect(qs[0].options).toEqual([]);
    expect(qs[0].recommended).toBeNull();
    expect(qs[1].options.map((o) => o.id)).toEqual(["A", "B"]);
  });

  it("沒有題目標題時整則當一題，取要廠主決定底下的內容", () => {
    const qs = parseQuestions(["## 執行紀錄", "略", "## 要廠主決定", "選？", "A. 甲", "B. 乙", "推薦 B。", "## 工廠回饋", "沒有"].join("\n"));
    expect(qs).toHaveLength(1);
    expect(qs[0].options.map((o) => o.id)).toEqual(["A", "B"]);
    expect(qs[0].recommended).toBe("B");
    expect(qs[0].body).not.toContain("工廠回饋");
  });

  it("程式碼框裡的執行紀錄不算選項、標題與時間代號", () => {
    const md = [
      "## 要廠主決定",
      "背景。",
      "### 選項",
      "| 代號 | 做法 | 選了會怎樣 |",
      "|---|---|---|",
      "| A | 甲 | x |",
      "| B | 乙 | y |",
      "| C | 丙 | z |",
      "推薦：A。",
      "```",
      "18:27:41 找 Grep fetchRuns",
      "18:27:42 讀 Read a.ts",
      "## 工廠回饋",
      "```",
      "",
      "~~~~",
      "19:01:02 讀 Read b.ts",
      "~~~~",
      "## 工廠回饋",
      "- 缺：x",
    ].join("\n");
    const qs = parseQuestions(md);
    expect(qs).toHaveLength(1);
    expect(qs[0].options.map((o) => o.id)).toEqual(["A", "B", "C"]);
    expect(qs[0].body).toContain("18:27:42");
    expect(qs[0].body).not.toContain("- 缺");
    expect(parseDecision(task("", [{ body: md }])).options.map((o) => o.id)).toEqual(["A", "B", "C"]);
  });

  it("時間不是清單代號，只收第一段選項", () => {
    const qs = parseQuestions("## 要廠主決定\n18:27:41 找東西\n18:27:42 讀\nA. 甲\nB. 乙\n\n文字\n\nC. 丙");
    expect(qs[0].options.map((o) => o.id)).toEqual(["A", "B"]);
  });

  it("沒有要廠主決定標題時整則當一題", () => {
    const qs = parseQuestions("A. 甲\nB. 乙");
    expect(qs).toHaveLength(1);
    expect(qs[0].title).toBe("");
    expect(qs[0].options).toHaveLength(2);
  });

  it("空字串回空陣列", () => {
    expect(parseQuestions("")).toEqual([]);
    expect(parseQuestions("  \n ")).toEqual([]);
  });

  it("optionLines 是表格含表頭與分隔列的行號，相對於整份留言", () => {
    const qs = parseQuestions(TWO);
    expect(qs[0].optionLines).toEqual([5, 9]);
    expect(qs[1].optionLines).toEqual([14, 18]);
  });

  it("沒有選項的題 optionLines 是 null", () => {
    const qs = parseQuestions("### 題 1：隨便說\n你覺得呢？");
    expect(qs[0].optionLines).toBeNull();
  });
});

describe("classifyComment", () => {
  it("有選項是提問", () => {
    expect(classifyComment("選哪個？\nA. 甲\nB. 乙")).toBe("question");
  });
  it("有要廠主決定標題是提問", () => {
    expect(classifyComment("## 要廠主決定\n你覺得呢？")).toBe("question");
  });
  it("有選項時就算有路線行也是提問", () => {
    expect(classifyComment("路線：fac-ready\nA. 甲\nB. 乙")).toBe("question");
  });
  it("只有路線行是路線說明", () => {
    expect(classifyComment("## 分辨結果\n路線：fac-ready\n簡單。")).toBe("route");
  });
  it("認不出的是提問", () => {
    expect(classifyComment("請問這是什麼意思？")).toBe("question");
    expect(classifyComment("")).toBe("question");
  });
});

describe("articleSegments", () => {
  // 把選項段換回原行，接起來應該等於原文。
  const rebuild = (md: string, segs: ReturnType<typeof articleSegments>, qs: ReturnType<typeof parseQuestions>): string => {
    const lines = md.split("\n");
    return segs
      .map((s) => {
        if (s.kind === "text") return s.markdown;
        const [a, b] = qs[s.question].optionLines!;
        return lines.slice(a, b).join("\n") + (b < lines.length ? "\n" : "");
      })
      .join("");
  };

  it("表格切成選項段，前後的字留在文字段", () => {
    const md = ["問一句。", "", "| 代號 | 做法 |", "|---|---|", "| A | 甲 |", "| B | 乙 |", "", "推薦：A。"].join("\n");
    const qs = parseQuestions(md);
    const segs = articleSegments(md, qs);
    expect(segs).toEqual([
      { kind: "text", markdown: "問一句。\n\n" },
      { kind: "options", question: 0 },
      { kind: "text", markdown: "\n推薦：A。" },
    ]);
    expect(rebuild(md, segs, qs)).toBe(md);
  });

  it("連續清單項切成選項段", () => {
    const md = "選哪個？\n- A. 甲\n- B. 乙\n謝謝";
    const qs = parseQuestions(md);
    const segs = articleSegments(md, qs);
    expect(segs.map((s) => s.kind)).toEqual(["text", "options", "text"]);
    expect(rebuild(md, segs, qs)).toBe(md);
  });

  it("好幾題各自換位置", () => {
    const md = ["## 要廠主決定", "### 選項 1：甲", "A. 一", "B. 二", "### 選項 2：乙", "A. 三", "B. 四"].join("\n");
    const qs = parseQuestions(md);
    const segs = articleSegments(md, qs);
    expect(segs.filter((s) => s.kind === "options")).toEqual([
      { kind: "options", question: 0 },
      { kind: "options", question: 1 },
    ]);
    expect(rebuild(md, segs, qs)).toBe(md);
  });

  it("選項不連續時只換第一段，後面照原樣當文字", () => {
    const md = ["A. 甲", "B. 乙", "說明一下", "C. 丙"].join("\n");
    const qs = parseQuestions(md);
    const segs = articleSegments(md, qs);
    expect(segs).toEqual([
      { kind: "options", question: 0 },
      { kind: "text", markdown: "說明一下\nC. 丙" },
    ]);
    expect(rebuild(md, segs, qs)).toBe(md);
  });

  it("沒有選項整份是一個文字段", () => {
    const md = "你覺得呢？\n隨便說。";
    expect(articleSegments(md, parseQuestions(md))).toEqual([{ kind: "text", markdown: md }]);
  });

  it("空字串回空陣列", () => {
    expect(articleSegments("", [])).toEqual([]);
  });
});

describe("latestQuestion、inlineQuestions、decisionQuestions", () => {
  const TABLE = "背景。\n\n| 代號 | 做法 | 選了會怎樣 |\n|---|---|---|\n| A | 甲 | 好 |\n| B | 乙 | 壞 |";
  it("latestQuestion 取最新一則提問，跳過後面的路線說明", () => {
    const list = [{ body: "舊的問" }, { body: TABLE }, { body: "路線：fac-ready" }];
    expect(latestQuestion(list)?.body).toBe(TABLE);
    expect(latestQuestion([{ body: "路線：fac-ready" }])).toBeNull();
    expect(latestQuestion([])).toBeNull();
  });
  it("inlineQuestions 找不到選項位置的題當成沒選項", () => {
    const withLines = parseQuestions(TABLE);
    expect(inlineQuestions(withLines)[0]?.options).toHaveLength(2);
    const noLines = { ...withLines[0]!, optionLines: null };
    expect(inlineQuestions([noLines])[0]?.options).toEqual([]);
  });
  it("decisionQuestions 把待裁決整份當一題，選項位置對得上題目文字", () => {
    const task = {
      body: "x",
      state: "open",
      status_labels: ["fac-needs-decision"],
      line: { stations: [{ station: "分辨", comments: [{ body: `${DISPATCH}\n## 要廠主決定\n\n${TABLE}`, at: "2026-01-01T00:00:00Z" }] }] },
    } as unknown as Task;
    const parsed = parseDecision(task);
    const qs = decisionQuestions(parsed);
    expect(qs).toHaveLength(1);
    const segs = articleSegments(parsed.question ?? "", qs);
    expect(segs.some((s) => s.kind === "options")).toBe(true);
    expect(decisionQuestions({ ...parsed, options: [] })).toEqual([]);
  });
});

describe("新寫法：建議、問題 N、選項｜做法｜影響", () => {
  const NEW_TABLE = ["| 選項 | 做法 | 影響 |", "|---|---|---|", "| A | 甲 | 好 |", "| B | 乙 | 壞 |"];
  const NEW_MD = [
    "## 要廠主決定",
    "",
    "背景。",
    "",
    "### 問題 1：先做哪個",
    "",
    ...NEW_TABLE,
    "",
    "建議：B。比較快。",
    "",
    "### 問題 2：要不要拆",
    "",
    ...NEW_TABLE,
    "",
    "建議：A。比較穩。",
  ].join("\n");

  it("「問題 N」標題拆成多題，影響進 effect，建議是行首「建議：」", () => {
    const qs = parseQuestions(NEW_MD);
    expect(qs).toHaveLength(2);
    expect(qs[0]!.title).toBe("問題 1：先做哪個");
    expect(qs.map((q) => q.options.length)).toEqual([2, 2]);
    expect(qs[0]!.options[1]).toEqual({ id: "B", text: "乙", effect: "壞" });
    expect(qs.map((q) => q.recommended)).toEqual(["B", "A"]);
  });

  it("舊標題「選項 N」照舊拆題，舊表頭與「推薦」照舊", () => {
    const md = NEW_MD.replace(/問題 (\d)/g, "選項 $1")
      .replace(/\| 選項 \| 做法 \| 影響 \|/g, "| 代號 | 做法 | 選了會怎樣 |")
      .replace(/建議：/g, "推薦：");
    const qs = parseQuestions(md);
    expect(qs).toHaveLength(2);
    expect(qs.map((q) => q.options.length)).toEqual([2, 2]);
    expect(qs[0]!.options[1]).toEqual({ id: "B", text: "乙", effect: "壞" });
    expect(qs.map((q) => q.recommended)).toEqual(["B", "A"]);
  });

  it("新舊標題混用，各題照自己的寫法拆", () => {
    const md = NEW_MD.replace("問題 2", "選項 2");
    const qs = parseQuestions(md);
    expect(qs).toHaveLength(2);
    expect(qs.map((q) => q.recommended)).toEqual(["B", "A"]);
  });

  it("句中的「建議」不當標記", () => {
    const md = ["### 問題 1：x", ...NEW_TABLE, "我的建議是 B。"].join("\n");
    expect(parseQuestions(md)[0]!.recommended).toBeNull();
  });

  it("行首「建議：」認得清單符號與粗體", () => {
    const md = ["### 問題 1：x", ...NEW_TABLE, "", "- **建議：** B。理由"].join("\n");
    expect(parseQuestions(md)[0]!.recommended).toBe("B");
  });

  it("同題兩種都有，取「建議：」", () => {
    const md = ["### 問題 1：x", ...NEW_TABLE, "", "推薦：A。", "建議：B。"].join("\n");
    expect(parseQuestions(md)[0]!.recommended).toBe("B");
  });

  it("「建議：」後接不在選項裡的代號，回 null，就算同題有「推薦」", () => {
    const md = ["### 問題 1：x", ...NEW_TABLE, "", "推薦：A。", "建議：Z。"].join("\n");
    expect(parseQuestions(md)[0]!.recommended).toBeNull();
  });

  it("parseDecision 與 decisionQuestions 吃新寫法也有選項", () => {
    const body = ["## 要廠主決定", "", "### 問題 1：x", "", ...NEW_TABLE, "", "建議：B。理由"].join("\n");
    const parsed = parseDecision(task("x", [{ body, from_account: true }]));
    expect(parsed.options.map((o) => o.id)).toEqual(["A", "B"]);
    expect(parsed.options[0]!.effect).toBe("好");
    expect(parsed.recommended).toBe("B");
    expect(decisionQuestions(parsed)).toHaveLength(1);
  });
});

// 停下來那一站的挑法。規格見 specs/stopped-station-question/design.md 6.1。
type SC = { body: string; at: string };

function stoppedTask(
  stoppedFrom: string | null,
  stations: Record<string, SC[]>,
  opts: { box?: string; labels?: string[] } = {},
): Task {
  return {
    body: "內文",
    status_labels: opts.labels ?? ["fac-needs-decision"],
    place: { box: opts.box ?? "待裁決", stopped_from: stoppedFrom },
    line: {
      stations: Object.entries(stations).map(([station, comments]) => ({
        station,
        comments: comments.map((c) => ({ ...c, station: null, presumed: false, impersonated: false })),
      })),
    },
  } as unknown as Task;
}

const OLD_QUESTION = `${DISPATCH}\n## 要廠主決定\n\n### 問題 1：舊的\n\n| 選項 | 做法 | 影響 |\n|---|---|---|\n| A | 甲 | 乙 |\n\n建議：A。`;
const OUTPUT = "第一行\n第二行\n| A | 這不是選項 |";
const REVIEW_STOPPED = `${DISPATCH}\n派工：\`fac-review\` 的工人停下來了。\n\n下面是它最後的輸出。\n\n~~~~text\n${OUTPUT}\n~~~~\n`;

describe("askedStation", () => {
  const one = (from: string | null, o: { box?: string; labels?: string[] } = {}) =>
    askedStation(stoppedTask(from, {}, o));

  it("審查、驗證、規格回站名", () => {
    expect(one("審查")).toBe("審查");
    expect(one("驗證")).toBe("驗證");
    expect(one("規格")).toBe("規格");
  });

  it("實作、上線、分辨、來源不明、null 回 null", () => {
    expect(one("實作")).toBeNull();
    expect(one("上線")).toBeNull();
    expect(one("分辨")).toBeNull();
    expect(one("來源不明")).toBeNull();
    expect(one(null)).toBeNull();
  });

  it("不在待裁決回 null", () => {
    expect(one("審查", { box: "進行中" })).toBeNull();
  });

  it("狀態標籤不只 fac-needs-decision 回 null", () => {
    expect(one("審查", { labels: ["fac-needs-decision", "fac-ready"] })).toBeNull();
    expect(one("審查", { labels: [] })).toBeNull();
  });
});

describe("lastOutput", () => {
  it("取「最後的輸出」之後第一個程式碼框的原文", () => {
    expect(lastOutput(REVIEW_STOPPED)).toBe(OUTPUT);
  });

  it("框沒關：一路到結尾", () => {
    expect(lastOutput(`${DISPATCH}\n下面是它最後的輸出。\n\n~~~~text\n甲\n乙`)).toBe("甲\n乙");
  });

  it("沒有那一行或沒有框回 null", () => {
    expect(lastOutput(`${DISPATCH}\n~~~~text\n甲\n~~~~`)).toBeNull();
    expect(lastOutput(`${DISPATCH}\n下面是它最後的輸出。\n沒有框`)).toBeNull();
  });

  it("有兩個框：取那一行之後的第一個", () => {
    const body = `~~~\n前面的\n~~~\n下面是它最後的輸出。\n~~~~text\n要的\n~~~~\n~~~\n後面的\n~~~`;
    expect(lastOutput(body)).toBe("要的");
  });
});

describe("pickSource 與 parseDecision：停下來的站", () => {
  const reviewTask = (reviewComments: SC[]) =>
    stoppedTask("審查", {
      實作: [{ body: OLD_QUESTION, at: "2026-12-20T00:00:00Z" }],
      審查: reviewComments,
    });

  it("#2608 的形狀：挑審查站最新一則沒標題的，不是前一輪實作站有標題的", () => {
    const t = reviewTask([{ body: REVIEW_STOPPED, at: "2026-12-21T00:00:00Z" }]);
    expect(pickSource(t)?.body).toBe(REVIEW_STOPPED);
    expect(parseDecision(t).question).toBe(OUTPUT);
  });

  it("最後輸出裡像選項的行不報錯，認不出選項就沒有選項", () => {
    const d = parseDecision(reviewTask([{ body: REVIEW_STOPPED, at: "2026-12-21T00:00:00Z" }]));
    expect(d.question).toBe(OUTPUT);
  });

  it("同一站多則：挑時間最晚的；時間相同取後面那一則", () => {
    const a = `${DISPATCH}\n舊的`;
    const b = `${DISPATCH}\n新的`;
    expect(pickSource(reviewTask([{ body: b, at: "2026-12-22T00:00:00Z" }, { body: a, at: "2026-12-21T00:00:00Z" }]))?.body).toBe(b);
    expect(pickSource(reviewTask([{ body: a, at: "2026-12-21T00:00:00Z" }, { body: b, at: "2026-12-21T00:00:00Z" }]))?.body).toBe(b);
  });

  it("站名註記不是 dispatch 或沒有註記：不挑，也不退回別站的", () => {
    expect(pickSource(reviewTask([{ body: "<!-- fac-station: fac-review -->\n文字", at: "2026-12-21T00:00:00Z" }]))).toBeNull();
    expect(pickSource(reviewTask([{ body: "沒有註記\n下面是它最後的輸出。\n~~~\nx\n~~~", at: "2026-12-21T00:00:00Z" }]))).toBeNull();
    expect(pickSource(reviewTask([]))).toBeNull();
  });

  it("沒有最後輸出：取站名註記之後第一個非空行", () => {
    const t = reviewTask([{ body: `${DISPATCH}\n\n工人沒有說話。\n第二行`, at: "2026-12-21T00:00:00Z" }]);
    const d = parseDecision(t);
    expect(d.question).toBe("工人沒有說話。");
    expect(d.rest).toBe("第二行");
  });

  it("停下來那一站的留言有標題：照舊拆", () => {
    const t = stoppedTask("驗證", { 驗證: [{ body: OLD_QUESTION, at: "2026-12-21T00:00:00Z" }] });
    const d = parseDecision(t);
    expect(d.options.map((o) => o.id)).toEqual(["A"]);
    expect(d.recommended).toBe("A");
  });

  it("驗證站、規格站各看自己那一站", () => {
    const body = `${DISPATCH}\n下面是它最後的輸出。\n~~~\n驗證的\n~~~`;
    const v = stoppedTask("驗證", { 實作: [{ body: OLD_QUESTION, at: "2026-12-22T00:00:00Z" }], 驗證: [{ body, at: "2026-12-21T00:00:00Z" }] });
    expect(parseDecision(v).question).toBe("驗證的");
    const s = stoppedTask("規格", { 規格: [{ body: body.replace("驗證的", "規格的"), at: "2026-12-21T00:00:00Z" }] });
    expect(parseDecision(s).question).toBe("規格的");
  });

  it("實作、上線、分辨與不在待裁決：照舊，全部留言裡最晚、有標題的", () => {
    const late = `${DISPATCH}\n## 要廠主決定\n晚的`;
    const noTitle = { body: REVIEW_STOPPED, at: "2026-12-23T00:00:00Z" };
    for (const from of ["實作", "上線", "分辨"]) {
      const t = stoppedTask(from, {
        實作: [{ body: OLD_QUESTION, at: "2026-12-20T00:00:00Z" }, { body: late, at: "2026-12-21T00:00:00Z" }],
        審查: [noTitle],
      });
      expect(pickSource(t)?.body).toBe(late);
    }
    const off = stoppedTask("審查", { 實作: [{ body: late, at: "2026-12-21T00:00:00Z" }], 審查: [noTitle] }, { box: "進行中" });
    expect(pickSource(off)?.body).toBe(late);
    const none = stoppedTask("審查", { 審查: [noTitle] }, { box: "進行中" });
    expect(pickSource(none)).toBeNull();
  });
});
