import { describe, expect, it } from "vitest";
import { createSeedRefreshing } from "./seed-refreshing.ts";

describe("createSeedRefreshing", () => {
  it("第一次回真，4 秒內仍真，4 秒後回假", () => {
    let t = 1_000_000;
    const f = createSeedRefreshing(() => t);
    expect(f()).toBe(true);
    t += 2000;
    expect(f()).toBe(true);
    t += 1999;
    expect(f()).toBe(true);
    t += 2;
    expect(f()).toBe(false);
  });

  it("與上一次相隔超過 6 秒，當成重新開頁，再回真", () => {
    let t = 0;
    const f = createSeedRefreshing(() => t);
    expect(f()).toBe(true);
    t += 4500;
    expect(f()).toBe(false);
    t += 6001;
    expect(f()).toBe(true);
    t += 2000;
    expect(f()).toBe(true);
  });

  it("相隔不超過 6 秒時不重算", () => {
    let t = 0;
    const f = createSeedRefreshing(() => t);
    f();
    t += 5000;
    expect(f()).toBe(false);
    t += 5000;
    expect(f()).toBe(false);
  });
});
