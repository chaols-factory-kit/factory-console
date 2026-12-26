import { createContext, type ReactNode, useContext, useMemo } from "react";
import type { Task } from "../../shared/model.ts";

// 「這一篇文章用哪一個 PR 的證據資料夾」。外層提供，Text 沒收到 pull 時讀它。
// context 的值是一個數字或 undefined，不是物件：輪詢重畫時數字沒變，讀它的就不用重畫。
const ArticlePullCtx = createContext<number | undefined>(undefined);
// 整個畫面的任務清單，給只知道任務編號的地方（規格頁）查。
const TaskPullsCtx = createContext<ReadonlyMap<number, Task["pulls"]>>(new Map());

// 編號最大的那一個 PR，不論 state。沒有 PR 回 undefined。
export function latestPullNumber(pulls: ReadonlyArray<{ number: number }>): number | undefined {
  return pulls.length === 0 ? undefined : Math.max(...pulls.map((p) => p.number));
}

export function TaskPullsProvider({ tasks, children }: { tasks: readonly Task[]; children: ReactNode }): ReactNode {
  const byNumber = useMemo(() => new Map(tasks.map((t) => [t.number, t.pulls])), [tasks]);
  return <TaskPullsCtx.Provider value={byNumber}>{children}</TaskPullsCtx.Provider>;
}

// pulls：手上已經有任務。issue：只知道任務編號；null 或查不到任務就是沒有來源。
// 最內層的蓋過外層，內層沒有 PR 也一樣。
export function ArticlePullSource(
  props: ({ pulls: Task["pulls"] | undefined } | { issue: number | null }) & { children: ReactNode },
): ReactNode {
  const byNumber = useContext(TaskPullsCtx);
  const pulls = "issue" in props ? (props.issue === null ? undefined : byNumber.get(props.issue)) : props.pulls;
  return <ArticlePullCtx.Provider value={latestPullNumber(pulls ?? [])}>{props.children}</ArticlePullCtx.Provider>;
}

export function useArticlePull(): number | undefined {
  return useContext(ArticlePullCtx);
}
