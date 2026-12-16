import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { parseContext } from "./glossary.ts";
import { parseBlockHelp } from "./blockHelp.ts";

const FRAGMENT = `# CONTEXT.md

## 工廠運作

### 工廠 (factory)

工廠是產出產品的地方。

_避免_：作坊

## 這個產品

### 等級 (grade)

等級是格的別名。

<!-- 註解 -->

### 區塊說明

#### 待決定

##### 這一區是什麼

列出待決定的任務。

##### 名詞與筆數

**待決定**：筆數是 \`fac-needs-decision\` 的任務數。

##### 你該怎麼做

先看最舊的那一筆，再回答。

想了解更多：等級

#### 狀態

##### 這一區是什麼

工廠現在的狀態。

##### 名詞與筆數

每個數字是任務數。

#### 壞掉的

##### 名詞與筆數

沒有說明那一節。

### 學習順序

1. 工廠
2. 等級
3. 不存在的名詞
`;

// #1256 定稿，一字不改。「異常」不做。
const FINAL: Record<string, string> = {
  待決定: `任務待決定是指需要廠主介入的任務，也就是產線圖「待核准帶」與「暫停帶」裡的任務。分三種：
- **親自決定**：廠主自己決定。
- **待開工**：廠主在對話裡開的任務。它先放在待裁決框，廠主說開始才送進分辨站。
- **自動決定**：停在設成自動決定的關卡，由派工直接核准，不會退回，不用廠主動手。`,
  重大與重要: `任務重大是指等級為重大或重要的任務：出事之後很難撤銷。
- **重大**：難撤銷，影響範圍大。
- **重要**：難撤銷，影響範圍小。`,
  進行中: `任務進行中是指有工人正在處理的任務。

排序方式為站內時間長的在前。站內時間是這一站這一輪開始到現在，不是整筆任務的時間。

站內時間達到這一站平常的 2 倍時，會出現 ⚠，表示這一筆比平常久。`,
  待派工與等待中: `任務待派工是指可以開工、等派工起工人的任務。

而任務等待中，是因為與別的任務有先後關係，要等前面的任務關掉，派工才會派它。`,
  待決定任務: `列出所有待決定的任務，分成親自決定、待開工與自動決定。

排序方式為等級高的在前，同級的等最久的在前。

點卡片進入決定頁。`,
  重讀: `控制台這一次沒有讀到新的資料，畫面上的資料停在最後一次讀到的時間。它會自己重試，讀到了這一區就會消失。`,
};

describe("真實的 CONTEXT.md", () => {
  const text = readFileSync(join(process.cwd(), "CONTEXT.md"), "utf8");

  it("解析出的區塊名單與換字之前相同", () => {
    expect(parseBlockHelp(text).blocks.map((b) => b.name)).toEqual([
      "待決定", "重大與重要", "進行中", "待派工與等待中", "待決定任務", "決定模式", "產線圖", "各站的框", "重讀", "摘要", "目前", "現在誰在動", "合併佇列的經過", "經過", "各站紀錄", "標籤紀錄",
      "描述", "PR", "container", "相關", "專有名詞", "任務串（依賴圖）", "決定頁頭", "風險說明", "變更",
      "這一輪派了", "關卡的 container 警示", "規格功能頁", "三份文件", "spec.json", "核准列", "時間線",
      "手機首頁", "手機規格", "手機答覆",
    ]);
  });

  it("「產線圖」說明：有任務的框有筆數，零筆的框不顯示數字", () => {
    const b = parseBlockHelp(text).blocks.find((x) => x.name === "產線圖")!;
    expect(b.terms).toContain("框上的數字是那一框的筆數");
    expect(b.terms).toContain("零筆的框不顯示數字，只顯示 icon 與框名");
    expect(b.terms).toContain("「已完成 N 筆」");
    expect(b.terms).toContain("點框名只會開關右邊的視窗");
    expect(b.terms).not.toContain("切換下面的清單");
  });

  it("「各站的框」說明：電腦上是右邊滑出的視窗，手機上是圖下面的清單", () => {
    const b = parseBlockHelp(text).blocks.find((x) => x.name === "各站的框")!;
    const body = `${b.what}\n${b.terms}`;
    expect(body).toContain("右邊");
    expect(body).toContain("視窗");
    expect(body).toContain("手機");
    expect(body).toContain("編號");
    expect(body).toContain("等多久");
    expect(body).not.toContain("圖下面出現的那一框的任務清單。");
  });

  it("產線圖的筆數說明：寫放滿兩排之後寫＋N 筆，不再寫放不下", () => {
    const terms = parseBlockHelp(text).blocks.find((b) => b.name === "產線圖")!.terms!;
    expect(terms).toContain("放滿兩排");
    expect(terms).toContain("框上的數字是那一框的筆數");
    expect(terms).not.toContain("框內放不下的寫");
  });

  it("六條說明與定稿逐字相同，是純文字，不含小標題、「卡」名稱與位置字樣", () => {
    const blocks = parseBlockHelp(text).blocks;
    expect(blocks.find((x) => x.name === "狀態")).toBeUndefined();
    expect(blocks.find((x) => x.name === "異常")).toBeUndefined();
    for (const [name, final] of Object.entries(FINAL)) {
      const b = blocks.find((x) => x.name === name);
      expect(b, name).toBeDefined();
      expect(b!.plain, name).toBe(final);
      expect(b!.what, name).toBe("");
      expect(b!.terms, name).toBe("");
      expect(b!.learn, name).toBeUndefined();
      for (const w of ["這一區是什麼", "名詞與筆數", "你該怎麼做", "想了解更多", "上排", "上面", "下面", "右欄", "右邊", "第一張", "最上"]) {
        expect(b!.plain, `${name} 含「${w}」`).not.toContain(w);
      }
      // 「卡片」「關卡」是定稿用字；不准的是「XX卡」這種名稱。
      expect(b!.plain!.replace(/卡片|關卡/g, ""), name).not.toContain("卡");
    }
  });

  it("CONTEXT.md 區塊說明沒有舊的四個卡名，也沒有「異常」條目", () => {
    const names = parseBlockHelp(text).blocks.map((b) => b.name);
    for (const old of ["待決定卡", "重大卡", "進行中卡", "待派工卡", "異常"]) expect(names).not.toContain(old);
    expect(text).not.toMatch(/^#### (待決定卡|重大卡|進行中卡|待派工卡|異常)$/m);
  });

  it("「產線圖」說明：框標題兩個數字、等待中的卡片、來源", () => {
    const b = parseBlockHelp(text).blocks.find((x) => x.name === "產線圖")!;
    expect(b.terms).toContain("待派工 N ・等待中 M");
    expect(b.terms).toContain("等待 #N");
    expect(b.terms).toContain("來源不明");
    expect(b.terms).not.toContain("停在這裡");
  });

  it("名詞「等待中」「來源」在「這個產品」那一節，各有定義；「停在這裡」已拿掉", () => {
    const mine = text.slice(text.indexOf("## 這個產品"));
    for (const term of ["等待中", "來源"]) {
      expect(mine, term).toMatch(new RegExp(`^### ${term} \\(`, "m"));
    }
    expect(text).not.toMatch(/^### 停在這裡/m);
    const shared = text.slice(0, text.indexOf("## 這個產品"));
    expect(shared).not.toMatch(/^### (等待中|來源)/m);
  });

  it("「來源」那一節有待開工為第三種字，分得開待派工，舊句拿掉", () => {
    const start = text.indexOf("### 來源 (");
    const sec = text.slice(start, text.indexOf("\n### ", start + 1));
    expect(sec).toContain("待開工");
    expect(sec).toContain("待派工");
    expect(sec).toContain("內文第一行");
    expect(text).not.toContain("來源不從內文的字推");
    expect(text).not.toContain("「來源不明」兩種字");
  });

  it("「產線圖」說明：「規格」框的卡片有標籤，在等子任務時沒有", () => {
    const b = parseBlockHelp(text).blocks.find((x) => x.name === "產線圖")!;
    expect(b.terms).toContain("「規格」框的卡片有標籤，寫現在在需求、設計、拆任務哪一道；在等子任務時沒有標籤");
  });

  it("待裁決卡片說明的來源那一行補待開工", () => {
    expect(text).toMatch(/來源：某站」，.*待開工.*來源不明/);
  });

  it("「這個產品」那一節沒有把「等廠主」當狀態名用", () => {
    const mine = text.slice(text.indexOf("## 這個產品"));
    expect(mine).not.toMatch(/等廠主/);
  });
});

describe("parseBlockHelp", () => {
  const r = parseBlockHelp(FRAGMENT);

  it("三節都有：what、terms、todo、learn", () => {
    const b = r.blocks.find((x) => x.name === "待決定");
    expect(b).toEqual({
      name: "待決定",
      what: "列出待決定的任務。",
      terms: "**待決定**：筆數是 `fac-needs-decision` 的任務數。",
      todo: "先看最舊的那一筆，再回答。",
      learn: "等級",
    });
  });

  it("沒有『你該怎麼做』時 todo 是 undefined，learn 也省略", () => {
    const b = r.blocks.find((x) => x.name === "狀態")!;
    expect(b.todo).toBeUndefined();
    expect(b.learn).toBeUndefined();
    expect("todo" in b).toBe(false);
  });

  it("缺『這一區是什麼』的區塊不出現在 blocks", () => {
    expect(r.blocks.map((x) => x.name)).toEqual(["待決定", "狀態"]);
  });

  it("學習順序：順序、內文去掉 _避免_ 與註解，找不到的名詞 body 是 null 且不丟例外", () => {
    expect(r.lessons).toEqual([
      { order: 1, name: "工廠", body: "工廠是產出產品的地方。" },
      { order: 2, name: "等級", body: "等級是格的別名。" },
      { order: 3, name: "不存在的名詞", body: null },
    ]);
  });

  it("沒有這兩節時回空陣列", () => {
    expect(parseBlockHelp("# x\n")).toEqual({ blocks: [], lessons: [] });
  });

  it("沒有小標題的條目：plain 保留項目符號與分段，what 與 terms 是空字串", () => {
    const t = "### 區塊說明\n\n#### P\n\n第一段。\n\n- 甲\n- 乙\n\n第二段。\n\n";
    expect(parseBlockHelp(t).blocks).toEqual([
      { name: "P", what: "", terms: "", plain: "第一段。\n\n- 甲\n- 乙\n\n第二段。" },
    ]);
  });

  it("沒有小標題也沒有字的條目不在 blocks", () => {
    const t = "### 區塊說明\n\n#### P\n\n   \n\n#### Q\n\n##### 這一區是什麼\n\n好\n";
    expect(parseBlockHelp(t).blocks.map((b) => b.name)).toEqual(["Q"]);
  });

  it("三段條目沒有 plain 欄位", () => {
    const b = r.blocks.find((x) => x.name === "待決定")!;
    expect("plain" in b).toBe(false);
  });

  it("同名區塊先到的算", () => {
    const t = "### 區塊說明\n\n#### A\n\n##### 這一區是什麼\n\n一\n\n#### A\n\n##### 這一區是什麼\n\n二\n";
    expect(parseBlockHelp(t).blocks.map((b) => b.what)).toEqual(["一"]);
  });

  it("『區塊說明』底下的條目不會被 parseContext 當成名詞", () => {
    const terms = parseContext(FRAGMENT).map((e) => e.term);
    expect(terms).toContain("工廠");
    expect(terms).not.toContain("區塊說明");
    expect(terms).not.toContain("學習順序");
    expect(terms).not.toContain("待決定");
  });
});
