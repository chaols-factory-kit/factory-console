import { spawnSync } from "node:child_process";
import { lstatSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { loadDispatchTable, tableFromEntries } from "../src/server/line/table.ts";
import { readSeedIssues, readSeedPulls, writeSeedIssues, writeSeedPulls } from "../src/server/source/seed-data.ts";
import { verifySeed } from "./seed-verify.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = join(ROOT, "scripts", "seed-verify.mjs");
const SEED = join(ROOT, "seed");

// 派工表讀一次，兩百多次檢查共用。
const TABLE = loadDispatchTable(ROOT);

// 同程序呼叫檢查函式，把結果整成命令列外殼會有的 status、stderr、stdout。
const run = async (seedDir) => {
  const { problems, report } = await verifySeed(seedDir ?? SEED, { table: TABLE });
  return {
    status: problems.length > 0 ? 1 : 0,
    stderr: problems.map((p) => `seed 缺：${p}\n`).join(""),
    stdout: problems.length > 0 ? "" : `${report.join("\n")}\n`,
  };
};

// 造改壞的 seed：暫存目錄的每一項都是符號連結指回真的 seed/，
// 只有被改到的那一條路徑會變成真的檔案（沿路的目錄展開成「其餘項目仍是連結」的真目錄）。
// 所以改檔案一律走 put、drop、edit，不要直接 writeFileSync 暫存目錄裡的路徑：那會寫穿連結、改到真的 seed/。
function copySeed() {
  const dir = mkdtempSync(join(tmpdir(), "seed-"));
  for (const name of readdirSync(SEED)) symlinkSync(join(SEED, name), join(dir, name));
  return dir;
}

// 讓 rel 沿路的目錄都是真目錄（其餘項目是連結）。
function open(dir, rel) {
  const parts = rel.split("/");
  let cur = "";
  for (const part of parts.slice(0, -1)) {
    cur = cur === "" ? part : `${cur}/${part}`;
    const p = join(dir, cur);
    if (lstatSync(p).isSymbolicLink()) {
      rmSync(p);
      mkdirSync(p);
      for (const name of readdirSync(join(SEED, cur))) symlinkSync(join(SEED, cur, name), join(p, name));
    }
  }
}

function put(dir, rel, text) {
  open(dir, rel);
  rmSync(join(dir, rel), { force: true });
  writeFileSync(join(dir, rel), text);
}

// 刪連結本身，不跟進連結指向的內容。
function drop(dir, rel) {
  open(dir, rel);
  rmSync(join(dir, rel), { recursive: true, force: true });
}

const read = (dir, rel) => readFileSync(join(dir, rel), "utf8");

// 任務與 PR 的資料位置只有 seed-data 模組知道：這兩個名字經模組讀、改、寫；mutate 拿到的形狀是 { issues } 與 { pulls }。
const ISSUES = Symbol("issues");
const PULLS = Symbol("pulls");

function edit(dir, file, fn) {
  // 複製一份再給 mutate：模組回的是共用快取，原地改會動到別的測試看到的資料。
  if (file === ISSUES) writeSeedIssues(dir, fn(structuredClone({ issues: readSeedIssues(dir) })).issues);
  else if (file === PULLS) writeSeedPulls(dir, fn(structuredClone({ pulls: readSeedPulls(dir) })).pulls);
  else put(dir, file, JSON.stringify(fn(JSON.parse(read(dir, file))), null, 2));
}

const cleanup = (dir) => rmSync(dir, { recursive: true, force: true });

// done-page 補的今天關掉的任務。
const DONE_PAGE = Array.from({ length: 7 }, (_, k) => 9400 + k);

async function withSeed(fn) {
  const dir = copySeed();
  try {
    return await fn(dir);
  } finally {
    cleanup(dir);
  }
}

describe("seed-verify", () => {
  // 唯一的子程序案例：命令列外殼對真的 seed/ 的輸出，與同程序呼叫函式的結果一致；同一程序連呼叫兩次結果相同。
  it("真的 seed/ 通過", async () => {
    const r = spawnSync(process.execPath, [SCRIPT], { cwd: ROOT, encoding: "utf8" });
    expect(r.stderr).toBe("");
    expect(r.status).toBe(0);
    const inProcess = await run();
    expect(inProcess.status).toBe(0);
    expect(inProcess.stderr).toBe("");
    expect(r.stdout).toBe(inProcess.stdout);
    expect(await run()).toEqual(inProcess);
  }, 30_000);

  // 呼叫端給了派工表就用它，不再起 python3 讀一次。給空的表，靠派工表算的通知就少了。
  it("給了派工表就用給的那一份", async () => {
    const { problems } = await verifySeed(SEED, { table: tableFromEntries({}) });
    expect(problems.join("\n")).toContain("用 seed/ 算出的通知沒有");
  });

  // task-full-history 1.3：把那一筆任務的時間線拿掉就失敗；沒有一天超過 20 列、沒有長句、沒有失敗的輪也各自失敗。
  const fullHistoryCases = [
    ["拿掉那筆任務的時間線", (dir) => drop(dir, "timeline/2381.json"), "沒有任何一筆任務的時間線"],
    ["時間線只剩五則（沒有一天超過 20 列、沒有長句）", (dir) => put(dir, "timeline/2381.json", JSON.stringify(JSON.parse(read(dir, "timeline/2381.json")).slice(0, 5))), "某一天事件超過 20 列"],
    [
      "沒有失敗的輪",
      (dir) => edit(dir, "run-logs/index.json", (d) => ({ ...d, 2381: d[2381].map((r) => ({ ...r, result: "success" })) })),
      "有一輪結果是失敗",
    ],
  ];
  for (const [name, mutate, message] of fullHistoryCases) {
    it(`完整歷史：${name}就失敗並指出`, () =>
      withSeed(async (dir) => {
        mutate(dir);
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(message);
      }));
  }

  // 用量頁第二區的初始資料（usage-timeline 3.1）：每一條檢查改壞一處，要失敗並指出。
  const timelineCases = [
    ["派工紀錄沒有 usage-limit 停派", "timeline/rounds.jsonl", (t) => t.replaceAll('"halt":"usage-limit"', '"halt":"max-starts"'), "沒有 usage-limit"],
    ["設定改動不到 2 次", "timeline/changes.json", (t) => JSON.stringify(JSON.parse(t).slice(0, 1)), "不到 2 次"],
    ["樣本太少那一組兩邊都夠", "timeline/changes-few.json", (t) => t.replace("2026-12-03T12:00:00Z", "2026-12-02T09:00:00Z"), "changes-few.json 沒有一邊少於 3 筆"],
    ["極端量改動不超過 12 次", "timeline/changes-extreme.json", (t) => JSON.stringify(JSON.parse(t).slice(0, 5)), "沒有超過 12 次"],
    ["seed/dispatch-rounds.jsonl 被改", "dispatch-rounds.jsonl", (t) => t.replace("4893", "4892"), "dispatch-rounds.jsonl 的內容變了"],
    // 輔機（machine-history 7.1 到 7.3）。
    ["輔機紀錄沒有斷線", "timeline/machines.jsonl", (t) => t.replaceAll('"reachable":false', '"reachable":true'), "machines.jsonl 要有 2 次"],
    ["兩台的紀錄只剩一台", "timeline/machines-two.jsonl", (t) => t.replaceAll("zz-helper-b", "zz-helper-a"), "machines-two.jsonl 的機器跟"],
    ["兩台的紀錄沒有跨過主機停止詢問", "timeline/machines-two.jsonl", (t) => t.split("\n").filter((l) => !l.includes("2026-12-02T")).join("\n"), "跨過主機停止詢問"],
    ["還沒恢復那一份已經恢復", "timeline/machines-ongoing.jsonl", (t) => t.replaceAll('"reachable":false', '"reachable":true'), "machines-ongoing.jsonl 的最後一行"],
    ["沒有斷過那一份有斷線", "timeline/machines-clean.jsonl", (t) => t.replace('"reachable":true', '"reachable":false'), "machines-clean.jsonl 不可以有斷線"],
    ["斷 30 次那一份不到 30 次", "timeline/machines-many.jsonl", (t) => t.split("\n").slice(0, 200).join("\n"), "machines-many.jsonl 要有 30 次"],
    ["登記的名稱不是合成字", "timeline/factory-helpers.json", (t) => t.replaceAll("zz-helper", "real-helper"), "factory-helpers.json"],
  ];
  for (const [name, file, change, message] of timelineCases) {
    it(`用量頁第二區：${name}就失敗並指出`, () =>
      withSeed(async (dir) => {
        put(dir, file, change(read(dir, file)));
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(message);
      }));
  }

  it("stale 紀錄檔的最後一行壞掉就失敗；最後一行沒有 github.graphql 也失敗", () =>
    withSeed(async (dir) => {
      const file = "dispatch-rounds-stale.jsonl";
      const good = read(dir, file);
      const lines = good.trim().split("\n");
      put(dir, file, `${lines[0]}\n{壞\n`);
      let r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("seed/dispatch-rounds-stale.jsonl 第 2 行不是合法的 JSON");
      put(dir, file, `${lines[0]}\n${JSON.stringify({ at: "2026-12-04T11:15:00Z", github: {} })}\n`);
      r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("seed/dispatch-rounds-stale.jsonl 的最後一行沒有 github.graphql");
    }), 30_000);

  it("通知四類缺一類就失敗（拿掉三十天內關掉的獨立任務，「做完了」就沒了）", () =>
    withSeed(async (dir) => {
      edit(dir, ISSUES,(d) => {
        // #9350（task-decide-mode）也是三十天內關掉的獨立任務。
        // #9980–#9984（right-column-2）也是三十天內關掉的獨立任務，一起拿掉。
        // #9986（task-history-readable）同樣。
        // #9400–#9406 是 done-page 補的今天關掉的任務，一起拿掉。
        d.issues = d.issues.filter((i) => ![522, 9350, 9980, 9981, 9982, 9983, 9984, 9986, ...DONE_PAGE].includes(i.number));
        return d;
      });
      const r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("沒有「做完了」這一類");
    }));

  it("刪掉帶兩個狀態標籤的那一筆就失敗", () =>
    withSeed(async (dir) => {
      edit(dir, ISSUES,(d) => {
        d.issues = d.issues.filter((i) => i.labels.filter((l) => /^fac-(?!kind-)/.test(l)).length < 2);
        return d;
      });
      const r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("兩個狀態標籤");
    }));

  it("沒有走過表外的路的任務就失敗", () =>
    withSeed(async (dir) => {
      edit(dir, ISSUES,(d) => {
        // #308、#310 是 blocked-by-who 的「來源是上線」與「讀不出來源」：驗證之後、分辨之後直接停在待裁決，也是表外的路，一起拿掉。
        // #814 也是（實作之後直接停在待裁決），一起拿掉。
        // #9115 是分辨站問過待裁決之後回到分辨（待裁決到分辨也是表外的路），一起拿掉。
        // #9782 是 article-image-source 補的：實作之後直接停在待裁決，一起拿掉。
        // #9887 是 station-drawer-card 補的子任務：實作之後直接停在待裁決，一起拿掉。
        // #9983 是 right-column-2 補的歷史資料：規格之後停在待裁決，一起拿掉。
        // #9986 是 task-history-readable 補的歷史資料：規格之後關掉前又貼回待寫規格，一起拿掉。
        // #9402 是 done-page 補的：退回過一次（驗證之後回到分辨），一起拿掉。
        d.issues = d.issues.filter((i) => ![115, 308, 310, 814, 9115, 9190, 9191, 9203, 9205, 9206, 9207, 9402, 9782, 9887, 9983, 9986].includes(i.number));
        return d;
      });
      const r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("表外的路");
    }));

  it("缺一個狀態標籤就失敗", () =>
    withSeed(async (dir) => {
      edit(dir, ISSUES,(d) => {
        d.issues = d.issues.filter((i) => !i.labels.includes("fac-wont-do"));
        return d;
      });
      const r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("fac-wont-do");
    }));

  it("證據 commit 全部都算數（沒有過期的）就失敗", () =>
    withSeed(async (dir) => {
      edit(dir, PULLS, (d) => {
        for (const p of d.pulls)
          p.comments = p.comments.map((c) => ({ ...c, body: c.body.replace(/證據 — [0-9a-f]{7}/, `證據 — ${p.head_sha.slice(0, 7)}`) }));
        return d;
      });
      const r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("過期");
    }));

  it("任務標題不是合成的就失敗", () =>
    withSeed(async (dir) => {
      edit(dir, ISSUES,(d) => {
        d.issues[0].title = "#4 B1：server 骨架與設定";
        return d;
      });
      const r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("合成");
    }));

  it("子任務標題用新寫法、英文代號是 demo- 開頭就通過", () =>
    withSeed(async (dir) => {
      edit(dir, ISSUES, (d) => {
        d.issues[0].title = "demo-title 子任務 3：新寫法";
        return d;
      });
      const r = await run(dir);
      expect(r.stderr).not.toContain("的標題不是合成的");
    }));

  it("子任務標題用新寫法、英文代號不是 demo- 開頭就失敗", () =>
    withSeed(async (dir) => {
      edit(dir, ISSUES, (d) => {
        d.issues[0].title = "action-feedback 子任務 3：新寫法";
        return d;
      });
      const r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("合成");
    }));

  // 關係的五種情況：拿掉一種，要失敗並指出缺哪一種。
  const relationCases = [
    ["有子任務的父任務", (i) => (i.relations?.sub_issues ?? []).length > 0],
    ["被還開著的任務擋住", (i, all) => (i.relations?.blocked_by ?? []).some((n) => all.find((x) => x.number === n)?.state === "open")],
    ["擋住者全部已關掉", (i, all) => {
      const b = i.relations?.blocked_by ?? [];
      return b.length > 0 && b.every((n) => all.find((x) => x.number === n)?.state === "closed");
    }],
    ["被別的任務提到", (i) => (i.relations?.mentioned_by ?? []).length > 0],
  ];
  for (const [name, has] of relationCases) {
    it(`缺「${name}」就失敗並指出`, () =>
      withSeed(async (dir) => {
        edit(dir, ISSUES,(d) => {
          for (const i of d.issues) if (has(i, d.issues)) delete i.relations;
          return d;
        });
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(name);
      }));
  }

  it("缺「沒有任何關係」就失敗並指出", () =>
    withSeed(async (dir) => {
      edit(dir, ISSUES,(d) => {
        d.issues.forEach((i, k) => {
          i.relations = { ...(i.relations ?? {}), mentioned_by: [...(i.relations?.mentioned_by ?? []), d.issues[(k + 1) % d.issues.length].number] };
        });
        return d;
      });
      const r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("沒有任何關係");
    }));

  // 已完成頁的六種脈絡形狀（task-history H3）：拿掉一種，要失敗並指出缺哪一種。
  // 每一種拿掉的是「符合那一種的全部」，編號寫明：別的任務補的資料也可能符合。
  const ULOG_T = Array.from({ length: 12 }, (_, k) => 9040 + k);
  // #9980–#9982 是 right-column-2 補的決定資料：已關、不掛父任務、三十天內關掉。
  const DECIDE = [9980, 9981, 9982];
  // #9983、#9984 是 right-column-2 補的歷史資料：同上。#9986 是 task-history-readable 補的，也一樣。
  const HISTORY = [9983, 9984, 9986];
  const historyCases = [
    // #9400 是 done-page 補的：帶三筆已關子任務的主任務。
    ["主單帶三張以上子單（其中一張標題很長）", [187, 188, 189, 190, 191, 9400]],
    // #9002–#9017、#9100 是更新日誌的預覽資料：不掛父任務，所以各自是沒有子單的主單。
    // #9020–#9022 是 update-log-shipped 補的：#9020 與它的子任務 #9021、獨立的 #9022。
    // #9030–#9033 是 update-log-redesign 補的（多週、證據），一樣不掛父任務。
    // #9040–#9051 是 update-log-order 補的：#9042 與它的子任務 #9043，其餘各自是沒有子單的主單。
    // #9113 是 task-design-preview 補的：已關、不掛父任務，內文附設計稿。
    // #9116、#9117 是 design-preview-open 補的：同 #9113。
    // #9350 是 task-decide-mode 補的：已關、不掛父任務。
    // #9404–#9406 是 done-page 補的：已關、不掛父任務。
    ["沒有子單的主單", [9404, 9405, 9406, 9350,...DECIDE, ...HISTORY, 113, 192, 193, 194, 195, 196, 197, 9100, 9113, 9116, 9117, 9020, 9021, 9022, 9030, 9031, 9032, 9033, ...ULOG_T, ...Array.from({ length: 16 }, (_, k) => 9002 + k)]],
    ["三張主單依序衍生", [195]],
    ["衍生自一張開著的任務", [196]],
    ["只有一筆的脈絡", [9404, 9405, 9406, 9350,...DECIDE, ...HISTORY, 197, 9100, 9113, 9116, 9117, 9020, 9021, 9022, 9030, 9031, 9032, 9033, ...ULOG_T, ...Array.from({ length: 16 }, (_, k) => 9002 + k)]],
    // #212、#230–#250 是 gate-related-tasks 補的關聯，也是已關的子單而主單還開著。
    // #601–#612 是 usage-timeline 補的已關閉任務，掛在 #1201 底下（同 #516）。
    // #815、#816 是 parent-waiting-children 補的：已關的子單，主單 #811 還開著。
    // #9884 是 station-drawer-card 補的：已關的子單，主單 #9883 還開著。
    // #9911–#9913 是 task-split-order 補的：已上線的子任務，主任務 #9910 還開著。
    // #9996 是 #3335 補的：已關的子單，主單 #9995 還開著。
    ["已關的子單而主單還開著", [117, 199, 212, 815, 816, 9884, 9911, 9912, 9913, 9996,...Array.from({ length: 30 }, (_, k) => 130 + k), ...Array.from({ length: 21 }, (_, k) => 230 + k), ...Array.from({ length: 12 }, (_, k) => 601 + k)]],
  ];
  for (const [name, numbers] of historyCases) {
    it(`缺已完成頁的「${name}」就失敗並指出缺哪一種`, () =>
      withSeed(async (dir) => {
        edit(dir, ISSUES,(d) => {
          d.issues = d.issues.filter((i) => !numbers.includes(i.number) && i.number !== 516);
          return d;
        });
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(`已完成頁的初始資料沒有「${name}」這一種`);
      }));
  }

  // update-log-redesign 2.1：更新日誌的初始資料，改壞一處要失敗並指出缺哪一種。
  it("缺只有錄影的證據就失敗並指出", () =>
    withSeed(async (dir) => {
      drop(dir, "evidence/pr-9532");
      const r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("沒有「只有錄影」這一種");
    }));

  it("缺證據多到出現 +N 就失敗並指出", () =>
    withSeed(async (dir) => {
      drop(dir, "evidence/pr-9533");
      const r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("證據多到出現 +N");
    }));

  it("缺中間空一週就失敗並指出", () =>
    withSeed(async (dir) => {
      edit(dir, ISSUES,(d) => {
        // #9983（right-column-2）關在更後面的一週，留著的話又空出一週，一起拿掉。
        // #9986（task-history-readable）同樣。#9400、#9404（done-page）也是。
        d.issues = d.issues.filter((i) => ![9030, 9400, 9404, 9983, 9986].includes(i.number));
        return d;
      });
      const r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("多週而且中間有一週沒有資料");
    }));

  // update-log-order 2.1：排序與標籤的五種情況，改壞一處要失敗並指出缺哪一種。
  const relabel = (numbers, change) => (d) => {
    for (const i of d.issues) if (numbers.includes(i.number)) i.labels = change(i.labels);
    return d;
  };
  const orderCases = [
    ["三層齊而順序不同的一天", "一天有新增、改進、修正而寫入順序與顯示順序不同", (d) => ({ ...d, issues: d.issues.filter((i) => i.number !== 9040) })],
    // #9404（done-page）跟 #9400 同一天、沒有 tier，一起拿掉。
    ["新舊混合的一天", "一天新舊混合", (d) => ({ ...d, issues: d.issues.filter((i) => i.number !== 9044 && i.number !== 9046 && i.number !== 9404) })],
    ["重大", "「重大」", relabel([9043], () => ["fac-kind-feature", "fac-sev-normal"])],
    ["重要", "「重要」", relabel([9041], () => ["fac-kind-feature", "fac-sev-normal"])],
    ["等級由子任務帶來", "等級由子任務帶來的一則", relabel([9042], () => ["fac-kind-feature", "fac-sev-major"])],
    ["沒有規格的功能", "沒有規格的功能", relabel(Array.from({ length: 12 }, (_, k) => 9002 + k).concat([9013, 9014, 9020, 9022, 9050, 9983, 9986]), (l) => l.map((x) => (x === "fac-kind-feature" ? "fac-kind-bug" : x)))],
    ["沒有規格的修錯", "沒有規格的修錯", relabel(Array.from({ length: 12 }, (_, k) => 9002 + k).concat([9013, 9014, 9020, 9022, 9051, 9404]),(l) => l.map((x) => (x === "fac-kind-bug" ? "fac-kind-feature" : x)))],
  ];
  for (const [name, message, mutate] of orderCases) {
    it(`缺更新日誌排序的「${name}」就失敗並指出`, () =>
      withSeed(async (dir) => {
        edit(dir, ISSUES,mutate);
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(message);
      }));
  }

  it("缺「一天沒有任何一則有 tier」就失敗並指出", () =>
    withSeed(async (dir) => {
      for (const name of readdirSync(join(SEED, "specs")).filter((n) => /^ulog-/.test(n))) {
        const file = `specs/${name}/update.json`;
        try {
          edit(dir, file, (u) => ({ ...u, tier: "added" }));
        } catch {
          // 沒有 update.json 的規格（漏寫）略過。
        }
      }
      edit(dir, ISSUES,(d) => ({ ...d, issues: d.issues.filter((i) => ![9050, 9051, 9013, 9014, 9022, 9983, 9986].includes(i.number)) }));
      const r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("一天沒有任何一則有 tier");
    }));

  it("證據檔超過 50 KB 就失敗並指出", () =>
    withSeed(async (dir) => {
      put(dir, "evidence/pr-9531/shots/big.png", "x".repeat(50 * 1024 + 1));
      const r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("證據檔單檔不能超過");
    }));

  it("已關閉的任務沒有 closed_at 就失敗並指出編號", () =>
    withSeed(async (dir) => {
      edit(dir, ISSUES,(d) => {
        delete d.issues.find((i) => i.number === 187).closed_at;
        return d;
      });
      const r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("#187 沒有合法的 closed_at");
    }));

  // Requirement 11：預覽的初始資料涵蓋。每一項拿掉就失敗，訊息寫出缺哪一項。
  // 類型、格、關卡標籤都不是狀態標籤。
  const STATUS = /^fac-(?!kind-|sev-|gate-)/;
  // #163–#186 是 pipeline-standing 補的初始資料。要測「缺」，同一格補的那幾筆要一起拿掉，編號寫明。
  const ADDED_QUEUED = [163]; // 實作框
  const ADDED_REVIEW = [166, 167, 168, 169, 2472, 9155, 9970, 9972, 9985]; // 審查關卡（#2472 是 task-stepper-review 補的，沒有關聯。#9155 是 review-clean-at-gate 補的 flagged，沒有關聯。#9970、#9972 是 check-result-rename 補的 flagged。#9985 是 right-column-2 補的 flagged，沒有關聯）
  const ADDED_INFO = [173, 174, 175, 176]; // 補資訊
  const ADDED_STOPPED = [801, 802, 803, 804, 2474, 9132, 9726, 9840, 9841]; // #9726 是 return-bar 補的長內文驗證任務。#9840、#9841 是 merged-awaiting-ship 補的。dispatch-stopped-owner、dispatch-stopped-merged、task-verify-stepper 補的：停在驗證關卡，沒有關聯
  // #204–#210 是 task-severity 補的等級初始資料：207 在待決定框，其餘在實作框。
  const ADDED_SEV_QUEUED = [204, 205, 206, 208, 209, 210];
  // #259 是 status-fix 補的：只帶 fac-needs-decision，在待決定框。
  // #301–#326 是 blocked-by-who 補的初始資料：301–307、312–314 在實作框，308–310 在待決定框，311 與 321–326 在分辨框。
  const ADDED_BBW_QUEUED = [301, 302, 303, 304, 305, 306, 307, 312, 313, 314];
  const ADDED_BBW_DECIDE = [308, 309, 310];
  const ADDED_BBW_OTHER = [311, 321, 322, 323, 324, 325, 326];
  // #9110–#9112 是 #2163 補的：9110 在實作框，9111 在待決定框，9112 在審查框之外（fac-in-pr）。
  // #9783 是 article-image-source 補的：還沒有 PR，在實作框。
  const ADDED_PREVIEW_QUEUED = [9110, 9783];
  // #2391–#2393 是 station-running-log 補的：實作、審查、驗證各一筆正在跑的任務。2391 在實作框。
  // #9701–#9704 是 task-run-log 補的：9702、9703、9704 在實作框。
  // #9721–#9725 是 task-run-log-2 補的：55 個動作、11 個動作、分辨站失敗、上線站失敗、實作站失敗。
  // #9940 是 run-log-later-passed 補的：沒過、後來過了的指令。
  const ADDED_RUNNING_LOG = [2391, 2392, 2393, 9701, 9702, 9703, 9704, 9721, 9722, 9723, 9724, 9725, 9940];
  // #9114、#9115 是 middle-stepper 補的：分辨站問過廠主又回來、現在在實作框。
  const ADDED_STEPPER_BACK = [9114, 9115];
  const ADDED_DECIDE = [164, 165, 177, 178, 179, 180, 181, 182, 183, 184, 185, 186, 207, 259, 262, 263, 264, 9111, 9140, 9190, 9191, 9203, 9205, 9206, 9207, 9782, ...ADDED_BBW_DECIDE]; // 待決定
  // #211–#219 是 gate-related-tasks 補的關聯任務：帶 fac-ready 的在實作框。
  const ADDED_RELATED_QUEUED = [211, 213, 214, 215, 216, 217, 219];
  // #251–#257 是 layout-overflow-fix 補的極端資料：全在實作框，讓同一站超過 30 筆。
  const ADDED_EXTREME_QUEUED = [251, 252, 253, 254, 255, 256, 257];
  const ADDED_ALL = [...ADDED_BBW_QUEUED, ...ADDED_BBW_DECIDE, ...ADDED_BBW_OTHER, ...ADDED_QUEUED,...ADDED_SEV_QUEUED, ...ADDED_RELATED_QUEUED, ...ADDED_EXTREME_QUEUED, 164, 165, ...ADDED_REVIEW, ...ADDED_INFO, ...ADDED_STOPPED, 177, 178, 179, 180, 181, 182, 183, 184, 185, 186, 207, 262, 263, 264, 9205, 9206, 9207];
  // subtask-of-parent 補的主任務與子任務。它們也帶關卡與長標題，各種「缺一種」的測試要把它們一起拿掉。
  // #811–#816 是 parent-waiting-children 補的母任務與五筆子任務（規格框、實作框、待決定框、已關）。
  const ADDED_PARENT_WAITING = [811, 812, 813, 814, 815, 816];
  // #9120 是 task-stepper-spec 補的：規格框的需求被退回一次，現在在規格關卡等核准。
  // #9711–#9720 是 task-queued-step 補的：做完的一輪等了多久、在等別的任務、在等子任務的母任務、沒有編號的原因、跑過又在等。
  const ADDED_QUEUED_STEP = [9711, 9712, 9713, 9714, 9715, 9716, 9717, 9718, 9719, 9720];
  // #9780、#9781 是 article-lightbox 補的：文章裡有圖的證據。一個停在驗證關卡，一個停在審查關卡。
  const ADDED_LIGHTBOX = [9780, 9781];
  // #9784 是 evidence-article-layout 補的：兩輪證據文章，停在驗證關卡，沒有關聯。
  const ADDED_ARTICLE_LAYOUT = [9784];
  // #9785 是 article-wide-blocks 補的：比中間欄寬的內容，停在驗證關卡，沒有關聯。
  const ADDED_ARTICLE_WIDTH = [9785];
  // #9735、#9736 是 gate-parent-loading 補的：帶模式標籤的主任務，與它停在驗證關卡的子任務。
  const ADDED_GATE_PARENT = [9735, 9736];
  // #9860–#9865 是 no-screen-auto-mark 補的：帶 fac-gate-pm 的主任務與五筆停在驗證關卡、沒有畫面的子任務。
  // #9866 是 no-screen-body-line 補的：內文沒有那一行的子任務。
  const ADDED_NO_SCREEN = [9860, 9861, 9862, 9863, 9864, 9865, 9866];
  // #9880–#9889 是 station-drawer-card 補的：三筆主任務（規格框）與它們的子任務（實作框、待決定框、已關）。
  const ADDED_DRAWER = [9880, 9881, 9882, 9883, 9884, 9885, 9886, 9887, 9888, 9889];
  // task-split-order 補的五組任務：兩筆停在拆任務那一道、三筆主任務與它們的子任務、#9916 要等的 #9917。
  const ADDED_SPLIT = [9901, 9902, 9910, 9911, 9912, 9913, 9914, 9915, 9916, 9917, 9920, 9921, 9922, 9930, 9931];
  // #9995、#9996 是 #3335 補的：主任務（規格框、工人失敗）與它已關的子任務。
  const ADDED_PARENT_FAILED = [9995, 9996];
  // #9340–#9353 是 task-decide-mode 補的：規格框、實作框、停在驗證關卡、已關，與一筆主任務加四筆子任務。
  const ADDED_DECIDE_MODE = Array.from({ length: 14 }, (_, k) => 9340 + k);
  const ADDED_SUBTASK = [...ADDED_PARENT_FAILED, ...ADDED_DECIDE_MODE, ...ADDED_DRAWER,501, 1201, 9120, 9130, 9131, ...ADDED_SPLIT, ...ADDED_GATE_PARENT, ...ADDED_NO_SCREEN, ...ADDED_LIGHTBOX, ...ADDED_ARTICLE_LAYOUT, ...ADDED_ARTICLE_WIDTH, ...ADDED_QUEUED_STEP,...Array.from({ length: 11 }, (_, k) => 511 + k), ...ADDED_PARENT_WAITING];
  const dropIssues = (numbers) => (d) => {
    d.issues = d.issues.filter((i) => !numbers.includes(i.number) && !ADDED_SUBTASK.includes(i.number));
    return d;
  };
  // 實作框的任務：開著、只帶 fac-ready 一個狀態標籤。只留前 n 筆。
  const isImplementBox = (i) =>
    i.state === "open" && i.labels.filter((l) => STATUS.test(l)).length === 1 && i.labels.includes("fac-ready");
  const keepImplement = (n) => (d) => {
    let seen = 0;
    d.issues = d.issues.filter((i) => !isImplementBox(i) || ++seen <= n);
    return d;
  };
  const failsWith = (mutate, expected, file = ISSUES) =>
    withSeed(async (dir) => {
      edit(dir, file, mutate);
      const r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain(expected);
      return r;
    });

  const coverage = [
    ["上排（關卡）沒有任務", dropIssues([103, 109, 110, 114, 160, 161, 162, 327, ...ADDED_REVIEW, ...ADDED_STOPPED])],
    ["中排（站）沒有任務", (d) => {
      // #1301–#1305 是 spec-stage-label 補的，也在規格框。#9130、#9131 是 task-stepper-2 補的：規格已核准，不在關卡上。
      d.issues = d.issues.filter((i) => !ADDED_PARENT_WAITING.includes(i.number) && !ADDED_DRAWER.includes(i.number) && !ADDED_QUEUED_STEP.includes(i.number) && !ADDED_SPLIT.includes(i.number) && !ADDED_PARENT_FAILED.includes(i.number) && !ADDED_DECIDE_MODE.includes(i.number) &&!(i.number >= 1301 && i.number <= 1305) && ![9130, 9131, 524].includes(i.number)).filter((i) => ["fac-needs-info", "fac-needs-decision", "fac-wont-do", "fac-needs-spec", "fac-review-flagged", "fac-evidence"].some((l) => i.labels.includes(l)));
      return d;
    }],
    ["下排（等廠主補話或決定）沒有任務", dropIssues([104, 105, 106, ...ADDED_INFO, ...ADDED_DECIDE])],
    ["實作框的任務不到 13 筆", keepImplement(12)],
    ["沒有規格關卡等廠主的任務", dropIssues([103, 114, 327])],
    ["沒有審查關卡等廠主的任務", dropIssues([109, ...ADDED_REVIEW])],
    ["沒有驗證關卡等廠主的任務", dropIssues([110, 160, 161, 162, ...ADDED_STOPPED])],
    ["沒有補資訊等廠主的任務", dropIssues([104, ...ADDED_INFO])],
    ["沒有等超過一天的 waiting", dropIssues([103, 104, 105, 106, 109, 110, 114, 160, 161, 162, ...ADDED_ALL])],
    ["關卡上的任務沒有「Docker 回報失敗的容器」這一種", dropIssues([160])],
    ["關卡上的任務沒有「讀不到 Docker」這一種", dropIssues([109])],
    ["關卡上的任務沒有「最後一輪失敗而 Docker 上沒有容器」這一種", dropIssues([161])],
    ["關卡上的任務沒有「容器失敗加最後一輪失敗（兩種同時）」這一種", dropIssues([160])],
    ["關卡上的任務沒有「三種都不成立」這一種", dropIssues([103, 110, 114, 162, 327, ...ADDED_REVIEW, ...ADDED_STOPPED])],
  ];
  for (const [message, mutate] of coverage) {
    it(`缺「${message}」就失敗並指出`, async () => {
      await failsWith(mutate, message);
    });
  }

  it("沒有等 4 小時到一天的 waiting 就失敗，而且只指出這一項", async () => {
    const r = await failsWith((d) => {
      d.issues = d.issues.filter((i) => !ADDED_ALL.includes(i.number));
      return d;
    }, "沒有等 4 小時到一天的 waiting");
    expect(r.stderr).not.toContain("沒有等超過一天的 waiting");
  });

  // pipeline-standing：門檻從 seed/standing.json 讀。
  it("等廠主的任務不到門檻就失敗，門檻改大也失敗（不是寫死的數字）", async () => {
    await failsWith((d) => ({ ...d, waiting_min: 1000 }), "等廠主的任務不到 1000 筆", "standing.json");
  });

  it("沒有等了 4 小時前 10 秒內的 waiting 就失敗", async () => {
    await failsWith(dropIssues([165]), "沒有等了 4 小時前 10 秒內的 waiting");
  });

  it("沒有含長字串的標題就失敗", async () => {
    // #126、#190、#210、#219、#312、#9403 是別的任務補的長標題，標題也沒有空格，七筆要一起拿掉。
    await failsWith(dropIssues([126, 164, 190, 210, 219, 312, 9403]),"沒有標題含 40 字元以上沒有空格的長字串的任務");
  });

  // layout-overflow-fix：三種極端資料。拿掉一種，要失敗並指出缺哪一種。
  it("沒有等廠主 300 天以上的任務就失敗", async () => {
    await failsWith((d) => {
      const LATE = "2026-11-01T09:00:00Z";
      for (const i of d.issues) for (const e of i.timeline) if (Date.parse(e.at) < Date.parse("2026-03-01T00:00:00Z")) e.at = LATE;
      return d;
    }, "沒有等廠主 300 天以上的任務");
  });

  it("沒有標題 60 字以上的開著的任務就失敗", async () => {
    await failsWith((d) => {
      for (const i of d.issues) if (Array.from(i.title).length >= 60) i.title = Array.from(i.title).slice(0, 30).join("");
      return d;
    }, "沒有標題 60 字以上的開著的任務");
  });

  // pipeline-map-card-row：初始資料守衛（requirements 6.1 到 6.3）。
  it("實作框剛好 12 筆就失敗，訊息寫出現在幾筆", async () => {
    await failsWith(keepImplement(12), "實作框的任務不到 13 筆（現在 12 筆）");
  });

  it("實作框 13 筆不因這一條失敗", () =>
    withSeed(async (dir) => {
      edit(dir, ISSUES,keepImplement(13));
      const r = await run(dir);
      expect(r.stderr).not.toContain("實作框的任務不到");
    }));

  it("開著的任務標題都不超過 30 字就失敗並指出", async () => {
    await failsWith((d) => {
      for (const i of d.issues) i.title = Array.from(i.title).slice(0, 30).join("");
      return d;
    }, "沒有標題超過 30 字的開著的任務");
  });

  it("沒有任何一框開著 1 到 2 筆就失敗，並列出各框筆數", async () => {
    // 只留實作框的任務：只剩一框，而且遠多於 2 筆。
    const r = await failsWith((d) => {
      d.issues = d.issues.filter(isImplementBox);
      return d;
    }, "沒有任何一框（不含不處理）開著 1 到 2 筆的任務");
    expect(r.stderr).toContain("實作 ");
  });

  it("只有不處理框有 1 到 2 筆不算", async () => {
    await failsWith((d) => {
      const wont = d.issues.filter((i) => i.state === "open" && i.labels.includes("fac-wont-do"));
      d.issues = [...d.issues.filter(isImplementBox), ...wont.slice(0, 2)];
      return d;
    }, "沒有任何一框（不含不處理）開著 1 到 2 筆的任務");
  });

  // card-wider 1.1：至少一框（不含不處理）開著 3 到 6 筆，卡片才看得到「變寬但沒到上限」。
  it("沒有任何一框開著 3 到 6 筆就失敗，並列出各框筆數", async () => {
    // 只留實作框的任務：只剩一框，而且遠多於 6 筆。
    const r = await failsWith((d) => {
      d.issues = d.issues.filter(isImplementBox);
      return d;
    }, "沒有任何一框（不含不處理）開著 3 到 6 筆的任務");
    expect(r.stderr).toContain("實作 ");
  });

  it("只有不處理框有 3 到 6 筆不算", async () => {
    await failsWith((d) => {
      const wont = d.issues.filter((i) => i.state === "open" && i.labels.includes("fac-wont-do"));
      d.issues = [...d.issues.filter(isImplementBox), ...wont.slice(0, 3)];
      return d;
    }, "沒有任何一框（不含不處理）開著 3 到 6 筆的任務");
  });

  it("沒有一站開著 30 筆以上就失敗，並指出現在最多的一站有幾筆", async () => {
    await failsWith(dropIssues([...ADDED_EXTREME_QUEUED, ...ADDED_BBW_QUEUED, ...ADDED_PREVIEW_QUEUED, ...ADDED_RUNNING_LOG, ...ADDED_STEPPER_BACK, 9200, 9201, 9202, 9204, 525, 526, 9730, 9731, 9732, 9733, 9734, 9782, 9950]), "沒有任何一站開著 30 筆以上");
  });

  // middle-stepper 3.1：分辨站問過廠主又回來，待補充與待裁決各一種。拿掉一種，要失敗並指出缺哪一種。
  it("分辨站問過待補充又回來的任務拿掉就失敗", async () => {
    await failsWith(dropIssues([9114]), "沒有「待補充」這一種");
  });
  it("分辨站問過待裁決又回來的任務拿掉就失敗", async () => {
    await failsWith(dropIssues([9115]), "沒有「待裁決」這一種");
  });

  // task-stepper-implement 3.1：實作站被退回又做第二輪的任務。拿掉就要失敗。
  it("實作站被退回又做第二輪的任務拿掉就失敗", async () => {
    await failsWith(dropIssues([2470, 9190, 9986]), "實作站被退回又做第二輪的任務沒有");
  });

  // task-severity B2：等級的初始資料。拿掉一種，要失敗並指出缺哪一種。
  const SEV_LABELS = ["sev-normal", "sev-notice", "sev-important", "sev-major"];
  const stripSev = (keep) => (d) => {
    for (const i of d.issues) i.labels = i.labels.filter((l) => !SEV_LABELS.includes(l) || keep(i, l));
    return d;
  };
  const sevCases = [
    ["沒有任何一筆任務只帶 sev-normal", stripSev((i, l) => l !== "sev-normal")],
    ["沒有任何一筆任務只帶 sev-notice", stripSev((i, l) => l !== "sev-notice")],
    ["沒有任何一筆任務只帶 sev-important", stripSev((i, l) => l !== "sev-important")],
    ["沒有任何一筆任務只帶 sev-major", stripSev((i, l) => l !== "sev-major")],
    ["沒有在等廠主的 sev-major 任務", dropIssues([207])],
    ["沒有沒在等廠主的 sev-major 任務", dropIssues([208, 210])],
    ["沒有沒有等級標籤的任務", (d) => {
      for (const i of d.issues) if (!i.labels.some((l) => SEV_LABELS.includes(l))) i.labels.push("sev-normal");
      return d;
    }],
    ["沒有同時帶兩個等級標籤的任務", dropIssues([209])],
    ["沒有標題很長、含沒有空格的長字串、而且帶 sev-major 的任務", dropIssues([210])],
  ];
  for (const [message, mutate] of sevCases) {
    it(`缺等級的「${message}」就失敗並指出`, async () => {
      await failsWith(mutate, `seed 缺：${message}`);
    });
  }

  it("standing.json 不存在就失敗並指出", () =>
    withSeed(async (dir) => {
      drop(dir, "standing.json");
      const r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("standing.json");
    }));

  // task-move-flash：換框三筆的變化檔。
  it("seed/poll/move-three.json 只換兩筆就失敗，指出檔名與實際換了幾筆", async () => {
    await failsWith((d) => ({ issues: d.issues.slice(0, 2) }), "seed/poll/move-three.json 套用後要有至少 3 筆換框、而且排在那一框前 3 位（換框 2 筆、看得到 2 筆）", "poll/move-three.json");
  });

  it("seed/poll/move-three.json 換框的任務沒有長標題就失敗，指出檔名", async () => {
    await failsWith((d) => ({ issues: d.issues.map((e) => (e.number === 164 ? { number: 101, labels: ["fac-ready"] } : e)) }), "seed/poll/move-three.json 換框的任務裡要有一筆標題超過 80 個字元", "poll/move-three.json");
  });

  for (const name of ["change", "clear", "move-three"]) {
    it(`缺 seed/poll/${name}.json 就失敗並指出`, () =>
      withSeed(async (dir) => {
        drop(dir, `poll/${name}.json`);
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(`seed/poll/${name}.json 不存在`);
      }));

    it(`seed/poll/${name}.json 不是合法的 JSON 就失敗`, () =>
      withSeed(async (dir) => {
        put(dir, `poll/${name}.json`, "{壞掉");
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(`seed/poll/${name}.json 不是合法的 JSON`);
      }));

    it(`seed/poll/${name}.json 有不在 issues.json 的編號就失敗`, async () => {
      await failsWith((d) => ({ issues: [...d.issues, { number: 99999, labels: ["fac-ready"] }] }), `seed/poll/${name}.json 的 #99999`, `poll/${name}.json`);
    });

    it(`seed/poll/${name}.json 形狀不對就失敗`, async () => {
      await failsWith(() => ({ rows: [] }), `seed/poll/${name}.json 的形狀不合法`, `poll/${name}.json`);
    });
  }

  // station-run-hold 1.2：seed/poll/hold-fast.json。兩條檢查各自失敗，並指出檔名與實際符合幾筆。
  describe("hold-fast 變化檔", () => {
    const NAME = "seed/poll/hold-fast.json";
    const withTraces = (mutate, expected) =>
      withSeed(async (dir) => {
        mutate(dir);
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(expected);
        return r;
      });

    const TRACE = "poll/hold-fast-traces/t321-hold-fast-triage.json";

    it("拿掉動作紀錄，沒有該補的就失敗並指出檔名與 0 筆", async () => {
      const r = await withTraces((dir) => drop(dir, TRACE), `${NAME} 套用後要有至少 1 筆該補的`);
      expect(r.stderr).toContain("符合 0 筆");
    });

    it("那一輪打開頁面時就有（放在 traces/），輪數沒有變多，就不算該補的", async () => {
      await withTraces((dir) => {
        put(dir, "traces/t321-hold-fast-triage.json", read(dir, TRACE));
        drop(dir, TRACE);
      }, `${NAME} 套用後要有至少 1 筆該補的`);
    });

    it("兩筆都換成有動作紀錄，沒有不補的就失敗並指出檔名與 0 筆", async () => {
      const r = await withTraces((dir) => {
        const text = read(dir, TRACE);
        put(dir, "poll/hold-fast-traces/t322-hold-fast-triage.json", text.replaceAll("321", "322"));
      }, `${NAME} 套用後要有至少 1 筆不補的`);
      expect(r.stderr).toContain("符合 0 筆");
      expect(r.stderr).not.toContain("要有至少 1 筆該補的");
    });

    it("動作紀錄的開始時間早於 place.since 就不算該補的", async () => {
      await withTraces((dir) => {
        put(dir, TRACE, read(dir, TRACE).replaceAll("17961993", "17961000"));
      }, `${NAME} 套用後要有至少 1 筆該補的`);
    });

    it("換框前是進行中就不算該補的", async () => {
      await withTraces((dir) => {
        const d = JSON.parse(read(dir, "dispatch-running.json"));
        d["321"] = { skill: "fac-triage", signature: "fac-triage", started: "2026-12-04T11:59:50Z" };
        put(dir, "dispatch-running.json", JSON.stringify(d));
      }, `${NAME} 套用後要有至少 1 筆該補的`);
    });
  });

  // task-page-refresh：seed/poll/task-refresh.json。五種情況各自失敗並說明原因。
  describe("task-refresh 變化檔", () => {
    const FILE = "poll/task-refresh.json";
    const NAME = "seed/poll/task-refresh.json";
    const hiddenNumber = () =>
      readSeedIssues(SEED).find((i) => i.hidden_until === "task-refresh").number;

    it("缺檔就失敗並指出", () =>
      withSeed(async (dir) => {
        drop(dir, FILE);
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(`${NAME} 不存在`);
      }));

    it("不合法（JSON 壞掉、形狀不對、reveal 不是布林）就失敗並指出", async () => {
      await withSeed(async (dir) => {
        put(dir, FILE, "{壞掉");
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(`${NAME} 不是合法的 JSON`);
      });
      await failsWith(() => ({ rows: [] }), `${NAME} 的形狀不合法`, FILE);
      await failsWith((d) => ({ issues: d.issues.map((e) => (e.reveal ? { ...e, reveal: "yes" } : e)) }), `${NAME} 的形狀不合法`, FILE);
      // 一次跑三遍 seed-verify，每遍多了算通知那一步（讀一次 seed/），預設的 5 秒不夠。
    }, 30_000);

    it("reveal 的編號不在 issues.json 就失敗並指出", async () => {
      await failsWith((d) => ({ issues: d.issues.map((e) => (e.reveal ? { ...e, number: 99999 } : e)) }), `${NAME} 的 reveal #99999 不在 seed/issues/ 裡`, FILE);
    });

    it("reveal 的任務套用前就在清單（沒有 hidden_until）就失敗並指出", async () => {
      const n = hiddenNumber();
      await failsWith((d) => {
        for (const i of d.issues) if (i.number === n) delete i.hidden_until;
        return d;
      }, `${NAME} 的 reveal #${n} 套用前就在清單`);
    });

    it("套用後那一筆不在清單（沒有 reveal 指到它）就失敗並指出", async () => {
      const n = hiddenNumber();
      await failsWith((d) => ({ issues: d.issues.map((e) => (e.number === n ? { number: n } : e)) }), `${NAME} 套用後 #${n} 不在清單`, FILE);
    });

    it("沒有換任何一筆既有任務的標籤就失敗並指出", async () => {
      await failsWith((d) => ({ issues: d.issues.filter((e) => e.reveal) }), `${NAME} 沒有換任何一筆既有任務的標籤`, FILE);
    });
  });

  // 進行中只看 dispatch-running.json（status-fix #502）：派工紀錄對得上、結果簽名不同都不算數。
  it("dispatch-running.json 是空的就沒有跑中的任務，派工紀錄對得上也一樣", async () => {
    await failsWith(() => ({}), "沒有跑中的任務", "dispatch-running.json");
  });

  it("dispatch-running.json 只有異常框的任務：異常先判待決定，不算跑中", () =>
    withSeed(async (dir) => {
      const issues = readSeedIssues(dir);
      const anomaly = issues.filter((i) => i.state === "open" && i.labels.filter((l) => STATUS.test(l)).length >= 2);
      expect(anomaly.length).toBeGreaterThan(0);
      const running = {};
      for (const i of anomaly) running[i.number] = { skill: "fac-implement", signature: "fac-ready", started: "2026-12-04T11:59:50Z" };
      put(dir, "dispatch-running.json", JSON.stringify(running));
      const r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("沒有跑中的任務");
    }));

  it("沒有排隊的任務就失敗", () =>
    // 每一筆開著的、不是異常框的任務都當成跑中。
    withSeed(async (dir) => {
      const issues = readSeedIssues(dir);
      const running = {};
      for (const i of issues) {
        if (i.state !== "open") continue;
        if (i.labels.filter((l) => STATUS.test(l)).length >= 2) continue;
        running[i.number] = { skill: "fac-implement", signature: "fac-ready", started: "2026-12-04T11:59:50Z" };
      }
      put(dir, "dispatch-running.json", JSON.stringify(running));
      const r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("沒有排隊的任務");
    }));

  it("拿掉有 30 個子任務的父任務就失敗並指出", async () => {
    await failsWith((d) => {
      for (const i of d.issues) if ((i.relations?.sub_issues ?? []).length >= 30) delete i.relations.sub_issues;
      return d;
    }, "sub_issues 至少 30 個");
  });

  it("父任務列的子任務編號有一個不在 issues 裡就失敗並指出", async () => {
    await failsWith((d) => {
      d.issues = d.issues.filter((i) => i.relations?.parent === undefined || (i.relations.sub_issues ?? []).length > 0 || i.number !== d.issues.find((p) => (p.relations?.sub_issues ?? []).length >= 30).relations.sub_issues[0]);
      return d;
    }, "sub_issues 至少 30 個");
  });

  it("拿掉內文超過 8 行的任務就失敗並指出", async () => {
    await failsWith((d) => {
      for (const i of d.issues) if (i.body.split("\n").length > 8) i.body = "一行";
      return d;
    }, "內文超過 8 行");
  });

  // 關卡上的任務的關聯（specs/gate-related-tasks R3）：每一種拿掉都要失敗並指出。
  const byNum = (d, n) => d.issues.find((i) => i.number === n);
  // #9911–#9913 是 task-split-order 補的已上線子任務，被關卡上的 #9915 擋過。
  const ALL_RELATED = [211, 212, 213, 214, 215, 216, 217, 218, 219, 9911, 9912, 9913, ...Array.from({ length: 21 }, (_, k) => 230 + k)];
  const relCases = [
    ["規格關卡：有父任務也有子任務", (d) => void delete byNum(d, 103).relations.parent],
    ["審查關卡：被還開著的任務擋住，也擋住別人", (d) => void delete byNum(d, 109).relations.blocked_by],
    ["驗證關卡：被別的任務提到", (d) => void delete byNum(d, 110).relations.mentioned_by],
    [
      "補資訊或待決定：有關聯",
      (d) => {
        delete byNum(d, 104).relations;
        delete byNum(d, 105).relations;
        // subtask-of-parent 補的待決定子任務：自己的 parent 與主任務列的 sub_issues 都要拿掉
        delete byNum(d, 515).relations;
        byNum(d, 1201).relations.sub_issues = byNum(d, 1201).relations.sub_issues.filter((n) => n !== 515);
        // parent-waiting-children 補的待決定子任務 #814，與母任務列的 sub_issues。
        delete byNum(d, 814).relations;
        byNum(d, 811).relations.sub_issues = byNum(d, 811).relations.sub_issues.filter((n) => n !== 814);
        // station-drawer-card 補的待決定子任務 #9887，與主任務列的 sub_issues。
        delete byNum(d, 9887).relations;
        byNum(d, 9885).relations.sub_issues = byNum(d, 9885).relations.sub_issues.filter((n) => n !== 9887);
      },
    ],
    [
      "關卡上：沒有任何關聯",
      (d) => {
        // 關卡上沒有關聯的不只 #166：#114、#160–#162、#167、#169 也沒有，一起補上。
        for (const n of [114, 160, 161, 162, 166, 167, 169, 327, 2472, 9120, 9130, 9131, 9155, 9343, 9344, 9349, 9351, 9352, 9901, 9902, 9970, 9972, 9985, ...ADDED_LIGHTBOX, ...ADDED_ARTICLE_LAYOUT, ...ADDED_ARTICLE_WIDTH, ...ADDED_STOPPED]) byNum(d, n).relations = { mentioned_by: [101] };
      },
    ],
    [
      "關卡上：關聯超過二十筆",
      (d) => {
        d.issues = d.issues.filter((i) => !(i.number >= 230 && i.number <= 250));
        byNum(d, 168).relations.sub_issues = [217, 218, 219, 9001];
      },
    ],
    [
      "關聯裡：編號不在任務清單裡",
      (d) => {
        for (const i of d.issues) {
          for (const k of ["sub_issues", "blocked_by", "mentioned_by"]) if (i.relations?.[k]) i.relations[k] = i.relations[k].filter((n) => n !== 9001);
        }
      },
    ],
    [
      "關聯裡：已關掉",
      (d) => {
        for (const i of d.issues) if (ALL_RELATED.includes(i.number)) i.state = "open";
      },
    ],
    ["關聯裡：沒有內文", (d) => void (byNum(d, 217).body = "有內文")],
    [
      "關聯裡：沒有標籤事件",
      (d) => {
        // #230–#250 的時間線也只有「關掉」，一起補一筆標籤事件。#9921 是 task-split-order 的、關卡上 #9922 的擋住者，本來就有。
        for (const n of [218, ...Array.from({ length: 21 }, (_, k) => 230 + k)]) {
          byNum(d, n).timeline.push({ type: "labeled", label: "fac-ready", at: "2026-11-30T10:10:00Z", actor: "seed-owner" });
        }
      },
    ],
    ["關聯裡：標題與內文都很長", (d) => void (byNum(d, 219).title = "範例：短標題")],
    [
      "關聯裡：時間線有標籤事件，其中有停靠點標籤",
      (d) => {
        for (const n of [211, 214, 216, 219]) for (const e of byNum(d, n).timeline) if (e.label === "fac-needs-info" || e.label === "fac-needs-decision") e.label = "fac-triage";
      },
    ],
    ["一筆互相擋住（既被它擋住、也擋住它）", (d) => void delete byNum(d, 214).relations.blocked_by],
    ["關卡上一筆關係讀不到（relations_fail）", (d) => void [167, 9922].forEach((n) => delete byNum(d, n).relations_fail)],
  ];
  for (const [name, mutate] of relCases) {
    it(`缺關卡上關聯的「${name}」就失敗並指出`, async () => {
      await failsWith((d) => {
        mutate(d);
        return d;
      }, `關卡上的任務的關聯沒有「${name}」這一種`);
    });
  }

  it("通過時輸出列出關卡上關聯的各種情況", async () => {
    const r = await run();
    expect(r.status).toBe(0);
    for (const [name] of relCases) expect(r.stdout).toContain(`✓ ${name}`);
  });

  // blocked-by-who：把那一種的資料拿掉，要失敗並指出缺哪一種。
  const bbwCases = [
    ["在等：自己有還開著的擋住者", (d) => void d.issues.forEach((i) => i.relations && delete i.relations.blocked_by)],
    ["在等：主任務掛的擋住者（自己沒有）", (d) => void delete byNum(d, 311).relations.blocked_by],
    ["在等：多個擋住者", (d) => void [303, 304, 314, 9714, 9916].forEach((n) => (byNum(d, n).relations.blocked_by = [321]))],
    ["在等：很多個擋住者（至少六個）", (d) => void (byNum(d, 304).relations.blocked_by = [321, 322])],
    ["在等：擋住者不在任務清單裡", (d) => void (byNum(d, 305).relations.blocked_by = [321])],
    ["在等：標題含沒有空格的長字串", (d) => void (byNum(d, 312).title = "範例：在等（標題短）")],
    ["待派工：擋住者全部已關掉", (d) => void (byNum(d, 306).relations.blocked_by = [321])],
    ["待裁決：來源是上線", (d) => void d.pulls.forEach((p) => (p.state = "open")), PULLS],
    [
      "待裁決：來源是分辨",
      (d) =>
        void d.issues
          .filter((i) => i.labels.includes("fac-needs-decision"))
          .forEach((i) => i.timeline.forEach((e) => e.label === "fac-triage" && (e.label = "fac-needs-info"))),
    ],
    ["待裁決：讀不出來源", (d) => void (byNum(d, 310).timeline = [{ type: "labeled", label: "fac-triage", at: "2026-12-03T09:30:00Z", actor: "seed-owner" }, ...byNum(d, 310).timeline])],
  ];
  for (const [name, mutate, file] of bbwCases) {
    it(`缺 blocked-by-who 的「${name}」就失敗並指出`, async () => {
      await failsWith((d) => {
        mutate(d);
        return d;
      }, `blocked-by-who 的初始資料沒有「${name}」這一種`, file);
    });
  }

  it("通過時輸出列出 blocked-by-who 的各種情況", async () => {
    const r = await run();
    expect(r.status).toBe(0);
    for (const [name] of bbwCases) expect(r.stdout).toContain(`✓ ${name}`);
  });

  // decide-three-groups 1.1：待決定的三種。
  const threeCases = [
    ["先放著（fac-needs-decision、內文第一行是先放著那一句）", dropIssues([262, 264])],
    ["要介入的待裁決（fac-needs-decision、內文第一行不是先放著那一句）", (d) => {
      d.issues = d.issues.filter((i) => !(i.labels.includes("fac-needs-decision") && !String(i.body ?? "").startsWith("先放著，等廠主說開始。")));
      return d;
    }],
    ["先放著而且是 fac-sev-major", dropIssues([264])],
  ];
  for (const [name, mutate] of threeCases) {
    it(`缺待決定三種的「${name}」就失敗並指出`, async () => {
      await failsWith(mutate, `待決定的三種初始資料沒有「${name}」這一種`);
    });
  }

  // spec-stage-label 1.2：五筆規格框任務各自預期的標籤；#103、#114、#811 是 null；沒有孤兒規格。
  describe("規格標籤的初始資料", () => {
    it("通過時輸出列出五筆的標籤與三筆 null", async () => {
      const r = await run();
      expect(r.status).toBe(0);
      for (const [n, label] of [[1301, "需求"], [1302, "需求"], [1303, "設計"], [1304, "拆任務"], [1305, "拆任務"], [103, "null"], [114, "null"], [811, "null"]]) {
        expect(r.stdout).toContain(`✓ #${n}：${label}`);
      }
    });

    it("設計那一筆的 design 改成已產出，標籤變了就失敗並指出", async () => {
      await failsWith((d) => {
        // 三道都產出而且核准，phase 不變：落在「拆任務」。
        d.approvals.design = { generated: true, approved: true };
        d.approvals.tasks = { generated: false, approved: false };
        return d;
      }, "#1303 的規格標籤要是 設計（現在 拆任務）", "specs/stage-design/spec.json");
    });

    it("需求（有檔）那一筆的 requirements 改成已產出，標籤變了就失敗並指出", async () => {
      await failsWith((d) => {
        d.approvals.requirements = { generated: true, approved: true };
        return d;
      }, "#1301 的規格標籤要是 需求（現在 設計）", "specs/stage-req/spec.json");
    });

    it("拿掉需求（沒檔）那一筆就失敗並指出", async () => {
      await failsWith(dropIssues([1302]), "#1302 的規格標籤要是 需求（現在 不在圖上）");
    });

    it("拆任務那一筆的 phase 改成 implementing，標籤變 null 就失敗並指出", async () => {
      await failsWith((d) => {
        d.phase = "implementing";
        return d;
      }, "#1304 的規格標籤要是 拆任務（現在 null）", "specs/stage-tasks/spec.json");
    });

    it("spec.json 的 issue 對不到任務就失敗並指出", async () => {
      await failsWith((d) => {
        d.issue = 99998;
        return d;
      }, "issue 99998 對不到任何任務", "specs/stage-long/spec.json");
    });
  });

  it("通過時輸出列出待決定的三種", async () => {
    const r = await run();
    expect(r.status).toBe(0);
    for (const [name] of threeCases) expect(r.stdout).toContain(`✓ ${name}`);
  });

  // decide-answer 3.1：待裁決任務的題目留言。
  describe("待裁決任務的題目留言", () => {
    const MISSING = "待裁決任務沒有派工帳號寫的題目留言";
    const decideComments = (d, fn) => {
      for (const i of d.issues)
        if (i.labels.includes("fac-needs-decision")) i.timeline = i.timeline.map((e) => (e.type === "commented" ? fn(e) : e));
      return d;
    };

    it("真的 seed/ 有那一則留言", () => {
      const issues = readSeedIssues(SEED);
      const n = issues.find((i) => i.number === 259);
      const c = n.timeline.find((e) => e.type === "commented");
      expect(c.actor).toBe("seed-owner");
      expect(c.body).toContain("## 要廠主決定");
      expect(c.body).toContain("## 執行紀錄");
    });

    it("留言不是派工帳號寫的就失敗並指出", async () => {
      await failsWith((d) => decideComments(d, (e) => ({ ...e, actor: "someone-else" })), MISSING);
    });

    it("拿掉留言就失敗並指出", async () => {
      await failsWith((d) => {
        for (const i of d.issues) i.timeline = i.timeline.filter((e) => !(e.type === "commented" && String(e.body).includes("要廠主決定")));
        return d;
      }, MISSING);
    });

    it("選項表格只有一列就失敗並指出", async () => {
      await failsWith((d) => decideComments(d, (e) => ({ ...e, body: e.body.replace(/\| B \|[^\n]*\n/, "") })), MISSING);
    });

    it("沒有推薦就失敗並指出", async () => {
      await failsWith((d) => decideComments(d, (e) => ({ ...e, body: e.body.replace("我推薦 A", "我沒有意見") })), MISSING);
    });

    it("沒有執行紀錄段就失敗並指出", async () => {
      await failsWith((d) => decideComments(d, (e) => ({ ...e, body: e.body.replace("## 執行紀錄", "## 其他") })), MISSING);
    });
  });

  it("relations_fail 放在不是關卡上的任務就失敗", async () => {
    await failsWith((d) => {
      byNum(d, 102).relations_fail = true;
      return d;
    }, "relations_fail 只能放在關卡上的任務");
  });

  it("seed/now.txt 不是 ISO 8601 就失敗並寫出檔名", () =>
    withSeed(async (dir) => {
      put(dir, "now.txt", "abc\n");
      const r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("now.txt");
    }));

  // 動作紀錄的十種情況：把那一種的檔案移走，要失敗並指出缺哪一種。
  const traceCases = [
    ["一站一輪", ["t101-triage-one-round.json", "t104-missing-fields.json", "t105-long-input.json", "t106-no-tool-calls.json", "t103-blocked-round.json", "t161-gate-last-round-failed-no-container.json"]],
    ["一站至少 12 輪", ["t112-implement-many-rounds.json"]],
    ["失敗至少 2 輪的一站", ["t112-implement-many-rounds.json"]],
    // drawer-run-position 的 #9796 也有一輪兩者都高：平常的三輪拿掉，那一站就只剩一輪。
    ["token 偏高的一輪", ["t102-high-tokens-and-cost.json", "t126-duration-and-tokens-high.json", "t9796-verify-usual.json"]],
    ["被擋過的一輪", ["t103-blocked-round.json", "t112-implement-many-rounds.json"]],
    ["時間偏高但 token 不高的一輪", ["t125-duration-high-tokens-normal.json"]],
    ["token 與時間都偏高的一輪", ["t126-duration-and-tokens-high.json", "t9796-verify-usual.json"]],
    ["缺時間的一輪", ["t127-duration-missing.json"]],
    ["不到一秒的一輪", ["t128-duration-under-one-second.json"]],
    ["只有兩輪、時間相差數倍的一站", ["t129-duration-two-rounds.json"]],
    ["缺 token 與費用與模型的一輪", ["t104-missing-fields.json"]],
    ["輸入超過 300 字元並含像 HTML 的字的工具呼叫", ["t105-long-input.json"]],
  ];
  for (const [message, files] of traceCases) {
    it(`缺動作紀錄「${message}」就失敗並指出`, () =>
      withSeed(async (dir) => {
        for (const f of files) drop(dir, `traces/${f}`);
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(message);
      }));
  }

  it("缺動作紀錄「一輪沒有工具呼叫」就失敗並指出（每一輪都補一個工具呼叫）", () =>
    withSeed(async (dir) => {
      for (const f of readdirSync(join(dir, "traces"))) {
        const p = `traces/${f}`;
        let doc;
        try {
          doc = JSON.parse(read(dir, p));
        } catch {
          continue;
        }
        for (const rs of doc.resourceSpans) {
          for (const ss of rs.scopeSpans) {
            const roots = ss.spans.filter((s) => !s.parentSpanId);
            for (const s of roots) {
              ss.spans.push({
                spanId: `x${s.spanId}`,
                parentSpanId: s.spanId,
                name: "Read",
                startTimeUnixNano: s.startTimeUnixNano,
                attributes: [{ key: "tool.name", value: { stringValue: "Read" } }],
              });
            }
          }
        }
        put(dir, p, JSON.stringify(doc));
      }
      const r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("一輪沒有工具呼叫");
    }));

  it("seed/traces/ 不存在就失敗", () =>
    withSeed(async (dir) => {
      drop(dir, "traces");
      const r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("seed/traces/ 不存在");
    }));

  it("沒有「一站零輪」的任務就失敗", () =>
    // 每一筆有紀錄的任務都補齊七站的 span。
    withSeed(async (dir) => {
      const skills = ["fac-triage", "fac-spec", "fac-implement", "fac-review", "fac-verify", "fac-ship", "fac-monitor"];
      const spans = [];
      for (const i of readSeedIssues(dir)) {
        skills.forEach((skill, k) => {
          spans.push({
            spanId: `z${i.number}${k}`,
            startTimeUnixNano: "1767225600000000000",
            attributes: [
              { key: "fac.task", value: { intValue: String(i.number) } },
              { key: "fac.skill", value: { stringValue: skill } },
            ],
          });
        });
      }
      put(dir, "traces/z-all.json", JSON.stringify({ resourceSpans: [{ scopeSpans: [{ spans }] }] }));
      const r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("一站零輪");
    }));

  it("任一個動作紀錄檔含 /home/ 就失敗並指出檔名", () =>
    withSeed(async (dir) => {
      const p = "traces/t106-no-tool-calls.json";
      put(dir, p, read(dir, p).replace('"fac-triage", "kind"', '"/home/someone/x", "kind"'));
      const r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("t106-no-tool-calls.json");
      expect(r.stderr).toContain("/home/");
    }));

  it("任一個動作紀錄檔含 .factory/traces 就失敗", () =>
    withSeed(async (dir) => {
      const p = "traces/t107-not-a-station-skill.json";
      put(dir, p, read(dir, p).replace('"fac-improve-triage", "kind"', '".factory/traces/x", "kind"'));
      const r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain(".factory/traces");
    }));

  // status-fix 1.1：兩筆初始資料。拿掉哪一筆，就要說出缺的是哪一筆。
  it("拿掉停在 fac-needs-decision 的那一筆就失敗並指出", async () => {
    await failsWith(dropIssues([259]), "沒有停在 fac-needs-decision、派工紀錄對得上而結果簽名不同的任務");
  });

  it("停在 fac-needs-decision 的那一筆，結果簽名等於現在的簽名就失敗並指出", async () => {
    await failsWith((d) => ({ ...d, 259: { signature: "fac-needs-decision", result: "advanced" } }), "沒有停在 fac-needs-decision、派工紀錄對得上而結果簽名不同的任務", "dispatch-outcome.json");
  });

  it("停在 fac-needs-decision 的那一筆，派工紀錄沒有它就失敗並指出", async () => {
    await failsWith((d) => {
      delete d[259];
      return d;
    }, "沒有停在 fac-needs-decision、派工紀錄對得上而結果簽名不同的任務", "dispatch-state.json");
  });

  // #111 本來就同時帶兩個標籤，所以檢查要兩筆；拿掉 #260 要紅，並寫出現在幾筆。
  it("拿掉同時帶 fac-ready 與 fac-in-pr 的那一筆就失敗並指出", async () => {
    await failsWith(dropIssues([260]), "同時帶 fac-ready 與 fac-in-pr、不帶要廠主做的標籤的任務不到 2 筆（現在 1 筆）");
  });

  it("同時帶 fac-ready 與 fac-in-pr 的那一筆多帶 fac-evidence 就失敗並指出", async () => {
    await failsWith((d) => {
      d.issues.find((i) => i.number === 260).labels.push("fac-evidence");
      return d;
    }, "同時帶 fac-ready 與 fac-in-pr、不帶要廠主做的標籤的任務不到 2 筆（現在 1 筆）");
  });

  // factory-settings 1.3：設定的初始資料。拿掉哪一種，就要說出缺的是哪一種。
  describe("factory-settings 的初始資料", () => {
    const missing = (name) => `factory-settings 的初始資料沒有「${name}」這一種`;
    const withoutFile = (file, expected) =>
      withSeed(async (dir) => {
        drop(dir, `factory/${file}`);
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(expected);
      });

    it("拿掉舊的 dispatch.autopilot 那一種 factory.json 就失敗並指出", async () => {
      await withoutFile("factory-legacy.json", missing("沒有 dispatch.gates 而有舊的 dispatch.autopilot 的 factory.json"));
    });

    it("拿掉 dispatch.gates 等於某個套餐那一種就失敗並指出", async () => {
      await withoutFile("factory-preset.json", missing("dispatch.gates 等於某個套餐的 factory.json"));
    });

    it("拿掉 dispatch.gates 不等於任何套餐那一種就失敗並指出", async () => {
      await withoutFile("factory-custom.json", missing("dispatch.gates 不等於任何套餐的 factory.json"));
    });

    it("沒有 gates.json 就失敗並指出", async () => {
      await withoutFile("gates.json", "seed/factory/gates.json 讀不到或不是合法的 JSON");
    });

    it("把自訂那一種改成剛好等於套餐，就沒有不等於任何套餐的了", () =>
      withSeed(async (dir) => {
        edit(dir, "factory/factory-custom.json", (d) => {
          d.dispatch.gates = { requirements: "stop", design: "stop", tasks: "stop", review: "stop", verify: "stop" };
          return d;
        });
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(missing("dispatch.gates 不等於任何套餐的 factory.json"));
      }));

    it("拿掉審查那一格是停的任務就失敗並指出", async () => {
      // 帶 fac-review-clean 或 fac-review-flagged、開著、沒有 fac-gate-reviewed：全部拿掉。
      await failsWith((d) => {
        d.issues = d.issues.filter((i) => i.state !== "open" || !(i.labels.includes("fac-review-clean") || i.labels.includes("fac-review-flagged")) || i.labels.includes("fac-gate-reviewed"));
        return d;
      }, missing("審查那一格是「停」的任務（開著、帶 fac-review-clean 或 fac-review-flagged、沒有 fac-gate-reviewed）"));
    });

    it("帶了 fac-gate-reviewed 的不算審查那一格是停的任務", async () => {
      await failsWith((d) => {
        for (const i of d.issues) if (i.labels.includes("fac-review-clean") || i.labels.includes("fac-review-flagged")) i.labels.push("fac-gate-reviewed");
        return d;
      }, missing("審查那一格是「停」的任務（開著、帶 fac-review-clean 或 fac-review-flagged、沒有 fac-gate-reviewed）"));
    });

    it("沒有任何一種 factory.json 的審查那一格是停，就算有任務也失敗", () =>
      withSeed(async (dir) => {
        for (const f of ["factory-preset.json", "factory-custom.json"]) {
          edit(dir, `factory/${f}`, (d) => {
            d.dispatch.gates.review = "auto";
            return d;
          });
        }
        edit(dir, "factory/factory-legacy.json", (d) => {
          d.dispatch.autopilot.when = "all";
          return d;
        });
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(missing("審查那一格是「停」的任務（開著、帶 fac-review-clean 或 fac-review-flagged、沒有 fac-gate-reviewed）"));
      }));

    it("拿掉帶套餐標籤的主任務就失敗並指出", async () => {
      await failsWith((d) => {
        for (const i of d.issues) i.labels = i.labels.filter((l) => !l.startsWith("fac-gate-"));
        return d;
      }, missing("自己帶套餐標籤、有子任務的主任務"));
    });

    it("拿掉沿用主任務套餐的子任務就失敗並指出", async () => {
      await failsWith((d) => {
        for (const i of d.issues) if ([402, 9150, 9152, 9346, 9735, 9860].includes(i.relations?.parent)) i.labels.push("fac-gate-general");
        return d;
      }, missing("沿用主任務套餐的子任務（自己沒有套餐標籤）"));
    });
  });

  it("只有一種派工簽名格式就失敗", () =>
    withSeed(async (dir) => {
      edit(dir, "dispatch-state.json", (d) => Object.fromEntries(Object.entries(d).filter(([, v]) => !v.includes("|"))));
      const r = await run(dir);
      expect(r.status).toBe(1);
      expect(r.stderr).toContain("簽名");
    }));

  // waiting-reason-line 3.1：刪掉任何一種的那一筆都要失敗。
  for (const [name, pick] of [
    ["slots-full", (r) => r.code === "slots-full"],
    ["ci-running", (r) => r.code === "ci-running" && r.number !== 169],
    ["mergeable-pending", (r) => r.code === "mergeable-pending"],
    ["merged", (r) => r.code === "merged"],
    ["main-checkout-busy", (r) => r.code === "main-checkout-busy"],
    ["worker-failed", (r) => r.code === "worker-failed"],
    ["pr-missing", (r) => r.code === "pr-missing"],
    ["held（短）", (r) => r.code === "held" && Array.from(r.reason).length <= 80],
    ["held（超過 80 字）", (r) => r.code === "held" && Array.from(r.reason).length > 80],
    ["標籤對不上", (r) => r.number === 169],
    ["代號不在表上", (r) => r.number === 166 || r.number === 9719 || r.code === "worker-stopped" || r.code === "advanced-stuck" || r.code === "evidence"], // worker-stopped、advanced-stuck 等 waitingLine 補上才在表上
    ["human 是 true", (r) => r.human === true],
    ["已標合併中", (r) => r.number === 108],
  ]) {
    it(`等待檔刪掉「${name}」那一筆就失敗`, () =>
      withSeed(async (dir) => {
        edit(dir, "dispatch-waiting.json", (d) => ({ ...d, tasks: d.tasks.filter((r) => !pick(r)) }));
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain("dispatch-waiting.json");
      }));
  }

  // no-screen-auto-mark 1.2、no-screen-body-line 1.3：沒有畫面的子任務六種情況，各拿掉一種就失敗並指出。
  const editBody = (n, fn) => (dir) => edit(dir, ISSUES, (d) => {
    const i = d.issues.find((x) => x.number === n);
    i.body = fn(i.body);
    return d;
  });
  const dropTask = (n) => (dir) => edit(dir, ISSUES, (d) => {
    d.issues = d.issues.filter((i) => i.number !== n);
    return d;
  });
  const editPull = (n, fn) => (dir) => edit(dir, PULLS, (d) => {
    fn(d.pulls.find((p) => p.number === n));
    return d;
  });
  const noScreenCases = [
    ["拿掉 #9861", dropTask(9861), "符合放行條件、CI 全綠"],
    ["拿掉 #9862", dropTask(9862), "符合放行條件、CI 還在跑"],
    ["拿掉 #9863", dropTask(9863), "符合放行條件、CI 失敗、派工還沒停下來"],
    ["拿掉 #9864", dropTask(9864), "CI 失敗、派工停下來"],
    ["拿掉 #9865", dropTask(9865), "自己貼 PM 模式標籤、其餘條件都成立"],
    ["拿掉 #9866", dropTask(9866), "其餘條件都成立、內文沒有那一行"],
    ["#9861 的內文拿掉那一行", editBody(9861, (b) => b.replace("\n驗證：沒有可操作的畫面", "")), "符合放行條件、CI 全綠"],
    ["#9866 的內文補上那一行", editBody(9866, (b) => `${b}\n\n驗證：沒有可操作的畫面`), "其餘條件都成立、內文沒有那一行"],
    ["主任務沒有模式標籤", (dir) => edit(dir, ISSUES, (d) => {
      const p = d.issues.find((i) => i.number === 9860);
      p.labels = p.labels.filter((l) => l !== "fac-gate-pm");
      return d;
    }), "符合放行條件、CI 全綠"],
    ["證據沒有寫沒有畫面", editPull(9871, (p) => {
      for (const c of p.comments) c.body = c.body.replace("整筆沒有可操作的畫面：是", "整筆沒有可操作的畫面：否");
    }), "符合放行條件、CI 全綠"],
    ["證據寫兩次比對不一致", editPull(9871, (p) => {
      p.comments.at(-1).body += "\n\n兩次比對不一致：是";
    }), "符合放行條件、CI 全綠"],
    ["風險說明不是好撤銷 × 小範圍", editPull(9871, (p) => {
      p.comments[0].body = p.comments[0].body.replace("好撤銷 × 小範圍", "好撤銷 × 大範圍");
    }), "符合放行條件、CI 全綠"],
    ["證據的 commit 碼對不上 head", editPull(9871, (p) => {
      p.head_sha = "f".repeat(40);
    }), "符合放行條件、CI 全綠"],
    ["CI 紅的沒有 ci_followup", editPull(9873, (p) => {
      delete p.ci_followup;
    }), "符合放行條件、CI 失敗、派工還沒停下來"],
    ["等 CI 的紀錄換了理由", (dir) => edit(dir, "dispatch-waiting.json", (d) => {
      d.tasks.find((r) => r.number === 9862).reason = "不派工。待核准：看證據，然後合併或退回";
      return d;
    }), "符合放行條件、CI 還在跑"],
    ["停下來那一筆沒有等待紀錄", (dir) => edit(dir, "dispatch-waiting.json", (d) => {
      d.tasks = d.tasks.filter((r) => r.number !== 9864);
      return d;
    }), "CI 失敗、派工停下來"],
  ];
  for (const [name, mutate, message] of noScreenCases) {
    it(`沒有畫面的子任務：${name}就失敗並指出`, () =>
      withSeed(async (dir) => {
        mutate(dir);
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(`沒有畫面的子任務的初始資料沒有「${message}」`);
      }));
  }

  // run-record 3.1：五種各拿掉一種就失敗並指出。
  const RR =(stem, ext) => `run-records/20261203-${stem}.${ext}`;
  const runRecordCases = [
    ["成功的一輪", RR("101500-fac-implement-112", "jsonl"), (t) => t.replaceAll('"subtype":"success"', '"subtype":"error_x"')],
    // task-run-record 1.3 加的 118 也有失敗與被擋，所以兩個檔案都要拿掉。drawer-run-position 的 9796 也是。
    [
      "有失敗與被擋的一輪",
      [RR("093000-fac-implement-112", "jsonl"), "run-records/20261205-090000-fac-implement-118.jsonl", "run-records/20261204-100000-fac-implement-9701.jsonl", "run-records/20261204-090000-fac-verify-9796.jsonl"],
      (t) => t.replaceAll(',"denied":true', ""),
    ],
    ["正在跑的一輪", "run-records/docker.json", (t) => t.replaceAll('"running"', '"gone"')],
    [".log 是空的一輪", RR("123000-fac-review-115", "log"), () => "10:00:00  有內容\n"],
    [
      "兩個檔案都空的一輪",
      "run-records/docker.json",
      (t) => JSON.stringify({ ...JSON.parse(t), "20261203-110000-fac-implement-113": { alive: "gone", lines: [] } }),
    ],
  ];
  for (const [name, file, change] of runRecordCases) {
    it(`一輪的合成紀錄：拿掉「${name}」就失敗並指出`, () =>
      withSeed(async (dir) => {
        for (const f of Array.isArray(file) ? file : [file]) put(dir, f, change(read(dir, f)));
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(`seed/run-records/ 沒有「${name}`);
      }));
  }

  // task-run-record 1.3：極端情況各拿掉一種就失敗並指出。
  const TR = "run-records/20261205-090000-fac-implement-118";
  const trCases = [
    ["一輪超過 100 個動作", `${TR}.jsonl`, (t) => t.split("\n").filter((l) => !/"id":"t(?:[6-9]\d|10\d)"/.test(l)).join("\n")],
    ["很長的錯誤訊息", `${TR}.log`, () => "09:05:41  失敗：短\n"],
    ["讀不到 Docker 而正在跑的任務", "run-records/docker.json", (t) => t.replaceAll('"unknown"', '"gone"')],
    [
      "沒有存的輪",
      "run-logs/index.json",
      (t) => t.replaceAll('"log": "none"', '"log": "saved"'),
    ],
  ];
  for (const [name, file, change] of trCases) {
    it(`執行紀錄的初始資料：拿掉「${name}」就失敗並指出`, () =>
      withSeed(async (dir) => {
        put(dir, file, change(read(dir, file)));
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(`執行紀錄的初始資料沒有「${name}`);
      }));
  }

  // task-split-order 1.2：五份規格、它們的任務與拆單的退回歷史拿掉任一樣就失敗並指出。
  const SPLIT_SPECS = ["split-wait", "split-plain", "split-open", "split-unreadable", "split-single"];
  for (const name of SPLIT_SPECS) {
    it(`task-split-order：拿掉 specs/${name} 就失敗並指出`, () =>
      withSeed(async (dir) => {
        drop(dir, `specs/${name}`);
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(`task-split-order 的初始資料缺 specs/${name}/`);
      }));
  }

  // spec-criteria-table 1.1：左右對照要畫的寫法少一種就失敗並指出。
  const dropLines = (re) => (text) => text.split("\n").filter((l) => !re.test(l)).join("\n");
  const swap = (re, to) => (text) => text.replace(re, to);
  const criteriaCases = [
    ["stepper-demo", "When 開頭", dropLines(/^\d+\. When /)],
    ["stepper-demo", "If 有 then", swap(/([,，] ?)then the /g, "$1the ")],
    ["stepper-demo", "If 沒有 then", swap(/^(\d+\. If .+?[,，] ?)the /gm, "$1then the ")],
    ["stepper-demo", "While 開頭", dropLines(/^\d+\. While /)],
    ["stepper-demo", "Where 開頭", dropLines(/^\d+\. Where /)],
    ["stepper-demo", "In 開頭", dropLines(/^\d+\. In /)],
    ["stepper-demo", "The 開頭", dropLines(/^\d+\. The /)],
    ["stepper-demo", "半形逗號", swap(/, (then )?the /g, "， $1the ")],
    ["stepper-demo", "全形逗號", swap(/，/g, ", ")],
    ["stepper-demo", "第二個關鍵字", swap(/ (when|if|while) /g, " 而且 ")],
    ["stepper-demo", "結果以「不」開頭", swap(/ shall 不/g, " shall 仍然不")],
    ["stepper-demo", "很長而且不只一個的原稿檔名", swap(/（原稿：[^）]*）/g, "（原稿：`a.png`）")],
    ["stepper-demo", "底下有子清單", dropLines(/^\s+- /)],
    ["stepper-demo", "拆不開", dropLines(/^\d+\. (?!.*\bshall\b)/)],
    ["stepper-demo", "shall not", swap(/shall not/g, "shall")],
    ["stepper-demo", "很長的字", swap(/[A-Za-z0-9_-]{60,}/g, "短字")],
    ["stepper-demo", "拆得開的使用者故事", dropLines(/User Story:\*\* 身為.+以便/)],
    ["stepper-demo", "拆不開的使用者故事", dropLines(/User Story:\*\* (?!身為)/)],
    ["ulog-g1", "使用者故事", dropLines(/User Story/)],
    ["ulog-g1", "When 開頭", dropLines(/^\d+\. When /)],
    ["ulog-g1", "If 開頭", dropLines(/^\d+\. If /)],
    ["ulog-g1", "The 開頭", dropLines(/^\d+\. The /)],
    ["ulog-g1", "流程圖", swap(/```mermaid/, "```text")],
    ["ulog-g1", "表格", dropLines(/^\|/)],
  ];
  for (const [spec, what, change] of criteriaCases) {
    it(`左右對照：${spec} 拿掉「${what}」就失敗並指出`, () =>
      withSeed(async (dir) => {
        const file = `specs/${spec}/requirements.md`;
        const next = change(read(dir, file));
        expect(next).not.toBe(read(dir, file));
        put(dir, file, next);
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(`左右對照的初始資料 ${file} 沒有「${what}」`);
      }));
  }

  const historyFile = "spec-versions/stepper-demo/requirements.md.json";
  const criteriaHistoryCases = [
    ["最新一版跟現在的不一樣", (v) => [v[0], { ...v[1], content: `${v[1].content}\n多一行\n` }], "最新的歷史版本跟 requirements.md 不一樣"],
    ["第 1 版沒有驗收條件", (v) => [{ ...v[0], content: "## Overview\n" }, v[1]], "有歷史版本沒有驗收條件清單"],
  ];
  for (const [name, change, message] of criteriaHistoryCases) {
    it(`左右對照：${name}就失敗並指出`, () =>
      withSeed(async (dir) => {
        edit(dir, historyFile, change);
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(message);
      }));
  }

  const splitCases = [
    ["拿掉一筆子任務", (dir) => edit(dir, ISSUES, (d) => ({ issues: d.issues.filter((i) => i.number !== 9913) })), "缺任務 #9913"],
    ["拿掉 #9916 要等的外面那一筆", (dir) => edit(dir, ISSUES, (d) => ({ issues: d.issues.filter((i) => i.number !== 9917) })), "缺任務 #9917"],
    [
      "拆單歷史只剩兩版",
      (dir) => edit(dir, "spec-versions/split-wait/spec.json.json", (v) => v.slice(1)),
      "split-wait 的 spec.json 歷史不是「拆單寫好、退回、再寫好」三版",
    ],
    ["拿掉舊版拆單全文", (dir) => drop(dir, "spec-versions/split-wait/tasks.md.json"), "split-wait 的 tasks.md 歷史不是兩個不同的版本"],
    [
      "拿掉退回的留言",
      (dir) =>
        edit(dir, ISSUES, (d) => {
          for (const i of d.issues) if (i.number === 9901) i.timeline = i.timeline.filter((e) => e.type !== "commented");
          return d;
        }),
      "split-wait 的任務上沒有退回 tasks 的留言",
    ],
  ];
  for (const [name, mutate, message] of splitCases) {
    it(`task-split-order：${name}就失敗並指出`, () =>
      withSeed(async (dir) => {
        mutate(dir);
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(message);
      }));
  }

  const machineCases = [
    ["少一份情境", (dir) => drop(dir, "machines/parked.json"), "seed/machines/parked.json 讀不到或不是合法的 JSON"],
    ["一份壞掉", (dir) => put(dir, "machines/two.json", "{"), "seed/machines/two.json 讀不到或不是合法的 JSON"],
    ["一份缺鍵", (dir) => edit(dir, "machines/lost.json", ({ remote: _remote, ...rest }) => rest), "seed/machines/lost.json 要有 factory、status、remote"],
  ];
  for (const [name, mutate, message] of machineCases) {
    it(`multi-machine：${name}就失敗並指出`, () =>
      withSeed(async (dir) => {
        mutate(dir);
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(message);
      }));
  }

  // machine-address 1.3：預覽的假位址。
  const addressCases = [
    ["少一份", (dir) => drop(dir, "addresses/long.json"), "seed/addresses/long.json 讀不到或不是合法的 JSON"],
    ["少一台", (dir) => edit(dir, "addresses/default.json", ({ addresses: { h1: _h1, ...rest } }) => ({ addresses: rest })), "seed/addresses/default.json 的 addresses 要有 main、h0、h1"],
    ["default 有讀不到的", (dir) => edit(dir, "addresses/default.json", (d) => ({ addresses: { ...d.addresses, h1: null } })), "seed/addresses/default.json：每一台都要有位址"],
    ["fail 的第一台輔機有位址", (dir) => put(dir, "addresses/fail.json", read(dir, "addresses/default.json")), "seed/addresses/fail.json：只有 h0 是 null"],
    ["fail-main 的主機有位址", (dir) => put(dir, "addresses/fail-main.json", read(dir, "addresses/default.json")), "seed/addresses/fail-main.json：只有 main 是 null"],
    ["long 不是最長的位址", (dir) => put(dir, "addresses/long.json", read(dir, "addresses/default.json")), "seed/addresses/long.json：全部要是 255.255.255.255"],
    ["不是假位址", (dir) => edit(dir, "addresses/default.json", (d) => ({ addresses: { ...d.addresses, h0: "192.168.1.7" } })), "seed/addresses/default.json：只能用文件保留位址"],
  ];
  for (const [name, mutate, message] of addressCases) {
    it(`machine-address：假位址${name}就失敗並指出`, () =>
      withSeed(async (dir) => {
        mutate(dir);
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(message);
      }));
  }

  // machine-address 2.1：兩台輔機的設定情境。
  const TWO = "factory/factory-helpers-two.json";
  const machines = (fn) => (dir) => edit(dir, TWO, (d) => ({ ...d, dispatch: { ...d.dispatch, machines: fn(d.dispatch.machines) } }));
  const twoHelperCases = [
    ["檔案不在", (dir) => drop(dir, TWO), "seed/factory/factory-helpers-two.json 讀不到或不是合法的 JSON"],
    ["只登記一台", machines(([a]) => [a]), "seed/factory/factory-helpers-two.json 要登記兩台輔機"],
    ["名稱不是合成字", machines(([a, b]) => [a, { ...b, ssh: "real-ssh" }]), "seed/factory/factory-helpers-two.json 的名稱與 ssh 要用 zz- 開頭的合成字"],
  ];
  for (const [name, mutate, message] of twoHelperCases) {
    it(`machine-address：兩台輔機的設定${name}就失敗並指出`, () =>
      withSeed(async (dir) => {
        mutate(dir);
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(message);
      }));
  }

  // page-opens 2.3：預覽的開頁次數。
  const opens =(fn) => (dir) => edit(dir, "page-opens.json", (d) => (fn(d), d));
  const pageOpensCases = [
    ["檔案不在", (dir) => drop(dir, "page-opens.json"), "seed/page-opens.json 讀不到或不是合法的 JSON"],
    ["少一種", opens((d) => delete d.partial), "page-opens.json 的 partial 要是 ok: true"],
    ["fail 那一種不是失敗", opens((d) => (d.fail = d.default)), "page-opens.json 的 fail 要是 ok: false"],
    ["default 沒有兩邊都是 0 的頁", opens((d) => (d.default.counts = d.all.counts)), "page-opens.json 的 default 要有兩邊都是 0 的頁"],
    [
      "default 沒有只有一邊是 0 的頁",
      opens((d) => (d.default.counts = Object.fromEntries(Object.entries(d.all.counts).filter(([k]) => k !== "factory-log")))),
      "page-opens.json 的 default 要有只有一邊是 0 的頁",
    ],
    ["default 帶 since", opens((d) => (d.default.since = d.partial.since)), "page-opens.json 的 default：since 要是 null"],
    ["all 有一邊是 0", opens((d) => (d.all.counts.task.mobile = 0)), "page-opens.json 的 all：每一種頁、它有的每一邊都要大於 0"],
    ["none 不是空的", opens((d) => (d.none.counts = d.all.counts)), "page-opens.json 的 none：counts 要是空的"],
    ["partial 沒有 since", opens((d) => (d.partial.since = null)), "page-opens.json 的 partial：since 要在 from 與 to 之間"],
    ["partial 的次數跟 default 不同", opens((d) => (d.partial.counts = d.all.counts)), "page-opens.json 的 partial：次數要跟 default 一樣"],
  ];
  for (const [name, mutate, message] of pageOpensCases) {
    it(`page-opens：${name}就失敗並指出`, () =>
      withSeed(async (dir) => {
        mutate(dir);
        const r = await run(dir);
        expect(r.status).toBe(1);
        expect(r.stderr).toContain(message);
      }));
  }

  // done-page 2.1：已完成頁要的今天關掉的任務。拿掉一種，要失敗並指出缺哪一種。
  describe("done-page 的初始資料", () => {
    const missing = (name) => `done-page 的初始資料沒有「${name}」這一種`;
    const at = (time) => `2026-12-04T${time}Z`;
    // 把 [from, to) 之間關掉的任務全部改到 target。
    const moveClosed = (from, to, target) => (d) => {
      for (const i of d.issues)
        if (i.state === "closed" && Date.parse(i.closed_at) >= Date.parse(at(from)) && Date.parse(i.closed_at) < Date.parse(at(to))) i.closed_at = at(target);
      return d;
    };
    const change = (n, fn) => (d) => {
      fn(d.issues.find((i) => i.number === n));
      return d;
    };
    const openPull = (n) => (d) => {
      d.pulls.find((p) => p.number === n).state = "open";
      return d;
    };
    const without = (...numbers) => (d) => ({ issues: d.issues.filter((i) => !numbers.includes(i.number)) });
    const issueCases = [
      ["凌晨 4 點以前關掉的任務", moveClosed("00:00:00", "04:00:00", "05:00:00")],
      ["8 小時內、3 小時以前關掉的任務", moveClosed("04:00:00", "09:00:00", "10:00:00")],
      ["3 小時內、1 小時以前關掉的任務", moveClosed("09:00:00", "11:00:00", "05:00:00")],
      ["1 小時內關掉的任務", moveClosed("11:00:00", "12:00:01", "05:00:00")],
      ["帶三筆以上已關子任務（一筆標題很長）、子任務各有已合併 PR 的主任務", without(9403)],
      ["兩個 PR 的那一筆在更新日誌裡", change(9404, (i) => i.labels.push("fac-kind-chore"))],
      ["帶 fac-wont-do 的已關任務", change(9405, (i) => (i.labels = i.labels.filter((l) => l !== "fac-wont-do")))],
      ["只有 state_reason 是 not_planned 的已關任務", change(9406, (i) => delete i.state_reason)],
      ["退回過的已關任務", change(9402, (i) => (i.timeline = i.timeline.slice(0, 1)))],
      [
        "主任務還開著的已關子任務",
        (d) => {
          const open = new Set(d.issues.filter((i) => i.state === "open").map((i) => i.number));
          for (const i of d.issues) if (i.state === "closed" && open.has(i.relations?.parent)) delete i.relations.parent;
          return d;
        },
      ],
    ];
    for (const [name, mutate] of issueCases) {
      it(`缺「${name}」就失敗並指出`, async () => {
        await failsWith(mutate, missing(name));
      });
    }

    it("子任務有一筆的 PR 沒合併就失敗並指出", async () => {
      await failsWith(openPull(9421), missing("帶三筆以上已關子任務（一筆標題很長）、子任務各有已合併 PR 的主任務"), PULLS);
    });

    it("只剩一個已合併 PR 就失敗並指出", async () => {
      await failsWith(openPull(9425), missing("沒有子任務、兩個已合併 PR 的主任務"), PULLS);
    });

    const fileCases = [
      ["帶子任務的那一筆的規格", "specs/done-demo", "帶子任務的那一筆在更新日誌裡"],
      ["兩個 PR 的那一筆的更新日誌檔", "update-log/9404.json", "兩個 PR 的那一筆在更新日誌裡"],
    ];
    for (const [what, rel, name] of fileCases) {
      it(`拿掉${what}就失敗並指出`, () =>
        withSeed(async (dir) => {
          drop(dir, rel);
          const r = await run(dir);
          expect(r.status).toBe(1);
          expect(r.stderr).toContain(missing(name));
        }));
    }
  });

  it("page-opens：五條情境登記在 contract.json，tasks 是 all，寫電腦與手機的網址", () => {
    const { preview } = JSON.parse(readFileSync(join(ROOT, ".factory", "contract.json"), "utf8"));
    const mine = preview.scenarios.filter((s) => s.from === "specs/page-opens/");
    expect(mine.map((s) => s.name)).toEqual([
      "每一頁：預設",
      "每一頁：每一種頁都打開過",
      "每一頁：還沒有紀錄",
      "每一頁：紀錄不滿 7 天",
      "每一頁：讀取失敗",
    ]);
    for (const s of mine) {
      expect(s.tasks).toBe("all");
      expect(s.how).toContain("#/usage");
      expect(s.how).toContain("#/m/page-opens");
    }
    expect(mine[0].how).not.toContain("seed-page-opens");
    expect(mine.slice(1).map((s) => /seed-page-opens=([a-z]+)/.exec(s.how)?.[1])).toEqual(["all", "none", "partial", "fail"]);
  });
});
