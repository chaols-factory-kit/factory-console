// 右欄點標籤開的說明視窗的內容：開頭的句子，接著每一個可能的值與意思。
// 文字逐字抄 docs/design/triage-tags/README.md 的「內容」。不寫小標。
// 值名要與 SEVERITY、kindName、HANDLING_NAME 與 PR、CI 的狀態名一致，現在的值才比對得到。
export type TagHelpKey = "sev" | "kind" | "who" | "pr" | "ci";

export interface TagHelp {
  // 開頭的句子，一句一行。
  lead: string[];
  // side：標籤右邊的淡色字，只有等級有。
  v: { name: string; side?: string; means: string }[];
}

export const TAG_HELP: Record<TagHelpKey, TagHelp> = {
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
