import type { Task } from "../../../shared/model.ts";

// tasks.md 的一列：頂層項目（`- [ ] 1. 標題`）加它底下的內容。
export type TaskRow = { n: number; title: string; done: boolean; lines: string[] };

const TOP = /^- \[( |x|X)\] (\d+)\.\s+(.*)$/;

export function taskRows(md: string): TaskRow[] {
  const rows: TaskRow[] = [];
  for (const line of md.split("\n")) {
    const m = TOP.exec(line);
    if (m) {
      rows.push({ n: Number(m[2]), title: (m[3] ?? "").trim(), done: m[1] !== " ", lines: [] });
    } else if (rows.length > 0 && line.trim() !== "") {
      rows[rows.length - 1]!.lines.push(line);
    }
  }
  return rows;
}

// 子任務標題 `<名稱> 子任務 K：…`（新）或 `<名稱> 第 K 塊：…`（舊）的 K。不錨開頭。對不上就是 null。
export function blockOf(title: string): number | null {
  const m = /(?:子任務\s*(\d+)|第\s*(\d+)\s*塊)\s*[：:]/.exec(title);
  return m ? Number(m[1] ?? m[2]) : null;
}

// 每一列對上的子任務（用編號 K 對頂層項目的編號）。沒對上的列是 undefined。
export function childOfRow(row: TaskRow, children: Task[]): Task | undefined {
  return children.find((c) => blockOf(c.title) === row.n);
}
