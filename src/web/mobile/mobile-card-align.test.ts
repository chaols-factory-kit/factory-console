import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

// 手機版產線頁的任務卡文字靠左。
// 通則 `.m-shell a` 把每個連結設成 align-items: center；任務卡本身是連結又是直欄，裡面每一行就被水平置中。
// 所以任務卡要用比它更高的選擇器把交叉軸改回 stretch，本來靠右的（等待時間）由 margin-left: auto 自己靠右，不受影響。
const css = readFileSync(join(import.meta.dirname, "mobile.css"), "utf8");

function ruleOf(selector: string): string | null {
  const re = new RegExp(`(?:^|\\n|,\\s*)${selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*(?:,[^{]*)?\\{([^}]*)\\}`);
  return re.exec(css)?.[1] ?? null;
}

describe("手機版任務卡文字靠左", () => {
  it.each([".m-shell .map-card", ".m-shell .mc-main"])("%s 的交叉軸不是置中", (selector) => {
    const body = ruleOf(selector);
    expect(body).not.toBeNull();
    expect(body).toMatch(/align-items:\s*stretch;/);
    expect(body).not.toMatch(/text-align:\s*center/);
  });
});
