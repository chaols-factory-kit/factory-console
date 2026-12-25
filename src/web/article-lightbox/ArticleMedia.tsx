import { UnstyledButton } from "@mantine/core";
import { createContext, type MouseEvent, type ReactNode, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { lightSvgUrl } from "../docs/mermaidRender.ts";
import { Lightbox } from "../updatelog/Lightbox.tsx";
import { buildItems, type Built, type Entry, evidenceRefOf, type Media, orderEntries } from "./order.ts";

// 這一篇文章的登記簿：一個 ref 裡的 Map。登記與取消登記不造成重畫。
type Registry = Map<string, Entry>;
const RegistryCtx = createContext<Registry | null>(null);
const AnnotateCtx = createContext<{ task: number } | undefined>(undefined);

// 預設一個 Text 是一篇。外面已經有登記簿（分段文章）就共用它。
export function ArticleMediaScope({ annotate, children }: { annotate?: { task: number }; children: ReactNode }): ReactNode {
  const outer = useContext(RegistryCtx);
  const outerAnnotate = useContext(AnnotateCtx);
  const own = useRef<Registry | null>(null);
  if (own.current === null) own.current = new Map();
  // 物件每次都是新的，只認編號，免得每次重畫都換值
  const stable = useMemo(() => annotate, [annotate?.task]);
  return (
    <RegistryCtx.Provider value={outer ?? own.current}>
      <AnnotateCtx.Provider value={stable ?? outerAnnotate}>{children}</AnnotateCtx.Provider>
    </RegistryCtx.Provider>
  );
}

export type MediaSpec = { kind: "image" | "video"; url: string } | { kind: "diagram"; source: string } | { kind: "picture"; url: string; name: string };

function scrollParent(el: HTMLElement | null): HTMLElement | null {
  for (let p = el?.parentElement ?? null; p !== null; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === "auto" || oy === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

// 外框 + 右上角「放大」按鈕。壞掉的不登記、不畫按鈕。沒有登記簿（不在 Text 裡）就照原樣畫。
export function ArticleMedia({ media, children }: { media: MediaSpec; children: ReactNode | ((fail: () => void) => ReactNode) }): ReactNode {
  const registry = useContext(RegistryCtx);
  const annotate = useContext(AnnotateCtx);
  const id = useId();
  const elRef = useRef<HTMLSpanElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState<Built | null>(null);
  const saved = useRef<{ x: number; y: number; parent: HTMLElement | null; top: number } | null>(null);
  const alive = useRef(true);

  const what = media.kind === "diagram" ? media.source : media.url;
  const pictureName = media.kind === "picture" ? media.name : "";
  const entryMedia = useMemo((): Media | null => {
    if (media.kind === "diagram") return { kind: "diagram", source: what };
    if (media.kind === "picture") return { kind: "picture", src: what, name: pictureName };
    const ref = evidenceRefOf(what, media.kind);
    return ref === null ? null : { kind: media.kind, ref };
  }, [media.kind, what, pictureName]);
  const fail = useMemo(() => () => setFailed(true), []);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    const el = elRef.current;
    if (registry === null || el === null || entryMedia === null || failed) return;
    registry.set(id, { id, el, media: entryMedia });
    return () => {
      registry.delete(id);
    };
  }, [registry, id, entryMedia, failed]);

  // 光箱用完：淺色版的網址收掉
  useEffect(() => {
    if (open === null) return;
    return () => {
      for (const u of open.urls) URL.revokeObjectURL(u);
    };
  }, [open]);

  // 關掉之後還原捲動位置
  useEffect(() => {
    if (open !== null || saved.current === null) return;
    const s = saved.current;
    saved.current = null;
    if (s.parent !== null) s.parent.scrollTop = s.top;
    if (window.scrollY !== s.y) window.scrollTo(s.x, s.y);
  }, [open]);

  const kids = typeof children === "function" ? children(fail) : children;
  if (registry === null || entryMedia === null) return kids;
  if (failed) return kids;

  const openBox = async (): Promise<void> => {
    if (busy || open !== null) return;
    setBusy(true);
    const ordered = orderEntries(registry.values());
    const built = await buildItems(ordered, id, lightSvgUrl);
    if (!alive.current) {
      for (const u of built?.urls ?? []) URL.revokeObjectURL(u);
      return;
    }
    setBusy(false);
    if (built === null) return;
    const parent = scrollParent(elRef.current);
    saved.current = { x: window.scrollX, y: window.scrollY, parent, top: parent?.scrollTop ?? 0 };
    setOpen(built);
  };

  const onBox = (e: MouseEvent<HTMLSpanElement>): void => {
    if (media.kind === "video" || e.defaultPrevented) return;
    if ((e.target as HTMLElement).closest("a, button") !== null) return;
    void openBox();
  };

  return (
    <>
      <span
        ref={elRef}
        className={
          media.kind === "diagram"
            ? "article-media article-media-diagram"
            : `article-media article-media-${media.kind === "picture" ? "image" : media.kind}`
        }
        aria-busy={busy ? true : undefined}
        onClick={onBox}
      >
        {kids}
        <UnstyledButton
          ref={btnRef}
          type="button"
          className="article-media-zoom"
          aria-label="放大"
          onClick={(e) => {
            e.stopPropagation();
            void openBox();
          }}
        />
      </span>
      {open === null ? null : (
        <Lightbox items={open.items} start={open.start} title="文章裡的圖" from={btnRef.current} onClose={() => setOpen(null)} annotate={annotate} hideSingle />
      )}
    </>
  );
}
