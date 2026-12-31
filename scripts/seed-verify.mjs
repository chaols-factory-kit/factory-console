// 檢查 seed/ 涵蓋 design 第 9 節最後一段列的每一種情況。
// 用法：node scripts/seed-verify.mjs [seed 目錄]
// 也可以直接呼叫：import { verifySeed } from "./seed-verify.mjs"（測試用，同程序）。
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { pendingGates } from "../src/shared/gate-notify.ts";
import { PAGES, SEED_PAGE_OPENS_VALUES } from "../src/shared/page-opens.ts";
import { readSeedIssues, readSeedPulls } from "../src/server/source/seed-data.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

// 檢查 seedDir，回 problems（缺的每一項，不含「seed 缺：」前綴）與 report（通過時印的每一行）。
// 函式內不印、不結束程序、不讀 process.argv；模組層級沒有可變狀態。
// 函式本體沒有縮排：整段原本是頂層程式碼，不縮排才看得出 diff 只動了頭尾。
// opts.table：呼叫端讀好的派工表。它跟 seedDir 無關，一次讀一次要起一個 python3；不給就自己讀。
export async function verifySeed(seedDir, opts = {}) {
const seed = resolve(seedDir);

const STATUS_LABELS = [
  "fac-triage",
  "fac-ready",
  "fac-needs-spec",
  "fac-needs-info",
  "fac-needs-decision",
  "fac-wont-do",
  "fac-in-pr",
  "fac-review-clean",
  "fac-review-flagged",
  "fac-evidence",
];
const isStatus = (l) => STATUS_LABELS.includes(l);

const readJson = (rel) => JSON.parse(readFileSync(join(seed, rel), "utf8"));
const problems = [];
const need = (ok, msg) => {
  if (!ok) problems.push(msg);
};

const allIssues = readSeedIssues(seed);
// 帶 hidden_until 的任務打開時不在清單（src/server/source/seed.ts 略過它），其餘的檢查看的是打開時的清單。
const issues = allIssues.filter((i) => i.hidden_until === undefined);
const pulls = readSeedPulls(seed);

// 每一個狀態標籤至少一筆
for (const l of STATUS_LABELS) {
  need(issues.some((i) => i.labels.includes(l)), `沒有任何一筆任務帶 ${l}`);
}

// 一筆任務走過的狀態串：照 timeline 上貼的順序
const path = (i) => i.timeline.filter((e) => e.type === "labeled" && isStatus(e.label)).map((e) => e.label);

// 走過跳過規格那條路：分辨之後直接到實作，沒有經過規格
need(
  issues.some((i) => {
    const p = path(i);
    return p.includes("fac-triage") && p.includes("fac-ready") && !p.includes("fac-needs-spec") && p.includes("fac-in-pr");
  }),
  "沒有走過跳過規格那條路的任務",
);

// 走過回頭二兩次：審查或驗證的狀態之後回到 fac-ready，兩次以上
need(
  issues.some((i) => {
    const p = path(i);
    let n = 0;
    for (let k = 1; k < p.length; k++) {
      if (p[k] === "fac-ready" && ["fac-review-clean", "fac-review-flagged", "fac-evidence"].includes(p[k - 1])) n++;
    }
    return n >= 2;
  }),
  "沒有走過回頭二兩次的任務",
);

// 走過表外的路：狀態串裡有一個轉換不在 src/server/line/paths.ts 的 REQUIRED_EDGES 裡。
const NODE = {
  "fac-triage": "分辨",
  "fac-needs-spec": "規格",
  "fac-ready": "實作",
  "fac-in-pr": "審查",
  "fac-review-clean": "驗證",
  "fac-review-flagged": "驗證",
  "fac-evidence": "驗證",
};
const REQUIRED = new Set(
  [
    "分辨>規格", "規格>實作", "實作>審查", "審查>驗證", "驗證>上線", "上線>監控",
    "分辨>實作", "分辨>fac-needs-info", "分辨>fac-needs-decision", "分辨>fac-wont-do",
    "fac-needs-info>分辨", "審查>實作", "驗證>實作", "監控>分辨",
  ],
);
need(
  issues.some((i) => {
    const nodes = ["分辨", ...path(i).map((l) => NODE[l] ?? l)];
    return nodes.some((n, k) => k > 0 && n !== nodes[k - 1] && !REQUIRED.has(`${nodes[k - 1]}>${n}`));
  }),
  "沒有走過表外的路的任務",
);

need(issues.some((i) => i.labels.filter(isStatus).length >= 2), "沒有帶兩個狀態標籤的任務");
need(issues.some((i) => i.state === "closed"), "沒有關掉的任務");

// 證據：算數的與過期的。算數是「## 證據 — <七碼>」等於 head 前七碼。
const evidenceSeven = (p) => {
  const m = p.comments.map((c) => /^## 證據 — ([0-9a-f]{7})/.exec(c.body)).find(Boolean);
  return m?.[1];
};
const hasFiles = (n) => {
  const d = join(seed, "evidence", `pr-${n}`);
  return existsSync(d) && readdirSync(d).length > 0;
};
const withEvidence = pulls.filter((p) => evidenceSeven(p) !== undefined && hasFiles(p.number));
need(withEvidence.some((p) => evidenceSeven(p) === p.head_sha.slice(0, 7)), "沒有證據算數的 PR");
need(withEvidence.some((p) => evidenceSeven(p) !== p.head_sha.slice(0, 7)), "沒有證據 commit 過期的 PR");

// 三道各在不同狀態的規格
const specsDir = join(seed, "specs");
const states = new Set();
if (existsSync(specsDir)) {
  for (const f of readdirSync(specsDir)) {
    const p = join(specsDir, f, "spec.json");
    if (!existsSync(p)) continue;
    const a = JSON.parse(readFileSync(p, "utf8")).approvals;
    states.add(["requirements", "design", "tasks"].map((s) => `${a[s].generated ? "g" : "-"}${a[s].approved ? "a" : "-"}`).join(""));
  }
}
need(states.size >= 3, `規格只有 ${states.size} 種狀態，要三種以上`);

// 兩種格式的派工簽名各一筆
const sigs = Object.values(readJson("dispatch-state.json"));
need(sigs.some((s) => !s.includes("|")), "派工簽名沒有只有標籤的那種格式");
need(sigs.some((s) => s.split("|").length === 3), "派工簽名沒有 <標籤>|<phase>|<記號> 那種格式");

// Requirement 11：預覽的初始資料涵蓋。位置的推導照 src/server/line/place.ts 的簡化版，
// 這裡只要分得出框、跑中、等廠主、等多久，邊界條件（兩個狀態標籤、spec.json 壞掉）不在這裡。
const nowText = existsSync(join(seed, "now.txt")) ? readFileSync(join(seed, "now.txt"), "utf8").trim() : "";
const nowOk = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:\d{2})$/.test(nowText) && !Number.isNaN(Date.parse(nowText));
need(nowOk, `seed/now.txt 讀不到或不是 ISO 8601：${JSON.stringify(nowText)}`);
const now = Date.parse(nowText);

const specByIssue = new Map();
if (existsSync(specsDir)) {
  for (const f of readdirSync(specsDir).sort()) {
    const p = join(specsDir, f, "spec.json");
    if (!existsSync(p)) continue;
    const s = JSON.parse(readFileSync(p, "utf8"));
    if (!specByIssue.has(s.issue)) specByIssue.set(s.issue, s);
  }
}
const GATE_NAMES = ["requirements", "design", "tasks"];
const openGate = (s) => GATE_NAMES.some((g) => s?.approvals?.[g]?.generated === true && s.approvals[g].approved !== true);
const WAITING_LABELS = ["fac-needs-info", "fac-needs-decision", "fac-evidence", "fac-wont-do"];
const readOptional = (rel) => (existsSync(join(seed, rel)) ? readJson(rel) : {});
const sigState = readOptional("dispatch-state.json");
const outcomes = readOptional("dispatch-outcome.json");
// 進行中 ＝ 在 seed/dispatch-running.json 裡（src/server/local/runs.ts 讀的同一份）。
const runningNumbers = new Set(
  Object.keys(readOptional("dispatch-running.json"))
    .filter((k) => /^\d+$/.test(k))
    .map(Number),
);
const lastLabeled = (i, label) =>
  i.timeline.filter((e) => e.type === "labeled" && e.label === label).map((e) => Date.parse(e.at)).sort((a, b) => b - a)[0] ?? null;

const placeAll = (list) => list
  .filter((i) => i.state === "open")
  .map((i) => {
    const sl = i.labels.filter(isStatus);
    const label = sl.length === 1 ? sl[0] : undefined;
    const spec = specByIssue.get(i.number);
    let box;
    if (sl.length > 1) box = "異常";
    else if (label === undefined) box = "分辨";
    else if (label === "fac-needs-spec" && openGate(spec)) box = "規格關卡";
    else if (label === "fac-review-flagged") box = "審查關卡";
    else if (label === "fac-evidence") box = "驗證關卡";
    else if (label === "fac-needs-info") box = "補資訊";
    else if (label === "fac-needs-decision") box = "待決定";
    else if (label === "fac-wont-do") box = "不做";
    else box = { "fac-triage": "分辨", "fac-needs-spec": "規格", "fac-ready": "實作", "fac-in-pr": "審查", "fac-review-clean": "驗證" }[label] ?? "異常";
    const gateBox = ["規格關卡", "審查關卡", "驗證關卡"].includes(box);
    const waits = sl.some((l) => WAITING_LABELS.includes(l)) || openGate(spec);
    // 照 place.ts 的 derivePlace（status-fix design 6.1）：異常框先判待決定；
    // 進行中只看這筆任務在不在 dispatch-running.json。
    let state = "queued";
    if (box === "異常") state = "waiting";
    else if (runningNumbers.has(i.number)) state = "running";
    else if (waits || gateBox) state = "waiting";
    let since = label !== undefined ? lastLabeled(i, label) : null;
    if (state === "waiting" && box === "規格關卡" && spec?.updated_at && !Number.isNaN(Date.parse(spec.updated_at))) {
      since = Math.max(since ?? -Infinity, Date.parse(spec.updated_at));
    }
    return { number: i.number, box, state, since };
  });
const placed = placeAll(issues);

// status-fix 1.1：兩筆初始資料。照 specs/status-fix design 6.4。
// 一筆停在 fac-needs-decision：開著、只帶這一個狀態標籤，派工紀錄記的就是它，結果簽名是別的。
need(
  issues.some(
    (i) =>
      i.state === "open" &&
      i.labels.filter(isStatus).length === 1 &&
      i.labels.includes("fac-needs-decision") &&
      sigState[i.number] === "fac-needs-decision" &&
      outcomes[i.number]?.signature !== undefined &&
      outcomes[i.number].signature !== "fac-needs-decision",
  ),
  "沒有停在 fac-needs-decision、派工紀錄對得上而結果簽名不同的任務",
);
// 一筆異常：開著、同時帶 fac-ready 與 fac-in-pr，不帶要廠主做的標籤。
// 既有的 #111 已經符合，所以要兩筆：拿掉新加的那一筆才會紅。
const BOTH_MIN = 2;
const bothCount = issues.filter(
  (i) =>
    i.state === "open" &&
    i.labels.includes("fac-ready") &&
    i.labels.includes("fac-in-pr") &&
    !WAITING_LABELS.some((l) => i.labels.includes(l)),
).length;
need(
  bothCount >= BOTH_MIN,
  `同時帶 fac-ready 與 fac-in-pr、不帶要廠主做的標籤的任務不到 ${BOTH_MIN} 筆（現在 ${bothCount} 筆）`,
);

// spec-stage-label 1.2（specs/spec-stage-label design 6.1）：規格框的任務現在在哪一道。
// 判法照 src/server/line/place.ts 的 specStageOf 的簡化版：只讀 spec.json。
const specStageOf = (p) => {
  if (p.box !== "規格") return null;
  const s = specByIssue.get(p.number);
  if (s?.phase === "implementing" || s?.phase === "done") return null;
  if (!s) return "需求";
  if (s.approvals?.requirements?.generated !== true) return "需求";
  if (s.approvals?.design?.generated !== true) return "設計";
  return "拆任務";
};
const STAGE_EXPECT = [
  [1301, "需求"],
  [1302, "需求"],
  [1303, "設計"],
  [1304, "拆任務"],
  [1305, "拆任務"],
  [103, null],
  [114, null],
  [811, null],
];
const stageLines = [];
for (const [n, want] of STAGE_EXPECT) {
  const p = placed.find((x) => x.number === n);
  const got = p === undefined ? undefined : specStageOf(p);
  need(got === want, `#${n} 的規格標籤要是 ${want === null ? "null" : want}（現在 ${p === undefined ? "不在圖上" : got === null ? "null" : got}）`);
  stageLines.push(`  ✓ #${n}：${got === null ? "null" : got}`);
}
{
  const issueNumbers = new Set(allIssues.map((i) => i.number));
  for (const [n, s] of specByIssue) need(issueNumbers.has(n), `seed/specs/${s.feature_name} 的 issue ${n} 對不到任何任務（孤兒規格）`);
}

const ROWS = {
  上排: ["規格關卡", "審查關卡", "驗證關卡"],
  中排: ["分辨", "規格", "實作", "審查", "驗證", "上線", "監控"],
  下排: ["補資訊", "待決定", "不做"],
};
const ROW_NOTE = { 上排: "上排（關卡）", 中排: "中排（站）", 下排: "下排（等廠主補話或決定）" };
for (const [row, boxes] of Object.entries(ROWS)) {
  need(placed.some((p) => boxes.includes(p.box)), `${ROW_NOTE[row]}沒有任務`);
}
// pipeline-map-card-row design 6.3：1440 寬下一框兩排約 6 張，要多過 12 筆才一定出現「＋N 筆」。
const IMPLEMENT_LIMIT = 12;
const implementCount = placed.filter((p) => p.box === "實作").length;
need(implementCount > IMPLEMENT_LIMIT, `實作框的任務不到 ${IMPLEMENT_LIMIT + 1} 筆（現在 ${implementCount} 筆），不會出現「＋N 筆」`);
// pipeline-map-card-row requirements 6.2：標題長到卡片一行放不下。
const CARD_TITLE_MIN = 30;
need(
  issues.some((i) => placed.some((p) => p.number === i.number) && Array.from(i.title).length > CARD_TITLE_MIN),
  `沒有標題超過 ${CARD_TITLE_MIN} 字的開著的任務（要有所在框），卡片的標題不會被截成「…」`,
);
// pipeline-map-card-row requirements 6.3：一框（不含不處理）的任務在兩排以內，「＋N 筆」不出現。
{
  const perBoxCount = new Map();
  for (const p of placed) if (p.box !== "不做") perBoxCount.set(p.box, (perBoxCount.get(p.box) ?? 0) + 1);
  need(
    [...perBoxCount.values()].some((n) => n >= 1 && n <= 2),
    `沒有任何一框（不含不處理）開著 1 到 2 筆的任務（各框筆數：${[...perBoxCount].map(([b, n]) => `${b} ${n}`).join("、")}），看不到兩排放得下的框`,
  );
  // card-wider design 6.3：一框 3 到 6 筆，卡片變寬但框沒被上限限住。
  need(
    [...perBoxCount.values()].some((n) => n >= 3 && n <= 6),
    `沒有任何一框（不含不處理）開著 3 到 6 筆的任務（各框筆數：${[...perBoxCount].map(([b, n]) => `${b} ${n}`).join("、")}），看不到卡片變寬但沒到上限的框`,
  );
}
need(placed.some((p) => p.state === "running"), "沒有跑中的任務");
// 異常框的任務算待決定，不算排隊也不算進行中：它是標籤或 PR 對壞了，要廠主處理，不是在等工人。
need(placed.some((p) => p.state === "queued" && p.box !== "異常"), "沒有排隊的任務");
const HOUR = 3600 * 1000;
const age = (p) => (p.since === null ? null : now - p.since);
const waiting = placed.filter((p) => p.state === "waiting");
need(waiting.some((p) => age(p) !== null && age(p) > 24 * HOUR), "沒有等超過一天的 waiting");
need(waiting.some((p) => age(p) !== null && age(p) > 4 * HOUR && age(p) <= 24 * HOUR), "沒有等 4 小時到一天的 waiting");
for (const [box, name] of [["規格關卡", "規格關卡"], ["審查關卡", "審查關卡"], ["驗證關卡", "驗證關卡"], ["補資訊", "補資訊"]]) {
  need(waiting.some((p) => p.box === box), `沒有${name}等廠主的任務`);
}

// pipeline-map-dynamic（Requirement 4.1、4.4）：一條帶裡有框有任務也有框沒任務；等超過 300 天的任務落在關卡框裡。
{
  const hasTasks = (box) => placed.some((p) => p.box === box);
  need(
    Object.values(ROWS).some((boxes) => boxes.some(hasTasks) && boxes.some((b) => !hasTasks(b))),
    "沒有一條帶是「有框有任務、也有框沒任務」",
  );
  const GATE_BOXES_WIDE = ["規格關卡", "審查關卡", "驗證關卡"];
  const LONG_WAIT_DAYS = 300;
  need(
    placed.some((p) => GATE_BOXES_WIDE.includes(p.box) && age(p) !== null && age(p) >= LONG_WAIT_DAYS * 24 * HOUR),
    `關卡上沒有等超過 ${LONG_WAIT_DAYS} 天的任務`,
  );
}

// layout-overflow-fix 的極端初始資料（specs/layout-overflow-fix requirements 8.2、8.3）：三種各至少一筆。
// 數字是下限，比對 seed/ 現有的資料，不寫死總筆數。
{
  const DAY = 24 * HOUR;
  const EXTREME_WAIT_DAYS = 300;
  const EXTREME_TITLE_CHARS = 60;
  const EXTREME_BOX_COUNT = 30;
  need(
    waiting.some((p) => age(p) !== null && age(p) >= EXTREME_WAIT_DAYS * DAY),
    `沒有等廠主 ${EXTREME_WAIT_DAYS} 天以上的任務（極端：等很久）`,
  );
  need(
    issues.some((i) => i.state === "open" && Array.from(i.title).length >= EXTREME_TITLE_CHARS),
    `沒有標題 ${EXTREME_TITLE_CHARS} 字以上的開著的任務（極端：標題很長）`,
  );
  const perBox = new Map();
  for (const p of placed) perBox.set(p.box, (perBox.get(p.box) ?? 0) + 1);
  const biggest = Math.max(0, ...perBox.values());
  need(biggest >= EXTREME_BOX_COUNT, `沒有任何一站開著 ${EXTREME_BOX_COUNT} 筆以上（極端：一站很多筆；最多的一站 ${biggest} 筆）`);
}

// pipeline-standing 的預覽情境：門檻放在 seed/standing.json，這裡不寫死。
{
  let standing = {};
  try {
    standing = readJson("standing.json");
  } catch {
    need(false, "seed/standing.json 讀不到或不是合法的 JSON");
  }
  const positive = (k) => Number.isInteger(standing[k]) && standing[k] > 0;
  for (const k of ["waiting_min", "long_word_min", "near_four_hours_sec"]) need(positive(k), `seed/standing.json 的 ${k} 要是正整數`);

  if (positive("waiting_min")) {
    need(waiting.length >= standing.waiting_min, `等廠主的任務不到 ${standing.waiting_min} 筆（現在 ${waiting.length} 筆），右欄不會超過一屏`);
  }
  if (positive("near_four_hours_sec")) {
    const lo = 4 * HOUR - standing.near_four_hours_sec * 1000;
    need(
      waiting.some((p) => age(p) !== null && age(p) >= lo && age(p) < 4 * HOUR),
      `沒有等了 4 小時前 ${standing.near_four_hours_sec} 秒內的 waiting`,
    );
  }
  if (positive("long_word_min")) {
    const re = new RegExp(`\\S{${standing.long_word_min},}`);
    need(issues.some((i) => re.test(i.title)), `沒有標題含 ${standing.long_word_min} 字元以上沒有空格的長字串的任務`);
  }

  // 兩個變化檔：存在、合法、每個編號都在 seed/issues/ 裡。
  const numbers = new Set(allIssues.map((i) => i.number));
  for (const name of ["change", "clear", "arrivals", "move-three", "task-refresh", "single", "problem", "hold-fast"]) {
    const rel = `poll/${name}.json`;
    if (!existsSync(join(seed, rel))) {
      need(false, `seed/${rel} 不存在`);
      continue;
    }
    let doc;
    try {
      doc = readJson(rel);
    } catch {
      need(false, `seed/${rel} 不是合法的 JSON`);
      continue;
    }
    const list = doc?.issues;
    const valid =
      Array.isArray(list) &&
      list.length > 0 &&
      list.every(
        (e) =>
          e !== null &&
          typeof e === "object" &&
          Number.isInteger(e.number) &&
          (e.labels === undefined || (Array.isArray(e.labels) && e.labels.every((l) => typeof l === "string"))) &&
          (e.timeline_add === undefined || Array.isArray(e.timeline_add)) &&
          (e.close_spec_gates === undefined || typeof e.close_spec_gates === "boolean") &&
          (e.reveal === undefined || typeof e.reveal === "boolean"),
      );
    need(valid, `seed/${rel} 的形狀不合法（要有非空的 issues，每筆有整數 number）`);
    if (valid) {
      for (const e of list) {
        need(numbers.has(e.number), `seed/${rel} 的${e.reveal ? " reveal" : ""} #${e.number} 不在 seed/issues/ 裡`);
      }
    }
  }

  // task-page-refresh：task-refresh 變化檔。reveal 的任務套用前不在清單（seed/issues/ 那一筆帶 hidden_until）、套用後在清單；
  // 同一個檔也換一筆既有任務的標籤。套用的方式照 src/server/poll/overlay.ts 的 applyChange。
  {
    const rel = "poll/task-refresh.json";
    let doc;
    try {
      doc = readJson(rel);
    } catch {
      doc = undefined; // 不存在或不合法，上面已經報過
    }
    if (Array.isArray(doc?.issues)) {
      const entries = doc.issues.filter((e) => e !== null && typeof e === "object" && Number.isInteger(e.number));
      const reveals = entries.filter((e) => e.reveal === true);
      const hiddenIssues = allIssues.filter((i) => i.hidden_until === "task-refresh");
      need(hiddenIssues.length > 0, "seed/issues/ 沒有帶 hidden_until: \"task-refresh\" 的任務");
      for (const e of reveals) {
        const found = allIssues.find((i) => i.number === e.number);
        if (found) need(found.hidden_until !== undefined, `seed/${rel} 的 reveal #${e.number} 套用前就在清單（seed/issues/ 那一筆沒有 hidden_until）`);
      }
      const visibleAfter = new Set([
        ...issues.map((i) => i.number),
        ...reveals.filter((e) => allIssues.some((i) => i.number === e.number && i.hidden_until !== undefined)).map((e) => e.number),
      ]);
      for (const h of hiddenIssues) need(visibleAfter.has(h.number), `seed/${rel} 套用後 #${h.number} 不在清單（要有一筆 reveal: true 指到它）`);
      need(
        entries.some((e) => e.reveal !== true && Array.isArray(e.labels) && issues.some((i) => i.number === e.number && JSON.stringify(i.labels) !== JSON.stringify(e.labels))),
        `seed/${rel} 沒有換任何一筆既有任務的標籤`,
      );
    }
  }

  // gate-notify：三個變化檔套用後的待決定筆數。數字從 seed/ 算，不寫死。
  // 套用的方式照 src/server/poll/overlay.ts 的 applyChange：labels 整個取代，沒列到的任務不動。
  const tasksAfter = (change) => {
    const byNum = new Map((change?.issues ?? []).map((e) => [e.number, e]));
    return issues.map((i) => ({
      number: i.number,
      title: i.title,
      state: i.state,
      status_labels: (byNum.get(i.number)?.labels ?? i.labels).filter(isStatus),
    }));
  };
  const before = pendingGates(tasksAfter(undefined));
  const loadChange = (name) => {
    try {
      return readJson(`poll/${name}.json`);
    } catch {
      return undefined; // 不存在或不合法，上面已經報過
    }
  };
  const change = loadChange("change");
  if (change) {
    const n = pendingGates(tasksAfter(change)).length;
    need(n === before.length + 1, `seed/poll/change.json 套用後待決定要比套用前多 1 筆（前 ${before.length}、後 ${n}）`);
  }
  const clear = loadChange("clear");
  if (clear) {
    const n = pendingGates(tasksAfter(clear)).length;
    need(n === 0, `seed/poll/clear.json 套用後待決定要是 0 筆（現在 ${n} 筆）`);
  }
  // task-move-flash：套用後至少三筆換框、都排在各自那一框的前 3 位（cap 是 3；不做框 cap 是 0），其中一筆標題夠長。
  const moveDoc = loadChange("move-three");
  if (moveDoc && Array.isArray(moveDoc.issues)) {
    const MOVE_MIN = 3;
    const MOVE_CAP = 3;
    const LONG_MOVE_TITLE = 80;
    const byNum = new Map(moveDoc.issues.map((e) => [e.number, e]));
    const after = placeAll(issues.map((i) => ({ ...i, labels: byNum.get(i.number)?.labels ?? i.labels })));
    const beforeBox = new Map(placed.map((p) => [p.number, p.box]));
    const SEV = ["fac-sev-major", "fac-sev-important", "fac-sev-notice", "fac-sev-normal"];
    const sevRank = (n) => {
      const l = (byNum.get(n)?.labels ?? issues.find((i) => i.number === n)?.labels ?? []).find((x) => SEV.includes(x));
      return l === undefined ? 4 : SEV.indexOf(l);
    };
    const RANK = { running: 0, waiting: 1, queued: 2 };
    const cmp = (a, b) =>
      sevRank(a.number) - sevRank(b.number) ||
      RANK[a.state] - RANK[b.state] ||
      (a.state === "waiting" ? (a.since ?? Infinity) - (b.since ?? Infinity) || 0 : 0) ||
      a.number - b.number;
    const moved = after.filter((p) => beforeBox.get(p.number) !== p.box);
    const visible = moved.filter((p) => {
      if (p.box === "不做") return false;
      const order = after.filter((q) => q.box === p.box).sort(cmp);
      return order.findIndex((q) => q.number === p.number) < MOVE_CAP;
    });
    need(visible.length >= MOVE_MIN, `seed/poll/move-three.json 套用後要有至少 ${MOVE_MIN} 筆換框、而且排在那一框前 ${MOVE_CAP} 位（換框 ${moved.length} 筆、看得到 ${visible.length} 筆）`);
    const titleOf = new Map(issues.map((i) => [i.number, i.title]));
    need(
      visible.some((p) => Array.from(titleOf.get(p.number) ?? "").length > LONG_MOVE_TITLE),
      `seed/poll/move-three.json 換框的任務裡要有一筆標題超過 ${LONG_MOVE_TITLE} 個字元`,
    );
  }
  // toast-bell-style：single 套用後待決定恰好多 1 筆；problem 套用後多一筆在異常框的任務，待決定不變。
  const singleDoc = loadChange("single");
  if (singleDoc) {
    const n = pendingGates(tasksAfter(singleDoc)).length;
    need(n === before.length + 1, `seed/poll/single.json 套用後待決定要比套用前多 1 筆（前 ${before.length}、後 ${n}）`);
  }
  const problemDoc = loadChange("problem");
  if (problemDoc && Array.isArray(problemDoc.issues)) {
    const byNum = new Map(problemDoc.issues.map((e) => [e.number, e]));
    const after = placeAll(issues.map((i) => ({ ...i, labels: byNum.get(i.number)?.labels ?? i.labels })));
    const beforeBox = new Map(placed.map((p) => [p.number, p.box]));
    need(
      after.some((p) => p.box === "異常" && beforeBox.get(p.number) !== "異常"),
      "seed/poll/problem.json 套用後要有一筆新進異常框的任務",
    );
    need(
      pendingGates(tasksAfter(problemDoc)).length === before.length,
      "seed/poll/problem.json 套用後待決定的筆數要不變（只有出問題，沒有新關卡）",
    );
  }
  const arrivalsDoc = loadChange("arrivals");
  if (arrivalsDoc) {
    const after = pendingGates(tasksAfter(arrivalsDoc));
    need(after.length === before.length + 5, `seed/poll/arrivals.json 套用後待決定要比套用前多 5 筆（前 ${before.length}、後 ${after.length}）`);
    const beforeKeys = new Set(before.map((p) => p.key));
    const added = after.filter((p) => !beforeKeys.has(p.key));
    need(new Set(added.map((p) => p.gate)).size >= 3, "seed/poll/arrivals.json 新到的要涵蓋至少三種不同的關卡");
    need(added.some((p) => Array.from(p.title).length > 80), "seed/poll/arrivals.json 新到的要有一筆標題超過 80 個字元");
  }
}

// 關係的五種情況：各至少一筆
const byNumber = new Map(issues.map((i) => [i.number, i]));
const rel = (i) => i.relations ?? {};
const list = (v) => (Array.isArray(v) ? v : []);
const isOpen = (n) => byNumber.get(n)?.state === "open";
const isClosed = (n) => byNumber.get(n)?.state === "closed";
const referenced = new Set(issues.flatMap((i) => [rel(i).parent, ...list(rel(i).sub_issues), ...list(rel(i).blocked_by), ...list(rel(i).mentioned_by)]));
need(issues.some((i) => list(rel(i).sub_issues).length > 0), "沒有「有子任務的父任務」");
need(issues.some((i) => list(rel(i).blocked_by).some(isOpen)), "沒有「被還開著的任務擋住」的任務");
need(
  issues.some((i) => list(rel(i).blocked_by).length > 0 && list(rel(i).blocked_by).every(isClosed)),
  "沒有「擋住者全部已關掉」的任務",
);
need(issues.some((i) => list(rel(i).mentioned_by).length > 0), "沒有「被別的任務提到」的任務");
need(
  issues.some((i) => {
    const r = rel(i);
    return r.parent === undefined && list(r.sub_issues).length + list(r.blocked_by).length + list(r.mentioned_by).length === 0 && !referenced.has(i.number);
  }),
  "沒有「沒有任何關係」的任務",
);

// 任務詳細頁的極端量：很多子任務（編號都要在 issues 裡），與很長的內文。
need(
  issues.some((i) => {
    const subs = list(rel(i).sub_issues);
    return subs.length >= 30 && subs.every((n) => byNumber.has(n));
  }),
  "沒有「sub_issues 至少 30 個而且每一個編號都在 issues 裡」的任務",
);
need(issues.some((i) => typeof i.body === "string" && i.body.split("\n").length > 8), "沒有「內文超過 8 行」的任務");

// 關卡上的任務的關聯（specs/gate-related-tasks design 第 6 節 R3，Requirement 7）：各至少一筆。
// 一筆任務的關聯 = 它自己列的，加上別筆任務列到它的（算兩個方向）。編號不在 issues 裡的也算，因為那正是「讀不到」的那一種。
const gateRelCases = [];
{
  const GATE_BOXES = ["規格關卡", "審查關卡", "驗證關卡"];
  const placedBy = new Map(placed.map((p) => [p.number, p]));
  const raw = (i) => ({
    parent: rel(i).parent,
    subs: list(rel(i).sub_issues),
    blockedBy: list(rel(i).blocked_by),
    mentionedBy: list(rel(i).mentioned_by),
  });
  const relatedOf = (n) => {
    const out = new Set();
    const self = byNumber.get(n);
    if (self !== undefined) {
      const r = raw(self);
      for (const m of [r.parent, ...r.subs, ...r.blockedBy, ...r.mentionedBy]) if (typeof m === "number") out.add(m);
    }
    for (const o of issues) {
      const r = raw(o);
      if (o.number !== n && (r.parent === n || r.subs.includes(n) || r.blockedBy.includes(n) || r.mentionedBy.includes(n))) out.add(o.number);
    }
    return out;
  };
  const gateIssues = issues.filter((i) => GATE_BOXES.includes(placedBy.get(i.number)?.box));
  const askIssues = issues.filter((i) => ["補資訊", "待決定"].includes(placedBy.get(i.number)?.box));
  const boxOf = (i) => placedBy.get(i.number)?.box;
  const blocksOf = (n) => issues.filter((o) => raw(o).blockedBy.includes(n)).map((o) => o.number);
  const relatedToGate = new Set(gateIssues.flatMap((i) => [...relatedOf(i.number)]));
  const relatedIssues = [...relatedToGate].map((n) => byNumber.get(n)).filter((x) => x !== undefined);
  const labelEvents = (i) => i.timeline.filter((e) => e.type === "labeled" || e.type === "unlabeled");
  const STOP_LABELS = ["fac-needs-info", "fac-needs-decision"];
  const LONG_TITLE_REL = 60;
  const LONG_BODY_REL = 500;
  const cases = [
    ["規格關卡：有父任務也有子任務", gateIssues.some((i) => boxOf(i) === "規格關卡" && raw(i).parent !== undefined && raw(i).subs.length > 0)],
    [
      "審查關卡：被還開著的任務擋住，也擋住別人",
      gateIssues.some((i) => boxOf(i) === "審查關卡" && raw(i).blockedBy.some(isOpen) && blocksOf(i.number).length > 0),
    ],
    ["驗證關卡：被別的任務提到", gateIssues.some((i) => boxOf(i) === "驗證關卡" && raw(i).mentionedBy.length > 0)],
    ["補資訊或待決定：有關聯", askIssues.some((i) => relatedOf(i.number).size > 0)],
    ["關卡上：沒有任何關聯", gateIssues.some((i) => relatedOf(i.number).size === 0)],
    ["關卡上：關聯超過二十筆", gateIssues.some((i) => relatedOf(i.number).size > 20)],
    ["關聯裡：編號不在任務清單裡", [...relatedToGate].some((n) => !byNumber.has(n))],
    ["關聯裡：已關掉", relatedIssues.some((i) => i.state === "closed")],
    ["關聯裡：沒有內文", relatedIssues.some((i) => String(i.body ?? "").trim() === "")],
    ["關聯裡：沒有標籤事件", relatedIssues.some((i) => labelEvents(i).length === 0)],
    [
      "關聯裡：標題與內文都很長",
      relatedIssues.some((i) => Array.from(i.title).length >= LONG_TITLE_REL && Array.from(String(i.body ?? "")).length >= LONG_BODY_REL),
    ],
    [
      "關聯裡：時間線有標籤事件，其中有停靠點標籤",
      relatedIssues.some((i) => i.timeline.some((e) => e.type === "labeled" && STOP_LABELS.includes(e.label))),
    ],
    [
      "一筆互相擋住（既被它擋住、也擋住它）",
      gateIssues.some((i) => raw(i).blockedBy.some((b) => blocksOf(i.number).includes(b))),
    ],
    ["關卡上一筆關係讀不到（relations_fail）", gateIssues.some((i) => i.relations_fail === true)],
  ];
  for (const [name, ok] of cases) {
    need(ok, `關卡上的任務的關聯沒有「${name}」這一種`);
    if (ok) gateRelCases.push(name);
  }
  need(
    issues.filter((i) => i.relations_fail === true).every((i) => GATE_BOXES.includes(boxOf(i))),
    "relations_fail 只能放在關卡上的任務",
  );
}

// 已完成頁與更新日誌都照關閉時間排。
for (const i of issues.filter((x) => x.state === "closed")) {
  need(typeof i.closed_at === "string" && !Number.isNaN(Date.parse(i.closed_at)), `已關閉的 #${i.number} 沒有合法的 closed_at`);
}

// 已完成頁（specs/done-page tasks 2.1）：今天關掉的任務，每一種至少一筆。「今天」與幾小時內都照 seed/now.txt 算。
const donePageCases = [];
if (nowOk) {
  const NEED = (name) => `done-page 的初始資料沒有「${name}」這一種`;
  const H = 3600 * 1000;
  const dayStart = now - (now % (24 * H));
  const closedAt = (i) => (i.state === "closed" ? Date.parse(i.closed_at ?? "") : NaN);
  const today = issues.filter((i) => closedAt(i) >= dayStart && closedAt(i) <= now);
  const between = (from, to) => today.some((i) => closedAt(i) >= from && closedAt(i) < to);
  const mergedCount = (n) => pulls.filter((p) => p.state === "merged" && p.branch === `task/${n}`).length;
  const mains = today.filter((i) => rel(i).parent === undefined);
  const closedSubs = (m) => today.filter((c) => rel(c).parent === m.number);
  const withSubs = mains.filter((m) => {
    const kids = closedSubs(m);
    return kids.length >= 3 && kids.every((c) => mergedCount(c.number) > 0) && kids.some((c) => Array.from(c.title).length >= 40);
  });
  const twoPulls = mains.filter((m) => !issues.some((c) => rel(c).parent === m.number) && mergedCount(m.number) >= 2);
  // 更新日誌用跟 GET /api/update-log 同一個組裝函式算。漏寫的（missing）不算「有一則」。
  let written = new Set();
  try {
    const [{ createSeedSource }, { composeUpdateLog }] = await Promise.all([
      import("../src/server/source/seed.ts"),
      import("../src/server/update-log/update-log.ts"),
    ]);
    const source = createSeedSource(seed);
    const items = composeUpdateLog(await source.listTasks(), await source.listPulls(), await source.listSpecFiles());
    written = new Set(items.filter((it) => !it.missing).map((it) => it.issue));
  } catch (e) {
    need(false, `算不出 seed/ 的更新日誌：${e instanceof Error ? e.message : String(e)}`);
  }
  // 退回過：狀態串裡有固定的路以外的轉換（控制台「退回 N 次」的算法）。
  const wentBack = (i) => {
    const nodes = ["分辨", ...path(i).map((l) => NODE[l] ?? l)];
    return nodes.some((n, k) => k > 0 && n !== nodes[k - 1] && !REQUIRED.has(`${nodes[k - 1]}>${n}`));
  };
  const cases = [
    ["凌晨 4 點以前關掉的任務", between(dayStart, dayStart + 4 * H)],
    ["8 小時內、3 小時以前關掉的任務", between(now - 8 * H, now - 3 * H)],
    ["3 小時內、1 小時以前關掉的任務", between(now - 3 * H, now - H)],
    ["1 小時內關掉的任務", between(now - H, now + 1)],
    ["帶三筆以上已關子任務（一筆標題很長）、子任務各有已合併 PR 的主任務", withSubs.length > 0],
    ["帶子任務的那一筆在更新日誌裡", withSubs.some((m) => written.has(m.number))],
    ["沒有子任務、兩個已合併 PR 的主任務", twoPulls.length > 0],
    ["兩個 PR 的那一筆在更新日誌裡", twoPulls.some((m) => written.has(m.number))],
    ["帶 fac-wont-do 的已關任務", today.some((i) => i.labels.includes("fac-wont-do"))],
    ["只有 state_reason 是 not_planned 的已關任務", today.some((i) => i.state_reason === "not_planned" && !i.labels.includes("fac-wont-do"))],
    ["退回過的已關任務", today.some(wentBack)],
    ["主任務還開著的已關子任務", today.some((i) => rel(i).parent !== undefined && isOpen(rel(i).parent))],
  ];
  for (const [name, ok] of cases) {
    need(ok, NEED(name));
    if (ok) donePageCases.push(name);
  }
}

// 容器的十一種情況（specs/console-container design C5）。
const containersPath = join(seed, "containers.json");
need(existsSync(containersPath), "seed/containers.json 不存在");
let containersData = {};
if (existsSync(containersPath)) {
  try {
    containersData = JSON.parse(readFileSync(containersPath, "utf8"));
  } catch {
    need(false, "seed/containers.json 不是合法的 JSON");
  }
}
const containerEntries = Object.entries(containersData).filter(([, e]) => e && typeof e === "object");
const okEntries = containerEntries.filter(([, e]) => e.status === "ok" && Array.isArray(e.containers));
const allContainers = okEntries.flatMap(([, e]) => e.containers);
const allLogLines = allContainers.flatMap((c) => (c.log?.status === "ok" && Array.isArray(c.log.lines) ? c.log.lines : []));
const SECRET_LINE = /(?:GH_TOKEN|GITHUB_TOKEN|CLAUDE_CODE_OAUTH_TOKEN)=\S+/;
const LONG_LINE = 200;
const containerCases = [
  ["一個跑中的容器", okEntries.some(([, e]) => e.containers.length === 1 && e.containers[0].state === "running")],
  ["兩個容器同時跑", okEntries.some(([, e]) => e.containers.filter((c) => c.state === "running").length >= 2)],
  ["容器 log 是空的", allContainers.some((c) => c.log?.status === "ok" && c.log.lines.length === 0)],
  ["log 超過 200 行（lines 有 200 行而且 total 大於 200）", allContainers.some((c) => c.log?.status === "ok" && c.log.lines.length === 200 && c.log.total > 200)],
  [`很長的一行（${LONG_LINE} 字元以上）`, allLogLines.some((l) => Array.from(l.text).length >= LONG_LINE)],
  ["含 <script> 字樣的一行", allLogLines.some((l) => l.text.includes("<script>"))],
  ["含像憑證字串的一行", allLogLines.some((l) => SECRET_LINE.test(l.text))],
  ["讀不到 Docker", containerEntries.some(([, e]) => e.status === "unreadable" && typeof e.reason === "string")],
  ["容器有，但 log 讀不到", allContainers.some((c) => c.log?.status === "unreadable")],
  ["一個失敗的容器", allContainers.some((c) => c.state === "failed")],
];
for (const [name, ok] of containerCases) need(ok, `containers.json 沒有「${name}」這一種`);

// 沒有任何檔案含 /home/ 或完整的像憑證字串。
const FULL_SECRET = /(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,}|sk-ant-[A-Za-z0-9_-]{20,}|Bearer[ \t]+[A-Za-z0-9._~+/=-]{20,}/;
const walk = (d) =>
  // statSync 會跟著符號連結：測試造改壞的 seed 時，沒被改的目錄是連結。
  readdirSync(d).flatMap((n) => (statSync(join(d, n)).isDirectory() ? walk(join(d, n)) : [join(d, n)]));
for (const f of walk(seed)) {
  const text = readFileSync(f, "latin1");
  const rel = f.slice(seed.length + 1);
  need(!text.includes("/home/"), `seed/${rel} 含 /home/，不像合成的`);
  need(!FULL_SECRET.test(text), `seed/${rel} 含完整的像憑證字串`);
}

// 動作紀錄的十種情況（design 第 6 節 T5）。讀法照 src/server/local/traces.ts 的簡化版：
// 只看根 span 的 fac.task 與 fac.skill，檔名不算。壞檔略過，不屬於八站的 skill 不算。
const tracesDir = join(seed, "traces");
need(existsSync(tracesDir), "seed/traces/ 不存在");
{
  const STATION_SKILLS = ["fac-triage", "fac-spec", "fac-implement", "fac-review", "fac-verify", "fac-ship", "fac-monitor"];
  const files = existsSync(tracesDir) ? readdirSync(tracesDir).filter((n) => n.endsWith(".json")).sort() : [];
  const groups = new Map(); // `${task}|${skill}` -> 輪的陣列
  for (const f of files) {
    const text = readFileSync(join(tracesDir, f), "utf8");
    need(!text.includes("/home/") && !text.includes(".factory/traces"), `seed/traces/${f} 含 /home/ 或 .factory/traces，不像合成的`);
    let doc;
    try {
      doc = JSON.parse(text);
    } catch {
      continue;
    }
    const spans = (doc?.resourceSpans ?? []).flatMap((rs) => (rs.scopeSpans ?? []).flatMap((ss) => ss.spans ?? []));
    const attrOf = (s) => {
      const m = new Map();
      for (const a of s.attributes ?? []) {
        const v = a.value ?? {};
        m.set(a.key, v.stringValue ?? v.boolValue ?? (v.intValue !== undefined ? Number(v.intValue) : v.doubleValue));
      }
      return m;
    };
    // 根 span 結束減開始，毫秒向下取整。缺、不是整數字串、結束早於開始都是 null。
    const durationMs = (s) => {
      try {
        const start = BigInt(s.startTimeUnixNano);
        const end = BigInt(s.endTimeUnixNano);
        return end < start ? null : Number((end - start) / 1000000n);
      } catch {
        return null;
      }
    };
    for (const s of spans) {
      if (s.parentSpanId) continue;
      const a = attrOf(s);
      const task = a.get("fac.task");
      const skill = a.get("fac.skill");
      if (!Number.isInteger(task) || !STATION_SKILLS.includes(skill)) continue;
      const tools = spans.filter((c) => c.parentSpanId === s.spanId).map((c) => ({ attrs: attrOf(c) }));
      const key = `${task}|${skill}`;
      groups.set(key, [
        ...(groups.get(key) ?? []),
        {
          duration_ms: durationMs(s),
          start: (() => {
            try {
              return BigInt(s.startTimeUnixNano);
            } catch {
              return 0n;
            }
          })(),
          failed: a.get("fac.result") === "error" || (a.get("fac.result") === "success" && a.get("fac.exit_code") !== undefined && a.get("fac.exit_code") !== 0),
          tokens: a.get("llm.token_count.total"),
          cost: a.get("llm.cost.total"),
          model: a.get("llm.model_name"),
          blocked: a.get("fac.blocked"),
          tools,
        },
      ]);
    }
  }
  const all = [...groups.values()];
  const median = (xs) => {
    const s = [...xs].sort((x, y) => x - y);
    const h = s.length >> 1;
    return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
  };
  const high = (g, field) => {
    if (g.length < 3) return false;
    const vs = g.map((r) => r[field]).filter((v) => typeof v === "number");
    const med = median(vs);
    return vs.some((v) => v > 0 && v >= med * 2);
  };
  // 站內至少 3 輪時，哪些輪的時間達中位數的 2 倍（含）以上。
  const highRounds = (g, field) => {
    if (g.length < 3) return [];
    const vs = g.map((r) => r[field]).filter((v) => typeof v === "number");
    const med = median(vs);
    return g.filter((r) => typeof r[field] === "number" && r[field] > 0 && r[field] >= med * 2);
  };
  const withRounds = new Set([...groups.keys()].map((k) => k.split("|")[0]));
  // 容器「沒有容器」那一種：掛在動作紀錄已有輪的任務上，containers.json 沒有它的鍵或 containers 為空。
  need(
    [...withRounds].some((t) => issues.some((i) => String(i.number) === t) && (okEntries.find(([k]) => k === t)?.[1].containers.length ?? 0) === 0 && !containerEntries.some(([k, e]) => k === t && e.status !== "ok")),
    "containers.json 沒有「沒有容器」這一種（要掛在 seed/traces/ 已有輪的任務上）",
  );
  // 關卡上的任務五種情況（specs/gate-container-log design 第 6 節 G3）：容器失敗、讀不到 Docker、
  // 現在的站最後一輪失敗而沒有容器、容器失敗加最後一輪失敗（兩種同時）、三種都不成立。
  // 第三種狀況的 stale 是 useContainers 輪詢時才有的，靜態的 seed 放不進去，由單元測試覆蓋。
  const GATE_SKILL = { 規格關卡: "fac-spec", 審查關卡: "fac-verify", 驗證關卡: "fac-verify" };
  const gateFacts = placed
    .filter((p) => p.box in GATE_SKILL)
    .map((p) => {
      const entry = containersData[String(p.number)];
      const rounds = [...(groups.get(`${p.number}|${GATE_SKILL[p.box]}`) ?? [])].sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
      return {
        failedContainer: entry?.status === "ok" && Array.isArray(entry.containers) && entry.containers.some((c) => c.state === "failed"),
        unreadable: entry?.status === "unreadable",
        noContainer: entry === undefined || (entry.status === "ok" && entry.containers.length === 0),
        roundFailed: rounds.length > 0 && rounds.at(-1).failed,
      };
    });
  const gateCases = [
    ["Docker 回報失敗的容器", gateFacts.some((f) => f.failedContainer)],
    ["讀不到 Docker", gateFacts.some((f) => f.unreadable)],
    ["最後一輪失敗而 Docker 上沒有容器", gateFacts.some((f) => f.roundFailed && f.noContainer)],
    ["容器失敗加最後一輪失敗（兩種同時）", gateFacts.some((f) => f.failedContainer && f.roundFailed)],
    ["三種都不成立", gateFacts.some((f) => !f.failedContainer && !f.unreadable && !f.roundFailed)],
  ];
  for (const [name, ok] of gateCases) need(ok, `關卡上的任務沒有「${name}」這一種`);

  const stationsOf = (task) => new Set([...groups.keys()].filter((k) => k.startsWith(`${task}|`)).map((k) => k.split("|")[1]));
  need(
    [...withRounds].some((t) => issues.some((i) => String(i.number) === t) && stationsOf(t).size < STATION_SKILLS.length),
    "動作紀錄沒有「一站零輪」的任務",
  );
  need(all.some((g) => g.length === 1), "動作紀錄沒有「一站一輪」");
  need(all.some((g) => g.length >= 12), "動作紀錄沒有「一站至少 12 輪」");
  need(all.some((g) => g.filter((r) => r.failed).length >= 2), "動作紀錄沒有「失敗至少 2 輪的一站」");
  need(all.some((g) => high(g, "tokens")), "動作紀錄沒有「token 偏高的一輪」（站內至少 3 輪）");
  need(
    all.some((g) => highRounds(g, "duration_ms").some((r) => !highRounds(g, "tokens").includes(r))),
    "動作紀錄沒有「時間偏高但 token 不高的一輪」（站內至少 3 輪）",
  );
  need(
    all.some((g) => highRounds(g, "duration_ms").some((r) => highRounds(g, "tokens").includes(r))),
    "動作紀錄沒有「token 與時間都偏高的一輪」（站內至少 3 輪）",
  );
  need(all.some((g) => g.some((r) => r.duration_ms === null)), "動作紀錄沒有「缺時間的一輪」");
  need(all.some((g) => g.some((r) => r.duration_ms !== null && r.duration_ms < 1000)), "動作紀錄沒有「不到一秒的一輪」");
  need(
    all.some((g) => {
      if (g.length !== 2) return false;
      const [a, b] = g.map((r) => r.duration_ms);
      return typeof a === "number" && typeof b === "number" && a > 0 && b > 0 && Math.max(a, b) >= Math.min(a, b) * 2;
    }),
    "動作紀錄沒有「只有兩輪、時間相差數倍的一站」",
  );
  need(
    all.some((g) => g.some((r) => r.blocked > 0 && r.tools.some((t) => t.attrs.get("fac.tool.denied") === true))),
    "動作紀錄沒有「被擋過的一輪」（輪與工具呼叫都要有）",
  );
  need(
    all.some((g) => g.some((r) => typeof r.tokens !== "number" && typeof r.cost !== "number" && typeof r.model !== "string")),
    "動作紀錄沒有「缺 token 與費用與模型的一輪」",
  );
  need(
    all.some((g) => g.some((r) => r.tools.some((t) => {
      const input = t.attrs.get("input.value");
      return typeof input === "string" && Array.from(input).length > 300 && /<[a-z]+>/i.test(Array.from(input).slice(0, 300).join(""));
    }))),
    "動作紀錄沒有「輸入超過 300 字元並含像 HTML 的字的工具呼叫」",
  );
  need(all.some((g) => g.some((r) => r.tools.length === 0)), "動作紀錄沒有「一輪沒有工具呼叫」");

  // 站內時間的四種進行中任務（specs/status-cells-revise requirements 第 4 條）：
  // 沒有 log、log 開始時間早於 place.since、有 log 而且正常、有 log 而且站內時間達該站平常的 HIGH_FACTOR 倍。
  // 開始時間讀派工記的 seed/dispatch-running.json（src/server/local/runs.ts 讀的同一份）。
  const SKILL_OF = { 分辨: "fac-triage", 規格: "fac-spec", 實作: "fac-implement", 審查: "fac-review", 驗證: "fac-verify", 上線: "fac-ship", 監控: "fac-monitor" };
  const runningFile = join(seed, "dispatch-running.json");
  need(existsSync(runningFile), "seed/dispatch-running.json 不存在");
  const runLatest = new Map(); // `${task}|${skill}` -> 開始時間（毫秒）
  const runningData = existsSync(runningFile) ? JSON.parse(readFileSync(runningFile, "utf8")) : {};
  for (const [k, v] of Object.entries(runningData)) {
    if (!/^\d+$/.test(k) || !v || !STATION_SKILLS.includes(v.skill)) continue;
    const t = Date.parse(v.started);
    if (Number.isNaN(t)) continue;
    runLatest.set(`${Number(k)}|${v.skill}`, t);
  }
  const typicalOfSkill = (skill) => {
    const gs = [...groups.entries()].filter(([k]) => k.endsWith(`|${skill}`)).flatMap(([, g]) => g);
    const vs = gs.map((r) => r.duration_ms).filter((v) => typeof v === "number");
    return gs.length >= 3 && vs.length > 0 ? median(vs) : null;
  };
  const standingCases = placed
    .filter((p) => p.state === "running" && SKILL_OF[p.box] !== undefined)
    .map((p) => {
      const started = runLatest.get(`${p.number}|${SKILL_OF[p.box]}`);
      const typical = typicalOfSkill(SKILL_OF[p.box]);
      const stale = started !== undefined && p.since !== null && started < p.since;
      return {
        noLog: started === undefined,
        stale,
        normal: started !== undefined && !stale && typical !== null && now - started < typical * 2,
        high: started !== undefined && !stale && typical !== null && now - started >= typical * 2,
      };
    });
  // 進行中只看 dispatch-running.json（status-fix #502），所以不會有「沒有 log」的進行中任務。
  for (const [name, key] of [["有 log 但開始時間早於 place.since", "stale"], ["有 log 而且正常", "normal"], ["有 log 而且站內時間超過該站平常的 2 倍", "high"]]) {
    need(standingCases.some((c) => c[key]), `進行中的任務沒有「${name}」這一種（seed/dispatch-running.json）`);
  }
}

// station-running-log 2.1（specs/station-running-log design 10）：實作、審查、驗證各一筆正在跑的任務，
// 現在站對得上、run-logs 最新一輪還沒有結果、對應的 run-records 有動作。
{
  const indexDoc = readOptional("run-logs/index.json");
  for (const [box, skill] of [["實作", "fac-implement"], ["審查", "fac-review"], ["驗證", "fac-verify"]]) {
    const ok = placed.some((p) => {
      if (p.box !== box || p.state !== "running") return false;
      const newest = (indexDoc[String(p.number)] ?? []).at(-1);
      if (newest === undefined || newest.result !== null || !newest.file.includes(`-${skill}-`)) return false;
      const rec = join(seed, "run-records", `${newest.file}.jsonl`);
      return existsSync(rec) && readFileSync(rec, "utf8").includes('"tool_use"');
    });
    need(ok, `沒有一筆「${box}」正在跑、而且帶一輪有動作的執行紀錄的任務（seed/run-logs/、seed/run-records/）`);
  }
}

// ship-stepper 2.1（specs/ship-stepper design 5）：一筆走過上線的任務：有已合併的 PR、有上線輪列、
// 有 seed 派工帳號寫的部署留言（內文寫到 fac-ship）。還沒上線的一筆由既有的任務涵蓋（沒有已合併的 PR）。
{
  const indexDoc = readOptional("run-logs/index.json");
  const ok = issues.some((i) => {
    const merged = pulls.some((p) => p.state === "merged" && p.branch === `task/${i.number}`);
    const ranShip = (indexDoc[String(i.number)] ?? []).some((r) => r.station === "上線");
    const deployed = (i.timeline ?? []).some((e) => e.type === "commented" && e.actor === "seed-owner" && /fac-ship/.test(e.body ?? ""));
    return merged && ranShip && deployed;
  });
  need(ok, "沒有一筆走過上線（有已合併的 PR、上線輪列與部署留言）的任務（seed/issues/、seed/pulls/、seed/run-logs/）");
}

// station-run-hold 1.2（specs/station-run-hold design 6.3）：hold-fast 變化檔套用後，
// 一筆「該補」的（框換了、換框前是待派工、換框前那一站有開始時間不早於 place.since 的動作紀錄）
// 與一筆「不補」的（框換了、換框前那一站沒有動作紀錄）。編號從 seed/ 讀，不寫死。
// 動作紀錄的輪數要比打開頁面時多：變化檔的 traces 指到 seed/poll/ 底下的目錄，那裡的輪輪詢之後才有。
{
  const rel = "poll/hold-fast.json";
  let doc;
  try {
    doc = readJson(rel);
  } catch {
    doc = undefined; // 不存在或不合法，上面已經報過
  }
  if (Array.isArray(doc?.issues)) {
    const SKILL_OF_BOX = { 分辨: "fac-triage", 規格: "fac-spec", 實作: "fac-implement", 審查: "fac-review", 驗證: "fac-verify", 上線: "fac-ship", 監控: "fac-monitor" };
    const HOLD_CAP = 3;
    const startsOf = new Map(); // `${task}|${skill}` -> 套用後的開始時間（毫秒）的陣列
    const baseCount = new Map(); // `${task}|${skill}` -> 打開頁面時有幾輪（只算 seed/traces）
    const dirs = [join(seed, "traces"), ...(typeof doc.traces === "string" ? [join(seed, "poll", doc.traces)] : [])];
    for (const [d, tdir] of dirs.entries())
    for (const f of existsSync(tdir) ? readdirSync(tdir).filter((n) => n.endsWith(".json")).sort() : []) {
      let tdoc;
      try {
        tdoc = JSON.parse(readFileSync(join(tdir, f), "utf8"));
      } catch {
        continue;
      }
      for (const s of (tdoc?.resourceSpans ?? []).flatMap((rs) => (rs.scopeSpans ?? []).flatMap((ss) => ss.spans ?? []))) {
        if (s.parentSpanId) continue;
        const attr = (k) => {
          const v = (s.attributes ?? []).find((a) => a.key === k)?.value ?? {};
          return v.stringValue ?? (v.intValue !== undefined ? Number(v.intValue) : undefined);
        };
        let at = NaN;
        try {
          at = Number(BigInt(s.startTimeUnixNano) / 1000000n);
        } catch {
          // 沒有開始時間的輪略過
        }
        if (!Number.isInteger(attr("fac.task")) || typeof attr("fac.skill") !== "string" || Number.isNaN(at)) continue;
        const key = `${attr("fac.task")}|${attr("fac.skill")}`;
        startsOf.set(key, [...(startsOf.get(key) ?? []), at]);
        if (d === 0) baseCount.set(key, (baseCount.get(key) ?? 0) + 1);
      }
    }
    const byNum = new Map(doc.issues.map((e) => [e.number, e]));
    const after = placeAll(issues.map((i) => ({ ...i, labels: byNum.get(i.number)?.labels ?? i.labels })));
    const beforeBy = new Map(placed.map((p) => [p.number, p]));
    const moved = after.filter((p) => beforeBy.has(p.number) && beforeBy.get(p.number).box !== p.box);
    const SEV_ORDER = ["fac-sev-major", "fac-sev-important", "fac-sev-notice", "fac-sev-normal"];
    const labelsAfter = (n) => byNum.get(n)?.labels ?? issues.find((i) => i.number === n)?.labels ?? [];
    const sevRank = (n) => {
      const l = labelsAfter(n).find((x) => SEV_ORDER.includes(x));
      return l === undefined ? 4 : SEV_ORDER.indexOf(l);
    };
    const RANK = { running: 0, waiting: 1, queued: 2 };
    const cmp = (a, b) =>
      sevRank(a.number) - sevRank(b.number) ||
      RANK[a.state] - RANK[b.state] ||
      (a.state === "waiting" ? (a.since ?? Infinity) - (b.since ?? Infinity) || 0 : 0) ||
      a.number - b.number;
    const eligible = moved.filter((p) => {
      const b = beforeBy.get(p.number);
      if (b.state !== "queued" || SKILL_OF_BOX[b.box] === undefined) return false;
      if (["待決定", "補資訊"].includes(p.box)) return false;
      return after.filter((q) => q.box === p.box).sort(cmp).findIndex((q) => q.number === p.number) < HOLD_CAP;
    });
    const rounds = (p) => startsOf.get(`${p.number}|${SKILL_OF_BOX[beforeBy.get(p.number).box]}`) ?? [];
    const roundsBefore = (p) => baseCount.get(`${p.number}|${SKILL_OF_BOX[beforeBy.get(p.number).box]}`) ?? 0;
    // 輪數要比打開頁面時多：多出來的輪在 poll/ 底下的動作紀錄目錄，輪詢之後才有。
    const holds = eligible.filter((p) => {
      const since = beforeBy.get(p.number).since;
      return since !== null && rounds(p).length > roundsBefore(p) && rounds(p).some((t) => t >= since);
    });
    const noHolds = eligible.filter((p) => rounds(p).length === 0);
    need(holds.length >= 1, `seed/${rel} 套用後要有至少 1 筆該補的（框換了、換框前是待派工、換框前那一站有開始時間不早於 place.since 的動作紀錄；符合 ${holds.length} 筆）`);
    need(noHolds.length >= 1, `seed/${rel} 套用後要有至少 1 筆不補的（框換了、換框前那一站沒有動作紀錄；符合 ${noHolds.length} 筆）`);
  }
}

// 等級的初始資料（specs/task-severity requirements 第 6 條）。標籤名稱照 src/shared/severity.ts。
{
  const SEV = ["sev-normal", "sev-notice", "sev-important", "sev-major"];
  const sevOf = (i) => i.labels.filter((l) => SEV.includes(l));
  const openIssues = issues.filter((i) => i.state === "open");
  for (const l of SEV) need(issues.some((i) => sevOf(i).length === 1 && sevOf(i)[0] === l), `沒有任何一筆任務只帶 ${l}`);
  const placedBy = new Map(placed.map((p) => [p.number, p]));
  const majors = openIssues.filter((i) => sevOf(i).length === 1 && sevOf(i)[0] === "sev-major");
  need(majors.some((i) => placedBy.get(i.number)?.state === "waiting"), "沒有在等廠主的 sev-major 任務");
  need(majors.some((i) => placedBy.get(i.number)?.state !== "waiting"), "沒有沒在等廠主的 sev-major 任務");
  need(issues.some((i) => sevOf(i).length === 0), "沒有沒有等級標籤的任務");
  need(issues.some((i) => sevOf(i).length >= 2), "沒有同時帶兩個等級標籤的任務");
  need(
    majors.some((i) => Array.from(i.title).length >= 60 && /\S{40,}/.test(i.title)),
    "沒有標題很長、含沒有空格的長字串、而且帶 sev-major 的任務",
  );
}

// 首頁四張卡的情境（specs/status-cards-kpi requirements 3.3、4.1–4.6；specs/home-four-cards 拿掉第五張）：每個集合各至少兩筆。
// 判法照 src/web/map/PipelineMap.tsx 的 waitingTasks 與 tasksInBox、重大照 fac-sev-major；數字是下限，不寫死總筆數。
// 異常框的任務另外檢查：它們在產線圖的異常框，也算在待決定。
{
  const CARD_MIN = 2;
  const openNums = new Set(issues.filter((i) => i.state === "open").map((i) => i.number));
  const open = placed.filter((p) => openNums.has(p.number));
  const majorLabel = (i) => i.labels.includes("fac-sev-major") && i.labels.filter((l) => l.startsWith("fac-sev-")).length === 1;
  const majorNums = issues.filter((i) => i.state === "open" && majorLabel(i)).map((i) => i.number);
  const prCount = (n) => pulls.filter((p) => p.branch === `task/${n}`).length;
  // 異常 ＝ 兩個以上狀態標籤，或對到兩個以上 PR（照 src/shared 的 line.anomaly）。
  const isAnomaly = (p) => p.box === "異常" || prCount(p.number) >= 2;
  const sets = {
    待決定: open.filter((p) => p.state === "waiting"),
    重大: majorNums.map((n) => ({ number: n })),
    進行中: open.filter((p) => p.state === "running"),
    待派工: open.filter((p) => p.state === "queued"),
  };
  const anomalyBox = open.filter(isAnomaly);
  for (const [name, s] of Object.entries(sets)) need(s.length >= CARD_MIN, `卡「${name}」的集合不到 ${CARD_MIN} 筆（現在 ${s.length} 筆）`);
  need(anomalyBox.length >= CARD_MIN, `異常框的任務不到 ${CARD_MIN} 筆（現在 ${anomalyBox.length} 筆）`);
  const placedByNum = new Map(placed.map((p) => [p.number, p]));
  need(majorNums.some((n) => placedByNum.get(n)?.state === "waiting"), "重大裡沒有在待決定的");
  need(majorNums.some((n) => placedByNum.get(n)?.state !== "waiting"), "重大裡沒有不在待決定的");
  need(
    anomalyBox.some((p) => byNumber.get(p.number).labels.filter(isStatus).length >= 2 && prCount(p.number) >= 2),
    "異常框裡沒有同時多狀態與多PR 的一筆",
  );
  need(issues.some((i) => i.state === "open" && Array.from(i.title).length > 60), "沒有標題超過 60 個字的開著的任務");
}

// blocked-by-who 的情況（specs/blocked-by-who requirements 9.2 至 9.6、design 6.3）：各至少一筆。
// 在等的判斷照 design 6.1 的簡化版：只看實作站排隊的任務，自己與主任務的擋住者，已關掉的丟掉，不在清單裡的當作還開著。
// 來源照 design 6.2：上線站走過（有已合併的 PR）是上線；否則上一個狀態標籤對得到一站；其他是來源不明。
const blockedByWhoCases = [];
{
  const BLOCKER_BOX = "實作";
  const placedBy = new Map(placed.map((p) => [p.number, p]));
  const openBlockers = (i) => {
    const own = list(rel(i).blocked_by);
    const parent = rel(i).parent === undefined ? undefined : byNumber.get(rel(i).parent);
    const viaParent = parent === undefined ? [] : list(rel(parent).blocked_by);
    const all = [...new Set([...own, ...viaParent])].filter((n) => n !== i.number);
    const stillOpen = all.filter((n) => byNumber.get(n)?.state !== "closed");
    return { all, stillOpen, own, viaParent };
  };
  const queued = issues.filter((i) => placedBy.get(i.number)?.box === BLOCKER_BOX && placedBy.get(i.number)?.state === "queued");
  const waitingIssues = queued.filter((i) => openBlockers(i).stillOpen.length > 0);
  const stopOf = (i) => {
    if (pulls.some((p) => p.state === "merged" && p.branch === `task/${i.number}`)) return "上線";
    const states = path(i);
    const prev = states.length >= 2 ? states.at(-2) : undefined;
    const node = prev === undefined ? undefined : NODE[prev];
    return node ?? "來源不明";
  };
  const decisions = issues.filter((i) => i.state === "open" && i.labels.filter(isStatus).length === 1 && i.labels.includes("fac-needs-decision"));
  const WAIT_BOX_MIN = 8; // 一框的卡片兩排約 6 張，要多過它才一定出現「＋N」
  const perWaitingBox = waitingIssues.length;
  const cases = [
    ["在等：自己有還開著的擋住者", waitingIssues.some((i) => list(rel(i).blocked_by).some((n) => byNumber.get(n)?.state !== "closed"))],
    ["在等：主任務掛的擋住者（自己沒有）", waitingIssues.some((i) => openBlockers(i).own.length === 0 && openBlockers(i).viaParent.length > 0)],
    ["在等：多個擋住者", waitingIssues.some((i) => openBlockers(i).stillOpen.length >= 2)],
    ["在等：很多個擋住者（至少六個）", waitingIssues.some((i) => openBlockers(i).stillOpen.length >= 6)],
    ["在等：擋住者不在任務清單裡", waitingIssues.some((i) => openBlockers(i).stillOpen.some((n) => !byNumber.has(n)))],
    ["在等：標題含沒有空格的長字串", waitingIssues.some((i) => /\S{40,}/.test(i.title))],
    [`在等：多到一個框出現「＋N」（至少 ${WAIT_BOX_MIN} 筆）`, perWaitingBox >= WAIT_BOX_MIN],
    ["待派工：擋住者全部已關掉", queued.some((i) => openBlockers(i).all.length > 0 && openBlockers(i).stillOpen.length === 0)],
    ["待派工：沒有任何擋住者", queued.some((i) => openBlockers(i).all.length === 0)],
    ["待裁決：來源是上線", decisions.some((i) => stopOf(i) === "上線")],
    ["待裁決：來源是分辨", decisions.some((i) => stopOf(i) === "分辨")],
    ["待裁決：讀不出來源", decisions.some((i) => stopOf(i) === "來源不明")],
    ["已合併的 PR（給上線來源）", pulls.some((p) => p.state === "merged" && decisions.some((i) => p.branch === `task/${i.number}`))],
    ["一筆關係讀不到（relations_fail）", issues.some((i) => i.relations_fail === true)],
  ];
  for (const [name, ok] of cases) {
    need(ok, `blocked-by-who 的初始資料沒有「${name}」這一種`);
    if (ok) blockedByWhoCases.push(name);
  }
}

// factory-settings（specs/factory-settings requirements 10.1、10.2）：設定的初始資料。
// seed/factory/ 放 gates.json 與三種 factory.json；任務裡要有審查那一格是「停」的、帶套餐標籤的主任務與沿用它的子任務。
// 解讀的規則照 src/server/settings/gates.ts 的簡化版：只分類，不產出設定。
{
  const NEED = (name) => `factory-settings 的初始資料沒有「${name}」這一種`;
  const factoryDir = join(seed, "factory");
  let gatesDoc;
  try {
    gatesDoc = JSON.parse(readFileSync(join(factoryDir, "gates.json"), "utf8"));
    if (!Array.isArray(gatesDoc.gates) || !Array.isArray(gatesDoc.presets)) throw new Error("形狀不對");
  } catch {
    need(false, "seed/factory/gates.json 讀不到或不是合法的 JSON");
  }
  if (gatesDoc) {
    const gateIds = gatesDoc.gates.map((g) => g.id);
    const sameCells = (a, b) => gateIds.every((id) => a?.[id] === b?.[id]);
    const allOf = (v) => Object.fromEntries(gateIds.map((id) => [id, v]));
    const files = existsSync(factoryDir) ? readdirSync(factoryDir).filter((n) => /^factory-[a-z0-9-]+\.json$/.test(n)).sort() : [];
    const kinds = []; // { kind, cells }
    for (const f of files) {
      let d;
      try {
        d = JSON.parse(readFileSync(join(factoryDir, f), "utf8"));
      } catch {
        need(false, `seed/factory/${f} 不是合法的 JSON`);
        continue;
      }
      const dispatch = d?.dispatch ?? {};
      if (dispatch.gates !== undefined) {
        const equal = gatesDoc.presets.some((p) => sameCells(p.gates, dispatch.gates));
        kinds.push({ kind: equal ? "preset" : "custom", cells: dispatch.gates });
      } else if (dispatch.autopilot !== undefined) {
        const auto = dispatch.autopilot.enabled === true && dispatch.autopilot.when === "all";
        kinds.push({ kind: "legacy", cells: allOf(auto ? "auto" : "stop") });
      }
    }
    need(kinds.some((k) => k.kind === "legacy"), NEED("沒有 dispatch.gates 而有舊的 dispatch.autopilot 的 factory.json"));
    need(kinds.some((k) => k.kind === "preset"), NEED("dispatch.gates 等於某個套餐的 factory.json"));
    need(kinds.some((k) => k.kind === "custom"), NEED("dispatch.gates 不等於任何套餐的 factory.json"));

    const REVIEWED = gatesDoc.reviewed_label ?? "fac-gate-reviewed";
    const REVIEW_GATE = "review";
    const reviewStopsSomewhere = kinds.some((k) => k.cells?.[REVIEW_GATE] === "stop");
    need(
      reviewStopsSomewhere &&
        issues.some(
          (i) => i.state === "open" && (i.labels.includes("fac-review-clean") || i.labels.includes("fac-review-flagged")) && !i.labels.includes(REVIEWED),
        ),
      NEED(`審查那一格是「停」的任務（開著、帶 fac-review-clean 或 fac-review-flagged、沒有 ${REVIEWED}）`),
    );

    const presetLabels = gatesDoc.presets.map((p) => p.label);
    const presetOf = (i) => i.labels.filter((l) => presetLabels.includes(l));
    need(
      issues.some((i) => i.state === "open" && presetOf(i).length === 1 && list(rel(i).sub_issues).length > 0),
      NEED("自己帶套餐標籤、有子任務的主任務"),
    );
    need(
      issues.some((i) => {
        const parent = rel(i).parent === undefined ? undefined : byNumber.get(rel(i).parent);
        return i.state === "open" && presetOf(i).length === 0 && parent !== undefined && parent.state === "open" && presetOf(parent).length === 1;
      }),
      NEED("沿用主任務套餐的子任務（自己沒有套餐標籤）"),
    );
  }
}

// decide-auto-mark（specs/decide-auto-mark design 6.1、第 11 節）：待決定的處理方式兩種都有。
// 判法是 handlingOf 的簡化版：只看標籤、等級、hold 與規格那一格的設定，不讀 src。
// 設定用 seed/factory/factory-preset.json 的 dispatch.gates（預覽讀到的那一份）。
{
  const NEED = (name) => `decide-auto-mark 的初始資料沒有「${name}」這一種`;
  let cells = {};
  try {
    cells = readJson("factory/factory-preset.json")?.dispatch?.gates ?? {};
  } catch {
    need(false, "seed/factory/factory-preset.json 讀不到或不是合法的 JSON");
  }
  need(Object.values(cells).includes("auto"), NEED("設定裡有一格是 auto"));
  need(Object.values(cells).includes("stop"), NEED("設定裡有一格是 stop"));

  const openGateOf = (s) => GATE_NAMES.find((g) => s?.approvals?.[g]?.generated === true && s.approvals[g].approved === false);
  const ALWAYS_STOP = ["fac-needs-info", "fac-needs-decision", "fac-wont-do"];
  const classify = (i) => {
    if (i.state !== "open") return undefined;
    const sl = i.labels.filter(isStatus);
    const spec = specByIssue.get(i.number);
    const gate = openGateOf(spec);
    const reasons = [];
    if (sl.length > 1) reasons.push("anomaly");
    if (sl.some((l) => ALWAYS_STOP.includes(l))) reasons.push("label");
    if (i.labels.includes("fac-sev-major")) reasons.push("major");
    if (gate !== undefined && typeof spec.hold === "string" && spec.hold !== "") reasons.push("hold");
    if (gate !== undefined && cells[gate] !== "auto") reasons.push("cell-stop");
    const waits = sl.some((l) => WAITING_LABELS.includes(l)) || gate !== undefined;
    if (!waits && sl.length <= 1) return undefined;
    if (reasons.length > 0) return { handling: "owner", reasons };
    return { handling: "auto", reasons };
  };
  const classified = issues.map((i) => ({ i, c: classify(i) })).filter((x) => x.c !== undefined);
  need(
    classified.some((x) => x.c.handling === "auto" && x.i.labels.includes("fac-needs-spec") && !x.i.labels.includes("fac-sev-major")),
    NEED("自動決定：停在設定是 auto 的那一格、沒有別的原因"),
  );
  need(classified.some((x) => x.c.reasons.includes("cell-stop") && x.c.reasons.length === 1), NEED("要介入：只因為那一格是 stop"));
  need(classified.some((x) => x.i.labels.includes("fac-needs-info") && x.c.handling === "owner"), NEED("要介入：帶 fac-needs-info"));
  need(classified.some((x) => x.i.labels.includes("fac-sev-major") && x.c.handling === "owner"), NEED("要介入：帶 fac-sev-major"));
  need(classified.some((x) => x.c.reasons.includes("hold")), NEED("要介入：規格的 spec.json 帶 hold"));
  need(new Set(classified.flatMap((x) => x.c.reasons)).size >= 2, NEED("要介入不只一種原因"));
}

// usage-page 第 3 塊（specs/usage-page design 第 9、10 節）：用量頁的初始資料。
{
  const readOr = (rel, what) => {
    const p = join(seed, rel);
    if (!existsSync(p)) {
      need(false, `seed/${rel} 不存在（${what}）`);
      return undefined;
    }
    try {
      return JSON.parse(readFileSync(p, "utf8"));
    } catch {
      need(false, `seed/${rel} 不是合法的 JSON（${what}）`);
      return undefined;
    }
  };
  const factoryDoc = readOr("factory.json", "dispatch.parallel 與 limit_cooldown_minutes");
  if (factoryDoc !== undefined) {
    need(Number.isInteger(factoryDoc?.dispatch?.parallel) && factoryDoc.dispatch.parallel > 0, "seed/factory.json 的 dispatch.parallel 要是正整數");
    need(
      Number.isFinite(factoryDoc?.dispatch?.limit_cooldown_minutes) && factoryDoc.dispatch.limit_cooldown_minutes > 0,
      "seed/factory.json 的 dispatch.limit_cooldown_minutes 要是正數",
    );
  }
  const usageDoc = readOr("usage.json", "額度、冷卻、極端量的工人");
  if (usageDoc !== undefined) {
    for (const k of ["rest", "graphql"]) {
      const l = usageDoc?.quota?.[k];
      // graphql 從 usage-graphql-rounds 起走 seed/dispatch-rounds.jsonl；usage.json 有就要合法，沒有也行。
      if (k === "graphql" && l === undefined) continue;
      need(
        l &&[l.remaining, l.limit, l.reset_in_min].every((v) => typeof v === "number" && Number.isFinite(v) && v >= 0),
        `seed/usage.json 的 quota.${k} 缺 remaining、limit 或 reset_in_min`,
      );
    }
    need(typeof usageDoc?.cooldown_hit_minutes_ago === "number", "seed/usage.json 缺 cooldown_hit_minutes_ago");
    const many = Array.isArray(usageDoc?.many_workers) ? usageDoc.many_workers : [];
    need(many.length >= 6, `seed/usage.json 的 many_workers 不到 6 筆（現在 ${many.length} 筆）`);
    // usage-machine 第 2 塊：機器用量的預設值，要是有餘裕的那一種。
    const mc = usageDoc?.machine;
    const pct = (v) => typeof v === "number" && Number.isFinite(v) && v >= 0 && v <= 100;
    need(mc && typeof mc === "object", "seed/usage.json 缺 machine");
    if (mc && typeof mc === "object") {
      need(pct(mc.cpu?.now) || mc.cpu?.now === null, "seed/usage.json 的 machine.cpu.now 要是 0 到 100 的數字或 null");
      need(pct(mc.cpu?.avg), "seed/usage.json 的 machine.cpu.avg 要是 0 到 100 的數字（預設要有值）");
      need(Number.isSafeInteger(mc.cpu?.minutes) && mc.cpu.minutes >= 0, "seed/usage.json 的 machine.cpu.minutes 要是非負整數");
      need(pct(mc.memory?.percent), "seed/usage.json 的 machine.memory.percent 要是 0 到 100 的數字");
      const { used_gb: u, total_gb: t } = mc.memory ?? {};
      need(
        typeof u === "number" && typeof t === "number" && u >= 0 && t > 0 && u <= t,
        "seed/usage.json 的 machine.memory 的 used_gb 與 total_gb 要是數字且 used_gb ≤ total_gb",
      );
      need(
        pct(mc.cpu?.avg) && pct(mc.memory?.percent) && mc.cpu.avg < 80 && mc.memory.percent < 80,
        "seed/usage.json 的 machine 預設要有餘裕（CPU 平均與記憶體都要小於 80）",
      );
    }
  }
  const runningDoc = existsSync(join(seed, "dispatch-running.json")) ? JSON.parse(readFileSync(join(seed, "dispatch-running.json"), "utf8")) : {};
  const runningWorkers = Object.keys(runningDoc).filter((k) => /^\d+$/.test(k)).length;
  need(runningWorkers >= 2, `seed/dispatch-running.json 在跑的工人不到 2 個（現在 ${runningWorkers} 個）`);

  // 今天與前 7 天都有帶金額與 token 的根 span。日的邊界用本機時區，照 src/server/local/usage-rounds.ts。
  const tdir = join(seed, "traces");
  const days = new Set();
  if (existsSync(tdir) && Number.isFinite(now)) {
    const dayKey = (ms) => {
      const d = new Date(ms);
      return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
    };
    for (const f of readdirSync(tdir).filter((n) => n.endsWith(".json"))) {
      let doc;
      try {
        doc = JSON.parse(readFileSync(join(tdir, f), "utf8"));
      } catch {
        continue;
      }
      for (const s of (doc?.resourceSpans ?? []).flatMap((rs) => (rs.scopeSpans ?? []).flatMap((ss) => ss.spans ?? []))) {
        if (s.parentSpanId) continue;
        const has = (key) => (s.attributes ?? []).some((a) => a.key === key && (a.value?.intValue !== undefined || a.value?.doubleValue !== undefined));
        if (!has("llm.cost.total") || !has("llm.token_count.total")) continue;
        const ms = Number(BigInt(s.startTimeUnixNano) / 1000000n);
        days.add(dayKey(ms));
      }
    }
    need(days.has(dayKey(now)), "今天沒有帶金額與 token 的根 span（seed/traces/）");
    const d0 = new Date(now);
    const missing = [];
    for (let k = 1; k <= 7; k++) {
      if (!days.has(dayKey(new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() - k, 12).getTime()))) missing.push(k);
    }
    need(missing.length === 0, `前 7 天裡第 ${missing.join("、")} 天沒有帶金額與 token 的根 span（seed/traces/）`);
  }
}

// usage-graphql-rounds 5.3、5.4：兩個紀錄檔每一行合法 JSON、有合法的 at，最後一行有 github.graphql。
for (const name of ["dispatch-rounds.jsonl", "dispatch-rounds-stale.jsonl"]) {
  const file = join(seed, name);
  if (!existsSync(file)) {
    need(false, `seed/${name} 不存在`);
    continue;
  }
  const lines = readFileSync(file, "utf8").split("\n").filter((l) => l.trim() !== "");
  need(lines.length > 0, `seed/${name} 是空的`);
  let last;
  lines.forEach((l, k) => {
    try {
      last = JSON.parse(l);
      need(typeof last?.at === "string" && !Number.isNaN(Date.parse(last.at)), `seed/${name} 第 ${k + 1} 行的 at 不合法`);
    } catch {
      last = undefined;
      need(false, `seed/${name} 第 ${k + 1} 行不是合法的 JSON`);
    }
  });
  const g = last?.github?.graphql;
  need(
    lines.length === 0 || (g !== null && typeof g === "object" && ["remaining", "limit", "reset"].every((f) => Number.isFinite(g[f]))),
    `seed/${name} 的最後一行沒有 github.graphql（要有 remaining、limit、reset）`,
  );
}

// decide-three-groups 1.1：待決定的三種各至少一筆，而且有一筆先放著同時是 fac-sev-major。
// 先放著 ＝ 帶 fac-needs-decision 而內文第一行是那一句（照 specs/decide-three-groups design，一個字都不差）。
// 自動決定與親自決定是現有的：設定讓它自動的那幾格（見 seed/factory/）與 ALWAYS_OWNER；這裡只釘先放著與真的要裁決這兩種。
const PARKED_LINE = "先放著，等廠主說開始。";
const threeGroupsCases = [];
{
  const decide = issues.filter((i) => i.state === "open" && i.labels.includes("fac-needs-decision"));
  const parked = (i) => String(i.body ?? "").split("\n")[0] === PARKED_LINE;
  const cases = [
    ["先放著（fac-needs-decision、內文第一行是先放著那一句）", decide.some(parked)],
    ["要介入的待裁決（fac-needs-decision、內文第一行不是先放著那一句）", decide.some((i) => !parked(i))],
    ["先放著而且是 fac-sev-major", decide.some((i) => parked(i) && i.labels.includes("fac-sev-major"))],
    [
      "自動決定（審查關卡或驗證關卡上、不是重大的任務）",
      placed.some((p) => ["審查關卡", "驗證關卡"].includes(p.box) && p.state === "waiting" && !byNumber.get(p.number).labels.includes("fac-sev-major")),
    ],
  ];
  for (const [name, ok] of cases) {
    need(ok, `待決定的三種初始資料沒有「${name}」這一種`);
    if (ok) threeGroupsCases.push(name);
  }
}

// middle-stepper 3.1：分辨站問過廠主又回來的任務（第 1 輪以問題收尾、之後又貼上 fac-triage），待補充與待裁決各至少一筆。
// 要帶一則提問留言（含選項表）與一則人寫的回答（作者不是派工帳號），畫面才畫得出題目摘要與廠主的回答。
{
  const askedAndBack = (label) =>
    issues.some((i) => {
      const labelEvents = i.timeline.filter((e) => e.type === "labeled" || e.type === "unlabeled");
      const asked = labelEvents.findIndex((e) => e.type === "labeled" && e.label === label);
      if (asked < 0) return false;
      const back = labelEvents.findIndex((e, idx) => idx > asked && e.type === "labeled" && e.label === "fac-triage");
      if (back < 0) return false;
      const between = i.timeline.filter((e) => e.type === "commented" && e.at >= labelEvents[asked].at && e.at <= labelEvents[back].at);
      const hasOptions = i.timeline.some((e) => e.type === "commented" && e.at <= labelEvents[asked].at && (e.body.match(/^\|\s*[A-Za-z0-9]\s*\|/gm) ?? []).length >= 2);
      return hasOptions && between.some((e) => e.actor !== "seed-owner");
    });
  need(askedAndBack("fac-needs-info"), "分辨站問過廠主又回來的任務，沒有「待補充」這一種（要有選項表的提問與人寫的回答）");
  need(askedAndBack("fac-needs-decision"), "分辨站問過廠主又回來的任務，沒有「待裁決」這一種（要有選項表的提問與人寫的回答）");
}

// task-stepper-implement 3.1：實作站被退回又做第二輪的任務（#2470）。
// 兩次貼上 fac-ready，兩次之間有一則「派工退回實作」留言，而且有一個 PR（branch 是 task/<n>）。
{
  const returnedTwice = issues.some((i) => {
    const readies = i.timeline.filter((e) => e.type === "labeled" && e.label === "fac-ready");
    if (readies.length < 2) return false;
    const returned = i.timeline.some(
      (e) => e.type === "commented" && e.at > readies[0].at && e.at < readies[1].at && /派工退回實作|autopilot 退回實作/.test(e.body),
    );
    return returned && pulls.some((p) => p.branch === `task/${i.number}`);
  });
  need(returnedTwice, "實作站被退回又做第二輪的任務沒有（要兩次貼上 fac-ready、中間有「派工退回實作」留言、而且有 PR）");
}

// decide-answer 3.1：要介入的待裁決任務帶一則派工帳號寫的留言。
// 有「要廠主決定」段、一張選項表格（至少兩列）、一句推薦，另有執行紀錄段。seed/ 的派工帳號是 seed-owner。
{
  const DISPATCH_ACTOR = "seed-owner";
  const hasQuestion = (i) =>
    i.state === "open" &&
    i.labels.filter(isStatus).length === 1 &&
    i.labels.includes("fac-needs-decision") &&
    String(i.body ?? "").split("\n")[0] !== PARKED_LINE &&
    i.timeline.some((e) => {
      if (e.type !== "commented" || e.actor !== DISPATCH_ACTOR || typeof e.body !== "string") return false;
      const lines = e.body.split("\n");
      const optionRows = lines.filter((l) => /^\|\s*[A-Za-z0-9]\s*\|/.test(l)).length;
      return (
        lines.some((l) => /^#+\s.*要廠主決定/.test(l)) &&
        optionRows >= 2 &&
        lines.some((l) => /推薦\s*[A-Za-z0-9]/.test(l)) &&
        lines.some((l) => /^#+\s.*執行紀錄/.test(l))
      );
    });
  need(issues.some(hasQuestion), "待裁決任務沒有派工帳號寫的題目留言（要有「要廠主決定」段、至少兩列的選項表格、一句推薦、執行紀錄段）");
}

// bell-notifications（Requirement 8.1）：用 seed/ 算出的通知，四類各至少一筆。
// 算法與 /api/notifications 同一條：lightReadAll 讀任務，createNotifyContext 補設定與主任務，deriveNotifications 算。
if (nowOk) {
  try {
    const [{ createSeedSource }, { lightReadAll }, { loadDispatchTable }, { dispatchStatePath, readDispatchState }, { createNotifyContext }, { deriveNotifications }] =
      await Promise.all([
        import("../src/server/source/seed.ts"),
        import("../src/server/poll/light-read.ts"),
        import("../src/server/line/table.ts"),
        import("../src/server/local/dispatch-state.ts"),
        import("../src/server/notify/context.ts"),
        import("../src/server/notify/derive.ts"),
      ]);
    const source = createSeedSource(seed);
    const table = opts.table ?? loadDispatchTable(root);
    const line = {
      table,
      account: "seed-owner",
      dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: root, seedDir: seed })),
      traces: () => ({ get: () => [] }),
    };
    const { tasks } = await lightReadAll(source, line, nowText);
    const ctx = createNotifyContext(source);
    const items = deriveNotifications({
      tasks,
      now: nowText,
      table,
      parentOf: await ctx.parentOf(tasks, nowText),
      handling: await ctx.handling(tasks, nowText),
    });
    const NOTIFY_KINDS = [
      ["decision", "等廠主決定"],
      ["info", "待補充"],
      ["problem", "出問題"],
      ["done", "做完了"],
    ];
    for (const [kind, name] of NOTIFY_KINDS) {
      need(items.some((n) => n.kind === kind), `用 seed/ 算出的通知沒有「${name}」這一類（要在 seed/now.txt 往前 30 天內）`);
    }
  } catch (e) {
    need(false, `算不出 seed/ 的通知：${e instanceof Error ? e.message : String(e)}`);
  }
}

// usage-where 第三區的初始資料（specs/usage-where requirements 11、tasks 3.1）。
// 讀法照 src/server/local/where-rounds.ts 的簡化版：根 span、有開始時間、同一 spanId 只算一次。
{
  const NS_DAY = 24 * HOUR;
  const readWhereDir = (name) => {
    const dir = join(seed, name);
    need(existsSync(dir), `seed/${name}/ 不存在`);
    const out = [];
    const seenIds = new Set();
    for (const f of existsSync(dir) ? readdirSync(dir).filter((n) => n.endsWith(".json")).sort() : []) {
      let doc;
      try {
        doc = JSON.parse(readFileSync(join(dir, f), "utf8"));
      } catch {
        need(false, `seed/${name}/${f} 不是合法的 JSON`);
        continue;
      }
      const spans = (doc?.resourceSpans ?? []).flatMap((rs) => (rs.scopeSpans ?? []).flatMap((ss) => ss.spans ?? []));
      need(spans.length > 0, `seed/${name}/${f} 沒有 span`);
      for (const s of spans) {
        if (s.parentSpanId) continue;
        if (seenIds.has(s.spanId)) {
          need(false, `seed/${name}/${f} 的 spanId ${s.spanId} 重複`);
          continue;
        }
        seenIds.add(s.spanId);
        const m = new Map();
        for (const a of s.attributes ?? []) {
          const v = a.value ?? {};
          m.set(a.key, v.stringValue ?? (v.intValue !== undefined ? Number(v.intValue) : v.doubleValue));
        }
        let at = NaN;
        try {
          at = Number(BigInt(s.startTimeUnixNano) / 1000000n);
        } catch {
          // 沒有開始時間的輪讀取時略過
        }
        if (Number.isNaN(at)) continue;
        out.push({ at, task: m.get("fac.task"), skill: m.get("fac.skill"), tokens: m.get("llm.token_count.total") });
      }
    }
    return out;
  };
  const where = readWhereDir("where-traces");
  readWhereDir("where-extreme");
  const age = (r) => now - r.at;
  need(where.some((r) => age(r) >= 0 && age(r) < NS_DAY), "seed/where-traces/ 沒有 24 小時內的輪");
  need(where.some((r) => age(r) >= NS_DAY && age(r) < 7 * NS_DAY), "seed/where-traces/ 沒有 24 小時到 7 天之間的輪");
  need(where.some((r) => age(r) >= 7 * NS_DAY), "seed/where-traces/ 沒有 7 天以前的輪");
  const STATIONS_WHERE = ["fac-triage", "fac-spec", "fac-implement", "fac-review", "fac-verify", "fac-ship", "fac-monitor"];
  const skills = new Set(where.map((r) => r.skill));
  need(STATIONS_WHERE.every((s) => skills.has(s)), `seed/where-traces/ 八站沒有都有輪（缺：${STATIONS_WHERE.filter((s) => !skills.has(s)).join("、")}）`);
  need(new Set(where.filter((r) => Number.isInteger(r.task)).map((r) => r.task)).size >= 10, "seed/where-traces/ 的任務不到 10 筆");
  need(where.some((r) => r.skill === "fac-monitor"), "seed/where-traces/ 沒有 fac-monitor 的輪");
  const medOf = (xs) => {
    const s = [...xs].sort((x, y) => x - y);
    const h = s.length >> 1;
    return s.length % 2 ? s[h] : (s[h - 1] + s[h]) / 2;
  };
  need(
    STATIONS_WHERE.some((st) => {
      const ts = where.filter((r) => r.skill === st && typeof r.tokens === "number").map((r) => r.tokens);
      if (ts.length === 0) return false;
      const med = medOf(ts);
      return med > 0 && ts.some((t) => t >= 2 * med);
    }),
    "seed/where-traces/ 沒有達同站中位數 2 倍的輪",
  );

  // contract.json 的四個情境
  const contractPath = join(root, ".factory", "contract.json");
  if (existsSync(contractPath)) {
    const scenarios = JSON.parse(readFileSync(contractPath, "utf8")).preview?.scenarios ?? [];
    const mine = scenarios.filter((s) => s.from === "specs/usage-where/");
    need(mine.length >= 4, `contract.json 的 preview.scenarios 只有 ${mine.length} 條 from 是 specs/usage-where/ 的（要 4 條）`);
    need(
      mine.every((s) => typeof s.name === "string" && s.name !== "" && typeof s.how === "string" && s.how !== ""),
      "contract.json 裡 specs/usage-where/ 的情境缺 name 或 how",
    );
    for (const v of ["empty", "no-monitor", "fail", "extreme"]) {
      need(mine.some((s) => s.how.includes(`seed-where=${v}`)), `contract.json 沒有 seed-where=${v} 的情境`);
    }
  }
}

// usage-monitor-report 的初始資料（specs/usage-monitor-report design 6.4，Requirement 8.1 至 8.5）。
{
  const DATE_FILE = /^(\d{4})-(\d{2})-(\d{2})\.md$/;
  const realDate = (name) => {
    const m = DATE_FILE.exec(name);
    if (!m) return false;
    const d = new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
    return d.toISOString().slice(0, 10) === name.slice(0, 10);
  };
  const reportFiles = (dir) => {
    const full = join(seed, dir);
    return existsSync(full) ? readdirSync(full).filter(realDate).sort() : [];
  };
  const METRIC_NAMES = ["交付量", "人的時間", "token 時間", "判準落差"];
  // 照設計 6.1 的簡化版：標題後第一個連續的表，每列切成 [名, 這段期間, 上一段]。
  const metricRows = (text) => {
    const lines = text.split(/\r?\n/);
    const h = lines.findIndex((l) => l.trim() === "## 四個量測指標");
    if (h < 0) return new Map();
    let k = h + 1;
    while (k < lines.length && !lines[k].startsWith("|")) k++;
    const rows = new Map();
    for (; k < lines.length && lines[k].startsWith("|"); k++) {
      const cells = lines[k].split("|").slice(1, -1).map((c) => c.trim());
      if (cells.length >= 3 && METRIC_NAMES.includes(cells[0])) rows.set(cells[0], cells);
    }
    return rows;
  };

  const normal = reportFiles("reports");
  need(normal.length >= 3, `seed/reports/ 只有 ${normal.length} 份合法檔名的報告，要至少 3 份`);
  if (normal.length > 0) {
    const rows = metricRows(readFileSync(join(seed, "reports", normal.at(-1)), "utf8"));
    need(METRIC_NAMES.every((n) => rows.has(n)), `seed/reports/${normal.at(-1)} 沒有四個指標都在的「四個量測指標」表`);
    const cells = [...rows.values()];
    need(cells.some((c) => c[1].includes("沒有來源") || c[2].includes("沒有來源")), `seed/reports/${normal.at(-1)} 沒有任何指標寫「沒有來源」`);
    need(cells.some((c) => /^\d/.test(c[2])), `seed/reports/${normal.at(-1)} 沒有任何指標的上一段是數字`);
  }
  const extreme = reportFiles("reports-extreme");
  need(extreme.length >= 40, `seed/reports-extreme/ 只有 ${extreme.length} 份報告，要至少 40 份`);
  for (const dir of ["reports", "reports-extreme"]) {
    const full = join(seed, dir);
    if (!existsSync(full)) continue;
    for (const n of readdirSync(full)) need(realDate(n), `seed/${dir}/${n} 的檔名不是真的日期加 .md`);
  }

  let cfg;
  try {
    cfg = readJson("factory.json");
  } catch {
    need(false, "seed/factory.json 讀不到或不是合法的 JSON");
  }
  const every = cfg?.monitor?.report_every_days;
  need(Number.isInteger(every) && every > 0, "seed/factory.json 的 monitor.report_every_days 不是正整數");

  // seed/traces/ 與 seed/where-traces/ 沒有改：內容的雜湊釘在這裡。真的要改它們，連這一行一起改。
  const dirHash = (dir) => {
    const h = createHash("sha256");
    const full = join(seed, dir);
    for (const n of existsSync(full) ? readdirSync(full).sort() : []) h.update(`${n}\0`).update(readFileSync(join(full, n))).update("\0");
    return h.digest("hex");
  };
  const PINNED = {
    traces: "c7f2030aaf1a8d339d07a21019b71266621a92d84630c07953d2201b1676f1ba",
    "where-traces": "f1edf0cf2ae36dc63b6d712f6e57dc3a76f28503cea9315c86fe05efaa71fa6b",
  };
  for (const [dir, want] of Object.entries(PINNED)) {
    const got = dirHash(dir);
    need(got === want, `seed/${dir}/ 的內容變了（雜湊 ${got}）。這一塊不該改它`);
  }

  // contract.json 的六個情境（Requirement 8.3）：from 是 specs/usage-monitor-report/，how 的值是路由認得的六個之一。
  const contractFile = join(root, ".factory", "contract.json");
  if (existsSync(contractFile)) {
    const mine = (JSON.parse(readFileSync(contractFile, "utf8")).preview?.scenarios ?? []).filter((s) => s.from === "specs/usage-monitor-report/");
    need(mine.length >= 6, `contract.json 的 preview.scenarios 只有 ${mine.length} 條 from 是 specs/usage-monitor-report/ 的（要 6 條）`);
    for (const v of ["overdue", "one", "empty", "fail", "fail-file", "extreme"]) {
      need(mine.some((s) => typeof s.how === "string" && s.how.includes(`seed-reports=${v}`)), `contract.json 沒有 seed-reports=${v} 的情境`);
    }
  }
}

// 每週結論的初始資料（specs/weekly-conclusion design 第 9、10 節）：seed/weekly/weekly.json。
{
  const file = join(seed, "weekly", "weekly.json");
  need(existsSync(file), "seed/weekly/weekly.json 不存在");
  let doc = {};
  if (existsSync(file)) {
    try {
      doc = JSON.parse(readFileSync(file, "utf8"));
    } catch {
      need(false, "seed/weekly/weekly.json 不是合法的 JSON");
    }
  }
  const NAMES = ["default", "thin", "quiet", "unclear", "worse", "fail-upgrade", "fail-better", "fail-focus"];
  for (const k of NAMES) need(doc[k] !== undefined && typeof doc[k] === "object", `seed/weekly/weekly.json 沒有「${k}」這一種情境`);
  const Q = ["upgrade", "better", "focus"];
  const textOf = (q) => JSON.stringify(q?.conclusion ?? []);
  const stoppedFirst = (q) => q?.ok === true && q.stopped_at === "enough" && q.steps?.length === 1;
  if (doc.default) {
    need(doc.default.upgrade?.verdict === "over", "weekly.json 的 default：第一題要指出 Claude（verdict over）");
    need(doc.default.better?.verdict === "better", "weekly.json 的 default：第二題要是變好");
    need(doc.default.focus?.ok === true && doc.default.focus.verdict === "watch", "weekly.json 的 default：第三題要指出一站");
  }
  if (doc.thin) need(Q.every((q) => stoppedFirst(doc.thin[q])), "weekly.json 的 thin：三題都要停在第一步");
  if (doc.quiet) need(textOf(doc.quiet.upgrade).includes("這週沒有明顯被擋"), "weekly.json 的 quiet：第一題要寫「這週沒有明顯被擋」");
  if (doc.unclear) need(doc.unclear.better?.verdict === "plain" && textOf(doc.unclear.better).includes("看不出來"), "weekly.json 的 unclear：第二題要是看不出來");
  if (doc.worse) need(doc.worse.better?.verdict === "over" && textOf(doc.worse.better).includes("變差"), "weekly.json 的 worse：第二題要是變差");
  for (const q of Q) {
    const d = doc[`fail-${q}`];
    if (d) need(d[q]?.ok === false && Q.filter((o) => o !== q).every((o) => d[o]?.ok === true), `weekly.json 的 fail-${q}：只有 ${q} 是 ok: false`);
  }
  const traces = Object.values(doc).flatMap((r) => Q.flatMap((q) => (r?.[q]?.ok ? r[q].steps.map((s) => s.trace) : [])));
  need(
    traces.some((tr) => Array.isArray(tr.rows) && tr.rows.length >= 100),
    "weekly.json 沒有 100 筆以上的追查名單",
  );
  need(
    traces.some((tr) => Array.isArray(tr.log) && tr.log.some((l) => Array.from(l.title).length >= 60)),
    "weekly.json 沒有很長的標題（60 字以上）",
  );
  const cpath = join(root, ".factory", "contract.json");
  if (existsSync(cpath)) {
    const mine = (JSON.parse(readFileSync(cpath, "utf8")).preview?.scenarios ?? []).filter((s) => s.from === "specs/weekly-conclusion/");
    need(mine.length >= 5, `contract.json 的 preview.scenarios 只有 ${mine.length} 條 from 是 specs/weekly-conclusion/ 的（要 5 條）`);
    need(mine.every((s) => typeof s.name === "string" && s.name !== "" && typeof s.how === "string" && s.how !== ""), "contract.json 裡 specs/weekly-conclusion/ 的情境缺 name 或 how");
    for (const v of ["thin", "quiet", "unclear", "worse", "fail-upgrade"]) {
      need(mine.some((s) => s.how.includes(`seed-weekly=${v}`)), `contract.json 沒有 seed-weekly=${v} 的情境`);
    }
  }
}

// 用量頁第二區的初始資料（specs/usage-timeline design 6.7、第 8 節）：seed/timeline/。
// 由 scripts/seed-timeline.mjs 產生；這裡只檢查結果。
{
  const DAY = 24 * 3600 * 1000;
  const GAP_MS = 10 * 60 * 1000;
  const tl = (rel) => join(seed, "timeline", rel);
  const parse = (rel) => {
    try {
      return JSON.parse(readFileSync(tl(rel), "utf8"));
    } catch {
      need(false, `seed/timeline/${rel} 讀不到或不是合法的 JSON`);
      return undefined;
    }
  };
  const readRows = (rel, strict) => {
    if (!existsSync(tl(rel))) {
      need(false, `seed/timeline/${rel} 不存在`);
      return [];
    }
    const out = [];
    for (const [k, line] of readFileSync(tl(rel), "utf8").split("\n").entries()) {
      if (line === "") continue;
      try {
        out.push(JSON.parse(line));
      } catch {
        need(!strict, `seed/timeline/${rel} 第 ${k + 1} 行不是合法的 JSON`);
      }
    }
    return out;
  };

  // 停派段：連續同值的 halt 合成一段，相隔超過 GAP_MS 就斷開。
  const timesOf = (rs) => rs.map((r) => ({ at: Date.parse(r?.at), halt: r?.halt ?? "" })).filter((r) => !Number.isNaN(r.at)).sort((a, b) => a.at - b.at);
  const spansOfHalt = (rs) => {
    const spans = [];
    let cur = null;
    let prev = null;
    for (const r of timesOf(rs)) {
      const broken = prev !== null && r.at - prev.at > GAP_MS;
      if (cur !== null && (broken || r.halt !== cur.halt)) {
        spans.push(cur);
        cur = null;
      }
      if (r.halt !== "" && cur === null) cur = { halt: r.halt };
      prev = r;
    }
    if (cur !== null) spans.push(cur);
    return spans;
  };

  const main = readRows("rounds.jsonl", true);
  const ts = timesOf(main);
  need(main.length > 0 && ts.length === main.length, "seed/timeline/rounds.jsonl 沒有行，或有行缺合法的 at");
  need(ts.length > 0 && ts.at(-1).at - ts[0].at >= 2 * DAY, "seed/timeline/rounds.jsonl 沒有跨至少 2 天");
  need(ts.length > 0 && ts.at(-1).at <= now, "seed/timeline/rounds.jsonl 有行晚於 seed/now.txt");
  const halts = spansOfHalt(main);
  need(halts.length >= 3, `seed/timeline/rounds.jsonl 的停派只有 ${halts.length} 段，要至少 3 段`);
  for (const reason of ["usage-limit", "github-quota"]) {
    need(halts.some((h) => h.halt === reason), `seed/timeline/rounds.jsonl 的停派沒有 ${reason}`);
  }
  need(ts.some((r, k) => k > 0 && r.at - ts[k - 1].at > GAP_MS), "seed/timeline/rounds.jsonl 沒有斷開的那一段（相隔超過 10 分鐘）");

  const ext = readRows("rounds-extreme.jsonl", false);
  need(spansOfHalt(ext).length > 300, "seed/timeline/rounds-extreme.jsonl 的停派沒有超過 300 段");
  need(
    ext.some((r) => typeof r?.halt === "string" && r.halt !== "" && !["github-quota", "usage-limit", "code-changed", "max-starts", "docker-down"].includes(r.halt)),
    "seed/timeline/rounds-extreme.jsonl 沒有不認得的 halt",
  );
  need(ext.some((r) => r?.github === undefined) && ext.some((r) => r?.machine === undefined), "seed/timeline/rounds-extreme.jsonl 沒有缺 github 與缺 machine 的行");
  need(ext.some((r) => (r?.github?.graphql?.limit ?? 0) >= 1e12), "seed/timeline/rounds-extreme.jsonl 沒有很大的數字");

  // 動作紀錄：補到七天以上，而且每一個檔都合法。
  const traceDir = tl("traces");
  const starts = [];
  need(existsSync(traceDir), "seed/timeline/traces/ 不存在");
  for (const f of existsSync(traceDir) ? readdirSync(traceDir).filter((x) => x.endsWith(".json")) : []) {
    const doc = parse(`traces/${f}`);
    for (const sp of (doc?.resourceSpans ?? []).flatMap((rs) => (rs.scopeSpans ?? []).flatMap((ss) => ss.spans ?? []))) {
      starts.push(Number(BigInt(sp.startTimeUnixNano) / 1000000n));
    }
  }
  need(starts.length > 0 && now - Math.min(...starts) >= 7 * DAY, "seed/timeline/traces/ 的動作紀錄沒有補到 7 天以上");

  // 設定改動：至少 2 次；一組前後各至少 3 筆已關閉任務（changes.json），一組有一邊少於 3 筆（changes-few.json）。
  // 兩邊的算法照 design 6.4：長度取到下一次改動（最多 7 天），不跨過再前一次。
  const closedAt = allIssues.filter((i) => i.state === "closed" && typeof i.closed_at === "string").map((i) => Date.parse(i.closed_at));
  const sides = (changes) => {
    const cs = changes.map((c) => Date.parse(c?.at)).filter((t) => !Number.isNaN(t)).sort((a, b) => a - b);
    return cs.map((c, k) => {
      const next = cs[k + 1] ?? now;
      const prev = cs[k - 1] ?? -Infinity;
      const len = Math.min(next - c, 7 * DAY, c - prev);
      const count = (a, b) => closedAt.filter((t) => t >= a && t < b).length;
      return { at: c, before: count(c - len, c), after: count(c, c + len) };
    });
  };
  const changes = parse("changes.json");
  need(Array.isArray(changes) && changes.length >= 2, "seed/timeline/changes.json 的設定改動不到 2 次");
  if (Array.isArray(changes)) {
    need(sides(changes).some((x) => x.before >= 3 && x.after >= 3), "seed/timeline/changes.json 沒有一次改動前後各至少 3 筆已關閉任務");
    need(changes.some((c) => Array.isArray(c.items) && c.items.length === 0), "seed/timeline/changes.json 沒有解析不出（items 空）的一次");
  }
  const few = parse("changes-few.json");
  if (Array.isArray(few)) {
    need(few.length > 0 && sides(few).some((x) => x.before < 3 || x.after < 3), "seed/timeline/changes-few.json 沒有一邊少於 3 筆已關閉任務的改動");
  }
  const extChanges = parse("changes-extreme.json");
  if (Array.isArray(extChanges)) {
    need(extChanges.length > 12, "seed/timeline/changes-extreme.json 的改動沒有超過 12 次");
    need(extChanges.some((c) => (c.items ?? []).length >= 20), "seed/timeline/changes-extreme.json 沒有一次改很多項的");
    need(extChanges.some((c) => (c.items ?? []).some((i) => typeof i.to === "string" && i.to.length > 100)), "seed/timeline/changes-extreme.json 沒有很長的值");
  }

  // 輔機的紀錄與登記（specs/machine-history design 第 6 節 Boundary 2）。同一支腳本產生。
  const registered = (rel, count) => {
    const list = parse(rel)?.dispatch?.machines;
    const machines = Array.isArray(list) ? list : [];
    need(machines.length === count, `seed/timeline/${rel} 要登記 ${count} 台輔機`);
    need(
      machines.every((m) => String(m?.name).startsWith("zz-") && String(m?.ssh).startsWith("zz-")),
      `seed/timeline/${rel} 的名稱與 ssh 要是 zz- 開頭的合成字`,
    );
    return machines.map((m) => m?.name);
  };
  const oneName = registered("factory-helpers.json", 1);
  const twoNames = registered("factory-helpers-two.json", 2);

  // 一台的斷線：不通開始，通了是 recovered；隔超過 GAP_MS 沒有下一行是 unasked；最後還開著是 open。
  const outagesOf = (rs) => {
    const out = [];
    let open = false;
    let prev = 0;
    for (const r of rs) {
      const t = Date.parse(r.at);
      if (open && t - prev > GAP_MS) {
        out.push("unasked");
        open = false;
      }
      if (r.reachable === false) open = true;
      else if (open) {
        out.push("recovered");
        open = false;
      }
      prev = t;
    }
    if (open) out.push("open");
    return out;
  };
  // 每一份紀錄：機器跟登記的一樣，回每一台的行與斷線。
  const machineLog = (rel, names) => {
    const rs = readRows(rel, true);
    need(rs.every((r) => Date.parse(r?.at) <= now), `seed/timeline/${rel} 有行晚於 seed/now.txt`);
    need(
      [...new Set(rs.map((r) => r?.name))].sort().join() === [...names].sort().join(),
      `seed/timeline/${rel} 的機器跟登記的不一樣`,
    );
    return names.map((name) => {
      const own = rs.filter((r) => r?.name === name);
      return { rows: own, outages: outagesOf(own) };
    });
  };
  const all = (hosts) => hosts.flatMap((h) => h.outages);

  const basic = all(machineLog("machines.jsonl", oneName));
  need(basic.length === 2 && basic.every((e) => e === "recovered"), "seed/timeline/machines.jsonl 要有 2 次恢復了的斷線");
  const pair = machineLog("machines-two.jsonl", twoNames);
  need(pair.every((h) => h.outages.length > 0), "seed/timeline/machines-two.jsonl 不是每一台都有斷線");
  need(all(pair).includes("unasked"), "seed/timeline/machines-two.jsonl 沒有跨過主機停止詢問的斷線");
  for (const { rows: rs } of machineLog("machines-ongoing.jsonl", oneName)) {
    const last = rs.at(-1);
    need(
      last?.reachable === false && now - Date.parse(last.at) <= GAP_MS,
      "seed/timeline/machines-ongoing.jsonl 的最後一行要是 10 分鐘內的連不上",
    );
  }
  need(all(machineLog("machines-clean.jsonl", oneName)).length === 0, "seed/timeline/machines-clean.jsonl 不可以有斷線");
  need(all(machineLog("machines-many.jsonl", oneName)).length === 30, "seed/timeline/machines-many.jsonl 要有 30 次斷線");

  // 停派原因文字表與 dispatch.py 的比對不在這裡：驗證站會把 PR 分支的 dispatch.py 換成 main 那一版，
  // 新舊混在一起這裡就會紅。比對在 src/shared/timeline.dispatch.test.ts。

  // seed/dispatch-rounds*.jsonl 沒有改：內容的雜湊釘在這裡。seed/traces/、seed/where-traces/ 已在上面釘過。
  const PINNED_FILES = {
    "dispatch-rounds.jsonl": "187ddb1cb2587de8384695e97b05cbc1a2b98aa2aed8c969e2514f78c518bc6c",
    "dispatch-rounds-stale.jsonl": "5c1b096e83af09f299b39a3121fe620696f2bfa1bef97b841ddcab4dbae05edf",
  };
  for (const [name, want] of Object.entries(PINNED_FILES)) {
    const got = existsSync(join(seed, name)) ? createHash("sha256").update(readFileSync(join(seed, name))).digest("hex") : "(沒有這個檔)";
    need(got === want, `seed/${name} 的內容變了（雜湊 ${got}）。這一塊不該改它`);
  }

  // contract.json 的八個情境：from 是 specs/usage-timeline/，how 的值是路由認得的八個。
  const cfile = join(root, ".factory", "contract.json");
  if (existsSync(cfile)) {
    const mine = (JSON.parse(readFileSync(cfile, "utf8")).preview?.scenarios ?? []).filter((x) => x.from === "specs/usage-timeline/");
    need(mine.length >= 8, `contract.json 的 preview.scenarios 只有 ${mine.length} 條 from 是 specs/usage-timeline/ 的（要 8 條）`);
    for (const v of ["empty", "single", "no-rounds-file", "fail-traces", "fail-dispatch", "fail-changes", "few-samples", "extreme"]) {
      need(mine.some((x) => typeof x.how === "string" && x.how.includes(`seed-timeline=${v}`)), `contract.json 沒有 seed-timeline=${v} 的情境`);
    }
    // 輔機的情境（specs/machine-history design 第 9 節）。
    const history = (JSON.parse(readFileSync(cfile, "utf8")).preview?.scenarios ?? []).filter((x) => x.from === "specs/machine-history/");
    need(history.length >= 8, `contract.json 的 preview.scenarios 只有 ${history.length} 條 from 是 specs/machine-history/ 的（要 8 條）`);
    for (const v of ["helpers", "helpers-two", "helpers-ongoing", "helpers-clean", "helpers-many", "helpers-no-log", "helpers-fail"]) {
      need(
        history.some((x) => typeof x.how === "string" && new RegExp(`${v}(?![\\w-])`).test(x.how)),
        `contract.json 沒有 ${v} 的情境`,
      );
    }
  }
}

// plan-annotate 1.4（specs/plan-annotate requirements 1.1、1.5）：有一個規格帶兩個 ui/*.html 方案，
// 一個含很長的文字、一個是空白頁，而且 requirements 在等核准。
{
  const planDir = join(specsDir, "plan-demo");
  const spec = existsSync(join(planDir, "spec.json")) ? JSON.parse(readFileSync(join(planDir, "spec.json"), "utf8")) : null;
  need(spec !== null, "沒有 specs/plan-demo/（標註畫面的初始資料）");
  need(spec?.approvals?.requirements?.generated === true && spec.approvals.requirements.approved === false, "specs/plan-demo 的 requirements 不是在等核准");
  const uiDir = join(planDir, "ui");
  const htmls = existsSync(uiDir) ? readdirSync(uiDir).filter((f) => f.endsWith(".html")) : [];
  need(htmls.length >= 2, `specs/plan-demo/ui/ 只有 ${htmls.length} 個 .html 方案（要兩個）`);
  const sizes = htmls.map((f) => readFileSync(join(uiDir, f), "utf8"));
  need(sizes.some((t) => (t.match(/[^\s<>]{200,}|[^<>]{200,}/g) ?? []).length > 0), "specs/plan-demo/ui/ 沒有含很長文字的方案");
  need(sizes.some((t) => (t.match(/<body[^>]*>([\s\S]*?)<\/body>/i)?.[1] ?? "x").trim() === ""), "specs/plan-demo/ui/ 沒有空白頁方案");
}

// task-stepper-spec 3.1：有一個規格的需求被退回一次、重寫、現在等核准。
// 要有：spec.json 現在在等核准、歷史版本裡 generated 由 true 變 false 再變 true、
// 需求有兩個歷史版本、任務上有一則「## 廠主：退回 requirements」的留言。
{
  const dir = join(specsDir, "stepper-demo");
  const read = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null);
  const spec = read(join(dir, "spec.json"));
  need(spec !== null, "沒有 specs/stepper-demo/（規格需求被退回一次的初始資料）");
  need(spec?.approvals?.requirements?.generated === true && spec.approvals.requirements.approved === false, "specs/stepper-demo 的 requirements 不是在等核准");
  const hist = read(join(seed, "spec-versions", "stepper-demo", "spec.json.json")) ?? [];
  const flags = hist.map((v) => JSON.parse(v.content).approvals.requirements.generated);
  need(flags.length === 3 && flags[0] === true && flags[1] === false && flags[2] === true, "stepper-demo 的 spec.json 歷史不是「寫好、退回、重寫」三版");
  const reqs = read(join(seed, "spec-versions", "stepper-demo", "requirements.md.json")) ?? [];
  need(reqs.length === 2 && reqs[0].content !== reqs[1].content, "stepper-demo 的 requirements.md 歷史不是兩個不同的版本");
  const issue = issues.find((i) => i.number === spec?.issue);
  need(
    issue?.timeline?.some((e) => e.type === "commented" && typeof e.body === "string" && e.body.startsWith("## 廠主：退回 requirements")),
    "stepper-demo 的任務上沒有退回 requirements 的留言",
  );
}

// spec-criteria-table 1.1、1.2（specs/spec-criteria-table design 第 6 節「預覽內容」）：
// 左右對照要畫的每一種寫法在 stepper-demo 與 ulog-g1 找得到，而且情境登記在合約宣告。
{
  const text = (p) => (existsSync(p) ? readFileSync(p, "utf8") : "");
  // 「#### Acceptance Criteria」到下一個標題之間的編號項目。sub：底下有子清單。
  const criteriaOf = (md) => {
    const out = [];
    let inside = false;
    for (const line of md.split("\n")) {
      if (line.startsWith("#")) inside = line.trim() === "#### Acceptance Criteria";
      else if (inside && /^\d+\. /.test(line)) out.push({ text: line.replace(/^\d+\. /, ""), sub: false });
      else if (inside && /^\s+- /.test(line) && out.length > 0) out.at(-1).sub = true;
    }
    return out;
  };
  const some = (re) => (md) => criteriaOf(md).some((c) => re.test(c.text));
  const SPLIT_STORY = /^\*\*User Story:\*\* 身為.+[,，]\s*我希望.+[,，]\s*以便/m;
  const WANTED = {
    "stepper-demo": [
      ["When 開頭", some(/^When .+[,，] ?the .+ shall (?!not\b)/)],
      ["If 有 then", some(/^If .+[,，] ?then the .+ shall /)],
      ["If 沒有 then", some(/^If .+[,，] ?the .+ shall /)],
      ["While 開頭", some(/^While .+[,，] ?(then )?the .+ shall /)],
      ["Where 開頭", some(/^Where .+[,，] ?(then )?the .+ shall /)],
      ["In 開頭", some(/^In .+[,，] ?(then )?the .+ shall /)],
      ["The 開頭", some(/^The .+ shall /)],
      ["半形逗號", some(/^(When|If|While|Where|In) .+, (then )?the .+ shall /)],
      ["全形逗號", some(/^(When|If|While|Where|In) .+， ?(then )?the .+ shall /)],
      ["第二個關鍵字", some(/^(When|If|While) .*\s(when|if|while)\s.*[,，] ?(then )?the .+ shall /)],
      ["結果以「不」開頭", some(/ shall 不/)],
      ["很長而且不只一個的原稿檔名", some(/（原稿：(?=[^）]{60,}）)[^）]*、[^）]*）。?$/)],
      ["底下有子清單", (md) => criteriaOf(md).some((c) => c.sub && / shall /.test(c.text))],
      ["拆不開", (md) => criteriaOf(md).some((c) => !/\bshall\b/.test(c.text))],
      ["shall not", some(/\bshall not\b/)],
      ["很長的字", (md) => criteriaOf(md).some((c) => /[A-Za-z0-9_-]{60,}/.test(c.text.replace(/（原稿：[^）]*）/, "")))],
      ["拆得開的使用者故事", (md) => SPLIT_STORY.test(md)],
      ["拆不開的使用者故事", (md) => md.split("\n").some((l) => l.startsWith("**User Story:**") && !SPLIT_STORY.test(l))],
    ],
    "ulog-g1": [
      ["使用者故事", (md) => SPLIT_STORY.test(md)],
      ["When 開頭", some(/^When .+ shall /)],
      ["If 開頭", some(/^If .+ shall /)],
      ["The 開頭", some(/^The .+ shall /)],
      ["流程圖", (md) => md.includes("```mermaid")],
      ["表格", (md) => /^\|---/m.test(md)],
    ],
  };
  for (const [name, wanted] of Object.entries(WANTED)) {
    const md = text(join(specsDir, name, "requirements.md"));
    for (const [what, has] of wanted) need(has(md), `左右對照的初始資料 specs/${name}/requirements.md 沒有「${what}」`);
  }
  const history = join(seed, "spec-versions", "stepper-demo", "requirements.md.json");
  const versions = existsSync(history) ? JSON.parse(readFileSync(history, "utf8")) : [];
  need(versions.at(-1)?.content === text(join(specsDir, "stepper-demo", "requirements.md")), "左右對照的初始資料：stepper-demo 最新的歷史版本跟 requirements.md 不一樣");
  need(versions.length > 0 && versions.every((v) => criteriaOf(v.content).length > 0), "左右對照的初始資料：stepper-demo 有歷史版本沒有驗收條件清單");

  const cfile = join(root, ".factory", "contract.json");
  if (existsSync(cfile)) {
    const s = (JSON.parse(readFileSync(cfile, "utf8")).preview?.scenarios ?? []).find((x) => x.name === "左右對照：每一種句型與使用者故事");
    const urls = ["#/task/9120/spec/requirements", "#/m/spec/stepper-demo", "#/update-log/9030", "#/m/specs/ulog-g1"];
    need(
      s?.from === "specs/spec-criteria-table/" && urls.every((u) => String(s.how).includes(u)),
      "contract.json 沒有「左右對照：每一種句型與使用者故事」的情境（from 是 specs/spec-criteria-table/、四個網址）",
    );
  }
}

// task-stepper-2 1.1：三個情境。
// 9130：需求兩輪，第 1 輪退回有原因，第 2 輪在對話裡核准有原話。
// 9131：設計自動核准，任務上有一則工人請廠主「核准或退回」的留言。
// 9132：驗證站停在關卡（fac-evidence），有一個帶證據留言的 PR。
{
  const read = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null);
  const comments = (n) => (issues.find((i) => i.number === n)?.timeline ?? []).filter((e) => e.type === "commented").map((e) => e.body);
  need(issues.some((i) => i.number === 9130 && i.labels.includes("fac-needs-spec")), "stepper-2：沒有 #9130");
  need(comments(9130).some((b) => b.startsWith("## 廠主：退回 requirements") && b.split("\n").length > 3), "stepper-2：#9130 沒有帶原因全文的退回留言");
  need(comments(9130).some((b) => b.includes("廠主原話：") && b.includes("> 2468 requirements 核准")), "stepper-2：#9130 沒有對話裡核准的原話");
  const hist = read(join(seed, "spec-versions", "stepper-returned", "spec.json.json")) ?? [];
  const flags = hist.map((v) => {
    const a = JSON.parse(v.content).approvals.requirements;
    return `${a.generated}/${a.approved}`;
  });
  need(flags.join(" ") === "true/false false/false true/false true/true", "stepper-2：stepper-returned 的歷史不是「寫好、退回、重寫、核准」四版");
  need(read(join(specsDir, "stepper-returned", "spec.json"))?.issue === 9130, "stepper-2：specs/stepper-returned 沒有掛在 #9130");
  need(comments(9131).some((b) => b.split("\n").some((l) => l.includes("核准或退回"))), "stepper-2：#9131 沒有工人請廠主核准的留言");
  need(comments(9131).some((b) => b.includes("**核准（依關卡設定）：`design`**")), "stepper-2：#9131 沒有設計自動核准的留言");
  need(read(join(specsDir, "stepper-auto", "spec.json"))?.approvals?.design?.approved === true, "stepper-2：specs/stepper-auto 的設計不是已核准");
  need(issues.some((i) => i.number === 9132 && i.labels.includes("fac-evidence")), "stepper-2：沒有停在驗證關卡的 #9132");
  const pull = readSeedPulls(seed).find((p) => p.branch === "task/9132");
  need(pull?.comments?.some((c) => c.body.startsWith("## 證據")), "stepper-2：#9132 的 PR 沒有證據留言");
}

const updateLogOrderCases = [];
// update-log-redesign 2.1（Requirement 17）：更新日誌的初始資料涵蓋。
// 用跟 GET /api/update-log 同一個組裝函式從 seed/ 算出清單，再數每一種情況。數字從 seed/ 讀，不寫死。
{
  const MAX_EVIDENCE_BYTES = 50 * 1024;
  const MANY_EVIDENCE = 8; // 一則的證據到這個數字，縮圖列一定放不下，出現 +N
  const NEED = (name) => `update-log-redesign 的初始資料沒有「${name}」這一種`;
  try {
    const [{ createSeedSource }, { composeUpdateLog, evidencePullNumbers }, { deriveSeverity }] = await Promise.all([
      import("../src/server/source/seed.ts"),
      import("../src/server/update-log/update-log.ts"),
      import("../src/shared/severity.ts"),
    ]);
    const source = createSeedSource(seed);
    const [tasks, pullList, specFiles] = await Promise.all([source.listTasks(), source.listPulls(), source.listSpecFiles()]);
    const evidence = new Map();
    for (const n of evidencePullNumbers(tasks, pullList)) evidence.set(n, await source.listEvidence(n));
    const items = composeUpdateLog(tasks, pullList, specFiles, evidence);

    // 週與天。邊界用 UTC，週從星期一起算。
    const DAY_MS = 24 * 3600 * 1000;
    const dayOf = (it) => Math.floor(Date.parse(it.shipped_at) / DAY_MS);
    const weekOf = (day) => Math.floor((day + 3) / 7); // 1970-01-01 是星期四，+3 之後星期一對齊
    const weeks = [...new Set(items.map((it) => weekOf(dayOf(it))))].sort((a, b) => a - b);
    need(weeks.length >= 2, NEED("多週"));
    need(weeks.some((w, k) => k > 0 && w - weeks[k - 1] >= 2), NEED("多週而且中間有一週沒有資料"));
    const byDay = new Map();
    for (const it of items) byDay.set(dayOf(it), [...(byDay.get(dayOf(it)) ?? []), it]);
    const days = [...byDay.values()];
    need(days.some((d) => d.some((it) => !it.minor) && d.some((it) => it.minor)), NEED("一天有重點也有小事"));
    need(days.some((d) => d.length > 0 && d.every((it) => it.minor)), NEED("一天只有小事"));

    const kinds = (it) => new Set(it.evidence.map((e) => e.kind));
    need(items.some((it) => kinds(it).has("image")), NEED("有截圖"));
    need(items.some((it) => kinds(it).has("video")), NEED("有錄影"));
    need(items.some((it) => kinds(it).size === 1 && kinds(it).has("video")), NEED("只有錄影"));
    need(items.some((it) => it.evidence.length === 0), NEED("沒有證據"));
    need(items.some((it) => it.evidence.length >= MANY_EVIDENCE), NEED(`證據多到出現 +N（至少 ${MANY_EVIDENCE} 個）`));

    // update-log-order 2.1（Requirement 8）：排序與標籤的五種情況。
    // 每一種數出幾個（一天、一則算一個）。items 已由新到舊，一天裡的則保持這個順序。
    const TIER_ORDER = ["added", "improved", "fixed"];
    const inShownOrder = (d) => {
      const ranks = d.filter((it) => it.tier !== null).map((it) => TIER_ORDER.indexOf(it.tier));
      return ranks.every((r, k) => k === 0 || r >= ranks[k - 1]);
    };
    const ownLevel = (it) => deriveSeverity(tasks.find((t) => t.number === it.issue)?.labels ?? []).level;
    const orderCases = [
      [
        "一天有新增、改進、修正而寫入順序與顯示順序不同",
        days.filter((d) => TIER_ORDER.every((t) => d.some((it) => it.tier === t)) && !inShownOrder(d)).length,
      ],
      ["一天新舊混合（有的有 tier、有的沒有）", days.filter((d) => d.some((it) => it.tier !== null) && d.some((it) => it.tier === null)).length],
      ["一天沒有任何一則有 tier", days.filter((d) => d.length > 0 && d.every((it) => it.tier === null)).length],
      ["重大", items.filter((it) => it.severity === "major").length],
      ["重要", items.filter((it) => it.severity === "important").length],
      ["等級由子任務帶來的一則", items.filter((it) => (it.severity === "major" || it.severity === "important") && ownLevel(it) !== it.severity).length],
      ["沒有規格的功能", items.filter((it) => it.spec === null && it.kind === "feature").length],
      ["沒有規格的修錯", items.filter((it) => it.spec === null && it.kind === "bug").length],
    ];
    for (const [name, n] of orderCases) {
      need(n > 0, `update-log-order 的初始資料沒有「${name}」這一種`);
      updateLogOrderCases.push(`${name}：${n}`);
    }

    // 文件與畫面方案、規格站三種狀態
    const mdFiles = specFiles.filter((f) => f.path.startsWith("specs/") && f.path.endsWith(".md"));
    need(
      mdFiles.some((f) => /^```mermaid$/m.test(f.content) && /^\|[ -:|]+\|$/m.test(f.content)),
      NEED("一份有流程圖與表格的文件"),
    );
    need(specFiles.some((f) => /^specs\/[^/]+\/ui\/[^/]+\.html$/.test(f.path)), NEED("一份有畫面方案的規格"));
    const approvalsOf = (f) => {
      try {
        return JSON.parse(f.content).approvals ?? {};
      } catch {
        return {};
      }
    };
    const stageSpecs = specFiles.filter((f) => /^specs\/[^/]+\/spec\.json$/.test(f.path)).map(approvalsOf);
    const gates = (a) => ["requirements", "design", "tasks"].map((g) => a[g] ?? {});
    need(stageSpecs.some((a) => gates(a).some((g) => g.generated === true && g.approved !== true)), NEED("規格站：等你核准"));
    need(stageSpecs.some((a) => gates(a).some((g) => g.generated === true && g.approved === true)), NEED("規格站：已核准"));
    need(stageSpecs.some((a) => gates(a).some((g) => g.generated !== true)), NEED("規格站：還沒寫"));
  } catch (e) {
    need(false, `算不出 seed/ 的更新日誌：${e instanceof Error ? e.message : String(e)}`);
  }

  // 證據檔要小：單檔 ≤ 50 KB。
  const evDir = join(seed, "evidence");
  if (existsSync(evDir)) {
    for (const f of walk(evDir)) {
      const size = statSync(f).size;
      need(size <= MAX_EVIDENCE_BYTES, `seed/${f.slice(seed.length + 1)} 有 ${size} 位元組，證據檔單檔不能超過 ${MAX_EVIDENCE_BYTES}`);
    }
  }
}

// update-log-levels 1.1（specs/update-log-levels design 6.1）：等級圖要的初始資料。
// 清單跟 GET /api/update-log 同一個組裝函式算；「現在」照 seed/now.txt，「天」的邊界用 UTC。
const levelChartCases = [];
if (nowOk) {
  const NEED = (name) => `update-log-levels 的初始資料沒有「${name}」這一種`;
  const MANY_IN_A_DAY = 5; // 一格超過 4 則，說明才寫「還有 N 則」
  const LONG_TITLE = 60;
  try {
    const [{ createSeedSource }, { composeUpdateLog }, { SEVERITY, SEVERITY_LEVELS }] = await Promise.all([
      import("../src/server/source/seed.ts"),
      import("../src/server/update-log/update-log.ts"),
      import("../src/shared/severity.ts"),
    ]);
    const source = createSeedSource(seed);
    const items = composeUpdateLog(await source.listTasks(), await source.listPulls(), await source.listSpecFiles());
    const HOUR_MS = 3600 * 1000;
    const within = (ms) => items.filter((it) => {
      const at = Date.parse(it.shipped_at);
      return at >= now - ms && at <= now;
    });
    const rated = items.filter((it) => it.severity !== null);
    const perDayLevel = new Map();
    for (const it of rated) {
      const key = `${new Date(it.shipped_at).toISOString().slice(0, 10)}|${it.severity}`;
      perDayLevel.set(key, (perDayLevel.get(key) ?? 0) + 1);
    }
    const lastMonth = within(30 * 24 * HOUR_MS);
    const cases = [
      ...[...SEVERITY_LEVELS].reverse().map((l) => [`最近 30 天有${SEVERITY[l].name}的一則`, lastMonth.some((it) => it.severity === l)]),
      ["沒有等級的一則", items.some((it) => it.severity === null)],
      ["同一天同一個等級至少 5 則", [...perDayLevel.values()].some((n) => n >= MANY_IN_A_DAY)],
      ["最近 24 小時裡兩個等級各一則", new Set(within(24 * HOUR_MS).map((it) => it.severity).filter((l) => l !== null)).size >= 2],
      ["很長標題而有等級的一則", rated.some((it) => Array.from(it.title).length >= LONG_TITLE)],
    ];
    for (const [name, ok] of cases) {
      need(ok, NEED(name));
      if (ok) levelChartCases.push(name);
    }
  } catch (e) {
    need(false, `算不出 seed/ 的更新日誌：${e instanceof Error ? e.message : String(e)}`);
  }
}

// run-record 3.1（specs/run-record design 6.3）：一輪的合成紀錄五種情況各至少一輪。
// 檔名沿用 seed/run-logs/index.json 的鍵；憑證與 /home/ 樣式由上面走遍 seed/ 的那一段檢查。
const runRecordCases = [];
{
  const dir = join(seed, "run-records");
  need(existsSync(dir), "seed/run-records/ 不存在");
  const indexFile = join(seed, "run-logs", "index.json");
  const indexed = new Set(
    existsSync(indexFile) ? Object.values(JSON.parse(readFileSync(indexFile, "utf8"))).flatMap((l) => l.map((r) => r.file)) : [],
  );
  const names = existsSync(dir) ? readdirSync(dir) : [];
  const stems = [...new Set(names.filter((f) => /\.(jsonl|log)$/.test(f)).map((f) => f.replace(/\.(jsonl|log)$/, "")))].sort();
  for (const s of stems) need(indexed.has(s), `seed/run-records/${s} 對不到 seed/run-logs/index.json 的任何一輪`);
  const text = (s, ext) => (names.includes(`${s}.${ext}`) ? readFileSync(join(dir, `${s}.${ext}`), "utf8") : "");
  const events = (s) =>
    text(s, "jsonl")
      .split("\n")
      .map((l) => {
        try {
          return JSON.parse(l);
        } catch {
          return null;
        }
      })
      .filter((e) => e !== null && typeof e === "object");
  let dockerDoc = {};
  try {
    dockerDoc = names.includes("docker.json") ? JSON.parse(readFileSync(join(dir, "docker.json"), "utf8")) : {};
  } catch {
    need(false, "seed/run-records/docker.json 不是合法的 JSON");
  }
  const blank = (t) => t.trim() === "";
  const cases = [
    // 跑著的輪中途停下也會寫 result（task-run-log-3），不算做完。
    ["成功的一輪", stems.some((s) => dockerDoc[s]?.alive !== "running" && events(s).some((e) => e.type === "result" && e.subtype === "success" && e.is_error !== true) && !events(s).some((e) => e.type === "tool_result" && e.is_error === true))],
    [
      "有失敗與被擋的一輪",
      stems.some((s) => events(s).some((e) => e.type === "tool_result" && e.is_error === true && e.denied !== true) && events(s).some((e) => e.type === "tool_result" && e.denied === true)),
    ],
    ["正在跑的一輪（docker.json 的 alive 是 running）", stems.some((s) => dockerDoc[s]?.alive === "running")],
    [".log 是空的一輪（.jsonl 有事件）", stems.some((s) => names.includes(`${s}.log`) && blank(text(s, "log")) && events(s).length > 0)],
    [
      "兩個檔案都空的一輪（docker.json 有 Docker 的行）",
      stems.some((s) => blank(text(s, "jsonl")) && blank(text(s, "log")) && Array.isArray(dockerDoc[s]?.lines) && dockerDoc[s].lines.length > 0),
    ],
  ];
  for (const [name, ok] of cases) {
    need(ok, `seed/run-records/ 沒有「${name}」這一種`);
    if (ok) runRecordCases.push(name);
  }
}

// task-run-record 1.3（specs/task-run-record requirements 9.1 至 9.7）：執行紀錄的極端情況各至少一筆。
// 從目錄與清單列出來比，不寫死筆數。
const taskRunRecordCases = [];
{
  const MANY_CALLS = 100; // 一輪的動作要超過這個數字，清單才會自己捲動
  const LONG_ERROR = 700; // 錯誤訊息達這個字數，才看得出有沒有被撐開
  const MANY_RUNS = 20; // 一筆任務的輪數達這個數字，右欄才放不下
  const dir = join(seed, "run-records");
  const index = existsSync(join(seed, "run-logs", "index.json")) ? JSON.parse(readFileSync(join(seed, "run-logs", "index.json"), "utf8")) : {};
  const entries = Object.values(index).flat();
  const names = existsSync(dir) ? readdirSync(dir) : [];
  const stemsOf = (ext) => names.filter((f) => f.endsWith(`.${ext}`)).map((f) => f.slice(0, -ext.length - 1));
  const read = (f) => readFileSync(join(dir, f), "utf8");
  let docker = {};
  try {
    docker = names.includes("docker.json") ? JSON.parse(read("docker.json")) : {};
  } catch {
    // 不合法的 docker.json 上面已經報過
  }
  const callCount = (stem) => (read(`${stem}.jsonl`).match(/"type":"tool_use"/g) ?? []).length;
  const failLines = (stem) =>
    names.includes(`${stem}.log`) ? read(`${stem}.log`).split("\n").filter((l) => /^(?:\d{2}:\d{2}:\d{2}\s+)?(?:失敗|被擋)：/.test(l)) : [];
  const runningTasks = Object.entries(index).filter(([, runs]) => runs.at(-1)?.result === null);
  const cases = [
    ["一輪超過 100 個動作", stemsOf("jsonl").some((s) => callCount(s) > MANY_CALLS)],
    [`很長的錯誤訊息（${LONG_ERROR} 字以上）`, stemsOf("log").some((s) => failLines(s).some((l) => Array.from(l).length >= LONG_ERROR))],
    ["被擋的動作", stemsOf("jsonl").some((s) => /"denied":true/.test(read(`${s}.jsonl`)))],
    [`一筆任務有很多輪（${MANY_RUNS} 輪以上）`, Object.values(index).some((runs) => runs.length >= MANY_RUNS)],
    ["讀不到的輪（log 是 unreadable）", entries.some((r) => r.log === "unreadable")],
    ["沒有存的輪（log 是 none）", entries.some((r) => r.log === "none")],
    [
      "讀不到 Docker 而正在跑的任務（最新一輪沒有結果、docker.json 的 alive 是 unknown）",
      runningTasks.some(([, runs]) => docker[runs.at(-1).file]?.alive === "unknown" && (docker[runs.at(-1).file].lines ?? []).length > 0),
    ],
  ];
  for (const [name, ok] of cases) {
    need(ok, `執行紀錄的初始資料沒有「${name}」這一種`);
    if (ok) taskRunRecordCases.push(name);
  }
  // 正在跑的任務要對得到 seed/issues/ 的任務。
  for (const [k] of runningTasks) need(allIssues.some((i) => String(i.number) === k), `seed/run-logs/index.json 的 #${k} 對不到 seed/issues/ 的任務`);

  // contract.json：一條 from 是 specs/task-run-record/ 的情境、容許清單三個 selector、allowance_why 十四項、up_command 與 address 不動。
  const cfile = join(root, ".factory", "contract.json");
  if (existsSync(cfile)) {
    const c = JSON.parse(readFileSync(cfile, "utf8"));
    const mine = (c.preview?.scenarios ?? []).filter((x) => x.from === "specs/task-run-record/");
    need(mine.length >= 1 && mine.every((x) => typeof x.name === "string" && x.name !== "" && typeof x.how === "string" && x.how !== ""), "contract.json 沒有 from 是 specs/task-run-record/、name 與 how 都有的情境");
    need((c.allowance ?? []).length >= 14, `contract.json 的 allowance 只有 ${(c.allowance ?? []).length} 項（要 14 項）`);
    need(String(c.allowance_why ?? "").startsWith("十六項"), "contract.json 的 allowance_why 沒有寫十六項");
  }
}

// task-split-order 1.2（specs/task-split-order design B1）：五份規格、它們的任務與拆單的退回歷史。
{
  const read = (p) => (existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null);
  const numbers = new Set(issues.map((i) => i.number));
  // 每一份規格要的任務。第一個是規格掛的那一筆；#9917 是 #9916 要等的別的功能。
  const SPLIT = {
    "split-wait": [9901],
    "split-plain": [9902],
    "split-open": [9910, 9911, 9912, 9913, 9914, 9915, 9916, 9917],
    "split-unreadable": [9920, 9921, 9922],
    "split-single": [9930, 9931],
  };
  for (const [name, wanted] of Object.entries(SPLIT)) {
    const dir = join(specsDir, name);
    const complete = ["spec.json", "requirements.md", "tasks.md"].every((f) => existsSync(join(dir, f)));
    need(
      complete && read(join(dir, "spec.json"))?.issue === wanted[0],
      `task-split-order 的初始資料缺 specs/${name}/（spec.json、requirements.md、tasks.md，掛在 #${wanted[0]}）`,
    );
    for (const n of wanted) need(numbers.has(n), `task-split-order 的初始資料缺任務 #${n}`);
  }
  const history = join(seed, "spec-versions", "split-wait");
  const flags = (read(join(history, "spec.json.json")) ?? []).map((v) => JSON.parse(v.content).approvals.tasks.generated);
  need(flags.join(" ") === "true false true", "task-split-order：split-wait 的 spec.json 歷史不是「拆單寫好、退回、再寫好」三版");
  const docs = read(join(history, "tasks.md.json")) ?? [];
  need(docs.length === 2 && docs[0].content !== docs[1].content, "task-split-order：split-wait 的 tasks.md 歷史不是兩個不同的版本");
  need(
    issues.find((i) => i.number === 9901)?.timeline?.some((e) => e.type === "commented" && e.body.startsWith("## 廠主：退回 tasks")),
    "task-split-order：split-wait 的任務上沒有退回 tasks 的留言",
  );
}

// 全部合成：任務與 PR 的標題都以「範例：」開頭，不會是這個 repo 真實任務的標題。
// 例外：子任務的標題必須以英文代號開頭（subtask-of-parent），合成的代號是 demo- 開頭，
// 或 task-split-order 那三份有子任務的合成規格（代號要跟規格名稱一樣）。
const SYNTHETIC_SUBTASK = /^(?:demo-[\w-]+ (?:第 \d+ 塊|子任務 \d+)|split-(?:open|unreadable|single) 子任務 \d+)：/;
for (const x of [...allIssues, ...pulls]) {
  need(x.title.startsWith("範例：") || SYNTHETIC_SUBTASK.test(x.title),`#${x.number} 的標題不是合成的（要以「範例：」開頭）：${x.title}`);
}

// waiting-reason-line 3.1（specs/waiting-reason-line design 6.3）：派工等待檔涵蓋每一種代號與五種極端情況。
// 每一筆都要對到 seed/issues/ 裡開著的任務。
const waitingCases = [];
{
  const WAITING_CODES = ["slots-full", "ci-running", "mergeable-pending", "merged", "main-checkout-busy", "worker-failed", "pr-missing", "held"];
  const LONG_REASON = 80;
  let doc;
  try {
    doc = readJson("dispatch-waiting.json");
  } catch {
    need(false, "seed/dispatch-waiting.json 讀不到或不是合法的 JSON");
  }
  const recs = Array.isArray(doc?.tasks) ? doc.tasks : [];
  need(typeof doc?.at === "string" && !Number.isNaN(Date.parse(doc.at)) && typeof doc?.halt === "string", "seed/dispatch-waiting.json 缺合法的 at 或 halt");
  const openByNum = new Map(issues.filter((i) => i.state === "open").map((i) => [i.number, i]));
  const statusOf = (n) => {
    const sl = (openByNum.get(n)?.labels ?? []).filter(isStatus);
    return sl.length === 1 ? sl[0] : null;
  };
  // 已標「合併中」＝ 任務的 PR 在 seed/merge-queue.json 的 entries 裡（照 src/shared/queue.ts 的 isQueued 的簡化版）。
  const queuedPulls = new Set((readOptional("merge-queue.json").entries ?? []).map((e) => e.pull));
  const isMergingNum = (n) => pulls.some((p) => p.branch === `task/${n}` && p.state === "open" && queuedPulls.has(p.number));
  for (const r of recs) {
    need(openByNum.has(r?.number), `seed/dispatch-waiting.json 的 #${r?.number} 不在 seed/issues/ 開著的任務裡`);
    need(
      ["number", "code", "reason", "at"].every((k) => r?.[k] !== undefined) && typeof r.human === "boolean" && "label" in r,
      `seed/dispatch-waiting.json 的 #${r?.number} 缺欄位（要有 number、label、code、human、reason、at）`,
    );
  }
  const cases = [
    ...WAITING_CODES.map((c) => [`代號 ${c}`, recs.some((r) => r.code === c && r.label === statusOf(r.number))]),
    [`held 而理由超過 ${LONG_REASON} 字`, recs.some((r) => r.code === "held" && r.label === statusOf(r.number) && Array.from(String(r.reason)).length > LONG_REASON)],
    ["標籤跟任務現在對不上的", recs.some((r) => openByNum.has(r.number) && r.label !== statusOf(r.number))],
    ["代號不在表上的", recs.some((r) => typeof r.code === "string" && !WAITING_CODES.includes(r.code))],
    // 只認 held：沒有畫面的子任務那兩筆（代號 evidence）也是 true，由它自己的檢查管。
    ["human 是 true 的", recs.some((r) => r.human === true && r.code === "held")],
    ["任務已標合併中的", recs.some((r) => isMergingNum(r.number) && r.label === statusOf(r.number))],
  ];
  for (const [name, ok] of cases) {
    need(ok, `seed/dispatch-waiting.json 沒有「${name}」這一種`);
    if (ok) waitingCases.push(name);
  }
}

// task-full-history 1.3：完整歷史的初始資料。比對從 seed/ 讀，不寫死筆數。
// 要有一筆任務：五種來源都有、某一天事件超過 20 列、時間線有一句超過 200 字、有一輪結果是失敗。
const HISTORY_DAY_MIN = 20;
const HISTORY_LONG_CHARS = 200;
const fullHistoryCases = [];
{
  const timelineDir = join(seed, "timeline");
  const files = existsSync(timelineDir) ? readdirSync(timelineDir).filter((n) => /^\d+\.json$/.test(n)) : [];
  need(files.length > 0, "seed/timeline/ 沒有任何一筆任務的時間線（<編號>.json）");
  const results = [];
  for (const f of files) {
    const n = Number(f.slice(0, -5));
    const issue = allIssues.find((i) => i.number === n && i.hidden_until === undefined);
    if (issue === undefined) {
      need(false, `seed/timeline/${f} 的任務 #${n} 不在 seed/issues/ 裡`);
      continue;
    }
    let events;
    try {
      events = JSON.parse(readFileSync(join(timelineDir, f), "utf8"));
    } catch {
      need(false, `seed/timeline/${f} 不是合法的 JSON`);
      continue;
    }
    const longSentence = Array.isArray(events) && events.some((e) => e?.type === "commented" && Array.from(String(e.body)).length > HISTORY_LONG_CHARS);
    // 五種來源各自從 seed/ 的原始檔判斷有沒有。實際合成由 src/server/routes.history.test.ts 驗。
    const list = Array.isArray(events) ? events : [];
    const comments = list.filter((e) => e?.type === "commented");
    const firstLineOf = (e) => String(e.body).split("\n")[0];
    const runs = Array.isArray(readOptional("run-logs/index.json")[n]) ? readOptional("run-logs/index.json")[n] : [];
    const myPulls = pulls.filter((p) => p.branch === `task/${n}`);
    const perDay = new Map();
    for (const e of list) if (typeof e?.at === "string") perDay.set(e.at.slice(0, 10), (perDay.get(e.at.slice(0, 10)) ?? 0) + 1);
    results.push({
      all:
        list.some((e) => e?.type === "labeled") &&
        comments.some((e) => firstLineOf(e).includes("核准") && !firstLineOf(e).includes("請核准")) &&
        comments.some((e) => firstLineOf(e) === "派工：autopilot 沒有合併這一筆，等你。") &&
        myPulls.some((p) => p.comments.length > 0) &&
        runs.length > 0,
      busyDay: Math.max(0, ...perDay.values()) > HISTORY_DAY_MIN,
      longSentence,
      failedRun: runs.some((r) => r.result === "failure"),
    });
  }
  const cases = [
    ["五種來源都有", "all"],
    [`某一天事件超過 ${HISTORY_DAY_MIN} 列`, "busyDay"],
    [`有一句超過 ${HISTORY_LONG_CHARS} 字`, "longSentence"],
    ["有一輪結果是失敗", "failedRun"],
  ];
  for (const [name, key] of cases) {
    const ok = results.some((r) => r[key]);
    need(ok, `完整歷史的初始資料沒有「${name}」這一種（seed/timeline/<編號>.json）`);
    if (ok) fullHistoryCases.push(name);
  }
}

// station-run-keep 1.3（specs/station-run-keep design 6.3）：中欄「這一站跑過的輪」的五種情況，從 seed/run-logs/index.json 判斷。
// 數字是門檻，不寫死哪一筆任務。
const stationRunKeepCases = [];
{
  const MANY_ROUNDS_ON_A_STATION = 10; // 超過它，一站才算很多輪
  const SIX_STATIONS = ["分辨", "規格", "實作", "審查", "驗證", "上線"];
  const index = readOptional("run-logs/index.json");
  const byTask = Object.entries(index).filter(([, runs]) => Array.isArray(runs));
  const perStation = (runs) => {
    const m = new Map();
    for (const r of runs) m.set(r.station, [...(m.get(r.station) ?? []), r]);
    return m;
  };
  const cases = [
    ["一站只有一輪", byTask.some(([, runs]) => [...perStation(runs).values()].some((g) => g.length === 1))],
    [
      "三輪含失敗（一筆任務共三輪、含失敗、有一站不只一輪）",
      byTask.some(([, runs]) => runs.length === 3 && runs.some((r) => r.result === "failure") && [...perStation(runs).values()].some((g) => g.length >= 2)),
    ],
    [`一站超過 ${MANY_ROUNDS_ON_A_STATION} 輪`, byTask.some(([, runs]) => [...perStation(runs).values()].some((g) => g.length > MANY_ROUNDS_ON_A_STATION))],
    ["一輪沒有存執行紀錄（log 是 none）", byTask.some(([, runs]) => runs.some((r) => r.log === "none"))],
    [
      "一站沒有輪（開著的任務裡，有一筆在六站中至少一站沒有輪）",
      issues.some((i) => {
        const runs = Array.isArray(index[String(i.number)]) ? index[String(i.number)] : [];
        return SIX_STATIONS.some((s) => !runs.some((r) => r.station === s));
      }),
    ],
  ];
  for (const [name, ok] of cases) {
    need(ok, `這一站跑過的輪的初始資料沒有「${name}」這一種（seed/run-logs/index.json）`);
    if (ok) stationRunKeepCases.push(name);
  }
}

// task-stepper-review 2.1：審查站中欄的兩種情況。
// 一筆審查站有兩輪（同一個 PR 兩份風險說明、兩個 head），一筆停在審查關卡等看風險說明。
const reviewStepperCases = [];
{
  const riskSevens = (p) => p.comments.map((c) => /^## 風險說明 — ([0-9a-f]{7})/.exec(c.body)?.[1]).filter(Boolean);
  const issueOf = (p) => Number(/對應任務 #(\d+)/.exec(p.body)?.[1]);
  const open = (n) => issues.find((i) => i.number === n && i.state === "open");
  const cases = [
    [
      "審查站有兩輪（開著的任務、一個 PR 有兩份不同 head 的風險說明）",
      pulls.some((p) => new Set(riskSevens(p)).size >= 2 && open(issueOf(p)) !== undefined),
    ],
    [
      "停在審查關卡等看風險說明（開著、fac-review-flagged、PR 有風險說明）",
      pulls.some((p) => riskSevens(p).length >= 1 && open(issueOf(p))?.labels.includes("fac-review-flagged")),
    ],
  ];
  for (const [name, ok] of cases) {
    need(ok, `審查站中欄的初始資料沒有「${name}」這一種（seed/issues/、seed/pulls/）`);
    if (ok) reviewStepperCases.push(name);
  }
}

// task-verify-stepper 2.2：驗證站中欄的兩種情況。
// 一筆驗證站有兩輪（兩份證據、兩則驗證的決定紀錄），一筆停在驗證關卡、其中一個開著的 PR 沒有證據。
const verifyStepperCases = [];
{
  const evidenceSevens = (p) => p.comments.map((c) => /^## 證據 — ([0-9a-f]{7})/.exec(c.body)?.[1]).filter(Boolean);
  const issueOf = (p) => Number(/對應任務 #(\d+)/.exec(p.body)?.[1]);
  const open = (n) => issues.find((i) => i.number === n && i.state === "open");
  const decisionsOf = (i) => (i.timeline ?? []).filter((e) => e.type === "commented" && /^<!-- fac-station: dispatch -->\n派工：autopilot /.test(e.body ?? ""));
  const openPullsOf = (n) => pulls.filter((p) => issueOf(p) === n && p.state === "open");
  const cases = [
    [
      "驗證站有兩輪（開著的任務、兩份證據、兩則驗證的決定紀錄）",
      pulls.some((p) => {
        const n = issueOf(p);
        const i = open(n);
        return new Set(evidenceSevens(p)).size >= 2 && i !== undefined && decisionsOf(i).length >= 2;
      }),
    ],
    [
      "停在驗證關卡（開著、fac-evidence、一個開著的 PR 有證據、一個沒有）",
      issues.some((i) => {
        if (i.state !== "open" || !i.labels.includes("fac-evidence")) return false;
        const ps = openPullsOf(i.number);
        return ps.some((p) => evidenceSevens(p).length >= 1) && ps.some((p) => evidenceSevens(p).length === 0);
      }),
    ],
  ];
  for (const [name, ok] of cases) {
    need(ok, `驗證站中欄的初始資料沒有「${name}」這一種（seed/issues/、seed/pulls/）`);
    if (ok) verifyStepperCases.push(name);
  }
}

// no-screen-auto-mark 1.2（specs/no-screen-auto-mark design 6 A）：停在驗證關卡、沒有畫面的子任務五種情況。
// no-screen-body-line 1.3 加第六種：內文沒有那一行。
// 放行條件抄自 no-screen-auto-mark design B2，內文那一行抄自 no-screen-body-line design A1；帳號是 seed 模式的 seed-owner。
const noScreenCases = [];
{
  const MODE_LABELS = ["fac-gate-engineer", "fac-gate-pm", "fac-gate-general"];
  const CI_WAIT = "不派工。沒有可操作的畫面，等 CI 全綠。";
  const waiting = readOptional("dispatch-waiting.json").tasks ?? [];
  const byNumber = new Map(issues.map((i) => [i.number, i]));
  // 照留言時間取工廠帳號寫的最新一則。
  const latest = (p, head) =>
    p.comments.filter((c) => c.actor === "seed-owner" && c.body.startsWith(head)).sort((a, b) => Date.parse(a.at) - Date.parse(b.at)).at(-1)?.body;
  const hasSpecLine = (i) => /^[\s>*_-]*驗證[：:][\s*_]*沒有可操作的畫面/m.test(i.body ?? "");
  // 放行條件成立（模式標籤貼在誰身上、CI、派工紀錄、任務內文那一行除外）就回那一筆的 PR。
  const eligiblePull = (i) => {
    const status = i.labels.filter(isStatus);
    if (i.state !== "open" || status.length !== 1 || status[0] !== "fac-evidence") return null;
    const parent = byNumber.get(i.relations?.parent);
    if (parent?.state !== "open" || !parent.labels.some((l) => MODE_LABELS.includes(l))) return null;
    const open = pulls.filter((p) => p.branch === `task/${i.number}` && p.state === "open");
    if (open.length !== 1) return null;
    const seven = open[0].head_sha.slice(0, 7);
    const evidence = latest(open[0], "## 證據 — ");
    const risk = latest(open[0], "## 風險說明 — ");
    const quadrant = /落在哪一格：\s*(好撤銷|難撤銷)\s*[×xX]\s*(小範圍|大範圍)/.exec(risk ?? "");
    const ok =
      evidence?.startsWith(`## 證據 — ${seven}`) &&
      risk?.startsWith(`## 風險說明 — ${seven}`) &&
      /^整筆沒有可操作的畫面：是\s*$/m.test(evidence) &&
      !/^兩次比對不一致：是\s*$/m.test(evidence) &&
      quadrant?.[1] === "好撤銷" &&
      quadrant[2] === "小範圍";
    return ok ? open[0] : null;
  };
  const eligible = issues.flatMap((i) => {
    const pull = eligiblePull(i);
    if (pull === null) return [];
    const note = waiting.find((r) => r.number === i.number && r.label === "fac-evidence");
    return [{ own: i.labels.filter((l) => l.startsWith("fac-gate-")), pull, note, said: hasSpecLine(i) }];
  });
  const found = eligible.filter((f) => f.said);
  const inherited = found.filter((f) => f.own.length === 0);
  const stopped = (n) => n?.human === true && !String(n.reason).startsWith(CI_WAIT);
  const cases = [
    ["符合放行條件、CI 全綠", inherited.some((f) => f.pull.ci === "success" && f.note === undefined)],
    [
      "符合放行條件、CI 還在跑",
      inherited.some((f) => f.pull.ci === "pending" && f.note?.code === "evidence" && String(f.note.reason).startsWith(CI_WAIT)),
    ],
    ["符合放行條件、CI 失敗、派工還沒停下來", inherited.some((f) => f.pull.ci === "failure" && f.pull.ci_followup === true && f.note === undefined)],
    ["CI 失敗、派工停下來", inherited.some((f) => f.pull.ci === "failure" && stopped(f.note))],
    ["自己貼 PM 模式標籤、其餘條件都成立", found.some((f) => f.own.includes("fac-gate-pm") && f.pull.ci === "success")],
    [
      "其餘條件都成立、內文沒有那一行",
      eligible.some((f) => !f.said && f.own.length === 0 && f.pull.ci === "success" && f.note === undefined),
    ],
  ];
  for (const [name, ok] of cases) {
    // 不寫等待檔的檔名：等待檔那幾條的測試靠檔名認是自己那一條紅的。
    need(ok, `沒有畫面的子任務的初始資料沒有「${name}」這一種（seed/issues/、seed/pulls/、派工等待檔）`);
    if (ok) noScreenCases.push(name);
  }
}

// multi-machine 1.3（specs/multi-machine design 第 6 節 Boundary 1）：預覽情境齊全，?seed-machines= 讀它們。
// full 是 worker-total 1.3（specs/worker-total design 第 6 節 B1）：主機總數 5 個在跑。
const MACHINE_SCENARIOS = ["two", "lost", "three", "three-lost", "loading", "unreadable", "stale", "parked", "full"];
for (const name of MACHINE_SCENARIOS) {
  const rel = `machines/${name}.json`;
  let doc;
  try {
    doc = readJson(rel);
  } catch {
    need(false, `seed/${rel} 讀不到或不是合法的 JSON`);
    continue;
  }
  need(["factory", "status", "remote"].every((k) => doc?.[k] !== undefined), `seed/${rel} 要有 factory、status、remote`);
}

// machine-address 1.3（specs/machine-address design 第 6 節 B1「預覽」）：假位址四份齊全，?seed-address= 讀它們。
const ADDRESS_SCENARIOS = ["default", "fail", "fail-main", "long"];
const ADDRESS_KEYS = ["main", "h0", "h1"];
// 哪一份的哪一台要是 null。
const ADDRESS_UNREADABLE = { fail: "h0", "fail-main": "main" };
for (const name of ADDRESS_SCENARIOS) {
  const rel = `addresses/${name}.json`;
  let addresses;
  try {
    addresses = readJson(rel)?.addresses;
  } catch {
    need(false, `seed/${rel} 讀不到或不是合法的 JSON`);
    continue;
  }
  if (!ADDRESS_KEYS.every((k) => addresses?.[k] !== undefined)) {
    need(false, `seed/${rel} 的 addresses 要有 main、h0、h1`);
    continue;
  }
  const unreadable = ADDRESS_UNREADABLE[name];
  const nulls = ADDRESS_KEYS.filter((k) => addresses[k] === null);
  if (unreadable) need(nulls.join() === unreadable, `seed/${rel}：只有 ${unreadable} 是 null`);
  else need(nulls.length === 0, `seed/${rel}：每一台都要有位址`);
  const written = Object.values(addresses).filter((v) => v !== null);
  if (name === "long") need(written.every((v) => v === "255.255.255.255"), `seed/${rel}：全部要是 255.255.255.255`);
  // 樣本一律用假位址：192.0.2.0/24 是文件保留位址。
  else need(written.every((v) => typeof v === "string" && v.startsWith("192.0.2.")), `seed/${rel}：只能用文件保留位址 192.0.2.x`);
}

// machine-address 2.1（specs/machine-address design 第 6 節 B2）：兩台輔機的設定情境，?seed-factory=helpers-two 讀它。
{
  const rel = "factory/factory-helpers-two.json";
  let doc;
  try {
    doc = readJson(rel);
  } catch {
    need(false, `seed/${rel} 讀不到或不是合法的 JSON`);
  }
  if (doc !== undefined) {
    const machines = Array.isArray(doc?.dispatch?.machines) ? doc.dispatch.machines : [];
    need(machines.length === 2, `seed/${rel} 要登記兩台輔機`);
    need(
      machines.every((m) => [m?.name, m?.ssh].every((v) => typeof v === "string" && v.startsWith("zz-"))),
      `seed/${rel} 的名稱與 ssh 要用 zz- 開頭的合成字`,
    );
  }
}

// page-opens 2.3（specs/page-opens design 6.2）：預覽的開頁次數與五條情境。
{
  let doc;
  try {
    doc = readJson("page-opens.json");
  } catch {
    need(false, "seed/page-opens.json 讀不到或不是合法的 JSON");
  }
  if (doc !== undefined) {
    for (const name of ["default", "all", "none", "partial"]) {
      need(doc[name]?.ok === true && typeof doc[name].counts === "object", `page-opens.json 的 ${name} 要是 ok: true 而且有 counts`);
    }
    need(doc.fail?.ok === false, "page-opens.json 的 fail 要是 ok: false");
    const { default: base, all, none, partial } = doc;
    const count = (d, kind, side) => d?.counts?.[kind]?.[side] ?? 0;
    // 兩邊都有的頁，每一頁有幾邊是 0。
    const zeros = PAGES.filter((p) => p.desktop && p.mobile).map(
      (p) => ["desktop", "mobile"].filter((side) => count(base, p.kind, side) === 0).length,
    );
    need(zeros.includes(2), "page-opens.json 的 default 要有兩邊都是 0 的頁");
    need(zeros.includes(1), "page-opens.json 的 default 要有只有一邊是 0 的頁");
    need(base?.since === null, "page-opens.json 的 default：since 要是 null");
    need(
      PAGES.every((p) => ["desktop", "mobile"].every((side) => !p[side] || count(all, p.kind, side) > 0)),
      "page-opens.json 的 all：每一種頁、它有的每一邊都要大於 0",
    );
    need(Object.keys(none?.counts ?? {}).length === 0, "page-opens.json 的 none：counts 要是空的");
    const since = Date.parse(partial?.since ?? "");
    need(since > Date.parse(partial?.from) && since < Date.parse(partial?.to), "page-opens.json 的 partial：since 要在 from 與 to 之間");
    need(JSON.stringify(partial?.counts) === JSON.stringify(base?.counts), "page-opens.json 的 partial：次數要跟 default 一樣");
  }
  const cpath = join(root, ".factory", "contract.json");
  if (existsSync(cpath)) {
    const mine = (JSON.parse(readFileSync(cpath, "utf8")).preview?.scenarios ?? []).filter((s) => s.from === "specs/page-opens/");
    need(mine.length >= 5, `contract.json 的 preview.scenarios 只有 ${mine.length} 條 from 是 specs/page-opens/ 的（要 5 條）`);
    need(
      mine.every((s) => s.tasks === "all" && s.how?.includes("#/usage") && s.how.includes("#/m/page-opens")),
      "contract.json 裡 specs/page-opens/ 的情境要寫 tasks: \"all\" 與 #/usage、#/m/page-opens 兩個網址",
    );
    for (const v of SEED_PAGE_OPENS_VALUES) {
      need(mine.some((s) => s.how?.includes(`seed-page-opens=${v}`)), `contract.json 沒有 seed-page-opens=${v} 的情境`);
    }
  }
}

const report = [];
if (problems.length === 0) {
  report.push(`開頁次數的情境齊全：default、${SEED_PAGE_OPENS_VALUES.join("、")}。`);
  report.push(`每一台機器的情境 ${MACHINE_SCENARIOS.length} 份齊全：${MACHINE_SCENARIOS.join("、")}。`);
  report.push(`假位址 ${ADDRESS_SCENARIOS.length} 份齊全：${ADDRESS_SCENARIOS.join("、")}。`);
  report.push(`沒有畫面的子任務 ${noScreenCases.length} 種各至少一筆：${noScreenCases.join("、")}。`);
  report.push(`驗證站中欄的初始資料 ${verifyStepperCases.length} 種各至少一筆：${verifyStepperCases.join("、")}。`);
  report.push(`審查站中欄的初始資料 ${reviewStepperCases.length} 種各至少一筆：${reviewStepperCases.join("、")}。`);
  report.push(`這一站跑過的輪的初始資料 ${stationRunKeepCases.length} 種各至少一筆：${stationRunKeepCases.join("、")}。`);
  report.push(`完整歷史的初始資料 ${fullHistoryCases.length} 種各至少一筆：${fullHistoryCases.join("、")}。`);
  report.push(`派工等待檔 ${waitingCases.length} 種各至少一筆。`);
  report.push(`已完成頁今天關掉的任務 ${donePageCases.length} 種各至少一筆：${donePageCases.join("、")}。`);
  report.push("seed 涵蓋 design 第 9 節列的每一種情況。");
  report.push(`更新日誌的排序與標籤 ${updateLogOrderCases.length} 種各至少一個：`);
  for (const line of updateLogOrderCases) report.push(`  ✓ ${line}`);
  report.push(`等級圖的初始資料 ${levelChartCases.length} 種各至少一個：`);
  for (const line of levelChartCases) report.push(`  ✓ ${line}`);
  report.push(`一輪的合成紀錄 ${runRecordCases.length} 種各至少一輪。`);
  report.push(`執行紀錄的極端情況 ${taskRunRecordCases.length} 種各至少一筆。`);
  report.push("關卡上的任務五種各至少一筆：容器失敗、讀不到 Docker、最後一輪失敗而沒有容器、容器失敗加最後一輪失敗、三種都不成立。");
  report.push(`關卡上的任務的關聯 ${gateRelCases.length} 種各至少一筆：`);
  for (const name of gateRelCases) report.push(`  ✓ ${name}`);
  report.push(`blocked-by-who 的情況 ${blockedByWhoCases.length} 種各至少一筆：`);
  for (const name of blockedByWhoCases) report.push(`  ✓ ${name}`);
  report.push(`待決定的三種 ${threeGroupsCases.length} 項各至少一筆：`);
  for (const name of threeGroupsCases) report.push(`  ✓ ${name}`);
  report.push("規格標籤（需求、需求、設計、拆任務、拆任務；#103、#114、#811 是 null）：");
  for (const line of stageLines) report.push(line);
}
return { problems, report };
}

// 命令列外殼：只在直接執行這支檔案時跑。
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { problems, report } = await verifySeed(process.argv[2] ?? join(root, "seed"));
  if (problems.length > 0) {
    for (const p of problems) console.error(`seed 缺：${p}`);
    process.exit(1);
  }
  for (const line of report) console.log(line);
}
