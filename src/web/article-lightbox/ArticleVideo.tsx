import { UnstyledButton } from "@mantine/core";
import { type ReactNode, useLayoutEffect, useRef, useState } from "react";
import { Icon } from "../icons/Icon.tsx";
import { PlayMark } from "../icons/index.ts";
import css from "./media.module.css";

// 整篇文章 = 最外層帶 data-article-root 的祖先。分段畫的文章，每一段的 Text 自己也帶，所以要往上找到底。
function articleRootOf(el: Element): Element | null {
  let root: Element | null = null;
  for (let p = el.closest("[data-article-root]"); p !== null; p = p.parentElement?.closest("[data-article-root]") ?? null) root = p;
  return root;
}

// 文章裡的錄影。封面是整篇的第一張圖，中央放 ▶；文章沒有圖就只是原生的錄影。
export function ArticleVideo({ src, onError }: { src: string; onError: () => void }): ReactNode {
  const ref = useRef<HTMLVideoElement>(null);
  const [poster, setPoster] = useState<string | null>(null);
  // 記的是播過的位址：換了一支錄影，▶ 要回來。
  const [played, setPlayed] = useState<string | null>(null);
  // 每次畫完都從 DOM 重讀，文章換了內容封面才跟著換。圖排在錄影後面也讀得到。
  useLayoutEffect(() => {
    const video = ref.current;
    const first = video === null ? null : articleRootOf(video)?.querySelector('img[src^="/api/pulls/"]');
    setPoster(first?.getAttribute("src") ?? null);
  });
  return (
    <span className={css.video}>
      <video ref={ref} src={src} poster={poster ?? undefined} controls onError={onError} onPlay={() => setPlayed(src)} />
      {poster !== null && played !== src ? (
        // 播不了（瀏覽器拒絕）就留著原生控制列，不另外報錯。
        <UnstyledButton type="button" className={css.play} aria-label="播放" onClick={() => void ref.current?.play().catch(() => {})}>
          <Icon of={PlayMark} size={24} />
        </UnstyledButton>
      ) : null}
    </span>
  );
}
