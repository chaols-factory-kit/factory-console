// 全站守門：src/web/ 底下呼叫 sendAction( 的非測試檔，都要走 useSend 並帶 meta，或在允許清單裡。
// 新增一個直接送出而沒有 meta 的檔案，這支測試會紅。
import { readFileSync, readdirSync } from "node:fs";
import { join, relative, resolve, sep } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = resolve(__dirname, "..");

// 不走 useSend 的檔案。每一個都要寫理由。
export const ALLOW: Record<string, string> = {
  "api.ts": "sendAction 本身與標註的底層呼叫",
};

function walk(dir: string): string[] {
  const out: string[] = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) out.push(...walk(p));
    else if (/\.tsx?$/.test(e.name) && !/\.test\.tsx?$/.test(e.name)) out.push(p);
  }
  return out;
}

export function offenders(files: Record<string, string>): string[] {
  const bad: string[] = [];
  for (const [rel, src] of Object.entries(files)) {
    if (!/\bsendAction\(/.test(src) || rel in ALLOW) continue;
    // meta 必填：要用 useSend，而且帶 actionKey 與 label。
    if (!/\buseSend\(/.test(src) || !/actionKey/.test(src) || !/label:/.test(src)) bad.push(rel);
  }
  return bad;
}

describe("送出點都帶 meta", () => {
  it("src/web 底下呼叫 sendAction( 的檔案都用 useSend 並帶 meta", () => {
    const files: Record<string, string> = {};
    for (const f of walk(ROOT)) files[relative(ROOT, f).split(sep).join("/")] = readFileSync(f, "utf8");
    expect(offenders(files)).toEqual([]);
  });

  it("新增一個直接呼叫 sendAction 而沒有 meta 的檔案會紅", () => {
    expect(offenders({ "new/Bad.tsx": 'import { sendAction } from "../api.ts";\nvoid sendAction("/x", {});' })).toEqual(["new/Bad.tsx"]);
    expect(offenders({ "new/AlsoBad.tsx": 'sendAction("/x", {}); useSend(undefined, {});' })).toEqual(["new/AlsoBad.tsx"]);
  });

  it("有 useSend 與 meta 的過得去", () => {
    const ok = 'useSend(undefined, { task: 1, actionKey: "1:x", label: "x" }); sendAction("/x", {});';
    expect(offenders({ "new/Good.tsx": ok })).toEqual([]);
  });

  it("手機六個檔案不再自己呼叫 sendAction", () => {
    for (const f of ["MobileAnswer", "MobileNewTask", "MobileReview", "MobileStepBack", "MobileVerify"]) {
      const src = readFileSync(join(ROOT, "mobile", `${f}.tsx`), "utf8");
      expect(src, f).not.toMatch(/\bsendAction\(/);
      expect(src, f).toMatch(/useSend\(/);
    }
  });
});
