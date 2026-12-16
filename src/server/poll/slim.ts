import type { Task } from "../../shared/model.ts";

// /api/poll 對已關掉的任務送瘦的版本：拿掉 line.stations 與 line.edges，其餘欄位照舊。
// 拿掉之前先算 line.summary（走過幾站、退回幾次），歷史頁讀它。
// 開著的任務原樣，同一個物件。前端用 mergeSlim 換回先前讀過的完整版。
export function slimClosed(tasks: Task[]): Task[] {
  return tasks.map((t) =>
    t.state === "closed"
      ? {
          ...t,
          slim: true,
          // rounds 只在完整版；decisions 留著（體積小，任務頁的「誰決定的」要讀）。
          pulls: t.pulls.map(({ rounds: _rounds, ...rest }) => rest),
          line: {
            ...t.line,
            stations: [],
            edges: [],
            summary: {
              visited: t.line.stations.filter((s) => s.visited).length,
              back: t.line.edges.filter((e) => !e.required).reduce((n, e) => n + e.count, 0),
            },
          },
        }
      : t,
  );
}
