// 把 tasks.md 拆成列：一個頂層項目（`- [ ] 1. …`）一列。
export interface TaskChild {
  id: string;
  title: string;
  done: boolean;
  // 底下縮排的幾行（去掉開頭的 `- `）
  notes: string[];
}

export interface TaskRow {
  id: string;
  title: string;
  done: boolean;
  children: TaskChild[];
  // 這一列底下（含子項）寫的「偏離原計畫」
  deviations: string[];
  notes: string[];
}

// 編號的勾選項目那一行。分批圖讀 _Depends: 時用同一個認法。
export const ITEM = /^\s*- \[([ xX])\] (\d+(?:\.\d+)*\.?)\s+(.*?)\s*$/;
const DEVIATION = /^_偏離原計畫：(.*)_$/;

export function parseTasks(markdown: string): TaskRow[] {
  const rows: TaskRow[] = [];
  let row: TaskRow | null = null;
  let child: TaskChild | null = null;
  for (const line of markdown.split(/\r?\n/)) {
    if (/^#{1,6}\s/.test(line)) {
      // 標題之後（例如「跟別的規格重疊」）不屬於任何一列
      row = null;
      child = null;
      continue;
    }
    const m = ITEM.exec(line);
    if (m) {
      const done = m[1] !== " ";
      const id = m[2]!.replace(/\.$/, "");
      const title = m[3]!;
      if (!id.includes(".")) {
        row = { id, title, done, children: [], deviations: [], notes: [] };
        rows.push(row);
        child = null;
      } else if (row !== null) {
        child = { id, title, done, notes: [] };
        row.children.push(child);
      }
      continue;
    }
    if (row === null || !/^\s+\S/.test(line)) continue;
    const text = line.trim().replace(/^- /, "");
    const d = DEVIATION.exec(text);
    if (d) row.deviations.push(d[1]!.trim());
    else (child?.notes ?? row.notes).push(text);
  }
  return rows;
}
