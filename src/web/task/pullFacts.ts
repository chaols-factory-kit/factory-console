import type { PullRequest, Task } from "../../shared/model.ts";

// PR 的用字與「挑哪一個 PR」。電腦右欄、實作站那一列、手機頂端都從這裡拿，兩邊才不會寫得不一樣。
// （specs/pr-row/design.md 第 6 節 B2）

export const PR_STATE_NAME: Record<PullRequest["state"], string> = { open: "開著", merged: "已合併", closed: "已關掉" };
export const CI_NAME: Record<PullRequest["ci"], string> = { success: "通過", failure: "失敗", pending: "跑著", none: "沒有" };

// 只列一個 PR 的地方列哪一個：最後一個開著的，沒有就最後一個。
export function shownPull(task: Task): PullRequest | undefined {
  return task.pulls.filter((p) => p.state === "open").at(-1) ?? task.pulls.at(-1);
}
