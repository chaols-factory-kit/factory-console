// 挑埠。見 specs/console-release/design.md 7 節「挑埠規則」。
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const START = 4880;
const LIMIT = 65000;
// 這座工廠自己控制台的預設埠，沒有設定檔時也算占著。
const OWN_DEFAULTS = [4870, 4879];

function taken(base) {
  const set = new Set(OWN_DEFAULTS);
  if (!existsSync(base)) return set;
  for (const name of readdirSync(base)) {
    if (!name.startsWith("factory-console-")) continue;
    try {
      const cfg = JSON.parse(readFileSync(join(base, name, "console.config.json"), "utf8"));
      for (const k of ["port", "annotate_port"]) if (Number.isInteger(cfg[k])) set.add(cfg[k]);
    } catch {
      // 沒有設定檔或壞掉：不算占用
    }
  }
  return set;
}

export async function pickPorts({ base, probe, want = {} }) {
  const used = taken(base);
  const ok = async (p) => Number.isInteger(p) && p >= 1 && p <= 65535 && !used.has(p) && (await probe(p));
  const explain = async (p) => {
    if (!Number.isInteger(p) || p < 1 || p > 65535) return `${p} 不是 1 到 65535 的整數`;
    if (used.has(p)) return `${p} 已被這台機器上別份控制台的設定用掉`;
    if (!(await probe(p))) return `${p} 已被占用`;
    return null;
  };

  const { port: wantPort, annotate_port: wantAnnotate } = want;
  if (wantPort !== undefined && wantAnnotate !== undefined) {
    if (wantPort === wantAnnotate) throw new Error(`port 與 annotate_port 不能相等（${wantPort}）`);
    for (const p of [wantPort, wantAnnotate]) {
      const why = await explain(p);
      if (why) throw new Error(`指定的埠不能用：${why}`);
    }
    return { port: wantPort, annotate_port: wantAnnotate };
  }

  const firstFree = async (from, skip) => {
    for (let p = from; p < LIMIT; p++) if (p !== skip && (await ok(p))) return p;
    throw new Error(`從 ${from} 找到 ${LIMIT} 都沒有可用的埠`);
  };

  if (wantPort !== undefined) {
    const why = await explain(wantPort);
    if (why) throw new Error(`指定的埠不能用：${why}`);
    return { port: wantPort, annotate_port: await firstFree(START, wantPort) };
  }
  if (wantAnnotate !== undefined) {
    const why = await explain(wantAnnotate);
    if (why) throw new Error(`指定的埠不能用：${why}`);
    return { port: await firstFree(START, wantAnnotate), annotate_port: wantAnnotate };
  }

  // 兩個一組往上找
  for (let p = START; p + 1 < LIMIT; p += 2) {
    if ((await ok(p)) && (await ok(p + 1))) return { port: p, annotate_port: p + 1 };
  }
  throw new Error(`從 ${START} 找到 ${LIMIT} 都沒有可用的一組埠`);
}
