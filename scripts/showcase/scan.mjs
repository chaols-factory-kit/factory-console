// 整份掃描：機密（check-secrets.mjs 的 scanDir，不改該檔）加本機位址。
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { scanDir } from "../check-secrets.mjs";

// 本機位址：127.0.0.1、localhost、/home/<使用者名稱>。
// /home/ 後面要緊接英數或底線，再接英數、.、_、-。搜尋指令文字裡的 `/home/"` 不算。
// 例外只有一個：相依套件（檔案網址轉路徑）的錯誤訊息文字 `"localhost" or empty`，它不是位址。
// 要掃出 `http://localhost:4870` 這類真的位址，所以例外只吃那一句，不吃整個詞。
export const LOCAL_ADDRESS = /127\.0\.0\.1|localhost|\/home\/[A-Za-z0-9_][A-Za-z0-9._-]*/g;
export const KNOWN_LIBRARY_TEXT = '"localhost" or empty';

function listFiles(dir) {
  const out = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...listFiles(p));
    else if (e.isFile()) out.push(p);
  }
  return out;
}

// 回 [{ file, kind: "address", match }]。match 只給測試與種類判斷用，日誌不寫它。
export function scanAddresses(dir) {
  const hits = [];
  for (const file of listFiles(dir)) {
    const text = readFileSync(file, "latin1");
    for (const m of text.matchAll(LOCAL_ADDRESS)) {
      const around = text.slice(Math.max(0, m.index - 1), m.index + m[0].length + 10);
      if (m[0] === "localhost" && around.startsWith(KNOWN_LIBRARY_TEXT)) continue;
      hits.push({ file, kind: "address", match: m[0] });
    }
  }
  return hits;
}

export function scanSnapshot(dir) {
  const hits = [...scanDir(dir), ...scanAddresses(dir)];
  return { ok: hits.length === 0, hits };
}

// 日誌只寫種類（機密寫前綴前 4 字）與檔，不寫命中的內容（Req 3.3）。
export function describeHits(hits, dir) {
  return hits.map((h) =>
    h.kind === "address"
      ? `位址掃描命中，檔 ${relative(dir, h.file)}`
      : `機密掃描命中，前綴 ${h.prefix}，檔 ${relative(dir, h.file)}`,
  );
}
