import { type RefCallback, useLayoutEffect, useState } from "react";
import { evidenceRefOf } from "../../article-lightbox/order.ts";

// 證據全文直接顯示出來的圖與錄影（specs/evidence-article-layout/design.md 6.4）。
// 從畫出來的 DOM 讀，不另外解析一次 Markdown：只放連結的自然不算。
// ref 掛在包住證據全文的那一層，回「<pull>/<path>」的集合。內文換了才重讀。

const NONE: ReadonlySet<string> = new Set();

export function useArticleFiles(body: string | null): [ref: RefCallback<HTMLElement>, used: ReadonlySet<string>] {
  const [host, setHost] = useState<HTMLElement | null>(null);
  const [used, setUsed] = useState<ReadonlySet<string>>(NONE);
  // 畫上去之前就讀完，最後那一行不會先列出全部再縮回去
  useLayoutEffect(() => {
    if (host === null || body === null) {
      setUsed(NONE);
      return;
    }
    const next = new Set<string>();
    for (const el of host.querySelectorAll("img[src], video[src]")) {
      const ref = evidenceRefOf(el.getAttribute("src") ?? "", el.tagName === "VIDEO" ? "video" : "image");
      if (ref !== null) next.add(`${ref.pull}/${ref.path}`);
    }
    setUsed(next);
  }, [host, body]);
  return [setHost, used];
}
