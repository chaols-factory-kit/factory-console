// 錄影的標註列表：照時間排、自己捲；點一則跳到那一刻並停住、展開「修改」「刪掉」；
// 播到的那一則亮起。沒有標註不渲染。見 specs/media-annotate/design.md 6.4。

import { UnstyledButton } from "@mantine/core";
import { memo, type ReactNode } from "react";
import type { MediaAnnotation } from "../article-annotate/types.ts";
import { formatTime } from "./geometry.ts";
import { MarkCard } from "./MarkCard.tsx";
import type { Card } from "./useMediaMarks.ts";

interface Props {
  /** 已照開頭時間排好 */
  marks: MediaAnnotation[];
  active: string[];
  card: Card | null;
  onJump: (id: string) => void;
  onNote: (s: string) => void;
  onCancel: () => void;
  onEdit: () => void;
  onSave: () => void;
  onRemove: (id: string) => void;
}

const noop = (): void => {};

function MarkListView({ marks, active, card, onJump, onNote, onCancel, onEdit, onSave, onRemove }: Props): ReactNode {
  if (marks.length === 0) return null;
  return (
    <div className="ul-mlist" role="list" aria-label="標註列表">
      {marks.map((m, i) => {
        const open = card !== null && card.mode !== "new" && card.id === m.id;
        const t = m.t === null ? "" : m.t.start === m.t.end ? formatTime(m.t.start) : `${formatTime(m.t.start)} 到 ${formatTime(m.t.end)}`;
        return (
          <div key={m.id} role="listitem" className={active.includes(m.id) ? "ul-mli lit" : "ul-mli"} data-mark={m.id} aria-current={open}>
            <UnstyledButton type="button" className="ul-mli-h" onClick={() => onJump(m.id)}>
              <span className="ul-mk-n">{i + 1}</span>
              <span>{t}</span>
              <span className="ul-mli-t">{m.note}</span>
            </UnstyledButton>
            {open && card !== null ? (
              <MarkCard inline card={card} marks={marks} onNote={onNote} onCommit={noop} onCancel={onCancel} onEdit={onEdit} onSave={onSave} onRemove={onRemove} />
            ) : null}
          </div>
        );
      })}
    </div>
  );
}

// 只有亮起的集合、卡片或標註真的變了才重畫
export const MarkList = memo(MarkListView);
