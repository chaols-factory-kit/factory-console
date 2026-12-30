import { STATION_NOTE } from "../../shared/check-note.ts";

// 歷史展開的全文（specs/task-history-readable/design.md B2）：Markdown 原文，只拿掉開頭的站名註記。
// 畫面用任務頁畫留言的元件畫，那一邊不開原始 HTML、擋外部圖片。
export function commentBody(body: string): string {
  const lines = body.split(/\r?\n/);
  if (STATION_NOTE.test(lines[0] ?? "")) lines.shift();
  return lines.join("\n");
}
