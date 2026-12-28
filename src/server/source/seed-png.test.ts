import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { crc32, inflateSync } from "node:zlib";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { seedPng } from "./seed-png.ts";
import { createSeedSource } from "./seed.ts";

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

interface Chunk {
  type: string;
  data: Buffer;
  crc: number;
  computed: number;
}

function chunks(png: Uint8Array): Chunk[] {
  const b = Buffer.from(png);
  const out: Chunk[] = [];
  for (let at = 8; at < b.length; ) {
    const length = b.readUInt32BE(at);
    const body = b.subarray(at + 4, at + 8 + length);
    out.push({ type: body.toString("ascii", 0, 4), data: body.subarray(4), crc: b.readUInt32BE(at + 8 + length), computed: crc32(body) });
    at += 12 + length;
  }
  return out;
}

const size = (png: Uint8Array): [number, number] => {
  const head = chunks(png)[0]!;
  return [head.data.readUInt32BE(0), head.data.readUInt32BE(4)];
};

// 解回每一點的灰度。seedPng 是灰階，每一列的濾波方式都是 0，所以不用反濾波。
function pixels(png: Uint8Array): (x: number, y: number) => number {
  const [width] = size(png);
  const raw = inflateSync(chunks(png).find((c) => c.type === "IDAT")!.data);
  return (x, y) => raw[y * (width + 1) + 1 + x]!;
}

describe("seedPng：照尺寸產一張 PNG", () => {
  it("檔頭是 PNG，寬高跟傳入的一樣", () => {
    const png = seedPng(1600, 900);
    expect([...png.subarray(0, 8)]).toEqual(SIGNATURE);
    expect(chunks(png).map((c) => c.type)).toEqual(["IHDR", "IDAT", "IEND"]);
    expect(size(png)).toEqual([1600, 900]);
    expect(size(seedPng(600, 1600))).toEqual([600, 1600]);
  });

  it("每一塊的 CRC 對得上，壓縮的內容解得開、長度剛好", () => {
    const png = seedPng(40, 30);
    for (const c of chunks(png)) expect(c.crc).toBe(c.computed);
    const raw = inflateSync(chunks(png).find((c) => c.type === "IDAT")!.data);
    expect(raw.length).toBe((40 + 1) * 30);
  });

  it("四邊有框線，中間有一條對角線", () => {
    const at = pixels(seedPng(400, 200));
    const background = at(300, 40);
    const line = at(0, 0);
    expect(line).not.toBe(background);
    // 四邊的中點與四個角。
    for (const [x, y] of [[200, 0], [200, 199], [0, 100], [399, 100], [399, 0], [0, 199], [399, 199]] as const) expect(at(x, y)).toBe(line);
    // 左上到右下的對角線：中心與四分之一處。
    for (const [x, y] of [[200, 100], [100, 50], [300, 150]] as const) expect(at(x, y)).toBe(line);
    // 另一條對角線上的點是底色。
    expect(at(100, 150)).toBe(background);
  });
});

describe("seed 來源：只有尺寸檔的圖照尺寸產", () => {
  let seed: string;
  let shots: string;

  beforeAll(() => {
    seed = mkdtempSync(join(tmpdir(), "seed-png-"));
    shots = join(seed, "evidence", "pr-7", "shots");
    mkdirSync(shots, { recursive: true });
    writeFileSync(join(shots, "wide.png.size.json"), JSON.stringify({ width: 320, height: 180 }));
    writeFileSync(join(shots, "real.png"), Buffer.from([1, 2, 3]));
    writeFileSync(join(shots, "real.png.size.json"), JSON.stringify({ width: 320, height: 180 }));
    // 證據資料夾外面的尺寸檔：路徑含 .. 也讀不到它。
    writeFileSync(join(seed, "outside.png.size.json"), JSON.stringify({ width: 10, height: 10 }));
  });

  afterAll(() => rmSync(seed, { recursive: true, force: true }));

  it("只有尺寸檔：readEvidence 回那個寬高的 PNG", async () => {
    const blob = await createSeedSource(seed).readEvidence(7, "shots/wide.png");
    expect(blob?.name).toBe("wide.png");
    expect([...blob!.data.subarray(0, 8)]).toEqual(SIGNATURE);
    expect(size(blob!.data)).toEqual([320, 180]);
  });

  it("listEvidence 列出圖名與大小，沒有 .size.json；同名的圖檔在就只列圖檔", async () => {
    const src = createSeedSource(seed);
    const files = await src.listEvidence(7);
    expect(files).toEqual([
      { name: "shots/real.png", size: 3 },
      { name: "shots/wide.png", size: (await src.readEvidence(7, "shots/wide.png"))!.data.length },
    ]);
  });

  it("有實際圖檔時回原檔", async () => {
    const blob = await createSeedSource(seed).readEvidence(7, "shots/real.png");
    expect([...blob!.data]).toEqual([1, 2, 3]);
  });

  it("圖檔與尺寸檔都沒有、或路徑含 ..：讀不到", async () => {
    const src = createSeedSource(seed);
    expect(await src.readEvidence(7, "shots/none.png")).toBeUndefined();
    expect(await src.readEvidence(7, "../../outside.png")).toBeUndefined();
    expect(await src.readEvidence(7, "shots/../shots/wide.png")).toBeUndefined();
  });
});
