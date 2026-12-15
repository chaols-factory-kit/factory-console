import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { createSeedSource } from "../source/seed.ts";
import { listPlans, pickPlans } from "./plans.ts";

const SEED = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "seed");
const f = (path: string) => ({ path, content: "<p>x</p>" });

describe("pickPlans", () => {
  it("只挑 specs/<feature>/ui/<name>.html", () => {
    const got = pickPlans([
      f("specs/a/ui/one.html"),
      f("specs/a/ui/two.html"),
      f("specs/a/ui/ref/x.html"),
      f("specs/a/ui/note.md"),
      f("specs/a/ui/shot.png"),
      f("specs/a/requirements.md"),
      f("specs/a/feedback/20260101-000000/x.html"),
      f("specs/a/ui/.html"),
      f("specs/a/ui/sp ace.html"),
      f("docs/ui/one.html"),
    ]);
    expect(got.map((p) => `${p.feature}/${p.name}`)).toEqual(["a/one.html", "a/two.html"]);
  });
  it("可以只挑一個 feature", () => {
    const files = [f("specs/a/ui/one.html"), f("specs/b/ui/two.html")];
    expect(pickPlans(files, "b").map((p) => p.name)).toEqual(["two.html"]);
    expect(pickPlans(files, "c")).toEqual([]);
  });
  it("沒有 .html 就是空清單", () => {
    expect(pickPlans([f("specs/a/ui/x.png")], "a")).toEqual([]);
  });
});

describe("seed 來源", () => {
  it("plan-demo 列出那兩個檔", async () => {
    const plans = await listPlans(createSeedSource(SEED), "plan-demo");
    expect(plans.map((p) => p.name)).toEqual(["blank.html", "long-text.html"]);
  });
  it("listSpecFiles 只讀一次", async () => {
    const src = createSeedSource(SEED);
    let n = 0;
    const counted = { ...src, listSpecFiles: (...a: Parameters<typeof src.listSpecFiles>) => (n++, src.listSpecFiles(...a)) };
    await listPlans(counted, "plan-demo");
    expect(n).toBe(1);
  });
});
