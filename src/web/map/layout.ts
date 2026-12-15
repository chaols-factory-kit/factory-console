import type { Box } from "../../shared/model.ts";

// 產線圖的版面。三條帶，每條一排可換行的 flex。
// 有任務的帶，框寬由份數（weightOf）與 CSS 決定。沒任務的帶用 col／span 排八欄。

export type Row = "top" | "mid" | "bottom";

export interface Cell {
  box: Box;
  row: Row;
  // 空帶用的八欄格線：起始欄（1 到 8）與跨幾欄。有任務的帶不看它。
  col: number;
  span: number;
  // 框裡卡片放幾排。
  rows: number;
  // 這一框是廠主手上的（關卡、停下來），不是工人在做的。
  owner: boolean;
  // 框下方的一行說明。
  note?: string;
  // 說明前面畫哪個圖示。目前只有「退回」。
  noteIcon?: "back";
}

export const CELLS: readonly Cell[] = [
  { box: "規格關卡", row: "top", col: 3, span: 1, rows: 2, owner: true },
  { box: "審查關卡", row: "top", col: 5, span: 1, rows: 2, owner: true, note: "退回實作", noteIcon: "back" },
  { box: "驗證關卡", row: "top", col: 6, span: 1, rows: 2, owner: true, note: "退回實作", noteIcon: "back" },
  { box: "入口", row: "mid", col: 1, span: 1, rows: 2, owner: false },
  { box: "分辨", row: "mid", col: 2, span: 1, rows: 2, owner: false },
  { box: "規格", row: "mid", col: 3, span: 1, rows: 2, owner: false },
  { box: "實作", row: "mid", col: 4, span: 1, rows: 2, owner: false },
  { box: "審查", row: "mid", col: 5, span: 1, rows: 2, owner: false },
  { box: "驗證", row: "mid", col: 6, span: 1, rows: 2, owner: false },
  { box: "上線", row: "mid", col: 7, span: 1, rows: 2, owner: false },
  { box: "監控", row: "mid", col: 8, span: 1, rows: 2, owner: false, note: "新任務", noteIcon: "back" },
  { box: "待補充", row: "bottom", col: 1, span: 2, rows: 2, owner: true },
  { box: "待裁決", row: "bottom", col: 3, span: 2, rows: 2, owner: true },
  { box: "不處理", row: "bottom", col: 5, span: 1, rows: 2, owner: false, note: "任務留著" },
  { box: "異常", row: "bottom", col: 6, span: 2, rows: 2, owner: false },
];

// 卡片最小寬與間距。styles.css 的 .box-cards 用同一組數字（mapLayoutStyles.test.ts 比對）。
export const CARD_MIN = 130;
export const CARD_GAP = 5;

// 卡片最大寬，與框的左右內距加邊框（8px×2 + 1px×2）。styles.css 的 .box-cards 與 .map-box 用同一組數字。
export const CARD_MAX = 220;
export const BOX_PAD = 18;

// 一排放得下幾張。內寬不到一張也回 1（格線欄寬 minmax(0, 220px)，卡縮到內寬）。
export const cardsPerRow = (innerWidth: number): number => Math.max(1, Math.floor((innerWidth + CARD_GAP) / (CARD_MIN + CARD_GAP)));

// 實際欄數：放得下的欄數，與 rows 排放完需要的欄數，取較小的。rows 是 0 的框不畫卡片，不呼叫。
export const colsOf = (innerWidth: number, count: number, rows: number): number =>
  Math.min(cardsPerRow(innerWidth), Math.max(1, Math.ceil(count / rows)));

// 一框的份數。沒單是 0（直欄，不分寬度）；其餘 1 到 6。
export const weightOf = (count: number): number => {
  if (count <= 0) return 0;
  return Math.min(Math.max(count, 1), 6);
};

export const BANDS: readonly { row: Row; name: string }[] = [
  { row: "top", name: "待核准" },
  { row: "mid", name: "產線" },
  { row: "bottom", name: "暫停" },
];

export const cellOf = (box: Cell["box"]): Cell => {
  const c = CELLS.find((x) => x.box === box);
  if (c === undefined) throw new Error(`版面沒有這一框：${box}`);
  return c;
};
