import { describe, expect, it } from "vitest";
import {
  CACHE_MS,
  GIT_LIMIT_BYTES,
  GIT_TIMEOUT_MS,
  configLogArgs,
  createConfigChangeReader,
  parseConfigLog,
  type RunGit,
} from "./factory-changes.ts";

const RS = "\x1e";
const US = "\x1f";

// 一個 commit 的 git log -p 輸出。
function commit(ct: number, subject: string, diff: string[]): string {
  return `${RS}${ct}${US}${subject}\n\ndiff --git a/.factory/factory.json b/.factory/factory.json\nindex 1..2 100644\n--- a/.factory/factory.json\n+++ b/.factory/factory.json\n@@ -1,1 +1,1 @@\n${diff.join("\n")}\n`;
}

function okGit(out: string): { run: RunGit; calls: string[][] } {
  const calls: string[][] = [];
  return {
    calls,
    run: (args) => {
      calls.push([...args]);
      return out;
    },
  };
}

describe("parseConfigLog", () => {
  it("一項改動：- 與 + 配成 from → to，at 是毫秒", () => {
    const out = commit(1000, "調並行", ['-    "parallel": 4,', '+    "parallel": 6,']);
    expect(parseConfigLog(out)).toEqual([
      { at: 1_000_000, items: [{ key: "parallel", from: "4", to: "6" }], title: "" },
    ]);
  });

  it("多項改動照出現順序", () => {
    const out = commit(10, "x", [
      '-    "parallel": 4,',
      '+    "parallel": 6,',
      '-    "round_log_days": 30,',
      '+    "round_log_days": 14',
    ]);
    expect(parseConfigLog(out)[0]!.items).toEqual([
      { key: "parallel", from: "4", to: "6" },
      { key: "round_log_days", from: "30", to: "14" },
    ]);
  });

  it("只有 + 是新增（from 是 null），只有 - 是移除", () => {
    const out = commit(10, "x", ['+    "autopilot": true,', '-    "old_flag": false,']);
    expect(parseConfigLog(out)[0]!.items).toEqual([
      { key: "autopilot", from: null, to: "true" },
      { key: "old_flag", from: "false", to: null },
    ]);
  });

  it("字串值去掉引號；超過 40 字的值不放", () => {
    const long = "字".repeat(41);
    const out = commit(10, "x", [
      '-    "mode": "a",',
      '+    "mode": "b",',
      `-    "path": "${long}",`,
      `+    "path": "${long}2",`,
    ]);
    expect(parseConfigLog(out)[0]!.items).toEqual([
      { key: "mode", from: "a", to: "b" },
      { key: "path", from: null, to: null },
    ]);
  });

  it("40 字剛好還放值", () => {
    const s = "a".repeat(40);
    const out = commit(10, "x", [`-    "k": "${s}",`, `+    "k": "b",`]);
    expect(parseConfigLog(out)[0]!.items).toEqual([{ key: "k", from: s, to: "b" }]);
  });

  it("物件或陣列開頭的值不放值，只放 key", () => {
    const out = commit(10, "x", ['+    "gates": {', '+    "list": [']);
    expect(parseConfigLog(out)[0]!.items).toEqual([
      { key: "gates", from: null, to: null },
      { key: "list", from: null, to: null },
    ]);
  });

  it("note、notes、description 不放", () => {
    const out = commit(10, "x", [
      '-    "note": "舊說明",',
      '+    "note": "新說明",',
      '+    "description": "d",',
      '+    "notes": "n",',
      '-    "parallel": 4,',
      '+    "parallel": 5,',
    ]);
    expect(parseConfigLog(out)[0]!.items).toEqual([{ key: "parallel", from: "4", to: "5" }]);
  });

  it("解析不出：items 是空陣列並帶 title（前 80 字）", () => {
    const subject = "題".repeat(100);
    const out = commit(10, subject, ['+    "x",', '-    "y"']);
    const [c] = parseConfigLog(out);
    expect(c!.items).toEqual([]);
    expect(c!.title).toBe("題".repeat(80));
  });

  it("只有 note 被排除之後沒有東西，也走 title", () => {
    const out = commit(10, "改說明", ['-    "note": "a",', '+    "note": "b",']);
    expect(parseConfigLog(out)[0]).toEqual({ at: 10_000, items: [], title: "改說明" });
  });

  it("同名 key 出現的次數兩邊對不上，整個 commit 走 title", () => {
    const out = commit(10, "兩層 enabled", [
      '-    "enabled": true,',
      '-    "enabled": true,',
      '+    "enabled": false,',
    ]);
    expect(parseConfigLog(out)[0]).toEqual({ at: 10_000, items: [], title: "兩層 enabled" });
  });

  it("同名 key 次數對得上，照出現順序配", () => {
    const out = commit(10, "x", [
      '-    "enabled": true,',
      '-    "enabled": true,',
      '+    "enabled": false,',
      '+    "enabled": true,',
    ]);
    expect(parseConfigLog(out)[0]!.items).toEqual([
      { key: "enabled", from: "true", to: "false" },
      { key: "enabled", from: "true", to: "true" },
    ]);
  });

  it("檔案標頭的 --- 與 +++ 不當成改動行", () => {
    const out = commit(10, "x", ['-    "a": 1,', '+    "a": 2,']);
    expect(parseConfigLog(out)[0]!.items).toHaveLength(1);
  });

  it("壞的 commit 區塊略過，其他照收；空輸出是空陣列", () => {
    const good = commit(5, "g", ['-    "a": 1,', '+    "a": 2,']);
    expect(parseConfigLog(`${RS}不是時間${US}x\n` + good)).toHaveLength(1);
    expect(parseConfigLog("")).toEqual([]);
  });

  it("commit 標題不進 items 的任何欄位", () => {
    const out = commit(10, "秘密標題", ['-    "a": 1,', '+    "a": 2,']);
    const [c] = parseConfigLog(out);
    expect(JSON.stringify(c)).not.toContain("秘密標題");
  });
});

// 輔機的名稱與位址不上標線（specs/machine-history Requirement 6.1）。
describe("parseConfigLog：機器的名稱與位址", () => {
  const NAME = "zz-box";
  const SSH = "zz-user@zz-host";
  const clean = (out: string) => {
    const changes = parseConfigLog(out);
    for (const secret of [NAME, SSH]) expect(JSON.stringify(changes)).not.toContain(secret);
    return changes;
  };

  it("多行寫法改 name、ssh、slots：只留 slots，沒有標題", () => {
    const [c] = clean(
      commit(10, `換成 ${NAME}`, [
        `-        "name": "zz-old",`,
        `+        "name": "${NAME}",`,
        `-        "ssh": "zz-old-host",`,
        `+        "ssh": "${SSH}",`,
        '-        "slots": 1',
        '+        "slots": 2',
      ]),
    );
    expect(c).toEqual({ at: 10_000, items: [{ key: "slots", from: "1", to: "2" }], title: "" });
  });

  it("只改 name 或 ssh：沒有設定項，標題也留空", () => {
    for (const [key, value] of [["name", NAME], ["ssh", SSH]] as const) {
      const out = commit(10, `改 ${value}`, [`-        "${key}": "a",`, `+        "${key}": "${value}",`]);
      expect(clean(out)[0]).toEqual({ at: 10_000, items: [], title: "" });
    }
  });

  it("寫成一行的 machines、解析不出的改動：標題留空", () => {
    const oneLine = commit(10, `加 ${NAME}`, [`+      { "name": "${NAME}", "ssh": "${SSH}", "slots": 1 }`]);
    expect(clean(oneLine)[0]).toEqual({ at: 10_000, items: [], title: "" });
    const list = commit(10, `加 ${NAME}`, [`+    "machines": [{ "name": "${NAME}", "ssh": "${SSH}" }],`]);
    expect(clean(list)[0]).toEqual({ at: 10_000, items: [{ key: "machines", from: null, to: null }], title: "" });
    const uneven = commit(10, `加 ${NAME}`, ['-    "machines": [],', '-    "machines": [],', '+    "machines": [']);
    expect(clean(uneven)[0]).toEqual({ at: 10_000, items: [], title: "" });
  });

  it("別的項目同一行帶著 name、ssh：那個值不放", () => {
    const out = commit(10, "x", [`+        "slots": 2, "ssh": "${SSH}"`, `+        "cpus": 4, "name": "${NAME}"`]);
    expect(clean(out)[0]!.items).toEqual([
      { key: "slots", from: null, to: null },
      { key: "cpus", from: null, to: null },
    ]);
  });
});

describe("configLogArgs", () => {
  it("參數寫死：-C、log -n 100、只看 .factory/factory.json，沒有 shell", () => {
    expect(configLogArgs("/repo")).toEqual([
      "-C",
      "/repo",
      "log",
      "-n",
      "100",
      "--format=%x1e%ct%x1f%s",
      "-p",
      "-U0",
      "--no-color",
      "--no-ext-diff",
      "--",
      ".factory/factory.json",
    ]);
  });

  it("逾時 5 秒、輸出上限 4 MB", () => {
    expect(GIT_TIMEOUT_MS).toBe(5000);
    expect(GIT_LIMIT_BYTES).toBe(4 * 1024 * 1024);
    expect(CACHE_MS).toBe(60_000);
  });
});

describe("createConfigChangeReader", () => {
  const out = commit(100, "x", ['-    "a": 1,', '+    "a": 2,']);

  it("ok 帶改動清單，傳給 runGit 的是寫死的參數", () => {
    const { run, calls } = okGit(out);
    const read = createConfigChangeReader();
    const r = read("/repo", run, 0);
    expect(r.state).toBe("ok");
    if (r.state === "ok") expect(r.changes).toHaveLength(1);
    expect(calls).toEqual([configLogArgs("/repo")]);
  });

  it("60 秒內不再呼叫 git，過了才再呼叫；120 秒內每 30 秒一次最多兩次", () => {
    const { run, calls } = okGit(out);
    const read = createConfigChangeReader();
    for (const t of [0, 30_000, 59_999]) read("/repo", run, t);
    expect(calls).toHaveLength(1);
    read("/repo", run, 60_000);
    expect(calls).toHaveLength(2);

    const b = okGit(out);
    const read2 = createConfigChangeReader();
    for (const t of [0, 30_000, 60_000, 90_000]) read2("/repo", b.run, t);
    expect(b.calls.length).toBeLessThanOrEqual(2);
  });

  it("git 失敗（丟錯、逾時、輸出超限）是 failed，而且不快取", () => {
    let n = 0;
    const read = createConfigChangeReader();
    const boom: RunGit = () => {
      n += 1;
      throw new Error("ETIMEDOUT");
    };
    expect(read("/repo", boom, 0)).toEqual({ state: "failed" });
    expect(read("/repo", boom, 1000)).toEqual({ state: "failed" });
    expect(n).toBe(2);
    // 失敗之後好了，馬上就讀得到。
    const { run } = okGit(out);
    expect(read("/repo", run, 2000).state).toBe("ok");
  });

  it("換一個 local_path 不吃別的路徑的快取", () => {
    const { run, calls } = okGit(out);
    const read = createConfigChangeReader();
    read("/a", run, 0);
    read("/b", run, 1000);
    expect(calls).toHaveLength(2);
  });

  it("輸出本身超過上限也是 failed（runGit 沒擋住時）", () => {
    const read = createConfigChangeReader();
    const big: RunGit = () => "x".repeat(GIT_LIMIT_BYTES + 1);
    expect(read("/repo", big, 0)).toEqual({ state: "failed" });
  });
});
