import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CHIP_KIND, chipKind, type ChipKind } from "./chipKind.ts";

const css = readFileSync(join(import.meta.dirname, "../styles.css"), "utf8");
const light = /\n:root \{([^}]*)\}/.exec(css)?.[1] ?? "";
const dark = /\n:root\[data-mantine-color-scheme="dark"\] \{([^}]*)\}/.exec(css)?.[1] ?? "";

describe("chipKind", () => {
  it("十五個框名各對到設計 6.1 的種類", () => {
    const want: Record<string, ChipKind> = {
      待補充: "wait", 待裁決: "wait", 規格關卡: "wait", 審查關卡: "wait", 驗證關卡: "wait", 工廠外迴圈: "wait",
      分辨: "station", 規格: "station", 實作: "station", 審查: "station", 驗證: "station", 上線: "station", 監控: "station",
      異常: "error",
      不處理: "off",
    };
    expect(Object.keys(CHIP_KIND).sort()).toEqual(Object.keys(want).sort());
    expect(Object.keys(CHIP_KIND)).toHaveLength(15);
    for (const [box, kind] of Object.entries(want)) expect(chipKind(box as keyof typeof CHIP_KIND), box).toBe(kind);
  });
});

// 底／框／字，照 docs/design/chip-colors/README.md 的色碼表。
const LIGHT: Record<ChipKind, [string, string, string]> = {
  wait: ["#f3f0ff", "#d0bfff", "#5f3dc4"],
  station: ["#e7f5ff", "#a5d8ff", "#1864ab"],
  queue: ["#f1f3f5", "#dee2e6", "#495057"],
  error: ["#fff5f5", "#ffc9c9", "#c92a2a"],
  off: ["transparent", "#adb5bd", "#868e96"],
};
const DARK: Record<ChipKind, [string, string, string]> = {
  wait: ["#251d3d", "#5f3dc4", "#d0bfff"],
  station: ["#1b2a3a", "#1971c2", "#a5d8ff"],
  queue: ["#2c2e33", "#495057", "#ced4da"],
  error: ["#3a1f1f", "#c92a2a", "#ffa8a8"],
  off: ["transparent", "#5c5f66", "#909296"],
};

describe("標籤色碼", () => {
  for (const [name, block, table] of [["亮色", light, LIGHT], ["深色", dark, DARK]] as const) {
    it(`${name}：五種種類的底、框、字等於色碼表`, () => {
      for (const kind of Object.keys(table) as ChipKind[]) {
        const [bg, line, fg] = table[kind];
        expect(block, `${kind} bg`).toMatch(new RegExp(`--chip-${kind}-bg:\\s*${bg};`));
        expect(block, `${kind} line`).toMatch(new RegExp(`--chip-${kind}-line:\\s*${line};`));
        expect(block, `${kind} fg`).toMatch(new RegExp(`--chip-${kind}-fg:\\s*${fg};`));
      }
    });
  }
  it("不處理是虛線框，其他種類不是", () => {
    expect(/\n\.chip\[data-kind="off"\] \{([^}]*)\}/.exec(css)?.[1] ?? "").toMatch(/border-style:\s*dashed/);
    for (const k of ["wait", "station", "queue", "error"]) {
      expect(/\n\.chip\[data-kind="(?:wait|station|queue|error)"\] \{([^}]*)\}/.exec(css)?.[1] ?? "", k).not.toMatch(/dashed/);
    }
  });
  it(".chip 沒有 data-kind 時仍用原本的灰", () => {
    const rule = /\n\.chip \{([^}]*)\}/.exec(css)?.[1] ?? "";
    expect(rule).toMatch(/var\(--bell-chip\)/);
  });
});
