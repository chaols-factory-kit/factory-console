// 用 canvas 畫標示圖，回 PNG。見 specs/media-annotate/design.md 6.5。
// 任何失敗都回 { ok: false, reason }，不丟錯。

import type { MediaAnnotation } from "../article-annotate/types.ts";

export type MarkResult = { ok: true; blob: Blob } | { ok: false; reason: string };

export interface Ctx2D {
  strokeStyle: unknown;
  fillStyle: unknown;
  lineWidth: number;
  font: string;
  textBaseline: unknown;
  drawImage(src: never, dx: number, dy: number, dw: number, dh: number): void;
  strokeRect(x: number, y: number, w: number, h: number): void;
  fillRect(x: number, y: number, w: number, h: number): void;
  fillText(text: string, x: number, y: number): void;
  measureText(text: string): { width: number };
}

export interface CanvasLike {
  width: number;
  height: number;
  getContext(kind: "2d"): Ctx2D | null;
  toBlob(cb: (b: Blob | null) => void, type?: string): void;
}

export interface RenderDeps {
  createCanvas(w: number, h: number): CanvasLike;
  /** 等 seeked 的上限，毫秒。預設 10 秒 */
  seekTimeoutMs?: number;
}

export interface ImageSrc {
  naturalWidth: number;
  naturalHeight: number;
}

export interface VideoSrc {
  videoWidth: number;
  videoHeight: number;
  currentTime: number;
  addEventListener(name: "seeked", f: () => void): void;
  removeEventListener(name: "seeked", f: () => void): void;
}

export type MarkSource = ImageSrc | VideoSrc;

export const SEEK_TIMEOUT_MS = 10_000;
const RED = "#e5322d";
const PNG_HEAD = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export const defaultDeps: RenderDeps = {
  createCanvas(w, h) {
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    return c as unknown as CanvasLike;
  },
};

const isVideo = (s: MarkSource): s is VideoSrc => "videoWidth" in s;

/** 跳到那一刻，等 seeked。逾時回原因字串，成功回 null。 */
function seek(v: VideoSrc, to: number, ms: number): Promise<string | null> {
  return new Promise((resolve) => {
    const done = (r: string | null): void => {
      clearTimeout(timer);
      v.removeEventListener("seeked", onSeeked);
      resolve(r);
    };
    const onSeeked = (): void => done(null);
    const timer = setTimeout(() => done(`錄影跳到 ${to} 秒逾時（seeked 沒來）`), ms);
    v.addEventListener("seeked", onSeeked);
    v.currentTime = to;
  });
}

function toBlob(c: CanvasLike): Promise<Blob | null> {
  return new Promise((resolve) => c.toBlob(resolve, "image/png"));
}

async function isPng(b: Blob): Promise<boolean> {
  const bytes = new Uint8Array(await b.slice(0, PNG_HEAD.length).arrayBuffer());
  return PNG_HEAD.every((x, i) => bytes[i] === x);
}

/**
 * 畫一張標示圖：原圖加紅框與編號 n。
 * 錄影來源要有 a.t；at 決定跳到開頭還是結尾。
 */
export async function renderMark(
  src: MarkSource,
  a: MediaAnnotation,
  n: number,
  at: "start" | "end",
  deps: RenderDeps = defaultDeps,
): Promise<MarkResult> {
  try {
    if (isVideo(src)) {
      if (a.t === null) return { ok: false, reason: "錄影的標註沒有時間" };
      const err = await seek(src, at === "start" ? a.t.start : a.t.end, deps.seekTimeoutMs ?? SEEK_TIMEOUT_MS);
      if (err !== null) return { ok: false, reason: err };
    }
    const { w, h } = a.size;
    const canvas = deps.createCanvas(w, h);
    const ctx = canvas.getContext("2d");
    if (!ctx) return { ok: false, reason: "拿不到畫布" };
    ctx.drawImage(src as never, 0, 0, w, h);
    // 線寬跟著原圖大小走，大圖上才看得見
    const line = Math.max(2, Math.round(Math.max(w, h) / 300));
    ctx.strokeStyle = RED;
    ctx.lineWidth = line;
    const { x, y, w: rw, h: rh } = a.rect;
    ctx.strokeRect(x, y, rw, rh);
    // 編號放在框的左上角外側，放不下就放進框內
    const fs = Math.max(14, Math.round(Math.max(w, h) / 40));
    ctx.font = `bold ${fs}px sans-serif`;
    ctx.textBaseline = "top";
    const label = String(n);
    const pad = Math.round(fs / 4);
    const bw = ctx.measureText(label).width + pad * 2;
    const bh = fs + pad * 2;
    const by = y - bh >= 0 ? y - bh : y;
    ctx.fillStyle = RED;
    ctx.fillRect(x, by, bw, bh);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(label, x + pad, by + pad);
    const blob = await toBlob(canvas);
    if (blob === null) return { ok: false, reason: "畫布輸出不了 PNG" };
    if (!(await isPng(blob))) return { ok: false, reason: "輸出的不是 PNG" };
    return { ok: true, blob };
  } catch (e) {
    return { ok: false, reason: `畫標示圖失敗：${e instanceof Error ? e.message : String(e)}` };
  }
}
