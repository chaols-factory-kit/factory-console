// HTTP Range（RFC 9110 第 14 節）。瀏覽器的播放器要跳到中間，靠它只要檔案的某一段。

// start 與 end 都含。"whole" 是照舊回整份；"unsatisfiable" 是要的範圍超出檔案。
export type ByteRange = { start: number; end: number } | "whole" | "unsatisfiable";

// 只認單一段。多段、別的單位、看不懂的寫法一律當沒帶。
export function parseRange(header: string | undefined, size: number): ByteRange {
  const match = header === undefined ? null : /^bytes=(\d*)-(\d*)$/i.exec(header.trim());
  if (!match) return "whole";
  const [, from = "", to = ""] = match;
  if (from === "") {
    // bytes=-N：最後 N 個位元組。
    if (to === "") return "whole";
    const length = Number(to);
    return length === 0 || size === 0 ? "unsatisfiable" : { start: Math.max(0, size - length), end: size - 1 };
  }
  const start = Number(from);
  if (to !== "" && Number(to) < start) return "whole";
  if (start >= size) return "unsatisfiable";
  // 結尾超過檔案就收到最後一個位元組。
  return { start, end: to === "" ? size - 1 : Math.min(Number(to), size - 1) };
}
