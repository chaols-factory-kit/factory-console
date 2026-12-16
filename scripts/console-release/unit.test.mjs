import { describe, expect, it } from "vitest";
import { renderUnit, unitName } from "./unit.mjs";

describe("renderUnit", () => {
  const root = "/srv/data/factory-console-orca-abc123";
  const text = renderUnit({ id: "orca-abc123", root, nodePath: "/usr/bin/node", home: "/home/someone" });

  it("含該有的欄位", () => {
    expect(text).toContain(`CONSOLE_CONFIG=${root}/console.config.json`);
    expect(text).toContain(`WorkingDirectory=${root}/current`);
    expect(text).toContain("Restart=on-failure");
    expect(text).toContain("ExecStart=/usr/bin/node dist/server/main.js");
    expect(text).toContain("WantedBy=default.target");
  });
  it("不寫 User=", () => {
    expect(text).not.toMatch(/^User=/m);
  });
  it("在家目錄底下的路徑寫成 %h，不出現家目錄與使用者名稱", () => {
    const t = renderUnit({
      id: "x-1",
      root: "/home/someone/.local/share/factory-console-x-1",
      nodePath: "/home/someone/.nvm/node",
      home: "/home/someone",
    });
    expect(t).toContain("WorkingDirectory=%h/.local/share/factory-console-x-1/current");
    expect(t).toContain("CONSOLE_CONFIG=%h/.local/share/factory-console-x-1/console.config.json");
    expect(t).toContain("ExecStart=%h/.nvm/node dist/server/main.js");
    expect(t).not.toContain("someone");
  });
  it("家目錄只是前綴相同的別個目錄時不誤換", () => {
    const t = renderUnit({ id: "x", root: "/home/someone2/r", nodePath: "/usr/bin/node", home: "/home/someone" });
    expect(t).toContain("WorkingDirectory=/home/someone2/r/current");
  });
  it("沒有密鑰", () => {
    expect(text).not.toMatch(/token|secret|password/i);
  });
  it("服務名稱含識別", () => {
    expect(unitName("orca-abc123")).toBe("factory-console-orca-abc123.service");
  });
});
