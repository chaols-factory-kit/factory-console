import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const css = readFileSync(new URL("../styles.css", import.meta.url), "utf8");

const rules: Array<{ selectors: string[]; body: string }> = [];
for (const m of css.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
  rules.push({ selectors: m[1]!.split(",").map((s) => s.trim()), body: m[2]! });
}
const bodyOf = (selector: string): string =>
  rules
    .filter((r) => r.selectors.includes(selector))
    .map((r) => r.body)
    .join("\n");

describe("右欄外框與捲動", () => {
  it("右欄不 sticky、不限高、不捲", () => {
    const body = bodyOf(".three-col-right");
    expect(body).not.toMatch(/position:\s*sticky/);
    expect(body).not.toMatch(/max-height/);
    expect(body).not.toMatch(/overflow/);
  });

  it("左欄仍 sticky 並自己捲", () => {
    const body = bodyOf(".three-col-left");
    expect(body).toMatch(/position:\s*sticky/);
    expect(body).toMatch(/overflow-y:\s*auto/);
  });

  it("抽屜可捲，寬度不變", () => {
    const body = bodyOf('.three-col-right[data-block="info-rail"][data-open="true"]');
    expect(body).toMatch(/overflow-y:\s*auto/);
    expect(body).toMatch(/width:\s*min\(320px,\s*90vw\)/);
  });

  it("第三欄仍是 300px", () => {
    expect(bodyOf(".three-col-body")).toMatch(/grid-template-columns:\s*220px minmax\(0, 1fr\) 300px/);
  });

  it("區塊標題 12px、600、淡色", () => {
    const body = bodyOf(".info-title");
    expect(body).toMatch(/font-size:\s*12px/);
    expect(body).toMatch(/font-weight:\s*600/);
    expect(body).toMatch(/color:\s*var\(--mantine-color-dimmed\)/);
  });

  it("文字三層與換行的 class", () => {
    expect(bodyOf(".info-rail")).toMatch(/overflow-wrap:\s*anywhere/);
    expect(bodyOf(".info-rail")).toMatch(/min-width:\s*0/);
    expect(bodyOf(".info-one")).toMatch(/white-space:\s*nowrap/);
    expect(bodyOf(".info-one")).toMatch(/text-overflow:\s*ellipsis/);
    expect(bodyOf(".info-two")).toMatch(/-webkit-line-clamp:\s*2/);
    expect(bodyOf(".info-nowrap")).toMatch(/tabular-nums/);
    expect(bodyOf(".info-bold")).toMatch(/font-size:\s*14px/);
    expect(bodyOf(".info-bold")).toMatch(/font-weight:\s*600/);
    expect(bodyOf(".info-muted")).toMatch(/color:\s*var\(--mantine-color-dimmed\)/);
    for (const s of [".info-rail", ".info-muted", ".info-bold", ".info-one", ".info-two", ".info-nowrap"]) {
      expect(bodyOf(s)).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
    }
  });

  it("卡住是紅色左框、被擋住是橘色左框，標題一行加刪節號", () => {
    expect(bodyOf('.info-note[data-note="stuck"]')).toMatch(/border-left:[^;]*red/);
    expect(bodyOf('.info-note[data-note="blocked"]')).toMatch(/border-left:[^;]*orange/);
    expect(bodyOf(".info-note .info-one")).toMatch(/white-space:\s*nowrap/);
    expect(bodyOf(".info-note .info-one")).toMatch(/text-overflow:\s*ellipsis/);
  });

  it("區塊之間只有上緣一條細線，不畫框", () => {
    const body = bodyOf(".info-rail > section + section");
    expect(body).toMatch(/border-top:/);
    expect(body).not.toMatch(/(^|[;\s])border:/);
  });
});
