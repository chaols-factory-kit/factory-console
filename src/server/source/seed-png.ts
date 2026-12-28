import { crc32, deflateSync } from "node:zlib";

// 照尺寸產一張灰階 PNG：四邊有框線，左上到右下有一條對角線。看得出比例與邊緣就好。
// 只給 seed.ts 用：預覽要比中間欄寬的圖，而工人寫不了二進位檔。

const SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const BACKGROUND = 0xd8;
const LINE = 0x40;

function chunk(type: string, data: Buffer): Buffer {
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([length, body, crc]);
}

export function seedPng(width: number, height: number): Uint8Array {
  // 線的粗細跟著圖走，縮小顯示時還看得到。
  const line = Math.max(2, Math.round(Math.min(width, height) / 150));
  // 每一列開頭多一個位元組是濾波方式，0 是不濾波。
  const stride = width + 1;
  const raw = Buffer.alloc(stride * height, BACKGROUND);
  const paint = (y: number, from: number, to: number): void => {
    raw.fill(LINE, y * stride + 1 + Math.max(from, 0), y * stride + 1 + Math.min(to, width));
  };
  const run = Math.max(width - 1, 1);
  const rise = Math.max(height - 1, 1);
  const reach = (line / 2) * Math.hypot(run, rise);
  for (let y = 0; y < height; y++) {
    raw[y * stride] = 0;
    if (y < line || y >= height - line) {
      paint(y, 0, width);
      continue;
    }
    paint(y, 0, line);
    paint(y, width - line, width);
    paint(y, Math.ceil((y * run - reach) / rise), Math.floor((y * run + reach) / rise) + 1);
  }

  const header = Buffer.alloc(13);
  header.writeUInt32BE(width, 0);
  header.writeUInt32BE(height, 4);
  header[8] = 8; // 位元深度
  header[9] = 0; // 灰階
  return new Uint8Array(Buffer.concat([SIGNATURE, chunk("IHDR", header), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}
