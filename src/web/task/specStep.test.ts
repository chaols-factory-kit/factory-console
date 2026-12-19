import { describe, expect, it } from "vitest";
import type { SpecFeature } from "../../shared/model.ts";
import { specDocStep, writingStep } from "./specStep.ts";

type G = { generated: boolean; approved: boolean };
const feature = (requirements: G, design: G, tasks: G): SpecFeature => ({
  name: "demo",
  issue: 1,
  spec_json: { sha: "s", content: JSON.stringify({ approvals: { requirements, design, tasks } }) },
  files: {},
});
const W: G = { generated: true, approved: false };
const A: G = { generated: true, approved: true };
const N: G = { generated: false, approved: false };

describe("規格舊網址與跟隨選哪一份", () => {
  it("網址：開等你核准的那一份", () => {
    expect(specDocStep(feature(A, W, N), "url")).toBe("spec-design");
  });
  it("網址：沒有等你核准的就開需求，不開正在寫的", () => {
    expect(specDocStep(feature(A, N, N), "url")).toBe("spec-requirements");
  });
  it("跟隨：開正在寫的那一份", () => {
    expect(specDocStep(feature(A, N, N), "follow")).toBe("spec-design");
  });
  it("跟隨：有等你核准的就開它", () => {
    expect(specDocStep(feature(W, N, N), "follow")).toBe("spec-requirements");
    expect(specDocStep(feature(A, A, W), "follow")).toBe("spec-tasks");
  });
  it("一份都沒寫、或規格還沒讀到：開需求", () => {
    expect(specDocStep(feature(N, N, N), "url")).toBe("spec-requirements");
    expect(specDocStep(feature(N, N, N), "follow")).toBe("spec-requirements");
    expect(specDocStep(null, "follow")).toBe("spec-requirements");
  });
  it("正在寫的那一份：第一份還沒寫好的；都寫好或讀不到是 null", () => {
    expect(writingStep(feature(A, N, N))).toBe("spec-design");
    expect(writingStep(feature(N, N, N))).toBe("spec-requirements");
    expect(writingStep(feature(A, A, A))).toBeNull();
    expect(writingStep(null)).toBeNull();
  });
});
