import { describe, expect, it } from "vitest";
import { KIND_NAME } from "../../shared/kind-name.ts";
import { SEVERITY, SEVERITY_LEVELS } from "../../shared/severity.ts";
import { HANDLING_NAME } from "../state/AutoMark.tsx";
import { TAG_HELP, type TagHelpKey } from "./tagHelp.ts";

// 預期值逐字抄 docs/design/triage-tags/README.md 的「內容」。
const EXPECTED: Record<TagHelpKey, { lead: string[]; v: { name: string; side?: string; means: string }[] }> = {
  sev: {
    lead: ["出事有多難收拾。", "等級越高，合併前越該仔細看。"],
    v: [
      { name: "一般", side: "好撤銷，小範圍", means: "可以直接合併" },
      { name: "留意", side: "好撤銷，大範圍", means: "建議看程式檢查結果與證據" },
      { name: "重要", side: "難撤銷，小範圍", means: "建議看過、願意認帳再合併" },
      { name: "重大", side: "難撤銷，大範圍", means: "一定停下來等你讀 diff" },
    ],
  },
  kind: {
    lead: ["這筆是哪一種事。", "分辨站判斷，拿不準就算新功能。"],
    v: [
      { name: "錯誤修正", means: "本來該這樣，現在不是。修回來" },
      { name: "新功能", means: "多做一件現在做不到的事" },
      { name: "文字", means: "只改畫面上的字、樣式或排版" },
      { name: "雜務", means: "升級套件、整理程式、維護工廠" },
    ],
  },
  who: {
    lead: ["現在輪到誰動手。"],
    v: [
      { name: "親自決定", means: "停下來等你。你決定了才會往下走" },
      { name: "待開工", means: "你先放著的。按「開始」才會跑" },
      { name: "自動", means: "工人與派工會往下做，你不用動" },
    ],
  },
  pr: {
    lead: ["改動有沒有進預設分支。", "點編號會開到 GitHub。"],
    v: [
      { name: "開著", means: "改動寫好了，還沒合併" },
      { name: "已合併", means: "改動已經進預設分支" },
      { name: "已關掉", means: "沒有合併就關了，改動沒有進去" },
    ],
  },
  ci: {
    lead: ["PR 上的自動檢查。", "沒過就不能合併。"],
    v: [
      { name: "通過", means: "檢查都過了" },
      { name: "失敗", means: "有檢查沒過，合併不了" },
      { name: "跑著", means: "還沒跑完，等它" },
      { name: "沒有", means: "這個 PR 沒有檢查" },
    ],
  },
};

describe("TAG_HELP", () => {
  it("五組文字與原稿逐字相同", () => {
    expect(TAG_HELP).toEqual(EXPECTED);
  });

  it("沒有小標欄位", () => {
    for (const help of Object.values(TAG_HELP)) {
      expect(Object.keys(help).sort()).toEqual(["lead", "v"]);
    }
  });

  it("只有等級有淡色字", () => {
    for (const [key, help] of Object.entries(TAG_HELP)) {
      for (const v of help.v) expect("side" in v).toBe(key === "sev");
    }
  });

  it("值名與現在的值的名字一致", () => {
    expect(TAG_HELP.sev.v.map((v) => v.name)).toEqual(SEVERITY_LEVELS.map((l) => SEVERITY[l].name));
    expect(TAG_HELP.kind.v.map((v) => v.name)).toEqual(Object.values(KIND_NAME));
    expect(TAG_HELP.who.v.map((v) => v.name)).toEqual([HANDLING_NAME.owner, HANDLING_NAME.parked, HANDLING_NAME.auto]);
  });

  it("每一句不超過 15 個字", () => {
    for (const help of Object.values(TAG_HELP)) {
      for (const s of help.lead) expect([...s].length).toBeLessThanOrEqual(15);
      for (const v of help.v) expect([...v.means].length).toBeLessThanOrEqual(15);
    }
  });
});
