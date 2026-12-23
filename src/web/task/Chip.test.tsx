import { readFileSync } from "node:fs";
import { join } from "node:path";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BoxIcon, StateDispatchWait, StateParked } from "../icons/index.ts";
import { Icon } from "../icons/Icon.tsx";
import { Chip } from "./Chip.tsx";

const html = (node: React.ReactElement) => renderToStaticMarkup(node);

describe("Chip", () => {
  it("圖示在字前面", () => {
    const out = html(<Chip icon={BoxIcon.分辨} kind="station">分辨</Chip>);
    expect(out.indexOf("<svg")).toBeGreaterThan(-1);
    expect(out.indexOf("<svg")).toBeLessThan(out.indexOf("分辨"));
    expect(out).toContain('class="chip"');
  });
  it("輸出 data-kind", () => {
    for (const kind of ["wait", "station", "queue", "error", "off"] as const) {
      expect(html(<Chip icon={StateParked} kind={kind}>x</Chip>)).toContain(`data-kind="${kind}"`);
    }
  });
  it("圖示顏色是 currentColor：樣式沒有給圖示固定色", () => {
    const css = readFileSync(join(import.meta.dirname, "../styles.css"), "utf8");
    const rule = /\n\.chip svg \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/color:\s*currentColor/);
    expect(rule).not.toMatch(/(?:^|[;\s])(?:fill|stroke):\s*#/);
  });
  it("站名、格名、狀態標籤各一個都畫得出來", () => {
    expect(html(<Chip icon={BoxIcon.實作} kind="station">實作</Chip>)).toContain("實作");
    expect(html(<Chip icon={BoxIcon.待補充} kind="wait">待補充</Chip>)).toContain("待補充");
    expect(html(<Chip icon={StateParked} kind="wait">待開工</Chip>)).toContain("待開工");
    expect(html(<Chip icon={StateDispatchWait} kind="queue">待派工</Chip>)).toContain("待派工");
  });
  it("待開工是暫停、待派工是時鐘", () => {
    expect(html(<Icon of={StateParked} />)).toContain("tabler-icon-player-pause");
    expect(html(<Icon of={StateDispatchWait} />)).toContain("tabler-icon-clock");
  });
  it("樣式沒有設自己的字大小與行高：用 inherit", () => {
    const css = readFileSync(join(import.meta.dirname, "../styles.css"), "utf8");
    const rule = /\n\.chip \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/font-size:\s*inherit/);
    expect(rule).toMatch(/line-height:\s*inherit/);
    expect(rule).toMatch(/border-radius/);
    expect(rule).toMatch(/background/);
  });
  it("標籤是行內、沒有 vertical-align: middle", () => {
    const css = readFileSync(join(import.meta.dirname, "../styles.css"), "utf8");
    const rule = /\n\.chip \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/display:\s*inline;/);
    expect(rule).not.toMatch(/vertical-align:\s*middle/);
    expect(rule).toMatch(/box-decoration-break:\s*clone/);
  });
  it("標籤與動作清單用的顏色變數，在 :root 與暗色根元素都有值（不靠鈴鐺清單的範圍）", () => {
    const css = readFileSync(join(import.meta.dirname, "../styles.css"), "utf8");
    const light = /\n:root \{([^}]*)\}/.exec(css)?.[1] ?? "";
    const dark = /\n:root\[data-mantine-color-scheme="dark"\] \{([^}]*)\}/.exec(css)?.[1] ?? "";
    for (const v of ["--bell-line", "--bell-chip", "--bell-fg"]) {
      expect(light).toMatch(new RegExp(`${v}:\\s*#`));
      expect(dark).toMatch(new RegExp(`${v}:\\s*#`));
    }
  });
  it("按鈕寬 9em、不再 flex: 1", () => {
    const css = readFileSync(join(import.meta.dirname, "../styles.css"), "utf8");
    const rule = /\n\.triage-buttons > button \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/width:\s*9em/);
    expect(rule).not.toMatch(/flex:\s*1/);
  });
  it("圖示 1em", () => {
    const out = html(<Chip icon={StateParked} kind="wait">待開工</Chip>);
    expect(out).toMatch(/width="1em"/);
    expect(out).toMatch(/height="1em"/);
  });
  it("元件本身不帶行內字大小與行高", () => {
    const out = html(<Chip icon={StateParked} kind="wait">待開工</Chip>);
    expect(out).not.toContain("style=");
  });
});
