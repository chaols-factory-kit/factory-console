// 錄影的標註列表：照時間排、自己捲；點一則跳到那一刻並停住、在那一項裡直接改字；
// 播到的那一則亮起。沒有標註不渲染。見 specs/media-annotate/design.md 6.4、specs/lightbox-rework/design.md 6.3。

import { UnstyledButton } from "@mantine/core";
import { memo, type ReactNode } from "react";
import type { MediaAnnotation } from "../article-annotate/types.ts";
import { clock } from "./geometry.ts";
import { MarkCard, type SpanActions } from "./MarkCard.tsx";
import type { Card } from "./useMediaMarks.ts";

interface Props {
  /** 已照開頭時間排好 */
  marks: MediaAnnotation[];
  active: string[];
  card: Card | null;
  onJump: (id: string) => void;
  onCancel: () => void;
  onEditNote: (id: string, note: string) => void;
  onRemove: (id: string) => void;
  span?: SpanActions;
  /** 打開的那一則放右上角（手機橫拿，點進了字） */
  corner?: boolean;
  onEdit?: () => void;
}

const noop = (): void => {};

function MarkListView({ marks, active, card, onJump, onCancel, onEditNote, onRemove, span, corner, onEdit }: Props): ReactNode {
  if (marks.length === 0) return null;
  return (
    <div className="ul-mlist" role="list" aria-label="標註列表">
      {marks.map((m, i) => {
        const open = card?.mode === "view" && card.id === m.id;
        const t = m.t === null ? "" : m.t.start === m.t.end ? clock(m.t.start) : `${clock(m.t.start)} 到 ${clock(m.t.end)}`;
        return (
          <div key={m.id} role="listitem" className={active.includes(m.id) ? "ul-mli lit" : "ul-mli"} data-mark={m.id} aria-current={open}>
            <UnstyledButton type="button" className="ul-mli-h" onClick={() => onJump(m.id)}>
              <span className="ul-mk-n">{i + 1}</span>
              <span>{t}</span>
              {/* 打開的那一項字在輸入框裡，不重複寫 */}
              {open ? null : <span className="ul-mli-t">{m.note}</span>}
            </UnstyledButton>
            {open ? <MarkCard inline card={card} marks={marks} onNote={noop} onCommit={noop} onCancel={onCancel} onEditNote={onEditNote} onRemove={onRemove} span={span} corner={corner} onEdit={onEdit} /> : null}
          </div>
        );
      })}
    </div>
  );
}

// 只有亮起的集合、卡片或標註真的變了才重畫
export const MarkList = memo(MarkListView);
