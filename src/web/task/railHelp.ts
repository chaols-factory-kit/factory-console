// 右欄問號點開的內容：一句說明，接著每一個可能的值與意思。
// 文字逐字抄 docs/design/task-right-column/task-right-column.html 的 HELP。不寫小標。
// 值名要與 SEVERITY、KIND_NAME、HANDLING_NAME 與 PR、CI 的狀態名一致，現在的值才比對得到。
export type RailHelpKey = "sev" | "kind" | "who" | "pr" | "ci";

export interface RailHelp {
  p: string;
  v: { name: string; means: string }[];
}

export const RAIL_HELP: Record<RailHelpKey, RailHelp> = {
  sev: {
    p: "好不好撤銷、影響多少人。決定這一筆要停幾道關卡。",
    v: [
      { name: "一般", means: "好撤銷，影響小範圍" },
      { name: "留意", means: "好撤銷，影響大範圍" },
      { name: "重要", means: "難撤銷，影響小範圍" },
      { name: "重大", means: "難撤銷，影響大範圍。一定要逐行讀 diff" },
    ],
  },
  kind: {
    p: "這筆是哪一種事。分辨站貼，之後不撕。",
    v: [
      { name: "錯誤修正", means: "以前壞掉，現在要修好" },
      { name: "新功能", means: "以前做不到或看不到" },
      { name: "文字", means: "只改畫面上的字" },
      { name: "雜務", means: "畫面上看不出差別" },
    ],
  },
  who: {
    p: "現在等誰動手。",
    v: [
      { name: "親自決定", means: "停在關卡上，要你看、要你按" },
      { name: "待開工", means: "你先放著的，說開始才會跑" },
      { name: "自動", means: "工人與派工會往下做，你不用動" },
    ],
  },
  pr: {
    p: "這筆任務最新的 PR。",
    v: [
      { name: "開著", means: "還沒合併" },
      { name: "已合併", means: "改動已經進預設分支" },
      { name: "已關掉", means: "沒有合併就關了" },
    ],
  },
  ci: {
    p: "PR 上的自動檢查。",
    v: [
      { name: "通過", means: "檢查都過了" },
      { name: "失敗", means: "有檢查沒過，合併不了" },
      { name: "跑著", means: "檢查還沒跑完" },
      { name: "沒有", means: "這個 PR 沒有檢查" },
    ],
  },
};
