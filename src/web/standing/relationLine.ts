import type { Task } from "../../shared/model.ts";
import { relatedCards } from "../../shared/related.ts";
import { relationOf, type RelationsState } from "../relations/useRelations.ts";

export const BLOCKS_UNKNOWN = "擋誰未知";

// 右欄卡上的關聯那一行：「擋住 #A #B」。
// 沒擋住別人回空字串（卡上不畫字）。
// 還在讀回 null：畫面畫占位，不寫字。
// 沒給關係、讀不到、沒有憑證，寫「擋誰未知」。
export function relationLine(task: Task, relations: RelationsState | undefined, tasks: Task[]): string | null {
  if (relations === undefined) return BLOCKS_UNKNOWN;
  const rel = relationOf(relations, task.number);
  const state = relatedCards(task, rel, tasks);
  if (state.kind === "loading") return null;
  if (state.kind === "unreadable" || state.kind === "no-credential") return BLOCKS_UNKNOWN;
  const blocks = rel.status === "ok" ? rel.blocks.filter((n) => n !== task.number) : [];
  return blocks.length === 0 ? "" : `擋住 ${blocks.map((n) => `#${n}`).join(" ")}`;
}
