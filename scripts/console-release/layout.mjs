// 每座工廠一個資料根目錄。見 specs/console-release/design.md 4 節、6.2。
import { createHash } from "node:crypto";
import { existsSync, realpathSync, renameSync, rmSync, symlinkSync } from "node:fs";
import { basename, join } from "node:path";

// 識別：路徑最後一段（只留 a-z0-9-）加完整真實路徑雜湊的前 6 碼。路徑不存在就丟錯。
export function factoryId(path, { realpath = realpathSync } = {}) {
  let real;
  try {
    real = realpath(path);
  } catch {
    throw new Error(`找不到工廠路徑：${path}`);
  }
  const name = basename(real).toLowerCase().replace(/[^a-z0-9-]/g, "") || "factory";
  const hash = createHash("sha256").update(real).digest("hex").slice(0, 6);
  return `${name}-${hash}`;
}

export function rootOf(base, id) {
  return join(base, `factory-console-${id}`);
}

// 資料基底從執行當下的環境取，不寫死。
export function dataBase(env, home) {
  return env.XDG_DATA_HOME || join(home, ".local", "share");
}

// 先建暫時 symlink 再 rename，不留下沒有 current 的瞬間。
export function switchCurrent(root, version) {
  if (!existsSync(join(root, "releases", version))) {
    throw new Error(`沒有這個版本的目錄：releases/${version}`);
  }
  const tmpLink = join(root, `current.tmp-${process.pid}`);
  rmSync(tmpLink, { force: true });
  symlinkSync(join("releases", version), tmpLink);
  try {
    renameSync(tmpLink, join(root, "current"));
  } catch (e) {
    rmSync(tmpLink, { force: true });
    throw e;
  }
}
