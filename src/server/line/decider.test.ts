import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { deriveDecisions, groupDecisions } from "./decider.ts";
import type { RawComment, StateEntry } from "./comments.ts";
import { loadDispatchTable } from "./table.ts";

const table = loadDispatchTable(resolve(import.meta.dirname, "..", "..", ".."));

const c = (body: string, at = "2026-01-01T00:00:00Z", actor = "o"): RawComment => ({ body, at, actor, source: "issue" });
const derive = (comments: RawComment[], states: StateEntry[] = []) => deriveDecisions(comments, states, table);
const at = (clock: string): string => `2026-01-01T${clock}Z`;

// 以下全部是合成樣本，只照留言的形狀。
const proxyApproval = (gate: string, source = "對話"): string =>
  `<!-- fac-station: approve-spec -->\n**代設核准：\`${gate}\`**\n\n廠主原話：\n\n> 不在的時候幫我跑\n>\n> —— 廠主，對話\n\n| | |\n|---|---|\n| 出處 | ${source} |\n| 核准的版本 | abc |`;
const decided = (title: string, body = "", head = "決定"): string => `## ${head}：${title}${body === "" ? "" : `\n\n${body}`}`;
const BY_PROXY = "> 照你建議\n> —— 廠主\n\n依授權選的。";
const SETTING = "**核准（依關卡設定）：`tasks`**\n\n| | |\n|---|---|\n| 依據 | 設定 |";
const MERGE = "派工：autopilot 合併了 `abc1234`。\n\n| | |";

describe("哪些留言算決定", () => {
  it("三道各有代設核准與寫明依授權選的決定留言：只有需求、設計、拆單三列，都是代你核准", () => {
    const r = derive([
      c(proxyApproval("requirements"), at("01:00:05")),
      c(decided("代你核准需求", BY_PROXY), at("01:00:00")),
      c(proxyApproval("design"), at("02:00:05")),
      c(decided("代你核准設計", BY_PROXY), at("02:00:00")),
      c(proxyApproval("tasks"), at("03:00:05")),
      c(decided("代你核准拆任務", BY_PROXY), at("03:00:00")),
    ]);
    expect(r.map((d) => [d.station, d.gate, d.who, d.action])).toEqual([
      ["spec", "requirements", "proxy", "核准"],
      ["spec", "design", "proxy", "核准"],
      ["spec", "tasks", "proxy", "核准"],
    ]);
    // 時間取早的那一則；原話取核准留言。
    expect(r[0]?.at).toBe(at("01:00:00"));
    expect(r[0]?.quote).toBe("不在的時候幫我跑");
    expect(r[0]?.what).toBe("## 決定：代你核准需求");
  });

  it("審查與驗證各一則依授權選的：代你決定、代你合併兩列，結論取標題或內文開頭的粗體", () => {
    const r = derive([
      c(decided("看過風險說明，可以往下走", "依授權選的。"), at("01:00:00")),
      c(decided("合併", "**先合併這一層資料：可以。**這一筆只做資料。\n\n依授權選的。"), at("02:00:00")),
    ]);
    expect(r.map((d) => [d.station, d.who, d.action, d.result])).toEqual([
      ["review", "proxy", "決定", "看過風險說明，可以往下走"],
      ["verify", "proxy", "合併", "先合併這一層資料：可以"],
    ]);
    expect(r[0]?.headline).toBe(true);
    expect(r[1]).not.toHaveProperty("headline");
  });

  it("自己核准是你核准；重複動作的標題而內文沒有粗體，結論是空字串", () => {
    const [d] = derive([c(proxyApproval("requirements"))]);
    expect(d).toMatchObject({ station: "spec", gate: "requirements", who: "owner", action: "核准", result: "" });
    const [e] = derive([c(decided("核准「需求」", "沒有粗體的一段。\n\n> 好\n> —— 廠主"))]);
    expect(e).toMatchObject({ who: "owner", action: "核准", result: "" });
  });

  it("出處寫依授權代為決定而沒有決定留言，也是代你核准", () => {
    const [d] = derive([c(proxyApproval("design", "對話裡依授權代為決定"))]);
    expect(d).toMatchObject({ who: "proxy", action: "核准", gate: "design" });
  });

  it.each([
    ["這一道留給廠主", "## 這一道留給廠主：要不要核准需求"],
    ["寫好了，請看過再核准", "第一道 `requirements` 寫好了，請看過再核准。"],
    ["核准或退回", "第二道 `design` 寫好了。核准或退回。"],
    ["回答", "## 回答：核准\n\n> 好\n> —— 廠主"],
    ["一般留言", "看起來不錯"],
    ["證據", "## 證據 — abc1234"],
    ["隨手打的核准", "核准了，大家放心"],
    ["派工停手", "派工：autopilot 沒有合併這一筆，等你。\n理由：兩次比對不一致"],
    ["決定寫在內文", "先看一下\n\n## 決定：合併"],
  ])("「%s」不列", (_name, body) => {
    expect(derive([c(body)])).toEqual([]);
  });

  it("沒有任何決定回空清單", () => {
    expect(derive([])).toEqual([]);
  });

  it("站名註記在前面也認得", () => {
    expect(derive([c(`<!-- fac-station: dispatch -->\n${decided("合併")}`)])).toHaveLength(1);
  });

  it("依關卡設定的核准與派工合併是 auto", () => {
    const r = derive([c(SETTING, at("01:00:00")), c(MERGE, at("02:00:00"))]);
    expect(r.map((d) => [d.station, d.who, d.action])).toEqual([
      ["spec", "auto", "核准"],
      ["verify", "auto", "合併"],
    ]);
    expect(r[1]?.result).toBe("合併了 abc1234。");
  });

  it("依關卡設定的預先核准是 auto", () => {
    const [d] = derive([c("**預先核准**（依關卡設定）：後面寫出來的每一道都算核准。")]);
    expect(d).toMatchObject({ station: "spec", who: "auto", action: "核准" });
    expect(d).not.toHaveProperty("gate");
  });

  it.each(["autopilot", "gates"])("出處是 factory.json 的 dispatch.%s 是 auto", (key) => {
    const [d] = derive([c(proxyApproval("design", `factory.json 的 dispatch.${key}（對話）`))]);
    expect(d?.who).toBe("auto");
  });
});

describe("哪一站、哪一道", () => {
  it.each([
    ["核准需求", "spec", "requirements"],
    ["退回 requirements", "spec", "requirements"],
    ["核准設計", "spec", "design"],
    ["核准 design", "spec", "design"],
    ["核准拆任務", "spec", "tasks"],
    ["核准拆單", "spec", "tasks"],
    ["退回 tasks", "spec", "tasks"],
    ["合併", "verify", undefined],
    ["證據看過了", "verify", undefined],
    ["看過風險說明", "review", undefined],
    ["程式檢查結果看過了", "review", undefined],
  ])("標題「%s」", (title, station, gate) => {
    const [d] = derive([c(decided(title))]);
    expect(d?.station).toBe(station);
    expect(d?.gate).toBe(gate);
  });

  it("沒有關鍵字：照留言那一刻之前最後一個屬於某一站的狀態標籤，停靠點不算", () => {
    const states: StateEntry[] = [
      { label: "fac-ready", at: at("00:10:00") },
      { label: "fac-needs-decision", at: at("00:20:00") },
      { label: "fac-in-pr", at: at("03:00:00") },
    ];
    const [d] = derive([c(decided("選 A"), at("01:00:00"))], states);
    expect(d?.station).toBe("implement");
  });

  describe("標題同時有退回或核准與別的詞（#3328 順手補）", () => {
    const evidence: StateEntry[] = [{ label: "fac-evidence", at: at("00:10:00") }];
    const needsSpec: StateEntry[] = [{ label: "fac-needs-spec", at: at("00:10:00") }];
    const one = (title: string, states: StateEntry[] = []) => derive([c(decided(title), at("01:00:00"))], states)[0];

    it("「設計稿」不算「設計」：照當下停在哪一站", () => {
      const d = one("退回，手機版跟設計稿不一樣", evidence);
      expect(d?.station).toBe("verify");
      expect(d).not.toHaveProperty("gate");
      expect(d?.action).toBe("決定");
      expect(one("核准設計稿", evidence)?.station).toBe("verify");
    });

    it("提到合併或證據的先算驗證站", () => {
      const d = one("核准合併，需求都做到了", needsSpec);
      expect(d?.station).toBe("verify");
      expect(d).not.toHaveProperty("gate");
      expect(d?.action).toBe("合併");
    });

    it.each([
      ["核准需求", "requirements"],
      ["退回設計", "design"],
      ["核准「技術設計」", "design"],
      ["代你核准需求與畫面", "requirements"],
      ["需求核准", "requirements"],
    ])("「%s」照舊算規格，不看狀態標籤", (title, gate) => {
      expect(one(title, evidence)).toMatchObject({ station: "spec", gate });
    });

    it("動詞與道的名字沒有連在一起：照當下停在哪一站", () => {
      expect(one("退回，需求沒做到", evidence)?.station).toBe("verify");
      expect(one("退回，需求少一條", needsSpec)).toMatchObject({ station: "spec", gate: "requirements" });
    });
  });

  it("沒有關鍵字也沒有屬於某一站的標籤：分辨", () => {
    const [d] = derive([c(decided("選 A"))], [{ label: "fac-needs-decision", at: at("00:00:00") }]);
    expect(d?.station).toBe("triage");
  });
});

describe("誰決定的", () => {
  it.each([
    ["依授權選的", "依授權選的：合併。", "proxy"],
    ["依授權代為決定", "這一則依授權代為決定。", "proxy"],
    ["引用裡的依授權不算", "> 依授權選的就好\n> —— 廠主", "owner"],
    ["署名廠主的引用", "> 合併吧\n> —— 廠主，對話", "owner"],
    ["看不出是誰", "沒有引用。", "unknown"],
    ["引用沒有廠主署名", "> 合併吧", "unknown"],
  ])("%s", (_name, body, who) => {
    expect(derive([c(decided("合併", body))])[0]?.who).toBe(who);
  });

  it("廠主決定是 owner", () => {
    expect(derive([c(decided("合併", "", "廠主決定"))])[0]?.who).toBe("owner");
  });

  it("代設核准沒有原話是 unknown", () => {
    expect(derive([c("**代設核准：`design`**\n\n我說的算")])[0]?.who).toBe("unknown");
    expect(derive([c("**代設核准：`design`**\n\n廠主原話：\n\n")])[0]?.who).toBe("unknown");
  });

  it("不看帳號：同樣內容換帳號結果一樣", () => {
    expect(derive([c(proxyApproval("design"), undefined, "someone-else")])[0]?.who).toBe("owner");
  });

  it("quote 取廠主原話的引文，去掉 > 與署名行；沒有原話不填", () => {
    const body = "**代設核准：`design`**\n\n廠主原話：\n\n> 2468 requirements 核准\n> 第二行\n> —— 廠主，對話";
    expect(derive([c(body)])[0]?.quote).toBe("2468 requirements 核准\n第二行");
    expect(derive([c(SETTING)])[0]).not.toHaveProperty("quote");
  });
});

describe("併列", () => {
  it("相差剛好 10 分鐘併，超過就不併", () => {
    const pair = (later: string) => derive([c(decided("核准需求", BY_PROXY), at("01:00:00")), c(proxyApproval("requirements"), at(later))]);
    expect(pair("01:10:00")).toHaveLength(1);
    expect(pair("01:10:01")).toHaveLength(2);
  });

  it("退回不併", () => {
    const r = derive([c(decided("退回需求", "> 重寫\n> —— 廠主"), at("01:00:00")), c(proxyApproval("requirements"), at("01:00:05"))]);
    expect(r.map((d) => [d.action, d.who])).toEqual([
      ["決定", "owner"],
      ["核准", "owner"],
    ]);
  });

  it("自動核准不併", () => {
    const r = derive([c(decided("核准拆單"), at("01:00:00")), c(SETTING, at("01:00:05"))]);
    expect(r).toHaveLength(2);
  });

  it("不同道不併", () => {
    const r = derive([c(decided("核准需求"), at("01:00:00")), c(proxyApproval("design"), at("01:00:05"))]);
    expect(r).toHaveLength(2);
  });

  it("一則只併一次，挑時間最近的", () => {
    const groups = groupDecisions(
      [c(proxyApproval("requirements"), at("01:00:00")), c(proxyApproval("requirements"), at("01:05:00")), c(decided("核准需求"), at("01:05:10"))],
      [],
      table,
    );
    expect(groups.map((g) => g.comments.length)).toEqual([1, 2]);
    // 決定留言排最前面。
    expect(groups[1]?.comments[0]?.body).toBe(decided("核准需求"));
  });

  it("併列的 who：一邊是代你就是代你，否則一邊是你就是你", () => {
    const merged = (decision: string, approval: string) => derive([c(decision, at("01:00:00")), c(approval, at("01:00:05"))])[0]?.who;
    expect(merged(decided("核准需求", "依授權選的。"), proxyApproval("requirements"))).toBe("proxy");
    expect(merged(decided("核准需求"), proxyApproval("requirements", "依授權代為決定"))).toBe("proxy");
    expect(merged(decided("核准需求"), proxyApproval("requirements"))).toBe("owner");
  });
});

describe("動作與結論", () => {
  it.each([
    ["退回需求", "決定"],
    ["核准需求", "核准"],
    ["合併", "合併"],
    ["合併這一筆", "合併"],
    ["先不合併", "決定"],
    ["看過風險說明", "決定"],
    ["選 A", "決定"],
    ["看過風險說明，退回", "決定"],
  ])("標題「%s」的動作是 %s", (title, action) => {
    expect(derive([c(decided(title))])[0]?.action).toBe(action);
  });

  it.each(["核准", "合併", "退回", "核准需求", "核准「設計」", "核准「技術設計」", "核准「拆任務」", "退回 tasks", "合併。"])("標題「%s」只是重複動作", (title) => {
    expect(derive([c(decided(title))])[0]?.result).toBe("");
  });

  it("標題多講了事情就是結論", () => {
    expect(derive([c(decided("核准需求，選 A"))])[0]).toMatchObject({ result: "核准需求，選 A", headline: true });
  });

  it("內文第一個非空行的粗體去掉句尾句號；不是開頭的粗體不算", () => {
    expect(derive([c(decided("合併", "\n**可以合併。**後面的話"))])[0]?.result).toBe("可以合併");
    expect(derive([c(decided("合併", "前面的話 **可以合併**"))])[0]?.result).toBe("");
  });
});

describe("每一站最多 20 筆", () => {
  it("只留最近 20 筆，由舊到新", () => {
    const many = Array.from({ length: 25 }, (_, i) => c(proxyApproval("design"), at(`00:${String(i).padStart(2, "0")}:00`)));
    const r = derive(many);
    expect(r).toHaveLength(20);
    expect(r[0]?.at).toBe(at("00:05:00"));
    expect(r.at(-1)?.at).toBe(at("00:24:00"));
  });
});
