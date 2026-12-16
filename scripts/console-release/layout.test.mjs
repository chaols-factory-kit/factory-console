import { afterEach, describe, expect, it } from "vitest";
import { existsSync, lstatSync, mkdirSync, mkdtempSync, readlinkSync, realpathSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { dataBase, factoryId, rootOf, switchCurrent } from "./layout.mjs";

const dirs = [];
function tmp() {
  const d = mkdtempSync(join(tmpdir(), "layout-"));
  dirs.push(d);
  return d;
}
afterEach(() => {
  while (dirs.length) rmSync(dirs.pop(), { recursive: true, force: true });
});

describe("factoryId", () => {
  it("最後一段只留 a-z0-9-，加六碼雜湊", () => {
    const d = tmp();
    const f = join(d, "My_Factory.X");
    mkdirSync(f);
    expect(factoryId(f)).toMatch(/^myfactoryx-[0-9a-f]{6}$/);
  });
  it("同名不同路徑不衝突", () => {
    const a = join(tmp(), "orca");
    const b = join(tmp(), "orca");
    mkdirSync(a);
    mkdirSync(b);
    expect(factoryId(a)).not.toBe(factoryId(b));
  });
  it("用真實路徑算：symlink 與本體同一個識別", () => {
    const d = tmp();
    const real = join(d, "orca");
    mkdirSync(real);
    const link = join(d, "link");
    // 用 realpath 注入，避免測試依賴檔案系統的 symlink 權限
    const id1 = factoryId(real);
    const id2 = factoryId(link, { realpath: () => realpathSync(real) });
    expect(id2).toBe(id1);
  });
  it("路徑不存在就丟錯", () => {
    expect(() => factoryId(join(tmp(), "不存在"))).toThrow();
  });
});

describe("rootOf、dataBase", () => {
  it("rootOf 不建目錄", () => {
    const base = tmp();
    const r = rootOf(base, "orca-abc123");
    expect(r).toBe(join(base, "factory-console-orca-abc123"));
    expect(existsSync(r)).toBe(false);
  });
  it("資料基底：XDG_DATA_HOME 優先，否則家目錄下 .local/share", () => {
    expect(dataBase({ XDG_DATA_HOME: "/x/data" }, "/h")).toBe("/x/data");
    expect(dataBase({}, "/h")).toBe(join("/h", ".local", "share"));
  });
});

describe("switchCurrent", () => {
  it("current 指到 releases/<版本>，再切一次也指得對", () => {
    const root = tmp();
    mkdirSync(join(root, "releases", "1.0.0"), { recursive: true });
    mkdirSync(join(root, "releases", "1.1.0"), { recursive: true });
    switchCurrent(root, "1.0.0");
    expect(readlinkSync(join(root, "current"))).toBe(join("releases", "1.0.0"));
    switchCurrent(root, "1.1.0");
    expect(lstatSync(join(root, "current")).isSymbolicLink()).toBe(true);
    expect(readlinkSync(join(root, "current"))).toBe(join("releases", "1.1.0"));
    expect(existsSync(join(root, "current", "."))).toBe(true);
  });
  it("版本資料夾不存在就丟錯，不留 current", () => {
    const root = tmp();
    expect(() => switchCurrent(root, "9.9.9")).toThrow();
    expect(existsSync(join(root, "current"))).toBe(false);
  });
});
