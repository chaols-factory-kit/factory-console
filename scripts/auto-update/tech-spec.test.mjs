import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const spec = readFileSync(new URL("../../docs/tech-spec.md", import.meta.url), "utf8");

function section(title) {
  const start = spec.indexOf(`## ${title}`);
  expect(start).toBeGreaterThanOrEqual(0);
  const rest = spec.slice(start + 3);
  const next = rest.search(/\n## /);
  return next === -1 ? rest : rest.slice(0, next);
}

describe("技術規格「部署」", () => {
  const deploy = section("部署");

  it("不再寫舊的指令", () => {
    expect(deploy).not.toContain("npm run build && npm start");
  });

  it("寫出服務與排程", () => {
    expect(deploy).toContain("factory-console");
    expect(deploy).toContain("factory-console-update");
    expect(deploy).toContain("auto-update");
  });

  it("寫出換版間隔與兩個狀態檔", () => {
    expect(deploy).toContain("換版間隔");
    expect(deploy).toContain("5 分鐘");
    expect(deploy).toContain("觸發檔");
    expect(deploy).toContain("state/queued");
    expect(deploy).toContain("排隊中");
    expect(deploy).toContain("state/last-swapped");
  });

  it("「確認上線」說明 queued 存在是排隊中，不是失敗", () => {
    const start = deploy.indexOf("### 確認上線");
    expect(start).toBeGreaterThanOrEqual(0);
    const sec = deploy.slice(start);
    expect(sec).toContain("queued");
    expect(sec).toContain("排隊中，不是失敗");
  });

  it("寫出觸發檔、狀態檔、四個欄位、.path、AUTO_UPDATE_FACTORY、deploy-wait.py", () => {
    for (const word of [
      ".factory/deploy/request",
      ".factory/deploy/status.json",
      "commit",
      "result",
      "tried",
      "at",
      ".path",
      "AUTO_UPDATE_FACTORY",
      "deploy-wait.py",
    ]) {
      expect(deploy).toContain(word);
    }
  });

  it("不再寫上線站連不到筆電", () => {
    expect(deploy).not.toContain("上線站連不到筆電");
  });

  it("保留生產密鑰的那一句", () => {
    expect(deploy).toContain("生產的密鑰由生產部署那一邊注入，工人讀不到");
  });
});

describe("update 範本的 PATH", () => {
  const unit = readFileSync(
    new URL("../../deploy/factory-console-update.service", import.meta.url),
    "utf8",
  );

  it("有一行 Environment=PATH= 含固定連結目錄與系統目錄", () => {
    const line = unit.split("\n").find((l) => l.startsWith("Environment=PATH="));
    expect(line).toBeDefined();
    expect(line).toContain("%h/.local/lib/factory-console-node");
    expect(line).toContain("/usr/bin");
    expect(line).toContain("/bin");
  });

  it("不含 .nvm，也不含版本號", () => {
    expect(unit).not.toContain(".nvm");
    expect(unit).not.toMatch(/\d+\.\d+\.\d+/);
  });

  it("ExecStart 不動", () => {
    expect(unit).toContain(
      "ExecStart=/usr/bin/env node ${AUTO_UPDATE_ROOT}/current/scripts/auto-update/run.mjs",
    );
  });
});

describe("deploy/README.md", () => {
  const readme = readFileSync(new URL("../../deploy/README.md", import.meta.url), "utf8");

  it("安裝步驟有 ln -sfn 指向固定連結", () => {
    expect(readme).toContain("mkdir -p ~/.local/lib");
    expect(readme).toContain(
      'ln -sfn "$(dirname "$(command -v node)")" ~/.local/lib/factory-console-node',
    );
  });

  it("有「node 換版之後」一節，不用 daemon-reload", () => {
    const start = readme.indexOf("## node 換版之後");
    expect(start).toBeGreaterThanOrEqual(0);
    const rest = readme.slice(start + 3);
    const next = rest.search(/\n## /);
    const sec = next === -1 ? rest : rest.slice(0, next);
    expect(sec).toContain("ln -sfn");
    expect(sec).toContain("不用 `daemon-reload`");
  });

  it("安裝後檢查有第 3 項", () => {
    const start = readme.indexOf("## 安裝後檢查");
    expect(start).toBeGreaterThanOrEqual(0);
    const sec = readme.slice(start);
    expect(sec).toMatch(/\n3\. /);
    expect(sec).toContain("node: No such file");
    expect(sec).toContain("npm: command not found");
  });

  it("寫明已安裝的範本要手動複製並 daemon-reload", () => {
    expect(readme).toContain("已安裝");
    expect(readme).toContain("~/.config/systemd/user/");
  });

  it("展示版那一節說明自動建置、第一次安裝與兩個失敗字串", () => {
    const snap = readme.indexOf("## 展示版快照");
    expect(snap).toBeGreaterThanOrEqual(0);
    const rest = readme.slice(snap + 3);
    const next = rest.search(/\n## /);
    const sec = next === -1 ? rest : rest.slice(0, next);
    expect(sec).toContain("showcase-build-failed");
    expect(sec).toContain("showcase-scan-failed");
    expect(sec).toContain("第一次安裝");
    expect(sec).toContain("journalctl --user -u factory-console-update");
    expect(sec).not.toContain("1. 在跑著的那一版（`<根目錄>/current`）建展示版");
  });

  it("不含 token、secret、key=", () => {
    // 「展示版快照」那一節要寫權杖的放置路徑（只有路徑，沒有值），所以那一節不在這條的範圍。其餘照舊。
    const snap = readme.indexOf("## 展示版快照");
    const after = snap === -1 ? -1 : readme.indexOf("\n## ", snap + 3);
    const rest = snap === -1 ? readme : readme.slice(0, snap) + (after === -1 ? "" : readme.slice(after));
    expect(rest).not.toMatch(/token/i);
    expect(rest).not.toMatch(/secret/i);
    expect(rest).not.toContain("key=");
  });
});

describe("技術規格「目錄結構」", () => {
  const dirs = section("目錄結構");

  it("列出 scripts/auto-update/ 與 deploy/", () => {
    expect(dirs).toContain("| `scripts/auto-update/` |");
    expect(dirs).toContain("| `deploy/` |");
    const row = dirs.split("\n").find((l) => l.startsWith("| `deploy/` |"));
    expect(row).toContain(".path");
  });
});
