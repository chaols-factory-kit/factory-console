import { Chip } from "../Chip.tsx";
import type { Tag } from "./tagTable.ts";

// 類型標籤。note 是類型後面的括號補充（例如「（只改樣式）」），跟標籤同一組不拆行。
export function KindTag({ tag, note }: { tag: Tag; note?: string }) {
  return (
    <span className="tag-group" data-tag="kind">
      <Chip icon={tag.icon} kind={tag.kind}>{tag.name}</Chip>
      {note ? <span className="tag-note">{note}</span> : null}
    </span>
  );
}
