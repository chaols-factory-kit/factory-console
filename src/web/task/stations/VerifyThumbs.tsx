import { Text as MText } from "@mantine/core";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { EvidenceIndexResponse } from "../../../shared/model.ts";
import type { EvidenceRef } from "../../../shared/update-log.ts";
import { SHOWCASE } from "../../showcase/flag.ts";
import { Lightbox } from "../../updatelog/Lightbox.tsx";
import { Thumbs } from "../../updatelog/Thumbs.tsx";
import css from "./VerifyThumbs.module.css";

// 其他截圖與錄影：每個 PR 進來請求一次證據清單（不跟輪詢），轉成 EvidenceRef[]，
// 扣掉文章用到的（used），剩下的收在一行裡，交給更新日誌那一套縮圖與燈箱。
// 取清單失敗什麼都不畫；清單是空的寫「檔案沒有留下來」。
// （specs/evidence-article-layout/design.md 6.4）
// 給了 commit 就是指定那一輪（舊輪）。舊輪的內容不會再變，成功讀到的清單放進 cache，
// 收合再展開（內容被卸掉重掛）也不再請求。取清單失敗不放。
export function VerifyThumbs({
  number,
  commit,
  annotate,
  cache,
  used,
}: {
  number: number;
  commit?: string | undefined;
  annotate?: { task: number } | undefined;
  cache?: Map<string, EvidenceRef[]> | undefined;
  /** 文章直接顯示出來的檔，「<pull>/<path>」。不帶就是一個都沒用到。 */
  used?: ReadonlySet<string> | undefined;
}): ReactNode {
  const cacheKey = commit === undefined ? null : `${number}/${commit}`;
  const [refs, setRefs] = useState<EvidenceRef[] | null>(() => (cacheKey === null ? null : (cache?.get(cacheKey) ?? null)));
  const [open, setOpen] = useState<{ index: number; from: HTMLElement } | null>(null);

  useEffect(() => {
    if (SHOWCASE) return;
    const hit = cacheKey === null ? undefined : cache?.get(cacheKey);
    if (hit !== undefined) {
      setRefs(hit);
      return;
    }
    let live = true;
    setRefs(null);
    setOpen(null);
    const url = `/api/pulls/${number}/evidence-index${commit === undefined ? "" : `?commit=${encodeURIComponent(commit)}`}`;
    fetch(url)
      .then(async (r) => {
        if (!r.ok) return null;
        const files = ((await r.json()) as Partial<EvidenceIndexResponse>).files;
        return Array.isArray(files) ? files : null;
      })
      .catch(() => null)
      .then((files) => {
        if (files === null) {
          if (live) setRefs(null);
          return;
        }
        const next = files.map((f): EvidenceRef => ({ pull: number, path: f.name, kind: f.kind, name: f.name, ...(f.poster !== undefined ? { poster: f.poster } : {}) }));
        if (cacheKey !== null) cache?.set(cacheKey, next);
        if (live) setRefs(next);
      });
    return () => {
      live = false;
    };
  }, [number, commit, cacheKey, cache]);

  // 沒用到的那幾個：截圖在前、錄影在後，各自照清單順序。光箱只在這幾個之間切換。
  const rest = useMemo(() => {
    const left = (refs ?? []).filter((r) => used?.has(`${r.pull}/${r.path}`) !== true);
    return [...left.filter((r) => r.kind === "image"), ...left.filter((r) => r.kind === "video")];
  }, [refs, used]);

  if (refs === null) return null;
  if (refs.length === 0) {
    return (
      <MText className={`evidence-files evidence-missing ${css.gone}`} c="dimmed">
        檔案沒有留下來
      </MText>
    );
  }
  if (rest.length === 0) return null;
  return (
    <details className={`evidence-files ${css.more}`} data-block="verify-thumbs">
      <summary className={css.summary}>其他截圖與錄影（{rest.length}）</summary>
      <Thumbs evidence={rest} all onOpen={(index, from) => setOpen({ index, from })} />
      {open === null ? null : (
        <Lightbox
          items={rest}
          start={open.index}
          title={`PR #${number}`}
          from={open.from}
          onClose={() => setOpen(null)}
          {...(annotate === undefined ? {} : { annotate })}
        />
      )}
    </details>
  );
}
