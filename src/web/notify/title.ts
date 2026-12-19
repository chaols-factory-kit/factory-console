// 分頁標題。只寫親自決定的筆數，不寫名稱；筆數是整數十進位，不縮寫。是 0 就沒有數字。
export function pageTitle(owner: number): string {
  return owner > 0 ? `(${owner}) Factory Console` : "Factory Console";
}
