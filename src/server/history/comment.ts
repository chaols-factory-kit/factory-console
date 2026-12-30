import { STATION_NOTE } from "../../shared/check-note.ts";

// 開頭的圍籬。``` 那一種的說明字不能再有 `，不然是行內程式碼。
const FENCE_OPEN = /^\s*(`{3,}(?=[^`]*$)|~{3,})/;
const HEADING = /^( {0,3})#{1,6}[ \t]+/;
const CODE_SPAN = /(`+)(?:(?!\1).)+\1/g;
// 成對的 **。緊貼著空白或斜線的不算（2 ** 8、src/**/*.ts）。
const BOLD = /\*\*(?=[^\s/])(.+?)(?<=[^\s/])\*\*/g;

function plainLine(line: string): string {
  const spans: string[] = [];
  const held = line.replace(HEADING, "$1").replace(CODE_SPAN, (span) => `\u0000${spans.push(span) - 1}\u0000`);
  return held.replace(BOLD, "$1").replace(/\u0000(\d+)\u0000/g, (_, i: string) => spans[Number(i)]!);
}

// 留言轉成一般文字（specs/right-column-2/design.md B2）。只回字串：畫面當文字節點畫，不解析 Markdown 或 HTML。
export function plainComment(body: string): string {
  const lines = body.split(/\r?\n/);
  if (STATION_NOTE.test(lines[0] ?? "")) lines.shift();
  let fence: string | null = null;
  return lines
    .map((line) => {
      if (fence !== null) {
        const close = line.trim();
        if (close.startsWith(fence) && close === close[0]!.repeat(close.length)) fence = null;
        return line;
      }
      const open = FENCE_OPEN.exec(line);
      if (open === null) return plainLine(line);
      fence = open[1]!;
      return line;
    })
    .join("\n");
}
