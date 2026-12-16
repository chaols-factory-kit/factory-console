import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// 舊名詞不能回來：`src` 底下沒有任何檔案寫那個舊的頁名。
// 字用拼的，這個檔案自己才不會被掃到。
const OLD = "規格" + "書";
const SRC = join(__dirname, "..", "..");

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(join(dir, e.name)) : /\.(?:ts|tsx|css|html)$/.test(e.name) ? [join(dir, e.name)] : [],
  );
}

describe("名詞", () => {
  it("src 底下沒有舊的頁名", () => {
    const hits = files(SRC).filter((f) => readFileSync(f, "utf8").includes(OLD));
    expect(hits).toEqual([]);
  });
});
