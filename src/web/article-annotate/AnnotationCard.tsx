// 標註的卡片：寫、加上、取消、修改、刪掉。見 specs/article-annotate/design.md 6.5。
// 打字中的字只在這裡的 state，不寫草稿。按「加上」才交給呼叫端存。

import { Button, Textarea } from "@mantine/core";
import { type CSSProperties, type KeyboardEvent, type ReactNode, useEffect, useRef, useState } from "react";

export const STALE_TEXT = "文章已更新，這一則標的是舊版";

export function AnnotationCard({
  mode,
  note,
  stale,
  quote,
  showQuote = false,
  style,
  onSave,
  onCancel,
  onEdit,
  onDelete,
  onWriting,
}: {
  /** new：新的一則。edit：改舊的。view：只看。 */
  mode: "new" | "edit" | "view";
  note: string;
  stale: boolean;
  /** 沒有黃底可以畫時，卡片上仍寫那一則的原文 */
  quote: string;
  showQuote?: boolean;
  style?: CSSProperties;
  onSave: (note: string) => void;
  onCancel: () => void;
  onEdit: () => void;
  onDelete: () => void;
  /** 正在寫而且有字：點空白不收 */
  onWriting?: (writing: boolean) => void;
}): ReactNode {
  const [text, setText] = useState(note);
  const ta = useRef<HTMLTextAreaElement>(null);
  const writing = mode !== "view";

  useEffect(() => {
    setText(note);
  }, [note, mode]);
  useEffect(() => {
    if (writing) ta.current?.focus({ preventScroll: true });
  }, [writing]);
  useEffect(() => {
    onWriting?.(writing && text.trim() !== "");
  }, [writing, text, onWriting]);
  useEffect(() => () => onWriting?.(false), [onWriting]);

  // 在文章最後面往下打開時，按鈕會落在畫面外：位置定了就捲到看得到（任務 #3021）。
  // 只有電腦版給數字的 top；手機固定在底部、舊版那張在內文裡，都不捲。
  const actions = useRef<HTMLDivElement>(null);
  const top = style?.top;
  useEffect(() => {
    if (typeof top === "number") actions.current?.scrollIntoView?.({ block: "nearest" });
  }, [top, mode]);

  const esc = (e: KeyboardEvent): void => {
    if (e.key === "Escape") {
      e.stopPropagation();
      onCancel();
    }
  };
  const ok = text.trim() !== "";

  return (
    <div className="annotate-card" role="dialog" aria-label="標註" style={style} onKeyDown={esc} data-annotate-card>
      {stale && <p className="annotate-stale">{STALE_TEXT}</p>}
      {(stale || showQuote) && <p className="annotate-quote">{quote}</p>}
      {writing ? (
        <Textarea ref={ta} rows={3} aria-label="標註內容" value={text} onChange={(e) => setText(e.currentTarget.value)} />
      ) : (
        <p className="annotate-note">{note}</p>
      )}
      <div className="annotate-actions" ref={actions}>
        {writing ? (
          <>
            <Button size="compact-sm" disabled={!ok} onClick={() => ok && onSave(text)}>
              加上
            </Button>
            <Button size="compact-sm" variant="default" onClick={onCancel}>
              取消
            </Button>
          </>
        ) : (
          <>
            <Button size="compact-sm" variant="default" onClick={onEdit}>
              修改
            </Button>
            <Button size="compact-sm" variant="default" onClick={onDelete}>
              刪掉
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
