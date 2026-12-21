// 圖片上的標註卡片：新增的輸入框，或點紅框跳出的「修改」「刪掉」。
// 見 specs/media-annotate/design.md 6.4。「刪掉」直接刪，不再問。

import { Textarea, UnstyledButton } from "@mantine/core";
import type { ReactNode } from "react";
import type { MediaAnnotation } from "../article-annotate/types.ts";
import type { Card } from "./useMediaMarks.ts";

export function MarkCard({
  card,
  marks,
  onNote,
  onCommit,
  onCancel,
  onEdit,
  onSave,
  onRemove,
  inline = false,
}: {
  /** 在列表或時間軸下面，不浮在畫面上 */
  inline?: boolean;
  card: Card;
  marks: MediaAnnotation[];
  onNote: (s: string) => void;
  onCommit: () => void;
  onCancel: () => void;
  onEdit: () => void;
  onSave: () => void;
  onRemove: (id: string) => void;
}): ReactNode {
  if (card.mode === "view") {
    const m = marks.find((x) => x.id === card.id);
    if (m === undefined) return null;
    const n = marks.indexOf(m) + 1;
    return (
      <div className={inline ? "ul-mcard in" : "ul-mcard"} role="group" aria-label={`標註 ${n}`}>
        <p className="ul-mcard-note">{m.note === "" ? "（沒有文字）" : m.note}</p>
        <div className="ul-mcard-btns">
          <UnstyledButton type="button" onClick={onEdit}>
            修改
          </UnstyledButton>
          <UnstyledButton type="button" onClick={() => onRemove(m.id)}>
            刪掉
          </UnstyledButton>
          <UnstyledButton type="button" onClick={onCancel}>
            收起
          </UnstyledButton>
        </div>
      </div>
    );
  }
  const isNew = card.mode === "new";
  return (
    <div className={inline ? "ul-mcard in" : "ul-mcard"} role="group" aria-label={isNew ? "新增標註" : "修改標註"}>
      <Textarea
        aria-label="標註的字"
        className="ul-mcard-input"
        rows={3}
        value={card.note}
        onChange={(e) => onNote(e.currentTarget.value)}
        onKeyDown={(e) => e.stopPropagation()}
      />
      <div className="ul-mcard-btns">
        <UnstyledButton type="button" onClick={isNew ? onCommit : onSave}>
          {isNew ? "加上" : "存檔"}
        </UnstyledButton>
        <UnstyledButton type="button" onClick={onCancel}>
          取消
        </UnstyledButton>
      </div>
    </div>
  );
}
