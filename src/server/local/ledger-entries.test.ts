import { describe, expect, it } from "vitest";
import type { LedgerEntry } from "../../shared/factory-log.ts";
import { ledgerEntries } from "./ledger-entries.ts";

const REPO = "o/r";
const FOUR = "| 日期 | 層 | 訊號 | 改了什麼 |";
const TEN = "| 日期 | 層 | 訊號 | 改了什麼 | 標題 | 影響哪一站 | 你怎麼說 | 改哪個檔案 | 來源 | 升級 |";
const sep = (n: number) => `|${"---|".repeat(n)}`;
const row = (...cells: string[]) => `| ${cells.join(" | ")} |`;
// 十欄列：只填要看的格子。
const ten = (o: {
  date: string;
  why?: string;
  what?: string;
  title?: string;
  stations?: string;
  quote?: string;
  files?: string;
  source?: string;
  upgrade?: string;
}) =>
  row(o.date, "skill", o.why ?? "", o.what ?? "", o.title ?? "", o.stations ?? "", o.quote ?? "", o.files ?? "", o.source ?? "", o.upgrade ?? "");

const doc = (...lines: string[]) => lines.join("\n");
const parse = (...lines: string[]) => ledgerEntries(doc(...lines), REPO);
const label = (e: LedgerEntry) =>
  e.kind === "change" ? e.title : e.kind === "upgrade" ? `升級 ${e.items.join("+")}` : `壞 ${e.text}`;

describe("ledgerEntries：兩種欄數", () => {
  it("四欄列：標題與「改了什麼」用第四欄，為什麼改用訊號，其他是 null", () => {
    const [e] = parse("## 帳", FOUR, sep(4), row("2026-12-01", "skill", "訊號甲", "改甲"));
    expect(e).toEqual({
      kind: "change",
      id: expect.any(String),
      date: "2026-12-01",
      title: "改甲",
      stations: null,
      why: "訊號甲",
      what: "改甲",
      quote: null,
      files: null,
      links: [],
    });
  });

  it("十欄列每一格各就各位，空的是 null", () => {
    const [a, b] = parse(
      "## 帳",
      TEN,
      sep(10),
      ten({ date: "2026-12-02", title: "白話標題" }),
      ten({
        date: "2026-12-03",
        why: "為什麼",
        what: "改了",
        title: "標題",
        stations: "分辨、規格",
        quote: "「好」「可以」",
        files: "a.md、b/c.json",
        source: "#1",
      }),
    );
    expect(a).toMatchObject({
      title: "標題",
      why: "為什麼",
      what: "改了",
      stations: "分辨、規格",
      quote: "「好」「可以」",
      files: "a.md、b/c.json",
    });
    expect(b).toMatchObject({ title: "白話標題", why: null, what: null, stations: null, quote: null, files: null, links: [] });
  });

  it("十欄列的標題空著，退回用「改了什麼」；兩格都空是 null", () => {
    const got = parse("## 帳", ten({ date: "2026-12-01" }), ten({ date: "2026-12-02", what: "改了乙" }));
    expect(got.map(label)).toEqual(["改了乙", null]);
  });

  it("欄內的 \\| 是字，不切欄", () => {
    const [e] = parse("## 帳", row("2026-12-01", "skill", "a \\| b", "c\\|d"));
    expect(e).toMatchObject({ kind: "change", why: "a | b", what: "c|d" });
  });
});

describe("ledgerEntries：哪些行算一列", () => {
  it("只看「補記」與「帳」兩節；表頭、分隔線、條列與其他節不算", () => {
    const got = parse(
      row("2026-01-01", "x", "不在任何一節", "y"),
      "## 補記",
      "- 第 1 欄是日期",
      TEN,
      sep(10),
      ten({ date: "2026-12-01", title: "補記的" }),
      "## 量測",
      row("2026-12-09", "1", "2", "3"),
      "## 帳",
      FOUR,
      "| :--- | ---: | --- | --- |",
      row("2026-12-02", "skill", "s", "帳的"),
      "## 別的",
      row("2026-12-09", "skill", "s", "不要"),
    );
    expect(got.map(label)).toEqual(["帳的", "補記的"]);
  });

  it("沒有 | 開頭、但以日期開頭又含 | 的行也算", () => {
    const got = parse("## 帳", "2026-12-01 | skill | s | 沒有開頭的直線 |", "2026-12-02 只是一句話");
    expect(got.map(label)).toEqual(["沒有開頭的直線"]);
  });

  it("沒有那兩節、或一列都沒有：空清單", () => {
    expect(parse("# 帳本", row("2026-12-01", "a", "b", "c"))).toEqual([]);
    expect(parse("## 帳", FOUR, sep(4), "## 補記")).toEqual([]);
    expect(ledgerEntries("", REPO)).toEqual([]);
  });

  it("CRLF 的帳本照樣讀得到", () => {
    const got = ledgerEntries(["## 帳", row("2026-12-01", "a", "b", "c")].join("\r\n"), REPO);
    expect(got.map(label)).toEqual(["c"]);
  });
});

describe("ledgerEntries：併升級", () => {
  it("跨兩節、「升級」欄相同的兩列併成一個有兩項的 upgrade", () => {
    const got = parse(
      "## 補記",
      ten({ date: "2026-12-05", title: "第一項", stations: "分辨、規格", upgrade: "#9" }),
      "## 帳",
      ten({ date: "2026-12-04", title: "中間的別件事" }),
      ten({ date: "2026-12-03", title: "第二項", stations: "規格、實作", upgrade: "#9" }),
    );
    expect(got).toEqual([
      { kind: "upgrade", id: expect.any(String), date: "2026-12-05", stations: "分辨、規格、實作", items: ["第一項", "第二項"], count: 2 },
      expect.objectContaining({ kind: "change", title: "中間的別件事" }),
    ]);
  });

  it("日期取最晚的那一列，位置跟著那一列；items 照檔案順序", () => {
    const got = parse(
      "## 帳",
      ten({ date: "2026-12-01", title: "早的", upgrade: "#9" }),
      ten({ date: "2026-12-06", title: "晚的", upgrade: "#9" }),
      ten({ date: "2026-12-06", title: "同天寫在後面", upgrade: "" }),
      ten({ date: "2026-12-03", title: "另一次", upgrade: "#10" }),
    );
    expect(got.map((e) => [e.date, label(e)])).toEqual([
      ["2026-12-06", "同天寫在後面"],
      ["2026-12-06", "升級 早的+晚的"],
      ["2026-12-03", "升級 另一次"],
    ]);
  });

  it("最晚的那一天有兩列時，位置跟著寫在後面的那一列", () => {
    const got = parse(
      "## 帳",
      ten({ date: "2026-12-06", title: "甲", upgrade: "#9" }),
      ten({ date: "2026-12-06", title: "夾在中間" }),
      ten({ date: "2026-12-06", title: "乙", upgrade: "#9" }),
    );
    expect(got.map(label)).toEqual(["升級 甲+乙", "夾在中間"]);
  });

  it("沒有標題也沒有「改了什麼」的項是 null；都沒記影響哪一站是 null", () => {
    const [e] = parse("## 帳", ten({ date: "2026-12-01", upgrade: "#9" }));
    expect(e).toMatchObject({ kind: "upgrade", stations: null, items: [null] });
  });
});

describe("ledgerEntries：四欄的升級列", () => {
  // 升級程式寫的那一列。
  const listed = (version: string, items: string, date = "2026-12-10") => row(date, "升級", `腳手架 0000000 → ${version}`, items);
  const only = (...lines: string[]) => {
    const got = parse("## 帳", ...lines);
    expect(got).toHaveLength(1);
    return got[0]!;
  };
  const upgradeOfRow = (items: string) => only(listed("bbbbbbb", items));

  it("認成升級：項數是 N，項目照「、」切", () => {
    expect(upgradeOfRow("2 項：甲、乙")).toEqual({
      kind: "upgrade",
      id: expect.any(String),
      date: "2026-12-10",
      stations: null,
      items: ["甲", "乙"],
      count: 2,
    });
  });

  it("超過 5 項：帳本列 5 項，項數照 N", () => {
    expect(upgradeOfRow("7 項：甲、乙、丙、丁、戊")).toMatchObject({ items: ["甲", "乙", "丙", "丁", "戊"], count: 7 });
  });

  it.each([
    ["切出來比 N 少（少了分隔）", "3 項：甲、乙", 3],
    ["切出來比 N 多（標題裡有「、」）", "1 項：圖、錄影打不開時不貼", 1],
    ["超過 5 項而切出來不是 5", "7 項：甲、乙、丙", 7],
  ])("%s：整格當一項，不切", (_name, cell, count) => {
    expect(upgradeOfRow(cell)).toMatchObject({ kind: "upgrade", items: [cell], count });
  });

  it.each([
    ["第二欄不是「升級」", row("2026-12-10", "skill", "腳手架 0000000 → bbbbbbb", "2 項：甲、乙")],
    ["第三欄不是「腳手架」開頭", row("2026-12-10", "升級", "套件 1 → 2", "2 項：甲、乙")],
    ["第四欄不是「N 項：」", row("2026-12-10", "升級", "腳手架 0000000 → bbbbbbb", "換了共用檔案")],
  ])("%s：照一般列", (_name, line) => {
    expect(only(line).kind).toBe("change");
  });

  it("跟同一版的十欄列併成一列：項目與項數照四欄列，影響哪一站與日期照併起來的", () => {
    const e = only(
      listed("bbbbbbb", "2 項：甲、乙", "2026-12-10"),
      ten({ date: "2026-12-11", title: "對話補記的", stations: "派工、驗證", upgrade: "bbbbbbb" }),
    );
    expect(e).toEqual({ kind: "upgrade", id: expect.any(String), date: "2026-12-11", stations: "派工、驗證", items: ["甲", "乙"], count: 2 });
  });

  it("版本一長一短比得出是同一版", () => {
    const long = `bbbbbbb${"c".repeat(33)}`;
    expect(only(listed(long, "1 項：甲"), ten({ date: "2026-12-10", title: "補記", upgrade: "bbbbbbb" }))).toMatchObject({ count: 1 });
  });

  it("不同版的兩列各一列", () => {
    const got = parse("## 帳", listed("bbbbbbb", "1 項：甲"), listed("ccccccc", "1 項：乙"), ten({ date: "2026-12-09", title: "另一次", upgrade: "#9" }));
    expect(got.map(label)).toEqual(["升級 乙", "升級 甲", "升級 另一次"]);
  });
});

describe("ledgerEntries：十欄的升級列", () => {
  // 升級程式現在照帳本的表頭寫十欄，每一項都列。
  const listed = (version: string, what: string, title = `升級腳手架到 ${version}`, upgrade = version) =>
    row("2026-12-29", "升級", `腳手架 00410c9 → ${version}`, what, title, "CI、實作站、派工、外迴圈", "", "共用檔案", "腳手架 #380", upgrade);
  const only = (...lines: string[]) => {
    const got = parse("## 帳", TEN, sep(10), ...lines);
    expect(got).toHaveLength(1);
    return got[0]!;
  };
  const seven = ["甲", "乙", "丙", "丁", "戊", "己", "庚"];

  it("真的帳本那一列：列出 3 項", () => {
    const items = ["只補產品名詞，不用記工廠帳本", "單一任務可以五關各自設停或自動", "外迴圈改完先比內容，跟你核准的那一句一樣才合併"];
    expect(only(listed("5f1b740", `3 項：${items.join("、")}`))).toEqual({
      kind: "upgrade",
      id: "upgrade-5f1b740",
      date: "2026-12-29",
      stations: "CI、實作站、派工、外迴圈",
      items,
      count: 3,
    });
  });

  it("超過 5 項而切出來等於 N：每一項都列", () => {
    expect(only(listed("bbbbbbb", `7 項：${seven.join("、")}`))).toMatchObject({ items: seven, count: 7 });
  });

  it("切出來對不上：整格當一項", () => {
    expect(only(listed("bbbbbbb", "7 項：甲、乙"))).toMatchObject({ kind: "upgrade", items: ["7 項：甲、乙"], count: 7 });
  });

  it("不是「N 項：」開頭的照標題", () => {
    expect(only(listed("bbbbbbb", "共用層換成腳手架 bbbbbbb：很多東西", "升級腳手架：外迴圈可以在控制台上做"))).toMatchObject({
      kind: "upgrade",
      items: ["升級腳手架：外迴圈可以在控制台上做"],
      count: 1,
    });
  });

  it("同一版另有對話補記的列：併成一列，項目與項數照「N 項」那一列", () => {
    const e = only(listed("bbbbbbb", "2 項：甲、乙"), ten({ date: "2026-12-30", title: "補記", stations: "驗證", upgrade: "bbbbbbb" }));
    expect(e).toMatchObject({ date: "2026-12-30", stations: "CI、實作站、派工、外迴圈、驗證", items: ["甲", "乙"], count: 2 });
  });

  it("訊號欄認不出新版本：照「升級」欄併", () => {
    const line = listed("bbbbbbb", "1 項：甲").replace("腳手架 00410c9 → bbbbbbb", "腳手架整版");
    expect(only(line, ten({ date: "2026-12-29", title: "補記", upgrade: "bbbbbbb" }))).toMatchObject({ items: ["甲"], count: 1 });
  });
});

describe("ledgerEntries：排序", () => {
  it("日期新到舊；同一天，檔案裡寫在後面的排上面", () => {
    const got = parse(
      "## 補記",
      ten({ date: "2026-12-02", title: "補記 12-02" }),
      "## 帳",
      row("2026-12-01", "a", "b", "帳 12-01"),
      row("2026-12-03", "a", "b", "帳 12-03"),
      row("2026-12-02", "a", "b", "帳 12-02"),
    );
    expect(got.map(label)).toEqual(["帳 12-03", "帳 12-02", "補記 12-02", "帳 12-01"]);
  });
});

describe("ledgerEntries：壞列", () => {
  const bad = (name: string) => row("壞日期", "skill", name, "x");

  it("前面有好列：畫在那一列上面，日期借它的", () => {
    const got = parse("## 帳", row("2026-12-01", "a", "b", "舊"), bad("壞一"), bad("壞二"), row("2026-12-05", "a", "b", "新"));
    expect(got.map(label)).toEqual(["新", `壞 ${bad("壞二")}`, `壞 ${bad("壞一")}`, "舊"]);
    expect(got.map((e) => e.date)).toEqual(["2026-12-05", "2026-12-01", "2026-12-01", "2026-12-01"]);
  });

  it("同一節前面沒有好列：跟著後面的好列，畫在下面", () => {
    const got = parse("## 補記", ten({ date: "2026-12-09", title: "補記的" }), "## 帳", bad("最前面"), row("2026-12-01", "a", "b", "好"));
    expect(got.map(label)).toEqual(["補記的", "好", `壞 ${bad("最前面")}`]);
    expect(got[2]!.date).toBe("2026-12-01");
  });

  it("整節沒有好列：自己排在最後，日期是 null", () => {
    const got = parse("## 補記", bad("甲"), bad("乙"), "## 帳", row("2026-12-01", "a", "b", "好"));
    expect(got.map(label)).toEqual(["好", `壞 ${bad("乙")}`, `壞 ${bad("甲")}`]);
    expect(got.map((e) => e.date)).toEqual(["2026-12-01", null, null]);
  });

  it("日期不是真的日期、欄數不是 4 也不是 10，都是壞列；好列照常", () => {
    const lines = [
      row("2026-02-30", "a", "b", "c"),
      row("2026-12-1", "a", "b", "c"),
      row("2026-12-01", "a", "b"),
      row("2026-12-01", "a", "b", "c", "d"),
    ];
    const got = parse("## 帳", row("2026-12-01", "a", "b", "好"), ...lines);
    expect(got.map(label)).toEqual([...[...lines].reverse().map((l) => `壞 ${l}`), "好"]);
  });

  it("鄰居併進升級時，壞列跟著那一個升級，日期用升級的", () => {
    const got = parse(
      "## 帳",
      ten({ date: "2026-12-01", title: "早的", upgrade: "#9" }),
      bad("跟著早的"),
      ten({ date: "2026-12-04", title: "別件事" }),
      ten({ date: "2026-12-06", title: "晚的", upgrade: "#9" }),
    );
    expect(got.map((e) => [e.date, e.kind])).toEqual([
      ["2026-12-06", "raw"],
      ["2026-12-06", "upgrade"],
      ["2026-12-04", "change"],
    ]);
  });
});

describe("ledgerEntries：連結", () => {
  const links = (source: string) => {
    const [e] = parse("## 帳", ten({ date: "2026-12-01", title: "t", source }));
    return e!.kind === "change" ? e!.links : null;
  };

  it("#N、PR #N 用控制台看的那個 repo；owner/repo#N 用寫明的那個", () => {
    expect(links("#1、PR #22、other/thing.js#333")).toEqual([
      { text: "#1", href: "https://github.com/o/r/issues/1" },
      { text: "PR #22", href: "https://github.com/o/r/issues/22" },
      { text: "other/thing.js#333", href: "https://github.com/other/thing.js/issues/333" },
    ]);
  });

  it("認不得的寫法只畫字；帳本裡的網址不會變成連結", () => {
    const texts = ["commit abc123", "https://evil.example/x", "javascript:alert(1)", "#0", "a/..#1", "a/b/c#1", "#1 補充"];
    expect(links(texts.join("、"))).toEqual(texts.map((text) => ({ text, href: null })));
  });
});

describe("ledgerEntries：id", () => {
  it("每一筆的 id 都不同", () => {
    const got = parse(
      "## 帳",
      row("2026-12-01", "a", "b", "c"),
      row("2026-12-01", "a", "b", "c"),
      row("壞", "a", "b", "c"),
      ten({ date: "2026-12-01", upgrade: "#9" }),
      ten({ date: "2026-12-01", upgrade: "#10" }),
    );
    expect(new Set(got.map((e) => e.id)).size).toBe(got.length);
  });
});
