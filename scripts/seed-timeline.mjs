// 產生 seed/timeline/ 底下用量頁第二區的預覽初始資料（specs/usage-timeline design 6.7、第 8 節）。
// 用法：npm run seed:timeline
// 確定性：不用亂數，時間全部相對 seed/now.txt，重跑結果一樣。只寫 seed/timeline/。
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "seed", "timeline");
const NOW = Date.parse(readFileSync(join(root, "seed", "now.txt"), "utf8").trim());
if (Number.isNaN(NOW)) throw new Error("seed/now.txt 不是 ISO 8601");

const MIN = 60_000;
const HOUR = 60 * MIN;
const DAY = 24 * HOUR;
const iso = (ms) => new Date(ms).toISOString().replace(".000Z", "Z");
// 時間寫成 2026-12-04T12:00:00Z（now.txt 現在的值）為準的日期，換算成相對 NOW。now.txt 換了，整份跟著動。
const BASE = Date.parse("2026-12-04T12:00:00Z");
const at = (s) => NOW + (Date.parse(s) - BASE);

const write = (rel, text) => {
  const file = join(out, rel);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, text);
};
const jsonl = (rows) => rows.map((r) => (typeof r === "string" ? r : JSON.stringify(r))).join("\n") + "\n";

// ---------- 派工紀錄 ----------
const GIB = 1024 ** 3;
function dispatchRow(t, i, running, halt) {
  const hour = Math.floor(t / HOUR);
  const frac = (t % HOUR) / HOUR;
  const peak = 3600 + ((hour * 37) % 1300); // 3600 到 4899，有幾小時會超過門檻 4500
  const used = Math.round(frac * peak);
  const wave = Math.sin(i / 7);
  const cpu = Math.min(0.97, Math.max(0.03, 0.12 + 0.17 * running + 0.06 * wave));
  const mem = 0.38 + 0.07 * running + 0.03 * Math.cos(i / 11);
  return {
    at: iso(t),
    github: {
      rest: { remaining: 4210, limit: 5000, reset: Math.floor((hour + 1) * HOUR / 1000) },
      graphql: { remaining: 5000 - used, limit: 5000, reset: Math.floor((hour + 1) * HOUR / 1000) },
    },
    running: Array.from({ length: running }, (_, k) => 601 + ((i + k) % 12)),
    started: [],
    halt,
    machine: {
      cpu: { threads: 8, busy: Math.round(cpu * 1000) / 1000, wait: 0.01, seconds: 60 },
      memory: { used: Math.round(mem * 16 * GIB), total: 16 * GIB },
    },
  };
}

const HALTS = [
  [at("2026-12-01T03:00:00Z"), at("2026-12-01T08:00:00Z"), "usage-limit"],
  [at("2026-12-02T14:00:00Z"), at("2026-12-02T15:30:00Z"), "github-quota"],
  [at("2026-12-03T02:00:00Z"), at("2026-12-03T07:10:00Z"), "usage-limit"],
  [at("2026-12-03T18:00:00Z"), at("2026-12-03T18:40:00Z"), "max-starts"],
  [at("2026-12-04T05:00:00Z"), at("2026-12-04T05:30:00Z"), "docker-down"],
];
// 這一段整段沒有紀錄（派工沒在跑），畫面上是斷開。
const GAP = [at("2026-12-02T20:00:00Z"), at("2026-12-02T21:00:00Z")];

const rows = [];
{
  const start = at("2026-11-30T06:00:00Z");
  for (let t = start, i = 0; t < NOW; t += 10 * MIN, i++) {
    if (t >= GAP[0] && t < GAP[1]) continue;
    const h = HALTS.find(([a, b]) => t >= a && t < b);
    const running = h ? 0 : (Math.floor(i / 9) * 7 + Math.floor(i / 31)) % 5;
    rows.push(dispatchRow(t, i, running, h ? h[2] : ""));
  }
}
write("rounds.jsonl", jsonl(rows));

// 極端量：很大的數字、缺欄位的行、不認得的 halt、超過 300 段的停派。
{
  const ext = [];
  const start = NOW - 800 * 3 * MIN;
  for (let k = 0; k < 800; k++) {
    const t = start + k * 3 * MIN;
    const base = dispatchRow(t, k, k % 5, "");
    if (k % 2 === 1) base.halt = k === 401 ? "weird-new-reason" : k % 4 === 1 ? "usage-limit" : "github-quota";
    if (k % 97 === 10) delete base.github;
    else if (k % 89 === 20) base.github.graphql = { remaining: 4_000_000_000_000, limit: 5_000_000_000_000 };
    if (k % 83 === 30) delete base.machine;
    if (k % 79 === 40) delete base.running;
    if (k % 71 === 50) base.machine = { cpu: { busy: null }, memory: null };
    ext.push(base);
  }
  // 壞行與缺 at 的行：讀的時候略過。
  ext.splice(100, 0, "{這一行不是 JSON");
  ext.splice(200, 0, { github: { graphql: { remaining: 10, limit: 5000 } }, running: 1, halt: "" });
  write("rounds-extreme.jsonl", jsonl(ext));
}

// ---------- 輔機紀錄與登記（specs/machine-history design 第 6 節 Boundary 2） ----------
// 名稱與 ssh 是 zz- 開頭的合成字，測試拿它們確認回應裡沒有。
const LOG_START = at("2026-11-30T06:00:00Z");

// 一台的紀錄。outages 是 [連不上, 恢復]；恢復是 null 表示到現在還沒恢復。
// 一般每 5 分鐘一行，開始與恢復的前後 10 分鐘每分鐘一行。主機紀錄斷開的那一段不放行。
function helperRows(name, shift, outages) {
  const spans = outages.map(([from, to]) => [at(from), to === null ? NOW : at(to)]);
  const out = [];
  for (let t = LOG_START, i = 0; t < NOW; t += MIN, i++) {
    if (t >= GAP[0] && t < GAP[1]) continue;
    const edge = spans.some((span) => span.some((e) => Math.abs(t - e) <= 10 * MIN));
    if (!edge && i % 5 !== 0) continue;
    const reachable = !spans.some(([a, b]) => t >= a && t < b);
    // 連續 2 次問不到才判連不上：連不上的前一分鐘已經問不到，reachable 還是 true。
    const answered = reachable && !spans.some(([a]) => t === a - MIN);
    const busy = Math.max(0, Math.sin(i / 190 + shift)) ** 2;
    const cpu = Math.min(98, Math.max(2, 7 + 74 * busy + 5 * Math.sin(i / 17 + shift)));
    const mem = 0.21 + 0.34 * busy + 0.02 * Math.cos(i / 41 + shift);
    out.push({
      at: iso(t),
      name,
      reachable,
      cpu_percent: answered ? Math.round(cpu * 10) / 10 : null,
      memory_used: answered ? Math.round(mem * 16 * GIB) : null,
      memory_total: answered ? 16 * GIB : null,
    });
  }
  return out;
}
// 兩台交錯寫在同一個檔，照時間排。
const merged = (...lists) => lists.flat().sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));

const ONE = "zz-helper";
const TWO = ["zz-helper-a", "zz-helper-b"];
const register = (names) =>
  JSON.stringify({ dispatch: { machines: names.map((name) => ({ name, ssh: `zz-user@${name}.invalid`, slots: 4 })) } }) + "\n";
write("factory-helpers.json", register([ONE]));
write("factory-helpers-two.json", register(TWO));

// 一台，兩次連不上，都在 24 小時內。
write(
  "machines.jsonl",
  jsonl(
    helperRows(ONE, 0, [
      ["2026-12-03T21:10:00Z", "2026-12-03T21:14:00Z"],
      ["2026-12-04T05:41:00Z", "2026-12-04T10:38:00Z"],
    ]),
  ),
);
// 兩台。第一台有一次跨過主機停止詢問（GAP）。
write(
  "machines-two.jsonl",
  jsonl(
    merged(
      helperRows(TWO[0], 0, [
        ["2026-12-02T19:30:00Z", "2026-12-02T20:40:00Z"],
        ["2026-12-04T05:41:00Z", "2026-12-04T10:38:00Z"],
      ]),
      helperRows(TWO[1], 2.1, [["2026-12-04T01:05:00Z", "2026-12-04T02:20:00Z"]]),
    ),
  ),
);
// 現在還連不上。
write(
  "machines-ongoing.jsonl",
  jsonl(
    helperRows(ONE, 0, [
      ["2026-12-03T21:10:00Z", "2026-12-03T21:14:00Z"],
      ["2026-12-04T09:20:00Z", null],
    ]),
  ),
);
// 沒有斷過。
write("machines-clean.jsonl", jsonl(helperRows(ONE, 0, [])));
// 斷 30 次：最後 23 小時，每 45 分鐘一次，一次 2 到 8 分鐘。
{
  const first = Date.parse("2026-12-03T13:00:00Z");
  const many = Array.from({ length: 30 }, (_, k) => {
    const from = first + k * 45 * MIN;
    return [iso(from), iso(from + (2 + (k % 7)) * MIN)];
  });
  write("machines-many.jsonl", jsonl(helperRows(ONE, 0, many)));
}

// ---------- 動作紀錄 ----------
const SKILL = { triage: "fac-triage", implement: "fac-implement", review: "fac-review", verify: "fac-verify", monitor: "fac-monitor" };
const attr = (key, value) => ({ key, value });
const s = (v) => ({ stringValue: v });
const n = (v) => ({ intValue: String(v) });
const d = (v) => ({ doubleValue: v });
const nano = (ms) => String(BigInt(Math.round(ms)) * 1000000n);

let spanSeq = 0;
function span(task, station, startMs, durMs, tokens, extra = {}) {
  spanSeq++;
  const id = `c${String(spanSeq).padStart(15, "0")}`;
  const attributes = [];
  if (task !== null) attributes.push(attr("fac.task", n(task)));
  attributes.push(attr("fac.skill", s(SKILL[station])));
  attributes.push(attr("fac.result", s(extra.result ?? "success")));
  attributes.push(attr("fac.exit_code", n(extra.result === "error" ? 1 : 0)));
  attributes.push(attr("fac.blocked", n(0)));
  attributes.push(attr("llm.model_name", s("example-model-a")));
  if (tokens !== null) {
    attributes.push(attr("llm.token_count.total", n(tokens)));
    attributes.push(attr("llm.cost.total", d(Math.round(tokens * 0.0000085 * 1000) / 1000)));
  }
  return {
    traceId: `a${String(spanSeq).padStart(31, "0")}`,
    spanId: id,
    name: SKILL[station],
    kind: 1,
    startTimeUnixNano: nano(startMs),
    endTimeUnixNano: nano(startMs + durMs),
    attributes,
    status: { code: 1 },
  };
}
const traceDoc = (spans) => ({
  resourceSpans: [
    {
      resource: { attributes: [attr("service.name", s("factory")), attr("fac.repo", s("example-factory"))] },
      scopeSpans: [{ scope: { name: "fac.trace", version: "1" }, spans }],
    },
  ],
});

// 任務 #601 到 #612 的關閉時間（seed/issues/ 裡寫同一組）。
export const CLOSED = {
  601: "2026-11-28T15:00:00Z",
  602: "2026-11-29T10:00:00Z",
  603: "2026-11-29T16:00:00Z",
  604: "2026-11-30T14:00:00Z",
  605: "2026-12-01T09:00:00Z",
  606: "2026-12-01T15:00:00Z",
  607: "2026-12-01T21:00:00Z",
  608: "2026-12-02T11:00:00Z",
  609: "2026-12-02T18:00:00Z",
  610: "2026-12-03T20:00:00Z",
  611: "2026-12-04T02:00:00Z",
  612: "2026-12-04T08:00:00Z",
};
const C1 = at("2026-11-30T09:00:00Z");
const C2 = at("2026-12-02T09:00:00Z");

for (const [task, closed] of Object.entries(CLOSED)) {
  const num = Number(task);
  const close = at(closed);
  // 改動之後的輪比較短：實作站的時間往下掉。
  const after = close > C2 ? 2 : close > C1 ? 1 : 0;
  const implMin = [48, 34, 22][after] + (num % 3) * 4;
  const spans = [
    span(num, "triage", close - 9 * HOUR, 4 * MIN, 21_000 + num * 13),
    span(num, "implement", close - 7 * HOUR, implMin * MIN, 140_000 - after * 20_000 + num * 211),
    span(num, "review", close - 4 * HOUR, 9 * MIN, 52_000 + num * 7),
    span(num, "verify", close - 2 * HOUR, (12 - after) * MIN, num % 5 === 0 ? null : 38_000 + num * 5),
  ];
  if (num % 4 === 0) spans.splice(2, 0, span(num, "implement", close - 5.5 * HOUR, (implMin - 8) * MIN, 90_000 + num * 3));
  write(`traces/tl-t${task}.json`, JSON.stringify(traceDoc(spans), null, 1) + "\n");
}

// 沒有任務編號的監控輪：補到七天以上，每天幾輪，讓每一天的長條都有值。
{
  const spans = [];
  const first = at("2026-11-25T08:00:00Z");
  for (let t = first, i = 0; t < NOW - 2 * HOUR; t += 7 * HOUR, i++) {
    spans.push(span(null, "monitor", t, (3 + (i % 4)) * MIN, i % 11 === 6 ? null : 30_000 + (i % 5) * 9_000));
  }
  write("traces/tl-monitor.json", JSON.stringify(traceDoc(spans), null, 1) + "\n");
}

// ---------- 設定改動 ----------
const item = (key, from, to) => ({ key, from, to });
write(
  "changes.json",
  JSON.stringify(
    [
      // 解析不出的一次：畫面用 commit 標題。
      { at: iso(at("2026-11-28T10:00:00Z")), items: [], title: "整理 factory.json 的排版" },
      { at: iso(C1), items: [item("parallel", "2", "4"), item("round_log_days", "14", "30")] },
      { at: iso(C2), items: [item("max_starts", "6", "3"), item("github_min_remaining", "300", "500")] },
    ],
    null,
    1,
  ) + "\n",
);

// 樣本太少：改動點落在已關閉任務少的那一天，一邊少於 3 筆。
write(
  "changes-few.json",
  JSON.stringify([{ at: iso(at("2026-12-03T12:00:00Z")), items: [item("parallel", "4", "6")] }], null, 1) + "\n",
);

// 極端：很多次改動（超過 12）、一次改很多項、很長的值與說明。
{
  const list = [];
  for (let k = 0; k < 15; k++) {
    list.push({
      at: iso(NOW - (14 - k) * 11 * HOUR - 3 * HOUR),
      items: [item(k % 2 ? "parallel" : "max_starts", String(k + 1), String(k + 2))],
    });
  }
  list[5] = {
    at: list[5].at,
    items: Array.from({ length: 25 }, (_, k) => item(`dispatch_setting_${k + 1}`, String(k), String(k + 1))),
  };
  list[8] = {
    at: list[8].at,
    items: [item("autopilot_comment", null, "很長的說明".repeat(40)), item("parallel", "4", "6")],
  };
  list[11] = { at: list[11].at, items: [], title: "一次改了很多地方而且標題很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長很長" };
  write("changes-extreme.json", JSON.stringify(list, null, 1) + "\n");
}

console.log(`seed/timeline 已寫入（派工紀錄 ${rows.length} 行）`);
