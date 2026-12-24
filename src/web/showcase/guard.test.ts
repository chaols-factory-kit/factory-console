// 3.2：grep 式測試。直接發寫入請求的檔案，一定要檢查展示版旗標。
// 新增一個會送 POST 的元件卻忘了旗標，這裡會紅。
import { readdirSync, readFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { describe, expect, it } from "vitest";

const WEB = resolve(import.meta.dirname, "..");

function sources(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...sources(p));
    else if (/\.(ts|tsx)$/.test(e.name) && !/\.test\.(ts|tsx)$/.test(e.name) && !e.name.endsWith(".d.ts")) out.push(p);
  }
  return out;
}

// 定義 sendAction 的地方不算，它被呼叫的地方才算。展示版的 shim 另外擋非 GET。
const DEFINES = new Set(["api.ts"]);
const WRITES = /sendAction\(|method:\s*["'](POST|PUT|PATCH|DELETE)["']/;

describe("展示版：寫入的地方都有旗標檢查", () => {
  const files = sources(WEB).filter((f) => !f.startsWith(join(WEB, "showcase")));

  it("找得到要檢查的檔案（測試自己沒有空轉）", () => {
    const writers = files.filter((f) => !DEFINES.has(relative(WEB, f)) && WRITES.test(readFileSync(f, "utf8")));
    // 送出點都換成共用的 hook 之後，直接呼叫 sendAction 的檔案只剩 6 個。只擋測試空轉，不擋每個檔案的旗標檢查。
    expect(writers.length).toBeGreaterThanOrEqual(5);
  });

  it("每一個會送 POST 的檔案都 import 了 SHOWCASE 並用它", () => {
    const missing: string[] = [];
    for (const f of files) {
      const rel = relative(WEB, f);
      if (DEFINES.has(rel)) continue;
      const text = readFileSync(f, "utf8");
      if (!WRITES.test(text)) continue;
      const imports = /import \{[^}]*\bSHOWCASE\b[^}]*\} from "[^"]*showcase\/flag\.ts"/.test(text);
      const uses = (text.match(/\bSHOWCASE\b/g) ?? []).length >= 2;
      if (!imports || !uses) missing.push(rel);
    }
    expect(missing).toEqual([]);
  });
});
