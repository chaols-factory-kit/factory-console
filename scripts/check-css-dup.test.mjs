import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import stylelint from "stylelint";

const fixture = (name) => fileURLToPath(new URL(`./fixtures/css-dup/${name}`, import.meta.url));
const configFile = fileURLToPath(new URL("../.stylelintrc.json", import.meta.url));

async function lint(name) {
  const { results } = await stylelint.lint({ files: fixture(name), configFile });
  return results[0].warnings;
}

describe("check:css-dup", () => {
  it("設定只開 no-duplicate-selectors 一條", () => {
    const config = JSON.parse(readFileSync(configFile, "utf8"));
    expect(Object.keys(config.rules)).toEqual(["no-duplicate-selectors"]);
    expect(config.extends).toBeUndefined();
  });

  it("重複的選擇器回報規則名與行號", async () => {
    const warnings = await lint("duplicate.css");
    expect(warnings).toHaveLength(1);
    expect(warnings[0].rule).toBe("no-duplicate-selectors");
    expect(warnings[0].line).toBe(5);
  });

  it("乾淨的檔案沒有警告", async () => {
    expect(await lint("clean.css")).toHaveLength(0);
  });

  it("同一個選擇器在不同 @media 不算重複", async () => {
    expect(await lint("media.css")).toHaveLength(0);
  });
});
