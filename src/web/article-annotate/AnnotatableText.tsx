// 電腦選字、加標註。見 specs/article-annotate/design.md 6.5。
// 在原本放 Text 的位置，不加欄、不改容器寬度；卡片與「加標註」用絕對定位浮在文章上方。
// 沒有任何標註、也沒有選取時，輸出與 Text 一樣，只多 data-src。
// 手機（mobile 為真）：長按選句、固定的「加標註」，卡片從底部出來；電腦不啟用選句。

import { type ComponentProps, type CSSProperties, type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button } from "@mantine/core";
import { SHOWCASE } from "../showcase/flag.ts";
import { ArticleMediaScope } from "../article-lightbox/ArticleMedia.tsx";
import { Text } from "../Text.tsx";
import { AnnotateBar, useKeyboardInset } from "./AnnotateBar.tsx";
import { AnnotationCard } from "./AnnotationCard.tsx";
import { clampLeft } from "./clampLeft.ts";
import { anchorAbove, anchorBelow, hitTest, paint, rangeFor, release, supportsHighlights } from "./highlights.ts";
import { pickFromSelection, toAnnotation } from "./locate.ts";
import { relocate } from "./relocate.ts";
import type { Picked } from "./types.ts";
import { draftKey, setWriting } from "./store.ts";
import { useAnnotations } from "./useAnnotations.ts";
import { useSentenceMode } from "./useSentenceMode.ts";

type TextProps = Pick<ComponentProps<typeof Text>, "pull" | "spec" | "shortPaths" | "taskLinks" | "annotate" | "chapters" | "tasksDoc" | "reqHref" | "criteria">;

/**
 * 文章分段畫時用（待補充與待裁決：文字段之間夾著選項）。
 * 行號都對到整份 markdown：text 的 from 是這一段前面有幾行；node 的 lines 是它占的行（1 起算、含頭含尾）。
 */
export type ArticlePart =
  | { kind: "text"; markdown: string; from: number }
  | { kind: "node"; lines: [number, number]; node: ReactNode };

export interface AnnotatableTextProps {
  doc: string;
  /** 整份文章。標註的原文、位置、行號都從它來。 */
  markdown: string;
  scope: { task: number; station: string };
  textProps?: TextProps;
  mobile: boolean;
  /** 不帶就是整份 markdown 一段 Text。 */
  parts?: ArticlePart[];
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

function Live({ doc, markdown, scope, textProps, mobile, parts }: AnnotatableTextProps): ReactNode {
  const host = useRef<HTMLDivElement>(null);
  const root = useRef<HTMLDivElement>(null);
  const noRoot = useRef<HTMLDivElement>(null);
  const addBtn = useRef<HTMLButtonElement>(null);
  const owner = useRef({}).current;
  const writing = useRef(false);
  const key = draftKey(scope, doc);
  const onWriting = useCallback(
    (w: boolean) => {
      writing.current = w;
      // 送出處在別的元件樹，靠這個知道「標註還沒寫完」
      setWriting(key, w);
    },
    [key],
  );
  // 電腦不啟用選句：給它一個永遠是空的 ref
  const sentence = useSentenceMode(mobile ? root : noRoot, markdown);
  const inset = useKeyboardInset();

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
    if (mobile) {
      // 手機：卡片從底部出來，跟著鍵盤往上；那段字捲進可見範圍
      const at = openRange.startContainer;
      const el = at.nodeType === 1 ? (at as Element) : at.parentElement;
      el?.scrollIntoView?.({ block: "center" });
      return;
    }
    const q = anchorBelow(openRange, h);
    const width = h.querySelector<HTMLElement>("[data-annotate-card]")?.offsetWidth || 340;
    setCardStyle(q ? { left: clampLeft(q.left, width, h.clientWidth), top: q.bottom + 8 } : {});
  }, [openRange, mobile]);
  const mobileCard: CSSProperties = mobile ? { position: "fixed", left: 0, right: 0, bottom: inset, top: "auto", zIndex: 30 } : {};

  // 浮出「加標註」
  useLayoutEffect(() => {
    const h = host.current;
    const q = pickable && h ? anchorAbove(pickable.range, h) : null;
    const width = addBtn.current?.offsetWidth || 72;
    setAddStyle(q && h ? { left: clampLeft(q.left + q.width / 2 - 36, width, h.clientWidth), top: Math.max(0, q.top - 44) } : {});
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

  // 黃底蓋在拆單的「對應需求」上：點了是看標註，不跳走。掛在文章上，比連結自己的點擊早。
  useEffect(() => {
    const el = root.current;
    if (!el) return;
    const onLink = (e: MouseEvent): void => {
      if (e.button !== 0 || e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
      if ((e.target as Element).closest("a[data-req-ids]") && hitTest(ranges, e.clientX, e.clientY)) e.preventDefault();
    };
    el.addEventListener("click", onLink);
    return () => el.removeEventListener("click", onLink);
  }, [ranges]);

  // 點黃底、點空白、Esc
  useEffect(() => {
    const onClick = (e: MouseEvent): void => {
      const t = e.target as Node | null;
      if (!t || !host.current) return;
      // 按鈕按下去就被卸載，這時 addBtn 已是 null；靠自己的屬性認得它
      if (addBtn.current?.contains(t)) return;
      if ((t as Element).closest?.("[data-annotate-add], [data-annotate-card], [data-annotate-bar], .annotate-stale-list")) return;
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

  // 手機：固定的「加標註」。選到的句子轉成範圍，開卡片，離開選句模式
  const beginSentences = (): void => {
    const el = root.current;
    const picked = sentence.picked;
    if (!el || !picked) return;
    const range = rangeFor(el, picked);
    if (!range) return;
    setPending({ picked, range });
    setOpen({ id: null, mode: "new" });
    sentence.clear();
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
          style={{ ...cardStyle, ...mobileCard }}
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
        style={inline ? { position: "static" } : { ...cardStyle, ...mobileCard }}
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
      {/* data-article-root：分段畫的文章，錄影封面要找整篇的第一張圖 */}
      <div ref={root} className="annotate-root" data-article-root="">
        <ArticleMediaScope {...(textProps?.annotate === undefined ? {} : { annotate: textProps.annotate })}>
        {parts === undefined ? (
          <Text {...textProps} lineMarks>
            {markdown}
          </Text>
        ) : (
          parts.map((p, k) =>
            p.kind === "text" ? (
              <Text key={k} {...textProps} lineMarks lineOffset={p.from}>
                {p.markdown}
              </Text>
            ) : (
              <div key={k} data-src={`${p.lines[0]}-${p.lines[1]}`} data-annotate-option="">
                {p.node}
              </div>
            ),
          )
        )}
        </ArticleMediaScope>
      </div>
      {mobile && sentence.active && !open && <AnnotateBar onAdd={beginSentences} onCancel={sentence.clear} />}
      {pickable && !pending && (
        <Button
          ref={addBtn}
          className="annotate-add"
          data-annotate-add=""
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
