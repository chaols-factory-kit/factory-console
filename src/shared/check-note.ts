// 審查站的說明（標題 `## 程式檢查結果 — ` 或舊的 `## 風險說明 — `）的內容怎麼取。
// specs/check-result-rename/design.md 第 6 節 A。server 與前端共用，只放純函式。

// 畫面上的名稱。只用在從共用檔案讀進來的字，不用在任務內文、留言、說明全文。
export function screenName(text: string): string {
  return text.replaceAll("風險說明", "程式檢查結果");
}

// 工廠貼的留言第一行那一行看不到的站名註記（腳手架 #311）。
export const STATION_NOTE = /^\s*<!--\s*fac-station:\s*(\S+?)\s*-->\s*$/;

// 去掉開頭的站名註記（有才去）與標題行，回剩下的行。
export function noteLines(body: string): string[] {
  const lines = body.split(/\r?\n/);
  return lines.slice(STATION_NOTE.test(lines[0] ?? "") ? 2 : 1);
}

// 標題之後、下一個 # 開頭的行之前，第一個「建議：」後面有字的行。沒有回 null。
export function adviceOf(body: string): string | null {
  for (const line of noteLines(body)) {
    if (line.startsWith("#")) return null;
    const text = line.trim();
    if (text.startsWith("建議：") && text.length > "建議：".length) return text;
  }
  return null;
}
