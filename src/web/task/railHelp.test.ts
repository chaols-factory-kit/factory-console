import { describe, expect, it } from "vitest";
import { KIND_NAME } from "../../shared/kind-name.ts";
import { SEVERITY, SEVERITY_LEVELS } from "../../shared/severity.ts";
import { HANDLING_NAME } from "../state/AutoMark.tsx";
import { RAIL_HELP, type RailHelpKey } from "./railHelp.ts";

const KEYS: RailHelpKey[] = ["sev", "kind", "who", "pr", "ci"];
const names = (k: RailHelpKey) => RAIL_HELP[k].v.map((x) => x.name);

describe("RAIL_HELP", () => {
  it("五個 key 都有一句說明與至少一個值", () => {
    expect(Object.keys(RAIL_HELP).sort()).toEqual([...KEYS].sort());
    for (const k of KEYS) {
      expect(RAIL_HELP[k].p.length).toBeGreaterThan(0);
      expect(RAIL_HELP[k].v.length).toBeGreaterThan(0);
      for (const v of RAIL_HELP[k].v) expect(v.means.length).toBeGreaterThan(0);
    }
  });
  it("等級的值名與 SEVERITY 一致，順序由低到高", () => {
    expect(names("sev")).toEqual(SEVERITY_LEVELS.map((l) => SEVERITY[l].name));
  });
  it("類型的值名與 KIND_NAME 一致", () => {
    expect(names("kind")).toEqual(Object.values(KIND_NAME));
  });
  it("誰處理的值名與 HANDLING_NAME 一致", () => {
    expect(names("who")).toEqual(Object.values(HANDLING_NAME));
  });
  it("PR 與 CI 的值名照現有狀態名", () => {
    expect(names("pr")).toEqual(["開著", "已合併", "已關掉"]);
    expect(names("ci")).toEqual(["通過", "失敗", "跑著", "沒有"]);
  });
  it("任何說明都不含小標字樣", () => {
    const all = JSON.stringify(RAIL_HELP);
    expect(all).not.toContain("簡短說明");
    expect(all).not.toContain("可能的值");
  });
});
