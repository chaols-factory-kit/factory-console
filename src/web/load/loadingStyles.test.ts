import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const css = readFileSync(join(import.meta.dirname, "..", "styles.css"), "utf8");

// 取出選擇器完全等於 selector 的那一條規則的內文。
function block(selector: string): string {
  const re = /([^{}]+)\{([^{}]*)\}/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(css)) !== null) {
    const sels = m[1]!.split(",").map((s) => s.trim());
    if (sels.includes(selector)) return m[2]!;
  }
  return "";
}

describe("名詞提示樣式（4.2）", () => {
  it("prefers-reduced-motion 的規則把倒數條的動畫關掉", () => {
    const m = /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?\})\s*\}/.exec(css);
    expect(m, "styles.css 沒有 prefers-reduced-motion 的規則").not.toBeNull();
    expect(m![1]).toMatch(/\.tip \.count > i[^{]*\{[^}]*animation:\s*none;/);
  });

  it("停住時倒數條 animation-play-state: paused", () => {
    expect(block(".loading-screen .tip.held .count > i")).toMatch(/animation-play-state:\s*paused;/);
  });
});

describe("圓形讀取占位不變橢圓", () => {
  it(".skel.round 的圓角用 9999px，不用百分比", () => {
    const b = block(".skel.round");
    expect(b).toMatch(/border-radius:\s*9999px;/);
    expect(b).not.toMatch(/border-radius:[^;]*%/);
  });
});

describe("讀取畫面展開後不跑版（3.3）", () => {
  it("列表容器有 max-height 與 overflow: auto", () => {
    const b = block(".loading-screen .load-list");
    expect(b).toMatch(/max-height:\s*[^;]+;/);
    expect(b).toMatch(/overflow:\s*auto;/);
  });

  it("名稱與原因 overflow-wrap: anywhere", () => {
    expect(block(".loading-screen .name")).toMatch(/overflow-wrap:\s*anywhere;/);
    expect(block(".loading-screen .why")).toMatch(/overflow-wrap:\s*anywhere;/);
  });

  it("原因那一格另有 max-height 與 overflow: auto", () => {
    const b = block(".loading-screen .why");
    expect(b).toMatch(/max-height:\s*[^;]+;/);
    expect(b).toMatch(/overflow:\s*auto;/);
  });

  it("flex 與 grid 容器的子項有 min-width: 0", () => {
    expect(block(".loading-screen .load-box")).toMatch(/min-width:\s*0;/);
    expect(block(".loading-screen .now")).toMatch(/display:\s*flex;/);
    expect(block(".loading-screen .now .sub")).toMatch(/min-width:\s*0;/);
    expect(block(".loading-screen .load-row")).toMatch(/minmax\(0,\s*1fr\)/);
  });
});
