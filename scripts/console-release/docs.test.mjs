import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const readme = readFileSync(join(root, "deploy", "README.md"), "utf8");
const techSpec = readFileSync(join(root, "docs", "tech-spec.md"), "utf8");

function section(text, title) {
  const start = text.indexOf(`## ${title}`);
  if (start < 0) return "";
  const rest = text.slice(start + 3);
  const next = rest.search(/\n## /);
  return next < 0 ? rest : rest.slice(0, next);
}

describe("deploy/README.md 掛到別座工廠", () => {
  const s = section(readme, "掛到別座工廠");

  it("有該節標題", () => {
    expect(s).not.toBe("");
  });

  it("寫了 install、update、rollback 三個指令", () => {
    for (const cmd of ["install", "update", "rollback"]) {
      expect(s).toMatch(new RegExp(`cli\\.mjs ${cmd} `));
    }
  });

  it("寫了第一次取得 cli.mjs 的步驟", () => {
    expect(s).toContain("gh release download");
    expect(s).toContain("sha256");
  });

  it("寫了埠的規則與啟用指令", () => {
    expect(s).toContain("4880");
    expect(s).toContain("systemctl --user enable --now");
  });

  it("說明這座工廠自己的控制台走自動更新", () => {
    expect(s).toContain("自動更新");
  });

  it("整份文件不含 /home/ 與憑證樣式的字串", () => {
    expect(readme).not.toContain("/home/");
    expect(readme).not.toMatch(/ghp_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|sk-[A-Za-z0-9]{20,}|AKIA[0-9A-Z]{16}/);
  });
});

describe("docs/tech-spec.md", () => {
  it("目錄結構表有 scripts/console-release/ 一列", () => {
    expect(techSpec).toMatch(/^\| `scripts\/console-release\/` \|/m);
  });
});
