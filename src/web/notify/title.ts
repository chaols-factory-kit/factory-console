// 分頁標題。寫產品名稱，沒有就寫 Factory Console。
// 前面只寫親自決定的筆數，是整數十進位，不縮寫。是 0 就沒有數字。
export function pageTitle(owner: number, name?: string): string {
  const title = name || "Factory Console";
  return owner > 0 ? `(${owner}) ${title}` : title;
}
