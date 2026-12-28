import { UnstyledButton } from "@mantine/core";
import { type CSSProperties, type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "../icons/Icon.tsx";
import { PlayMark } from "../icons/index.ts";
import css from "./media.module.css";

// 整篇文章 = 最外層帶 data-article-root 的祖先。分段畫的文章，每一段的 Text 自己也帶，所以要往上找到底。
function articleRootOf(el: Element): Element | null {
  let root: Element | null = null;
  for (let p = el.closest("[data-article-root]"); p !== null; p = p.parentElement?.closest("[data-article-root]") ?? null) root = p;
  return root;
}

// 文章裡的錄影。讀到錄影的尺寸之後，框照錄影自己的大小，封面是整篇的第一張圖，中央放 ▶。
// 文章沒有圖、錄影讀不到，就只是原生的錄影。
export function ArticleVideo({ src, broken, onError }: { src: string; broken: boolean; onError: () => void }): ReactNode {
  const ref = useRef<HTMLVideoElement>(null);
  const [first, setFirst] = useState<string | null>(null);
  // 記的是播過的位址：換了一支錄影，▶ 要回來。
  const [played, setPlayed] = useState<string | null>(null);
  // 一樣記著位址：換了一支錄影，要等新的那一支讀到尺寸。
  const [meta, setMeta] = useState<{ src: string; width: number; height: number } | null>(null);
  const size = !broken && meta?.src === src ? meta : null;
  // 不給尺寸的話，按 ▶ 之前瀏覽器照封面圖排版，按了才換成錄影的大小，下面的內容會跳。
  const poster = size === null ? null : first;
  // 每次畫完都從 DOM 重讀，文章換了內容封面才跟著換。圖排在錄影後面也讀得到。
  useLayoutEffect(() => {
    const video = ref.current;
    const img = video === null ? null : articleRootOf(video)?.querySelector('img[src^="/api/pulls/"]');
    setFirst(img?.getAttribute("src") ?? null);
  });
  return (
    <span className={css.video}>
      <video
        ref={ref}
        src={src}
        preload="metadata"
        poster={poster ?? undefined}
        // 兩個變數給任務頁中間欄的樣式：限高時照比例算寬（task/articleWidth.module.css）。
        style={
          size === null
            ? undefined
            : ({
                width: size.width,
                aspectRatio: `${size.width} / ${size.height}`,
                "--video-width": `${size.width}px`,
                "--video-ratio": String(size.width / size.height),
              } as CSSProperties)
        }
        controls
        onLoadedMetadata={(e) => {
          const { videoWidth: width, videoHeight: height } = e.currentTarget;
          if (width > 0 && height > 0) setMeta({ src, width, height });
        }}
        onError={onError}
        onPlay={() => setPlayed(src)}
      />
      {poster !== null && played !== src ? (
        // 播不了（瀏覽器拒絕）就留著原生控制列，不另外報錯。
        <UnstyledButton type="button" className={css.play} aria-label="播放" onClick={() => void ref.current?.play().catch(() => {})}>
          <Icon of={PlayMark} size={24} />
        </UnstyledButton>
      ) : null}
    </span>
  );
}
