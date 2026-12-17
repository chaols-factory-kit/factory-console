import { readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { parseRoute } from "../route.ts";
import { redirectTarget } from "./SpecRedirect.tsx";

const shipped = [
  { issue: 5, spec: "done-one" },
  { issue: 6, spec: null },
];

describe("舊網址 #/specs/<名稱> 導向", () => {
  it("來源任務還開著：規格站", () => {
    expect(redirectTarget("alpha", 9, [{ number: 9, state: "open" }], shipped)).toBe("#/task/9/spec");
  });

  it("已上線：那一則的規格頁", () => {
    expect(redirectTarget("done-one", 5, [{ number: 9, state: "open" }], shipped)).toBe("#/update-log/5");
  });

  it("任務清單帶著已關掉的任務：不當成還開著，導到更新日誌那一則", () => {
    expect(redirectTarget("done-one", 5, [{ number: 5, state: "closed" }], shipped)).toBe("#/update-log/5");
    expect(redirectTarget("alpha", 9, [{ number: 9, state: "open" }], shipped)).toBe("#/task/9/spec");
  });

  it("找不到對應：更新日誌", () => {
    expect(redirectTarget("nope", null, [{ number: 9, state: "open" }], shipped)).toBe("#/update-log");
    expect(redirectTarget("alpha", 9, [], shipped)).toBe("#/update-log");
  });

  it("路由仍解成 spec，由 SpecRedirect 處理", () => {
    expect(parseRoute("#/specs/alpha")).toEqual({ page: "spec", name: "alpha" });
  });

  it("手機的 #/m/spec 與 #/m/specs 路由仍解得出", () => {
    expect(parseRoute("#/m/spec/alpha")).toEqual({ page: "m-spec", name: "alpha" });
    expect(parseRoute("#/m/specs/alpha")).toEqual({ page: "m-spec-view", name: "alpha" });
    expect(parseRoute("#/m/specs")).toEqual({ page: "m-specs" });
  });
});

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    if (statSync(p).isDirectory()) return sources(p);
    return /\.(ts|tsx)$/.test(n) && !/\.test\.tsx?$/.test(n) ? [p] : [];
  });
}

describe("全站沒有舊頁", () => {
  const web = resolve(import.meta.dirname, "..");
  const files = sources(web);

  it("沒有指向 #/specs/<名稱> 的連結（手機的 #/m/specs 不算）", () => {
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      const bad = src.split("\n").filter((l) => /["'`]#\/specs\/./.test(l));
      expect(bad, f).toEqual([]);
    }
  });

  it("沒有編輯規格文件的元件", () => {
    const names = files.map((f) => f.split("/").pop());
    expect(names).not.toContain("SpecEditor.tsx");
    expect(names).not.toContain("SpecPage.tsx");
  });
});
