import { readFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { TestShell } from "../testing.tsx";
import { DecisionLayout } from "./DecisionLayout.tsx";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const render = (el: ReactNode): string => renderToStaticMarkup(<TestShell>{el}</TestShell>);
const css = readFileSync(join(ROOT, "src/web/styles.css"), "utf8");

describe("DecisionLayout 元件", () => {
  it("DOM 順序是右、左、中", () => {
    const html = render(<DecisionLayout left={<i>L</i>} middle={<i>M</i>} right={<i>R</i>} />);
    expect(html.indexOf(">R<")).toBeLessThan(html.indexOf(">L<"));
    expect(html.indexOf(">L<")).toBeLessThan(html.indexOf(">M<"));
  });
  it("右欄 Now 下面有空的 data-slot=alert", () => {
    const html = render(<DecisionLayout left={null} middle={null} right={<i>R</i>} />);
    expect(html).toMatch(/<div[^>]*data-slot="alert"[^>]*><\/div>/);
  });
  it("alert 放進 data-slot=alert，在右欄內容之後", () => {
    const html = render(<DecisionLayout left={null} middle={null} right={<i>R</i>} alert={<b>A</b>} />);
    expect(html).toMatch(/<div[^>]*data-slot="alert"[^>]*><b>A<\/b><\/div>/);
    expect(html.indexOf(">R<")).toBeLessThan(html.indexOf(">A<"));
  });
  it("alert 是 null 時 slot 仍是空的", () => {
    const html = render(<DecisionLayout left={null} middle={null} right={<i>R</i>} alert={null} />);
    expect(html).toMatch(/<div[^>]*data-slot="alert"[^>]*><\/div>/);
  });
  it("styles.css：三欄、用 grid-template-areas 排回、右欄 sticky、左欄限高自己捲、窄時堆疊", () => {
    expect(css).toMatch(/\.decision-layout\s*\{[^}]*grid-template-areas:\s*"left middle right"/);
    expect(css).toMatch(/\.decision-right\s*\{[^}]*position:\s*sticky/);
    // 右欄不能比視窗高：寬時限高自己捲，窄時也限高，核准按鈕才不會被推到視窗外。
    expect(css).toMatch(/\.decision-right\s*\{[^}]*max-height:\s*calc\(100vh[^}]*overflow-y:\s*auto/);
    expect(css).toMatch(/@media[^{]*max-width[^{]*\{[^@]*\.decision-right\s*\{[^}]*max-height:\s*70vh/);
    expect(css).toMatch(/\.decision-left\s*\{[^}]*max-height[^}]*overflow-y:\s*auto/);
    expect(css).toMatch(/@media[^{]*max-width[^{]*\{[^@]*\.decision-layout\s*\{[^}]*grid-template-areas:\s*"right"\s*"left"\s*"middle"/);
    expect(css).toMatch(/\.decision-slot-alert:empty\s*\{[^}]*display:\s*none/);
  });
  it("styles.css：右欄按鈕與內層 label 不被固定高度裁掉", () => {
    expect(css).toMatch(/\.decision-right button[^{]*\{[^}]*--button-height:\s*auto[^}]*min-height:/);
    expect(css).toMatch(/\.decision-right button[^{]*\{[^}]*height:\s*auto/);
    for (const part of ["inner", "label"]) {
      const re = new RegExp(`\\.decision-right \\.mantine-Button-${part}[^{]*\\{[^}]*\\}`);
      const rule = css.match(re)?.[0] ?? "";
      expect(rule, part).toMatch(/height:\s*auto/);
      expect(rule, part).toMatch(/overflow:\s*visible/);
      expect(rule, part).toMatch(/white-space:\s*normal/);
    }
  });
  it("styles.css：三欄 min-width: 0、證據圖片不超欄、右欄按鈕換行、commit 單行、左欄卡片有間距", () => {
    for (const col of ["left", "middle", "right"]) {
      expect(css).toMatch(new RegExp(`\\.decision-${col}\\s*\\{[^}]*min-width:\\s*0`));
    }
    expect(css).toMatch(/\.text img,\s*\.text video\s*\{[^}]*max-width:\s*100%[^}]*height:\s*auto/);
    expect(css).toMatch(/\.decision-right button[^{]*\{[^}]*white-space:\s*normal/);
    expect(css).toMatch(/\.commit-line\s*\{[^}]*white-space:\s*nowrap[^}]*text-overflow:\s*ellipsis/);
    expect(css).toMatch(/\.decision-left > \* \+ \*\s*\{[^}]*margin-top:\s*16px/);
  });
});
