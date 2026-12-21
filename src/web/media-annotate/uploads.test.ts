import { describe, expect, it } from "vitest";
import type { Annotation, MediaAnnotation, TextAnnotation } from "../article-annotate/types.ts";
import type { MarkResult } from "./renderMark.ts";
import { buildUploads, uploadDir, type UploadDeps } from "./uploads.ts";

const media = (id: string, over: Partial<MediaAnnotation> = {}): MediaAnnotation => ({
  kind: "media",
  id,
  doc: "media:7",
  place: "a.png",
  file: "a.png",
  rect: { x: 1, y: 2, w: 30, h: 40 },
  size: { w: 100, h: 100 },
  t: null,
  note: "x",
  ...over,
});

const text: TextAnnotation = {
  kind: "text",
  id: "t1",
  doc: "verify:7",
  quote: "q",
  selected: null,
  lines: [1, 1],
  place: "p",
  nth: 1,
  note: "n",
  stale: false,
};

const BYTES = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 9];

function deps(over: Partial<UploadDeps> = {}): { d: UploadDeps; rendered: string[] } {
  const rendered: string[] = [];
  const d: UploadDeps = {
    now: () => new Date(Date.UTC(2026, 11, 20, 10, 5, 9)),
    open: async (a) => ({ naturalWidth: a.size.w, naturalHeight: a.size.h }),
    render: async (_src, a, n, at): Promise<MarkResult> => {
      rendered.push(`${a.id}:${n}:${at}`);
      return { ok: true, blob: new Blob([new Uint8Array(BYTES)], { type: "image/png" }) };
    },
    ...over,
  };
  return { d, rendered };
}

describe("uploadDir", () => {
  it("UTC 的 yyyymmdd-hhmmss", () => {
    expect(uploadDir(new Date(Date.UTC(2026, 0, 2, 3, 4, 5)))).toBe("20260102-030405");
  });
});

describe("buildUploads", () => {
  it("圖片與一個時刻各一張，檔名 annot-N.png", async () => {
    const { d } = deps();
    const list = [media("a"), media("b", { place: "b.webm", t: { start: 2, end: 2 } })];
    const r = await buildUploads(list, 2228, d);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.images.map((i) => i.name)).toEqual(["annot-1.png", "annot-2.png"]);
    expect(r.imagesDir).toBe("20261220-100509");
  });

  it("時間段多一張 annot-N-end.png", async () => {
    const { d, rendered } = deps();
    const r = await buildUploads([media("a", { t: { start: 1, end: 5 } })], 2228, d);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.images.map((i) => i.name)).toEqual(["annot-1.png", "annot-1-end.png"]);
    expect(rendered).toEqual(["a:1:start", "a:1:end"]);
  });

  it("data 是 base64，解回來是 PNG 的位元組", async () => {
    const { d } = deps();
    const r = await buildUploads([media("a")], 2228, d);
    if (!r.ok) throw new Error("應該成功");
    expect([...Buffer.from(r.images[0].data, "base64")]).toEqual(BYTES);
  });

  it("N 是送出時的編號：文章標註排前面，證據接在後面", async () => {
    const { d, rendered } = deps();
    const list: Annotation[] = [media("a"), text];
    const r = await buildUploads(list, 2228, d);
    if (!r.ok) throw new Error("應該成功");
    expect(rendered).toEqual(["a:2:start"]);
    expect(r.images.map((i) => i.name)).toEqual(["annot-2.png"]);
  });

  it("markPath 給的是 feedback/<任務編號>/<時間資料夾>/<檔名>", async () => {
    const { d } = deps();
    const r = await buildUploads([media("a", { t: { start: 1, end: 5 } })], 2228, d);
    if (!r.ok) throw new Error("應該成功");
    expect(r.markPath(1, "start")).toBe("feedback/2228/20261220-100509/annot-1.png");
    expect(r.markPath(1, "end")).toBe("feedback/2228/20261220-100509/annot-1-end.png");
  });

  it("沒有證據標註：不開檔、images 空", async () => {
    let opened = 0;
    const { d } = deps({
      open: async () => {
        opened++;
        return { naturalWidth: 1, naturalHeight: 1 };
      },
    });
    const r = await buildUploads([text], 2228, d);
    expect(r.ok && r.images).toEqual([]);
    expect(opened).toBe(0);
  });

  it("一張畫不出來：整個失敗並帶原因，不丟錯", async () => {
    const { d } = deps({
      render: async (_s, _a, n): Promise<MarkResult> => (n === 2 ? { ok: false, reason: "seeked 逾時" } : { ok: true, blob: new Blob([new Uint8Array(BYTES)]) }),
    });
    const r = await buildUploads([media("a"), media("b", { place: "b.png" })], 2228, d);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain("seeked 逾時");
  });

  it("開不了來源檔：失敗並帶檔名，不丟錯", async () => {
    const { d } = deps({
      open: async () => {
        throw new Error("載入失敗");
      },
    });
    const r = await buildUploads([media("a")], 2228, d);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toContain("a.png");
  });
});
