// 電腦選字、加標註。見 specs/article-annotate/design.md 6.5。
// 在原本放 Text 的位置，不加欄、不改容器寬度；卡片與「加標註」用絕對定位浮在文章上方。
// 沒有任何標註、也沒有選取時，輸出與 Text 一樣，只多 data-src。
// 手機選句是第 5 塊：mobile 為真時這裡不浮出「加標註」。

import { type ComponentProps, type CSSProperties, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button } from "@mantine/core";
import { SHOWCASE } from "../showcase/flag.ts";
import { Text } from "../Text.tsx";
import { AnnotationCard } from "./AnnotationCard.tsx";
import { anchorAbove, anchorBelow, hitTest, paint, rangeFor, release, supportsHighlights } from "./highlights.ts";
import { pickFromSelection, toAnnotation } from "./locate.ts";
import { relocate } from "./relocate.ts";
import type { Picked } from "./types.ts";
import { useAnnotations } from "./useAnnotations.ts";

type TextProps = Pick<ComponentProps<typeof Text>, "pull" | "spec" | "shortPaths" | "taskLinks">;

export interface AnnotatableTextProps {
  doc: string;
  markdown: string;
  scope: { task: number; station: string };
  textProps?: TextProps;
  mobile: boolean;
}

interface Staged {
  picked: Picked;
  range: Range;
}
type Open = { id: string; mode: "view" | "edit" } | { id: null; mode: "new" } | null;

export function AnnotatableText(props: AnnotatableTextProps): ReactNode {
  if (SHOWCASE) return <Text {...props.textProps}>{props.markdown}</Text>;
  return <Live {...props} />;
}

function Live({ doc, markdown, scope, textProps, mobile }: AnnotatableTextProps): ReactNode {
  const host = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const addBtn = useRef<HTMLButtonElement>(null);
  const owner = useRef({}).current;
  const writing = useRef(false);
  const onWriting = useCallback((w: boolean) => {
    writing.current = w;
  }, []);

  const { list, add, update, remove } = useAnnotations(scope, doc);
  const shown = useMemo(() => relocate(markdown, list), [markdown, list]);

  const [ranges, setRanges] = useState<Map<string, Range>>(() => new Map());
  const [pickable, setPickable] = useState<Staged | null>(null);
  const [pending, setPending] = useState<Staged | null>(null);
  const [open, setOpen] = useState<Open>(null);
  const [cardStyle, setCardStyle] = useState<CSSProperties>({});
  const [addStyle, setAddStyle] = useState<CSSProperties>({});

  // 每則標註在畫面上的範圍，與黃底
  useLayoutEffect(() => {
    const el = root.current;
    const next = new Map<string, Range>();
    if (el) {
      for (const a of shown) {
        if (a.stale) continue;
        const r = rangeFor(el, a);
        if (r) next.set(a.id, r);
      }
    }
    setRanges(next);
    paint(owner, "notes", [...next.values()]);
  }, [shown, owner]);

  // 藍底（待加）與目前這一則
  useLayoutEffect(() => {
    paint(owner, "pick", pending ? [pending.range] : []);
  }, [pending, owner]);
  useLayoutEffect(() => {
    const r = open && open.id !== null ? ranges.get(open.id) : undefined;
    paint(owner, "active", r ? [r] : []);
  }, [open, ranges, owner]);
  useEffect(() => () => release(owner), [owner]);

  // 卡片位置
  const openRange = open === null ? null : open.id === null ? (pending?.range ?? null) : (ranges.get(open.id) ?? null);
  useLayoutEffect(() => {
    const h = host.current;
    if (!h || !openRange) {
      setCardStyle({});
      return;
    }
    const q = anchorBelow(openRange, h);
    setCardStyle(q ? { left: Math.max(0, q.left), top: q.bottom + 8 } : {});
  }, [openRange]);

  // 浮出「加標註」
  useLayoutEffect(() => {
    const h = host.current;
    const q = pickable && h ? anchorAbove(pickable.range, h) : null;
    setAddStyle(q ? { left: Math.max(0, q.left + q.width / 2 - 36), top: Math.max(0, q.top - 44) } : {});
  }, [pickable]);

  // 選字：選取穩定後（mouseup、鍵盤選取後的 keyup）才浮出。拖選中不重畫。
  useEffect(() => {
    if (mobile) return;
    const settle = (): void => {
      const el = root.current;
      const sel = document.getSelection();
      if (!el || !sel || sel.rangeCount === 0 || sel.isCollapsed) {
        setPickable(null);
        return;
      }
      const range = sel.getRangeAt(0);
      if (!el.contains(range.commonAncestorContainer)) {
        setPickable(null);
        return;
      }
      const picked = pickFromSelection(el, sel);
      setPickable(picked ? { picked, range: range.cloneRange() } : null);
    };
    let raf = 0;
    const onChange = (): void => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => {
        const sel = document.getSelection();
        if (!sel || sel.isCollapsed) setPickable(null);
      });
    };
    document.addEventListener("mouseup", settle);
    document.addEventListener("keyup", settle);
    document.addEventListener("selectionchange", onChange);
    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("mouseup", settle);
      document.removeEventListener("keyup", settle);
      document.removeEventListener("selectionchange", onChange);
    };
  }, [mobile]);

  const close = useCallback(() => {
    setOpen(null);
    setPending(null);
  }, []);

  // 點黃底、點空白、Esc
  useEffect(() => {
    const onClick = (e: MouseEvent): void => {
      const t = e.target as Node | null;
      if (!t || !host.current) return;
      if (addBtn.current?.contains(t)) return;
      if ((t as Element).closest?.("[data-annotate-card], .annotate-stale-list")) return;
      const sel = document.getSelection();
      const inRoot = root.current?.contains(t) ?? false;
      if (inRoot && sel && !sel.isCollapsed) return; // 拖選結束的 click
      if (writing.current) return; // 正在寫而有字：不收，避免誤丟
      const hit = inRoot ? hitTest(ranges, e.clientX, e.clientY) : null;
      if (hit) {
        setPending(null);
        setOpen({ id: hit, mode: "view" });
      } else {
        close();
      }
    };
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") close();
    };
    document.addEventListener("click", onClick);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("click", onClick);
      document.removeEventListener("keydown", onKey);
    };
  }, [ranges, close]);

  const begin = (): void => {
    if (!pickable) return;
    setPending(pickable);
    setPickable(null);
    setOpen({ id: null, mode: "new" });
    if (supportsHighlights()) document.getSelection()?.removeAllRanges();
  };

  const canColor = supportsHighlights();
  const stale = shown.filter((a) => a.stale);
  const current = open && open.id !== null ? shown.find((a) => a.id === open.id) : undefined;

  const card = (inline: boolean): ReactNode => {
    if (!open) return null;
    if (open.id === null) {
      if (inline || !pending) return null;
      return (
        <AnnotationCard
          mode="new"
          note=""
          stale={false}
          quote=""
          style={cardStyle}
          onWriting={onWriting}
          onCancel={close}
          onEdit={close}
          onDelete={close}
          onSave={(note) => {
            add(toAnnotation(markdown, pending.picked, doc, note));
            close();
          }}
        />
      );
    }
    if (!current || current.stale !== inline) return null;
    const id = current.id;
    return (
      <AnnotationCard
        mode={open.mode}
        note={current.note}
        stale={current.stale}
        showQuote={!canColor}
        quote={current.selected ?? current.quote}
        style={inline ? { position: "static" } : cardStyle}
        onWriting={onWriting}
        onCancel={() => (open.mode === "edit" ? setOpen({ id, mode: "view" }) : close())}
        onEdit={() => setOpen({ id, mode: "edit" })}
        onDelete={() => {
          remove(id);
          close();
        }}
        onSave={(note) => {
          update(id, note);
          close();
        }}
      />
    );
  };

  return (
    <div className="annotate-host" ref={host}>
      <div ref={root} className="annotate-root">
        <Text {...textProps} lineMarks>
          {markdown}
        </Text>
      </div>
      {pickable && !pending && (
        <Button
          ref={addBtn}
          className="annotate-add"
          style={{ position: "absolute", zIndex: 5, ...addStyle }}
          onMouseDown={(e) => e.preventDefault()}
          onClick={begin}
        >
          加標註
        </Button>
      )}
      {stale.length > 0 && (
        <div className="annotate-stale-list">
          {stale.map((a) => (
            <div key={a.id}>
              <Button size="compact-sm" variant="default" onClick={() => setOpen({ id: a.id, mode: "view" })}>
                舊版的標註：{a.note.slice(0, 20)}
              </Button>
              {open?.id === a.id && card(true)}
            </div>
          ))}
        </div>
      )}
      {card(false)}
    </div>
  );
}
