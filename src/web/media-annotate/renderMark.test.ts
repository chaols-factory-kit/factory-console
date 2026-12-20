import { describe, expect, it } from "vitest";
import type { MediaAnnotation } from "../article-annotate/types.ts";
import { renderMark, type CanvasLike, type RenderDeps } from "./renderMark.ts";

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);

interface Calls {
  draws: string[];
  canvases: { w: number; h: number }[];
}

function fakeDeps(over: Partial<RenderDeps> = {}): { deps: RenderDeps; calls: Calls } {
  const calls: Calls = { draws: [], canvases: [] };
  const deps: RenderDeps = {
    createCanvas(w, h) {
      calls.canvases.push({ w, h });
      const ctx = {
        strokeStyle: "",
        fillStyle: "",
        lineWidth: 0,
        font: "",
        textBaseline: "",
        drawImage: (..._a: unknown[]) => void calls.draws.push("image"),
        strokeRect: (x: number, y: number, w2: number, h2: number) => void calls.draws.push(`rect:${x},${y},${w2},${h2}`),
        fillRect: () => void calls.draws.push("fillRect"),
        fillText: (t: string) => void calls.draws.push(`text:${t}`),
        measureText: (t: string) => ({ width: t.length * 10 }),
      };
      const canvas: CanvasLike = {
        width: w,
        height: h,
        getContext: () => ctx,
        toBlob: (cb) => cb(new Blob([PNG], { type: "image/png" })),
      };
      return canvas;
    },
    seekTimeoutMs: 20,
    ...over,
  };
  return { deps, calls };
}

const mark = (over: Partial<MediaAnnotation> = {}): MediaAnnotation => ({
  kind: "media",
  id: "m1",
  doc: "media:7",
  place: "video.webm",
  file: "video.webm",
  rect: { x: 10, y: 20, w: 100, h: 50 },
  size: { w: 800, h: 450 },
  t: null,
  note: "這裡",
  ...over,
});

const image = { naturalWidth: 800, naturalHeight: 450 };

/** 假的 video：設 currentTime 之後，依 behaviour 決定 seeked 來不來。 */
function fakeVideo(behaviour: "seeks" | "never") {
  const listeners: Record<string, (() => void)[]> = {};
  const v = {
    videoWidth: 800,
    videoHeight: 450,
    seekedTo: [] as number[],
    _t: 0,
    get currentTime() {
      return this._t;
    },
    set currentTime(n: number) {
      this._t = n;
      this.seekedTo.push(n);
      if (behaviour === "seeks") queueMicrotask(() => (listeners.seeked ?? []).forEach((f) => f()));
    },
    addEventListener(name: string, f: () => void) {
      (listeners[name] ??= []).push(f);
    },
    removeEventListener(name: string, f: () => void) {
      listeners[name] = (listeners[name] ?? []).filter((x) => x !== f);
    },
  };
  return v;
}

async function head(b: Blob): Promise<number[]> {
  return [...new Uint8Array(await b.arrayBuffer()).slice(0, 8)];
}

describe("renderMark 圖片", () => {
  it("輸出是有 PNG 檔頭的 Blob，畫原圖、紅框、編號", async () => {
    const { deps, calls } = fakeDeps();
    const r = await renderMark(image, mark(), 2, "start", deps);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.blob).toBeInstanceOf(Blob);
    expect(await head(r.blob)).toEqual([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    expect(calls.canvases).toEqual([{ w: 800, h: 450 }]);
    expect(calls.draws[0]).toBe("image");
    expect(calls.draws).toContain("rect:10,20,100,50");
    expect(calls.draws).toContain("text:2");
  });

  it("canvas 給的不是 PNG 檔頭，回失敗", async () => {
    const { deps } = fakeDeps({
      createCanvas: () => ({
        width: 1,
        height: 1,
        getContext: () => null,
        toBlob: (cb) => cb(new Blob([new Uint8Array([1, 2, 3])])),
      }),
    });
    const r = await renderMark(image, mark(), 1, "start", deps);
    expect(r.ok).toBe(false);
  });

  it("toBlob 給 null，回失敗與原因而不是丟錯", async () => {
    const { deps } = fakeDeps({
      createCanvas: () => ({ width: 1, height: 1, getContext: () => ({}) as never, toBlob: (cb) => cb(null) }),
    });
    const r = await renderMark(image, mark(), 1, "start", deps);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).not.toBe("");
  });

  it("畫的過程丟錯，也回失敗", async () => {
    const { deps } = fakeDeps({
      createCanvas: () => {
        throw new Error("canvas 壞了");
      },
    });
    const r = await renderMark(image, mark(), 1, "start", deps);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain("canvas 壞了");
  });
});

describe("renderMark 錄影", () => {
  it("跳到那一刻、等 seeked 再畫", async () => {
    const { deps, calls } = fakeDeps();
    const v = fakeVideo("seeks");
    const r = await renderMark(v, mark({ t: { start: 4.5, end: 4.5 } }), 1, "start", deps);
    expect(r.ok).toBe(true);
    expect(v.seekedTo).toEqual([4.5]);
    expect(calls.draws[0]).toBe("image");
  });

  it("at 是 end 時跳到結尾", async () => {
    const { deps } = fakeDeps();
    const v = fakeVideo("seeks");
    await renderMark(v, mark({ t: { start: 1, end: 6 } }), 1, "end", deps);
    expect(v.seekedTo).toEqual([6]);
  });

  it("seeked 沒來：逾時回失敗與原因，不丟錯，也沒有畫", async () => {
    const { deps, calls } = fakeDeps();
    const v = fakeVideo("never");
    const r = await renderMark(v, mark({ t: { start: 3, end: 3 } }), 1, "start", deps);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/逾時|seeked/);
    expect(calls.draws).toEqual([]);
  });

  it("逾時預設是 10 秒", async () => {
    const { deps } = fakeDeps({ seekTimeoutMs: undefined });
    const v = fakeVideo("never");
    const real = globalThis.setTimeout;
    const seen: number[] = [];
    globalThis.setTimeout = ((f: () => void, ms?: number) => {
      seen.push(ms ?? 0);
      return real(f, 0);
    }) as typeof setTimeout;
    try {
      await renderMark(v, mark({ t: { start: 3, end: 3 } }), 1, "start", deps);
    } finally {
      globalThis.setTimeout = real;
    }
    expect(seen).toContain(10000);
  });

  it("錄影標註沒有時間，回失敗", async () => {
    const { deps } = fakeDeps();
    const r = await renderMark(fakeVideo("seeks"), mark({ t: null }), 1, "start", deps);
    expect(r.ok).toBe(false);
  });
});
