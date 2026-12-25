import type { Task } from "../../shared/model.ts";
import type { RelationsState, RelationView } from "../relations/useRelations.ts";

// 主任務讀到了沒。「讀到了而沒有主任務」與「還不知道」要分開，不然預設會被當成答案。
// （specs/gate-parent-loading/design.md 6 的 B2）
export type ParentGate = { state: "known"; parent: Task | null } | { state: "loading" } | { state: "failed" };

// 規則照順序。純函式，不讀檔不發請求。
export function parentGateOf(
  taskNumber: number,
  relations: RelationsState | undefined,
  relation: RelationView | undefined,
  tasks: Task[],
): ParentGate {
  if (relations !== undefined) {
    if (relations.phase === "failed") return { state: "failed" };
    if (relations.phase === "loaded" && relations.status !== "ok") return { state: "failed" };
  }
  if (relations === undefined || relations.phase === "loading") return { state: "loading" };
  if (relation === undefined || relation.status === "loading") return { state: "loading" };
  if (relations.relations[taskNumber] === undefined) return { state: "loading" };
  if (relation.status !== "ok") return { state: "failed" };
  if (relation.parent === null) return { state: "known", parent: null };
  const parent = tasks.find((t) => t.number === relation.parent);
  return parent === undefined ? { state: "loading" } : { state: "known", parent };
}
