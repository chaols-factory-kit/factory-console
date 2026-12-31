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
  it("seed-update-log=fail 放行", () => {
    expect(updateLogUrl("?seed-update-log=fail")).toBe("/api/update-log?seed-update-log=fail");
  });
  it("seed-update-log-slow 只放行整數，可與 seed-update-log 並存", () => {
    expect(updateLogUrl("?seed-update-log-slow=8000")).toBe("/api/update-log?seed-update-log-slow=8000");
    expect(updateLogUrl("?seed-update-log-slow=3000&seed-update-log=fail")).toBe("/api/update-log?seed-update-log=fail&seed-update-log-slow=3000");
    expect(updateLogUrl("?seed-update-log-slow=abc")).toBe("/api/update-log");
    expect(updateLogUrl("?seed-update-log-slow=1%261")).toBe("/api/update-log");
  });
});
