// 把證據標註變成 step-back 的 images 與送出文字用的路徑。見 specs/media-annotate/design.md 6.5。
// 不碰網路：只畫圖、轉 base64。送出是塊 6 的事。

import { markFile, sorted } from "../article-annotate/format.ts";
import type { Annotation, MediaAnnotation } from "../article-annotate/types.ts";
import { renderMark, type MarkResult, type MarkSource } from "./renderMark.ts";

export interface UploadImage {
  name: string;
  data: string; // base64
}

export type UploadResult =
  | {
      ok: true;
      images: UploadImage[];
      /** yyyymmdd-hhmmss，UTC。對應請求的 images_dir */
      imagesDir: string;
      /** 給 annotationsBlock 的 markPath */
      markPath: (n: number, at: "start" | "end") => string;
    }
  | { ok: false; reason: string };

export interface UploadDeps {
  now(): Date;
  /** 開出標註對應的圖片或錄影（錄影是看不見的 <video>）。同一個檔只開一次 */
  open(a: MediaAnnotation): Promise<MarkSource>;
  render(src: MarkSource, a: MediaAnnotation, n: number, at: "start" | "end"): Promise<MarkResult>;
}

const pad = (n: number): string => String(n).padStart(2, "0");

export function uploadDir(d: Date): string {
  return `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}-${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}`;
}

async function toBase64(b: Blob): Promise<string> {
  const bytes = new Uint8Array(await b.arrayBuffer());
  let bin = "";
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

/**
 * 全部標註（文章與證據混在一起）→ 要送的圖。編號 N 用送出時的順序。
 * 任何一張畫不出來就整個失敗，帶原因；不丟錯。
 */
export async function buildUploads(all: Annotation[], issue: number, deps: UploadDeps): Promise<UploadResult> {
  const imagesDir = uploadDir(deps.now());
  const markPath = (n: number, at: "start" | "end"): string => `feedback/${issue}/${imagesDir}/${markFile(n, at)}`;
  const images: UploadImage[] = [];
  const opened = new Map<string, MarkSource>();
  const order = sorted(all);
  for (let i = 0; i < order.length; i++) {
    const a = order[i];
    if (a.kind !== "media") continue;
    const n = i + 1;
    try {
      let src = opened.get(a.file);
      if (!src) {
        src = await deps.open(a);
        opened.set(a.file, src);
      }
      const range = a.t !== null && a.t.end !== a.t.start;
      for (const at of range ? (["start", "end"] as const) : (["start"] as const)) {
        const r = await deps.render(src, a, n, at);
        if (!r.ok) return { ok: false, reason: `標註 ${n}（${a.place}）：${r.reason}` };
        images.push({ name: markFile(n, at), data: await toBase64(r.blob) });
      }
    } catch (e) {
      return { ok: false, reason: `標註 ${n}（${a.place}）：${e instanceof Error ? e.message : String(e)}` };
    }
  }
  return { ok: true, images, imagesDir, markPath };
}

export const defaultUploadDeps = (open: UploadDeps["open"]): UploadDeps => ({
  now: () => new Date(),
  open,
  render: (src, a, n, at) => renderMark(src, a, n, at),
});
