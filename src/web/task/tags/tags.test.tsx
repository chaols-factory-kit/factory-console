import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { deriveSeverity } from "../../../shared/severity.ts";
import { KindTag } from "./KindTag.tsx";
import { RouteTag } from "./RouteTag.tsx";
import { SeverityTag } from "./SeverityTag.tsx";
import { kindTag, routeTag } from "./tagTable.ts";

const html = (node: React.ReactElement) => renderToStaticMarkup(node);
const sev = (label: string) => deriveSeverity([label]);

describe("SeverityTag", () => {
  const cases = [
    ["fac-sev-normal", "normal", "一般", "tabler-icon-circle", "好撤銷 × 小範圍"],
    ["fac-sev-notice", "notice", "留意", "tabler-icon-eye", "好撤銷 × 大範圍"],
    ["fac-sev-important", "important", "重要", "tabler-icon-alert-triangle", "難撤銷 × 小範圍"],
    ["fac-sev-major", "major", "重大", "tabler-icon-alert-triangle-filled", "難撤銷 × 大範圍"],
  ] as const;
  for (const [label, level, name, icon, note] of cases) {
    it(`${name}：圖示、等級屬性、後面接字`, () => {
      const out = html(<SeverityTag severity={sev(label)} />);
      expect(out).toContain(`data-sev="${level}"`);
      expect(out).toContain(`${icon}"`);
      expect(out.indexOf("<svg")).toBeLessThan(out.indexOf(name));
      expect(out).toContain(name);
      expect(out).toContain(note);
      expect(out.indexOf(name)).toBeLessThan(out.indexOf(note));
    });
  }
  it("四個等級各自用對的顏色變數", () => {
    const css = readFileSync(join(import.meta.dirname, "../../styles.css"), "utf8");
    const rule = (lv: string) => new RegExp(`\\.tag-sev\\[data-sev="${lv}"\\] \\{([^}]*)\\}`).exec(css)?.[1] ?? "";
    expect(rule("normal")).toContain("--sev-sub");
    expect(rule("notice")).toContain("--sev-s1");
    expect(rule("important")).toContain("--sev-s2");
    expect(rule("major")).toContain("--sev-s3");
  });
  it("沒有等級：還沒分級，沒有圖示", () => {
    const out = html(<SeverityTag severity={deriveSeverity([])} />);
    expect(out).toContain("還沒分級");
    expect(out).not.toContain("<svg");
    expect(out).not.toContain("撤銷");
  });
  it("標籤互相矛盾：沒有圖示", () => {
    const out = html(<SeverityTag severity={deriveSeverity(["fac-sev-normal", "fac-sev-major"])} />);
    expect(out).toContain("標籤互相矛盾");
    expect(out).not.toContain("<svg");
  });
});

describe("KindTag 與 RouteTag", () => {
  it("類型標籤：圖示在字前面、灰色", () => {
    const tag = kindTag("feature");
    expect(tag).not.toBeNull();
    const out = html(<KindTag tag={tag!} />);
    expect(out).toContain("tabler-icon-sparkles");
    expect(out).toContain('data-kind="queue"');
    expect(out).toContain("新功能");
    expect(out).not.toContain("feature");
  });
  it("類型後的補充留著", () => {
    const out = html(<KindTag tag={kindTag("copy")!} note="（只改樣式）" />);
    expect(out).toContain("（只改樣式）");
  });
  it("路線標籤：退回是紫色，其他灰", () => {
    expect(html(<RouteTag tag={routeTag("退回")!} />)).toContain('data-kind="wait"');
    expect(html(<RouteTag tag={routeTag("退回")!} />)).toContain("tabler-icon-arrow-back-up");
    expect(html(<RouteTag tag={routeTag("簡單")!} />)).toContain('data-kind="queue"');
    expect(html(<RouteTag tag={routeTag("簡單")!} />)).toContain("tabler-icon-player-track-next");
    expect(html(<RouteTag tag={routeTag("複雜")!} />)).toContain("tabler-icon-route");
  });
});

describe("樣式", () => {
  const css = readFileSync(join(import.meta.dirname, "../../styles.css"), "utf8");
  const start = css.indexOf("/* 三種標籤");
  const added = start < 0 ? "" : css.slice(start);
  it("標籤不從中間斷開、一組不拆行", () => {
    expect(start).toBeGreaterThan(-1);
    expect(/\.tag-group \{[^}]*white-space:\s*nowrap/.test(added)).toBe(true);
  });
  it("新增的樣式與元件沒有寫死的色碼", () => {
    const files = ["SeverityTag.tsx", "KindTag.tsx", "RouteTag.tsx", "tagTable.ts"];
    const sources = [added, ...files.map((f) => readFileSync(join(import.meta.dirname, f), "utf8"))];
    for (const s of sources) {
      expect(s).not.toMatch(/#[0-9a-fA-F]{3,8}\b/);
      expect(s).not.toMatch(/\b(?:rgb|hsl)a?\(/);
    }
  });
});
