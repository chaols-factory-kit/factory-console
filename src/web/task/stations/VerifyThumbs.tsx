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
export function VerifyThumbs({ number, annotate }: { number: number; annotate?: { task: number } | undefined }): ReactNode {
  const [refs, setRefs] = useState<EvidenceRef[] | null>(null);
  const [open, setOpen] = useState<{ index: number; from: HTMLElement } | null>(null);

  useEffect(() => {
    if (SHOWCASE) return;
    let live = true;
    setRefs(null);
    setOpen(null);
    fetch(`/api/pulls/${number}/evidence-index`)
      .then(async (r) => {
        if (!r.ok) return null;
        const files = ((await r.json()) as Partial<EvidenceIndexResponse>).files;
        return Array.isArray(files) ? files : null;
      })
      .catch(() => null)
      .then((files) => {
        if (live) setRefs(files === null ? null : files.map((f) => ({ pull: number, path: f.name, kind: f.kind, name: f.name, ...(f.poster !== undefined ? { poster: f.poster } : {}) })));
      });
    return () => {
      live = false;
    };
  }, [number]);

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
