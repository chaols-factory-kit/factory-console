import { Chip } from "../Chip.tsx";
import type { Tag } from "./tagTable.ts";

// 路線標籤：直接實作、先寫規格灰色，退回紫色。
export function RouteTag({ tag }: { tag: Tag }) {
  return (
    <span className="tag-group" data-tag="route">
      <Chip icon={tag.icon} kind={tag.kind}>{tag.name}</Chip>
    </span>
  );
}
