import type { Task } from "../../shared/model.ts";

// 外迴圈任務在待決定卡上的兩行字：主句與動作句。電腦版與手機版同一份。
// decide 與 different 照原稿（docs/design/factory-outer-loop/entry.png 與 design.md 第 6 節的表）。
// blocked 原稿沒有卡片，用外迴圈頁那一句「工人停下來了，等你看」的前後兩半。
// unreadable 原稿也沒有，字照 #3282 的退回留言。
export function outerWords(outer: NonNullable<Task["outer"]>): { main: string; action: string } {
  if (outer.waiting === "unreadable") return { main: "讀不到外迴圈的狀態", action: "打開看原因" };
  if (outer.waiting === "different") return { main: "工人改的跟建議不一樣", action: "看改了什麼，決定留哪些" };
  if (outer.waiting === "blocked") return { main: "工人停下來了", action: "等你看" };
  return { main: `${outer.count} 個建議，讓工人少走冤枉路`, action: "看建議，一條一條決定" };
}
