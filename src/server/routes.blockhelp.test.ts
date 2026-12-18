import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";

const PORT = 4871;
const HOST = `127.0.0.1:${PORT}`;

// 區塊說明改成建置時打包，API 已拿掉。
describe("/api/block-help", () => {
  it("請求得到 404", async () => {
    const app = createApp({
      port: PORT,
      repo: "a/b",
      source: "seed",
      hasCredential: () => false,
      webRoot: "/nonexistent",
      glossaryDir: ".",
    });
    const res = await app.request("/api/block-help", { headers: { Host: HOST } });
    expect(res.status).toBe(404);
  });
});
