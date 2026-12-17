import { describe, expect, it } from "vitest";
import { updateLogUrl } from "./useUpdateLogFeed.ts";

describe("updateLogUrl", () => {
  it("沒帶參數，網址不變", () => {
    expect(updateLogUrl("")).toBe("/api/update-log");
    expect(updateLogUrl("?foo=bar")).toBe("/api/update-log");
  });
  it("seed-update-log=refreshing 放行", () => {
    expect(updateLogUrl("?seed-update-log=refreshing")).toBe("/api/update-log?seed-update-log=refreshing");
  });
  it("別的值丟掉", () => {
    expect(updateLogUrl("?seed-update-log=bogus")).toBe("/api/update-log");
  });
});
