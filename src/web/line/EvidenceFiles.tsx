import { Text as MText } from "@mantine/core";
import { useEffect, useState, type ReactNode } from "react";
import type { EvidenceIndexResponse } from "../../shared/model.ts";
import { SHOWCASE } from "../showcase/flag.ts";

const MISSING = "檔案沒有留下來";

type Files = EvidenceIndexResponse["files"];

// 取一次列表（每個 PR 一次，不跟輪詢），畫出圖與錄影。
// 取列表失敗：什麼都不畫，文字說明由 Notes 負責。沒有檔案：寫「檔案沒有留下來」。
// 單檔載入失敗：只那一格寫「檔案沒有留下來」。
export function EvidenceFiles({ number }: { number: number }): ReactNode {
  const [files, setFiles] = useState<Files | null>(null);
  const [broken, setBroken] = useState<ReadonlySet<string>>(new Set());

  useEffect(() => {
    if (SHOWCASE) return;
    let live = true;
    setFiles(null);
    setBroken(new Set());
    fetch(`/api/pulls/${number}/evidence-index`)
      .then(async (r) => {
        if (!r.ok) return null;
        const files = ((await r.json()) as Partial<EvidenceIndexResponse>).files;
        return Array.isArray(files) ? files : null;
      })
      .catch(() => null)
      .then((f) => {
        if (live) setFiles(f);
      });
    return () => {
      live = false;
    };
  }, [number]);

  if (files === null) return null;
  if (files.length === 0) {
    return (
      <MText className="evidence-files evidence-missing" c="dimmed">
        {MISSING}
      </MText>
    );
  }
  const markBroken = (name: string): void => setBroken((s) => new Set(s).add(name));
  return (
    <div className="evidence-files">
      {files.map((f) => {
        const src = `/api/pulls/${number}/evidence/${f.name.split("/").map(encodeURIComponent).join("/")}`;
        return (
          <figure key={f.name} className="evidence-file" style={{ margin: "0.5em 0" }}>
            {broken.has(f.name) ? (
              <MText className="evidence-missing" c="dimmed">
                {MISSING}
              </MText>
            ) : f.kind === "video" ? (
              <video src={src} controls style={{ maxWidth: "100%" }} onError={() => markBroken(f.name)} />
            ) : (
              <img src={src} alt={f.name} style={{ maxWidth: "100%" }} onError={() => markBroken(f.name)} />
            )}
            <figcaption>
              <MText size="xs" c="dimmed">
                {f.name}
              </MText>
            </figcaption>
          </figure>
        );
      })}
    </div>
  );
}
