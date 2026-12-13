import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (name) => readFileSync(fileURLToPath(new URL(`../../deploy/${name}`, import.meta.url)), "utf8");

describe("systemd 單元與說明", () => {
  it(".timer 每 15 分、不補跑", () => {
    const t = read("factory-console-snapshot.timer");
    expect(t).toMatch(/^OnCalendar=\*:0\/15$/m);
    expect(t).toMatch(/^Persistent=false$/m);
  });

  it(".service 是 oneshot，用 LoadCredential 交權杖，不在檔裡放權杖", () => {
    const s = read("factory-console-snapshot.service");
    expect(s).toMatch(/^Type=oneshot$/m);
    expect(s).toMatch(/^LoadCredential=token:.*\.config\/factory-console-snapshot\/token$/m);
    expect(s).toMatch(/scripts\/showcase\/run\.mjs/);
    expect(s).not.toMatch(/github_pat_|ghp_/);
  });

  it("README 寫明權杖路徑與權限，並寫明前置沒做完不要啟用 timer", () => {
    const r = read("README.md");
    expect(r).toContain("~/.config/factory-console-snapshot/token");
    expect(r).toMatch(/chmod 600/);
    expect(r).toMatch(/不要啟用 timer/);
  });

  it("repo 裡沒有任何權杖檔", () => {
    const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], { encoding: "utf8" }).split("\n");
    expect(files.filter((f) => /(^|\/)token$/.test(f))).toEqual([]);
  });
});
