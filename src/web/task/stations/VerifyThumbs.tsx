import { Text as MText } from "@mantine/core";
import { useEffect, useState, type ReactNode } from "react";
import type { EvidenceIndexResponse } from "../../../shared/model.ts";
import type { EvidenceRef } from "../../../shared/update-log.ts";
import { SHOWCASE } from "../../showcase/flag.ts";
import { Lightbox } from "../../updatelog/Lightbox.tsx";
import { Thumbs } from "../../updatelog/Thumbs.tsx";

// 驗證的縮圖列：每個 PR 進來請求一次證據清單（不跟輪詢），轉成 EvidenceRef[]，
// 交給更新日誌那一套縮圖與燈箱。取清單失敗什麼都不畫；清單是空的寫「檔案沒有留下來」。
// （specs/task-middle-column/design.md 6.7）
// 給了 commit 就是指定那一輪（舊輪）。舊輪的內容不會再變，成功讀到的清單放進 cache，
// 收合再展開（內容被卸掉重掛）也不再請求。取清單失敗不放。
export function VerifyThumbs({
  number,
  commit,
  annotate,
  cache,
}: {
  number: number;
  commit?: string | undefined;
  annotate?: { task: number } | undefined;
  cache?: Map<string, EvidenceRef[]> | undefined;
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

  if (refs === null) return null;
  if (refs.length === 0) {
    return (
      <MText className="evidence-files evidence-missing" c="dimmed">
        檔案沒有留下來
      </MText>
    );
  }
  return (
    <div className="evidence-files" data-block="verify-thumbs">
      <Thumbs evidence={refs} onOpen={(index, from) => setOpen({ index, from })} />
      {open === null ? null : (
        <Lightbox
          items={refs}
          start={open.index}
          title={`PR #${number}`}
          from={open.from}
          onClose={() => setOpen(null)}
          {...(annotate === undefined ? {} : { annotate })}
        />
      )}
    </div>
  );
}
