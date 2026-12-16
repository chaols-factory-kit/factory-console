// 下載、核對雜湊、解開。見 specs/console-release/design.md 6.2。
// 憑證由 gh 自己管，不經過這支程式。
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";

export function download({ gh, repo, version, dest }) {
  const name = `factory-console-${version}.tgz`;
  gh([
    "release",
    "download",
    `v${version}`,
    "--repo",
    repo,
    "--dir",
    dest,
    "--pattern",
    name,
    "--pattern",
    `${name}.sha256`,
    "--clobber",
  ]);
  const archive = join(dest, name);
  return { archive, sha256File: `${archive}.sha256` };
}

// 對不上丟 hash-mismatch。呼叫端不得在這之後解開。
export function verify(archive, sha256File) {
  const fail = (why) => Object.assign(new Error(`hash-mismatch：${why}`), { code: "hash-mismatch" });
  let expected;
  try {
    expected = readFileSync(sha256File, "utf8").trim().split(/\s+/)[0]?.toLowerCase();
  } catch {
    throw fail("讀不到雜湊檔");
  }
  if (!/^[0-9a-f]{64}$/.test(expected ?? "")) throw fail("雜湊檔的格式不對");
  const actual = createHash("sha256").update(readFileSync(archive)).digest("hex");
  if (actual !== expected) throw fail("檔案的雜湊與 .sha256 不一致");
}

// 先解到 destDir.partial，成功才改名；失敗刪掉 .partial。
export function extract(archive, destDir) {
  const partial = `${destDir}.partial`;
  rmSync(partial, { recursive: true, force: true });
  mkdirSync(partial, { recursive: true });
  try {
    execFileSync("tar", ["-xzf", archive, "-C", partial], { stdio: "ignore" });
    mkdirSync(dirname(destDir), { recursive: true });
    renameSync(partial, destDir);
  } catch (e) {
    rmSync(partial, { recursive: true, force: true });
    throw new Error(`解開失敗：${e.message}`);
  }
}
