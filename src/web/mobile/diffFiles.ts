// 把 `GET /api/pulls/:n/diff` 的全文拆成一個檔案一份。純函式，不碰 HTML。

export type DiffLineKind = "add" | "del" | "ctx" | "hunk" | "meta";

export interface DiffLine {
  kind: DiffLineKind;
  text: string;
}

export interface DiffFile {
  path: string;
  lines: DiffLine[];
  // 有至少一行 `@@` 才讀得到文字。二進位、只改名、只改權限沒有。
  readable: boolean;
}

// 與 MobileReview 的 pathsOfDiff 同一個取法：b 側。
const HEADER = /^diff --git a\/(.+) b\/(.+)$/;

function kindOf(line: string): DiffLineKind {
  if (line.startsWith("@@")) return "hunk";
  if (line.startsWith("+++") || line.startsWith("---")) return "meta";
  const c = line[0];
  if (c === "+") return "add";
  if (c === "-") return "del";
  if (c === " ") return "ctx";
  return "meta";
}

export function parseDiff(text: string): DiffFile[] {
  const files: DiffFile[] = [];
  let cur: DiffFile | null = null;
  for (const raw of text.split(/\r?\n/)) {
    const m = HEADER.exec(raw);
    if (m) {
      cur = { path: m[2] as string, lines: [], readable: false };
      files.push(cur);
      continue;
    }
    if (cur === null) continue;
    const kind = kindOf(raw);
    // 檔案之間與結尾的空行不是 diff 的一行。
    if (raw === "" && kind === "meta") continue;
    cur.lines.push({ kind, text: raw });
    if (kind === "hunk") cur.readable = true;
  }
  return files;
}
