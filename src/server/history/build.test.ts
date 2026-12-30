import { describe, expect, it } from "vitest";
import { HISTORY_SOURCES } from "../../shared/history.ts";
import type { Task } from "../../shared/model.ts";
import type { RunsResult } from "../../shared/run-log.ts";
import { HEADLINE } from "../line/stopped.ts";
import { tableFromEntries } from "../line/table.ts";
import type { PullInfo, TimelineEvent } from "../source/types.ts";
import { buildHistory, type HistoryInput } from "./build.ts";
import type { CiRunWithJobs } from "./cache.ts";

const table = tableFromEntries({
  "fac-triage": ["fac-triage", ""],
  "fac-ready": ["fac-implement", ""],
  "fac-in-pr": ["fac-review", ""],
  "fac-needs-spec": ["fac-spec", ""],
  "fac-review-clean": ["fac-verify", ""],
  "fac-review-flagged": ["fac-verify", ""],
  "fac-needs-info": [null, ""],
  "fac-needs-decision": [null, ""],
  "fac-evidence": [null, ""],
  "fac-wont-do": [null, ""],
});

// 一則任務上的留言。
const said = (body: string, at: string, id?: number, actor = "bot"): TimelineEvent => ({ type: "commented", body, at, actor, ...(id !== undefined ? { id } : {}) });
// 照關卡設定自動過的核准、寫明依授權的決定、廠主自己的決定。全部合成。
const approval = (gate: string): string => `**代設核准：\`${gate}\`**\n\n廠主原話：\n\n> 好\n> —— 廠主，對話\n\n| | |\n|---|---|\n| 出處 | 對話 |`;
const proxied = (title: string): string => `## 決定：${title}\n\n這是依授權選的。`;
const owned = (title: string): string => `## 廠主決定：${title}\n\n照這樣。`;
const marked = (label: string, at: string, action: "labeled" | "unlabeled" = "labeled") => ({ label, action, at, actor: "u" });

function task(over: Partial<Task> = {}): Task {
  return { number: 7, status_labels: [], label_events: [], pulls: [], decisions: [], ...over } as unknown as Task;
}

function input(over: Partial<{ task: Task; timeline: TimelineEvent[]; pulls: PullInfo[] }> = {}, rest: Partial<HistoryInput> = {}): HistoryInput {
  return {
    core: { ok: true, value: { task: task(), timeline: [], pulls: [], ...over } },
    queues: { ok: true, value: [] },
    runs: { ok: true, value: { status: "ok", runs: [], more: false } },
    account: "bot",
    table,
    ...rest,
  };
}

// 一次 CI run，預設跑完、沒有 job。
function run(id: number, conclusion: string | null, at = "2026-12-02T00:00:00Z", over: Partial<CiRunWithJobs> = {}): CiRunWithJobs {
  return { id, workflow: "CI", status: "completed", conclusion, at, url: "", head_sha: "a", jobs: [], ...over };
}

describe("buildHistory", () => {
  it("沒有事件：entries 與 failed 都是空陣列", () => {
    expect(buildHistory(input())).toEqual({ entries: [], failed: [] });
  });

  it("status：標籤、留言一行摘要、連到 PR、關掉、重開各一列", () => {
    const timeline: TimelineEvent[] = [
      { type: "commented", body: `${"長".repeat(100)}\n第二行`, at: "2026-12-01T01:00:00Z", actor: "u" },
      { type: "cross-referenced", pull_number: 9, at: "2026-12-01T02:00:00Z" },
      { type: "closed", at: "2026-12-01T03:00:00Z", actor: "u" },
      { type: "reopened", at: "2026-12-01T04:00:00Z", actor: "u" },
    ];
    const t = task({ label_events: [{ label: "fac-kind-bug", action: "labeled", at: "2026-12-01T00:00:00Z", actor: "u" }] });
    const r = buildHistory(input({ task: t, timeline }, { repo: "a/b" }));
    expect(r.entries.map((e) => e.source)).toEqual(["status", "status", "pr", "status", "status"]);
    expect(r.entries.map((e) => e.text)).toEqual(["任務重開", "任務關掉", "連到 PR #9", `${"長".repeat(80)}…`, "貼上「類型：錯誤修正」"]);
    expect(r.entries[2]?.parts[0]?.ref).toEqual({ kind: "github", href: "https://github.com/a/b/pull/9" });
    // 一句話只有第一行；全文在 body。
    expect(r.entries[3]?.parts[0]?.body).toBe(`${"長".repeat(100)}\n第二行`);
  });

  it("同一個 at（到秒）的貼與撕合成一列，寫貼上的那一個", () => {
    const t = task({
      label_events: [
        { label: "fac-triage", action: "unlabeled", at: "2026-12-01T00:00:05.100Z", actor: "u" },
        { label: "fac-ready", action: "labeled", at: "2026-12-01T00:00:05.900Z", actor: "u" },
        { label: "fac-kind-bug", action: "labeled", at: "2026-12-01T00:00:05.900Z", actor: "u" },
      ],
    });
    const r = buildHistory(input({ task: t }));
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]?.text).toBe("排進實作站");
    expect(r.entries[0]?.parts.map((p) => p.text)).toEqual(["排進實作站", "貼上「類型：錯誤修正」"]);
  });

  it("併行：同一秒的標籤與派工留言併成一行，不同秒不併", () => {
    const t = task({ label_events: [{ label: "fac-ready", action: "labeled", at: "2026-12-01T00:00:05.100Z", actor: "u" }] });
    const same: TimelineEvent[] = [{ type: "commented", body: "派工：要等 #3", at: "2026-12-01T00:00:05.900Z", actor: "bot", id: 77 }];
    const merged = buildHistory(input({ task: t, timeline: same }, {}));
    expect(merged.entries).toHaveLength(1);
    expect(merged.entries[0]?.parts).toHaveLength(2);
    const other: TimelineEvent[] = [{ type: "commented", body: "派工：要等 #3", at: "2026-12-01T00:00:06Z", actor: "bot" }];
    expect(buildHistory(input({ task: t, timeline: other })).entries).toHaveLength(2);
    // 不是派工帳號的留言，同一秒也不併。
    const human: TimelineEvent[] = [{ type: "commented", body: "我說的", at: "2026-12-01T00:00:05Z", actor: "someone" }];
    expect(buildHistory(input({ task: t, timeline: human })).entries).toHaveLength(2);
  });

  it("出處：留言有 id 就指到那一則；沒有 repo 就是 none", () => {
    const timeline: TimelineEvent[] = [{ type: "commented", body: "hi", at: "2026-12-01T00:00:00Z", actor: "u", id: 55 }];
    const withRepo = buildHistory(input({ timeline }, { repo: "a/b" }));
    expect(withRepo.entries[0]?.parts[0]?.ref).toEqual({ kind: "github", href: "https://github.com/a/b/issues/7#issuecomment-55" });
    expect(buildHistory(input({ timeline })).entries[0]?.parts[0]?.ref).toEqual({ kind: "none" });
  });

  it("單獨貼上或撕掉不合成", () => {
    const t = task({
      label_events: [
        { label: "fac-ready", action: "labeled", at: "2026-12-01T00:00:00Z", actor: "u" },
        { label: "fac-ready", action: "unlabeled", at: "2026-12-01T00:10:00Z", actor: "u" },
      ],
    });
    expect(buildHistory(input({ task: t })).entries.map((e) => e.text)).toEqual(["不再是「待實作」", "排進實作站"]);
  });

  it("停手留言不重複：只有一行，白話是停手的理由", () => {
    const timeline: TimelineEvent[] = [{ type: "commented", body: `${HEADLINE}\n理由：差異圖`, at: "2026-12-01T05:00:00Z", actor: "bot" }];
    const t = task({ dispatch_stopped: { at: "2026-12-01T05:00:00Z", reason: "差異圖" } });
    const r = buildHistory(input({ task: t, timeline }));
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]?.source).toBe("status");
    expect(r.entries[0]?.text).toContain("差異圖");
  });

  it("派工推算的等待併進它根據的標籤那一行，不單獨成一行；找不到標籤就不列", () => {
    const wait = { code: "x", human: true, reason: "等廠主" };
    const labeled = task({
      status_labels: ["fac-ready"],
      waiting_note: wait,
      label_events: [
        { label: "fac-ready", action: "labeled", at: "2026-12-01T00:00:00Z", actor: "u" },
        { label: "fac-ready", action: "unlabeled", at: "2026-12-01T01:00:00Z", actor: "u" },
        { label: "fac-ready", action: "labeled", at: "2026-12-01T02:00:00Z", actor: "u" },
      ],
    });
    const hit = buildHistory(input({ task: labeled })).entries.find((e) => e.at === "2026-12-01T02:00:00Z");
    expect(hit?.text).toBe("排進實作站");
    expect(hit?.parts.map((p) => p.text).join("")).toContain("等廠主");
    const none = buildHistory(input({ task: task({ status_labels: ["fac-ready"], waiting_note: wait }) }));
    expect(none.entries.flatMap((e) => e.parts).filter((p) => p.text.includes("等廠主"))).toEqual([]);
  });

  it("decision：一個決定一列，出處指到決定留言，留言不另成一列", () => {
    const r = buildHistory(input({ timeline: [said(proxied("合併"), "2026-12-01T00:00:00Z", 5)] }, { repo: "a/b" }));
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]).toMatchObject({ source: "decision", text: "驗證：代你合併" });
    expect(r.entries[0]?.also).toBeUndefined();
    expect(r.entries[0]?.answered).toBeUndefined();
    expect(r.entries[0]?.parts[0]?.ref).toEqual({ kind: "github", href: "https://github.com/a/b/issues/7#issuecomment-5" });
    expect(r.entries[0]?.parts[0]?.body).toBe("## 決定：合併\n\n這是依授權選的。");
  });

  it("全文是 Markdown 原文：##、**、表格都在，沒有站名註記那一行", () => {
    const md = "## 待釐清問題\n\n**選一個。**\n\n| 選項 | 做法 |\n|---|---|\n| A | 照現在 |";
    const r = buildHistory(input({ timeline: [said(`<!-- fac-station: fac-implement -->\n${md}`, "2026-12-01T00:00:00Z")] }));
    expect(r.entries[0]?.parts[0]?.body).toBe(md);
  });

  it("同一次核准（決定留言加代設核准）只列一列；篩「規格」也要列得到；原本的「規格」兩行拿掉", () => {
    const timeline = [said(proxied("核准需求"), "2026-12-01T00:00:00Z", 1), said(approval("requirements"), "2026-12-01T00:00:08Z", 2)];
    const r = buildHistory(input({ timeline }));
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]).toMatchObject({ source: "decision", text: "規格：代你核准需求", also: ["spec"], at: "2026-12-01T00:00:00Z" });
    expect(r.entries[0]?.parts.map((p) => [p.at, p.text])).toEqual([
      ["2026-12-01T00:00:00Z", "規格：代你核准需求"],
      ["2026-12-01T00:00:08Z", "代設核准：requirements"],
    ]);
    expect(r.entries[0]?.parts[1]?.body).toContain("廠主原話：");
  });

  it("決定的句子：有結論接在後面；廠主自己決定的記成你的回答；退回寫決定", () => {
    const timeline = [
      said(owned("退回需求，補一件"), "2026-12-01T00:00:00Z"),
      said(proxied("看過風險說明，可以往下走"), "2026-12-01T01:00:00Z"),
      said(approval("tasks"), "2026-12-01T02:00:00Z"),
    ];
    const r = buildHistory(input({ timeline }));
    expect(r.entries.map((e) => [e.text, e.answered ?? false])).toEqual([
      ["規格：你核准拆單", true],
      ["審查：代你決定，看過風險說明，可以往下走", false],
      ["規格：你決定需求，退回需求，補一件", true],
    ]);
  });

  it("換站只有一列：撕與貼相差 10 秒內只列貼的；超過 10 秒、或附近沒有貼，撕照舊列", () => {
    const t = task({
      label_events: [
        marked("fac-ready", "2026-12-01T00:00:00Z", "unlabeled"),
        marked("fac-in-pr", "2026-12-01T00:00:10Z"),
        marked("fac-in-pr", "2026-12-01T01:00:11Z", "unlabeled"),
        marked("fac-needs-spec", "2026-12-01T01:00:00Z"),
      ],
    });
    expect(buildHistory(input({ task: t })).entries.map((e) => e.text)).toEqual(["不再是「PR 開了」", "進到規格站", "進到審查站"]);
  });

  it("不是狀態的標籤：貼上與拿掉都寫中文名稱", () => {
    const t = task({
      label_events: [marked("fac-sev-notice", "2026-12-01T00:00:00Z"), marked("fac-gate-reviewed", "2026-12-01T01:00:00Z", "unlabeled"), marked("help wanted", "2026-12-01T02:00:00Z")],
    });
    expect(buildHistory(input({ task: t })).entries.map((e) => [e.text, e.extra])).toEqual([
      ["貼上「help wanted」", undefined],
      ["拿掉「看過程式檢查結果」", undefined],
      ["貼上「等級：留意」", undefined],
    ]);
  });

  const pr = (number: number,state: PullInfo["state"], merged_at?: string): PullInfo => ({ number, state, comments: [], ...(merged_at ? { merged_at } : {}) }) as unknown as PullInfo;
  const evidenceOff = (pulls: PullInfo[], at = "2026-12-02T00:00:00Z") => {
    const t = task({ label_events: [marked("fac-evidence", at, "unlabeled")] });
    return buildHistory(input({ task: t, pulls })).entries.filter((e) => e.source === "status");
  };

  it("合併之後撕掉等看證據是收尾，平常不列；沒合併就關掉的 PR 不算", () => {
    const merged = pr(5, "merged", "2026-12-01T23:00:00Z");
    for (const pulls of [[merged], [merged, pr(8, "closed")]]) {
      expect(evidenceOff(pulls).map((e) => [e.text, e.extra])).toEqual([["收尾：不用再看證據了", true]]);
    }
  });

  it.each([
    ["沒有 PR", []],
    ["PR 還開著", [pr(5, "open")]],
    ["撕掉之後才合併", [pr(5, "merged", "2026-12-02T00:00:01Z")]],
    ["編號最大的那一個還開著", [pr(5, "merged", "2026-12-01T00:00:00Z"), pr(6, "open")]],
  ])("合併之前撕掉等看證據照常列：%s", (_, pulls) => {
    expect(evidenceOff(pulls).map((e) => [e.text, e.extra])).toEqual([["不再是「等看證據」", undefined]]);
  });

  const specOff = (closedAt: string | null) => {
    const t = task({ label_events: [marked("fac-needs-spec", "2026-12-02T00:00:00Z", "unlabeled")] });
    const timeline: TimelineEvent[] = closedAt ? [{ type: "closed", at: closedAt, actor: "u" }] : [];
    return buildHistory(input({ task: t, timeline })).entries.filter((e) => e.text !== "任務關掉");
  };

  it("撕掉待寫規格之後 60 秒內關掉是收尾，平常不列；超過或沒關照常列", () => {
    for (const at of ["2026-12-02T00:00:00Z", "2026-12-02T00:01:00Z"]) {
      expect(specOff(at).map((e) => [e.text, e.extra])).toEqual([["收尾：規格做完了", true]]);
    }
    for (const at of ["2026-12-02T00:01:01Z", "2026-12-01T23:59:00Z", null]) {
      expect(specOff(at).map((e) => [e.text, e.extra])).toEqual([["不再是「待寫規格」", undefined]]);
    }
  });

  it("收尾跟同一秒的別的事分成兩列", () => {
    const at = "2026-12-02T00:00:00Z";
    const t = task({ label_events: [marked("fac-needs-spec", at, "unlabeled"), marked("fac-sev-notice", at)] });
    const timeline: TimelineEvent[] = [said("派工：收掉", at), { type: "closed", at, actor: "u" }];
    const r = buildHistory(input({ task: t, timeline }));
    const done = r.entries.find((e) => e.text === "收尾：規格做完了");
    expect(done).toMatchObject({ extra: true });
    expect(done?.parts).toHaveLength(1);
    expect(r.entries.filter((e) => !e.extra).map((e) => e.text).sort()).toEqual(["任務關掉", "貼上「等級：留意」"]);
  });

  it("結果是「其他」的那一輪寫沒有回報結果", () => {
    const runs: RunsResult = { status: "ok", more: false, runs: [{ n: 3, station: "上線", started_at: "2026-12-03T00:00:00Z", result: "other", log: "none" }] };
    expect(buildHistory(input({}, { runs: { ok: true, value: runs } })).entries.map((e) => e.text)).toEqual(["上線站第 3 輪，沒有回報結果"]);
  });

  it("等待與停手的理由換掉代號", () => {
    const t = task({
      status_labels: ["fac-ready"],
      waiting_note: { code: "x", human: true, reason: "`fac-implement` 的位子滿了" },
      label_events: [marked("fac-ready", "2026-12-01T00:00:00Z")],
      dispatch_stopped: { at: "2026-12-01T05:00:00Z", reason: "撕掉 `fac-evidence` 了" },
    });
    const texts = buildHistory(input({ task: t })).entries.flatMap((e) => e.parts.map((p) => p.text));
    expect(texts).toContain("派工停手：撕掉等看證據了");
    expect(texts).toContain("等待：實作站的位子滿了");
  });

  it("留言列與決定併進來的第二則，都用轉換過的句子，原文在 body", () => {
    const route = "類型：fac-kind-feature。等級：好撤銷 × 大範圍";
    const r = buildHistory(input({ timeline: [said(route, "2026-12-01T00:00:00Z")] }));
    expect(r.entries[0]?.text).toBe("分辨好了：功能，好撤銷 × 大範圍");
    expect(r.entries[0]?.parts[0]?.body).toBe(route);
    const approved = `<!-- fac-station: approve-spec -->\n**代設核准：\`requirements\`**\n\n改 \`fac-spec\``;
    const d = buildHistory(input({ timeline: [said(proxied("核准需求"), "2026-12-01T00:00:00Z"), said(approved, "2026-12-01T00:00:08Z")] }));
    expect(d.entries[0]?.parts[1]?.text).toBe("代設核准：requirements");
  });

  it.each([
    ["fac-triage", "進到分辨站"],
    ["fac-needs-spec", "進到規格站"],
    ["fac-ready", "排進實作站"],
    ["fac-in-pr", "進到審查站"],
    ["fac-review-clean", "進到驗證站"],
    ["fac-evidence", "證據產出了，等看證據"],
    ["fac-needs-info", "停在待補充"],
    ["fac-needs-decision", "停在待裁決"],
    ["fac-review-flagged", "審查標出了要看的地方"],
    ["fac-wont-do", "判斷不做"],
  ])("貼上 %s 寫「%s」", (label, text) => {
    const t = task({ label_events: [marked(label, "2026-12-01T00:00:00Z")] });
    expect(buildHistory(input({ task: t })).entries.map((e) => e.text)).toEqual([text]);
  });

  it("派工的被擋次數是省略的；跟換站同一秒併在一起的那一列照常列，出處取留言", () => {
    const blocked = "<!-- fac-station: dispatch -->\n派工：`fac-implement` 的工人做完了，過程中被擋了 3 次。\n\n- `ls`";
    const alone = buildHistory(input({ timeline: [said(blocked, "2026-12-01T00:00:00Z")] }));
    expect(alone.entries[0]).toMatchObject({ extra: true, text: "派工：實作站的工人做完了，過程中被擋了 3 次。" });
    // 不是派工帳號寫的照常列。
    expect(buildHistory(input({ timeline: [said(blocked, "2026-12-01T00:00:00Z", 1, "someone")] })).entries[0]?.extra).toBeUndefined();
    const t = task({ label_events: [marked("fac-in-pr", "2026-12-01T00:00:00Z")] });
    const merged = buildHistory(input({ task: t, timeline: [said(blocked, "2026-12-01T00:00:00Z", 9)] }, { repo: "a/b" }));
    expect(merged.entries).toHaveLength(1);
    expect(merged.entries[0]?.extra).toBeUndefined();
    expect(merged.entries[0]?.text).toBe("進到審查站");
    expect(merged.entries[0]?.parts[0]?.ref).toEqual({ kind: "github", href: "https://github.com/a/b/issues/7#issuecomment-9" });
  });

  it("留言的一句話沒有站名註記、## 與 **；只有一行的不重複放 body", () => {
    const timeline = [said("<!-- fac-station: fac-triage -->\n## **等級**：留意\n\n說明", "2026-12-01T00:00:00Z"), said("好", "2026-12-01T01:00:00Z")];
    const r = buildHistory(input({ timeline }));
    expect(r.entries.map((e) => e.text)).toEqual(["好", "等級：留意"]);
    expect(r.entries[0]?.parts[0]?.body).toBeUndefined();
    expect(r.entries[1]?.parts[0]?.body).toBe("## **等級**：留意\n\n說明");
  });

  it("停手留言帶全文與出處；早先那一次停手的留言照常列", () => {
    const timeline = [said(`${HEADLINE}\n理由：舊的`, "2026-12-01T01:00:00Z"), said(`<!-- fac-station: dispatch -->\n${HEADLINE}\n理由：差異圖`, "2026-12-01T05:00:00Z", 3)];
    const t = task({ dispatch_stopped: { at: "2026-12-01T05:00:00Z", reason: "差異圖" } });
    const r = buildHistory(input({ task: t, timeline }, { repo: "a/b" }));
    expect(r.entries.map((e) => e.text)).toEqual(["派工停手：差異圖", "派工：autopilot 沒有合併這一筆，等你。"]);
    expect(r.entries[0]?.parts[0]?.body).toContain("理由：差異圖");
    expect(r.entries[0]?.parts[0]?.ref).toEqual({ kind: "github", href: "https://github.com/a/b/issues/7#issuecomment-3" });
  });

  it("CI 略過與取消是省略的，同一個 PR 同一分鐘併成一列", () => {
    const r = buildHistory(input({}, { ci: { ok: true, value: [{ pull: 5, runs: [run(1, "skipped"), run(2, "cancelled", "2026-12-02T00:00:30Z"), run(3, "skipped", "2026-12-02T00:01:00Z")] }, { pull: 6, runs: [run(4, "skipped")] }] } }));
    expect(r.entries.map((e) => [e.text, e.extra])).toEqual([
      ["略過 1 次", true],
      ["略過 1 次、取消 1 次", true],
      ["略過 1 次", true],
    ]);
  });

  it("CI 失敗、逾時、還在跑、通過各有句子，都不省略；取消但有 job 失敗的也不省略", () => {
    const failedJob = { id: 1, name: "test", status: "completed", conclusion: "failure", url: "" };
    const lateJob = { id: 2, name: "e2e", status: "completed", conclusion: "timed_out", url: "" };
    const runs = [
      run(1, "failure", "2026-12-02T00:05:00Z"),
      run(2, "timed_out", "2026-12-02T00:04:00Z"),
      run(3, null, "2026-12-02T00:03:00Z", { status: "in_progress" }),
      run(4, "success", "2026-12-02T00:02:00Z"),
      run(5, "cancelled", "2026-12-02T00:01:00Z", { jobs: [failedJob] }),
      run(6, "skipped", "2026-12-02T00:00:00Z", { jobs: [lateJob] }),
    ];
    const r = buildHistory(input({}, { ci: { ok: true, value: [{ pull: 5, runs }] } }));
    expect(r.entries.map((e) => e.text)).toEqual(["檢查失敗", "檢查逾時", "檢查還在跑", "檢查通過", "檢查失敗", "檢查逾時"]);
    expect(r.entries.every((e) => e.extra === undefined)).toBe(true);
  });

  it("合併佇列：因合併完成而移出的不另列，別的原因照列；沒有合併列時 merged 也照列", () => {
    const events = [
      { at: "2026-12-02T01:00:00Z", kind: "enqueued" as const, reason: null, ci_url: null },
      { at: "2026-12-02T02:00:00Z", kind: "removed" as const, reason: "FAILED_CHECKS", ci_url: null },
      { at: "2026-12-02T03:00:00Z", kind: "removed" as const, reason: "merged", ci_url: null },
    ];
    const queues = { ok: true as const, value: [{ pull: 11, trail: { status: "ok" as const, enqueued: 1, removed: 2, events } }] };
    const merged = buildHistory(input({ pulls: [{ number: 11, state: "merged", merged_at: "2026-12-02T03:00:00Z", comments: [] } as unknown as PullInfo] }, { queues }));
    expect(merged.entries.map((e) => e.text)).toEqual(["合併進預設分支", "移出合併佇列：FAILED_CHECKS", "排進合併佇列"]);
    const open = buildHistory(input({}, { queues }));
    expect(open.entries.map((e) => e.text)).toEqual(["移出合併佇列：merged", "移出合併佇列：FAILED_CHECKS", "排進合併佇列"]);
  });

  it("程式檢查結果、證據、一輪工人的句子", () => {
    const t = task({
      pulls: [{ number: 11, rounds: [{ commit: "abcdef1234", risk_note: { body: "b", at: "2026-12-02T00:00:00Z", commit: "abcdef1" }, evidence: { body: "b", at: "2026-12-02T01:00:00Z", commit: "abcdef1" }, evidence_valid: true }] }] as unknown as Task["pulls"],
    });
    const runs: RunsResult = { status: "ok", more: false, runs: [{ n: 2, station: "實作", started_at: "2026-12-03T00:00:00Z", result: "failure", log: "none" }] };
    const r = buildHistory(input({ task: t }, { runs: { ok: true, value: runs } }));
    expect(r.entries.map((e) => e.text)).toEqual(["實作站第 2 輪，失敗", "證據貼上了（abcdef1）", "程式檢查結果寫好了（abcdef1）"]);
  });

  it("ship：狀態檔寫明帶了這一筆才列；沒寫就不猜", () => {
    const deploy = (issues?: number[]): HistoryInput["deploy"] => ({ ok: true, value: { commit: "986835cb".padEnd(40, "0"), at: "2026-12-04T00:00:00Z", result: "ok", ...(issues ? { issues } : {}) } });
    const hit = buildHistory(input({}, { deploy: deploy([7]), number: 7 }));
    expect(hit.entries).toHaveLength(1);
    expect(hit.entries[0]).toMatchObject({ source: "ship", text: "上線 986835c，結果：ok" });
    expect(buildHistory(input({}, { deploy: deploy([8]), number: 7 })).entries).toEqual([]);
    expect(buildHistory(input({}, { deploy: deploy(), number: 7 })).entries).toEqual([]);
    expect(buildHistory(input({}, { deploy: { ok: true, value: null }, number: 7 })).entries).toEqual([]);
  });

  it("ci：一次 run 一行，底下每個 job 一筆；紅的寫紅在哪一步；連結指到 run 與 job", () => {
    const runs = [
      {
        id: 1,
        workflow: "CI",
        status: "completed" as const,
        conclusion: "failure",
        at: "2026-12-02T00:00:00Z",
        url: "https://github.com/a/b/actions/runs/1",
        head_sha: "abc",
        jobs: [
          { id: 10, name: "test", status: "completed", conclusion: "failure", started_at: "2026-12-02T00:00:03Z", url: "https://github.com/a/b/actions/runs/1/job/10", failed_step: "npm test" },
          { id: 11, name: "lint", status: "completed", conclusion: "success", url: "https://github.com/a/b/actions/runs/1/job/11" },
        ],
      },
    ];
    const r = buildHistory(input({}, { ci: { ok: true, value: [{ pull: 5, runs }] } }));
    expect(r.entries).toHaveLength(1);
    expect(r.entries[0]).toMatchObject({ source: "ci", text: "檢查失敗" });
    expect(r.entries[0]?.parts.map((p) => p.text)).toEqual(["檢查失敗", "test：失敗，紅在「npm test」", "lint：成功"]);
    expect(r.entries[0]?.parts[1]?.ref).toEqual({ kind: "github", href: "https://github.com/a/b/actions/runs/1/job/10" });
  });

  it("pr：同一個 PR 同一秒的 commit 併成一行，不同秒不併", () => {
    const commits = [
      { sha: "aaaaaaaa1", message: "一\n詳細", at: "2026-12-02T00:00:00Z", url: "u1" },
      { sha: "bbbbbbbb2", message: "二", at: "2026-12-02T00:00:00Z", url: "u2" },
      { sha: "cccccccc3", message: "三", at: "2026-12-02T00:00:09Z", url: "u3" },
    ];
    const r = buildHistory(input({}, { commits: { ok: true, value: [{ pull: 5, commits }] } }));
    expect(r.entries).toHaveLength(2);
    expect(r.entries[1]?.parts).toHaveLength(2);
    expect(r.entries[1]?.text).toBe("推上 aaaaaaa：一");
  });

  it("七種來源各有一行；一個來源丟錯，只有它進 failed，其他照出", () => {
    const ok = buildHistory(
      input(
        {
          task: task({
            label_events: [{ label: "fac-kind-bug", action: "labeled", at: "2026-12-01T00:00:00Z", actor: "u" }],
            pulls: [{ number: 5, rounds: [{ commit: "abc", risk_note: { body: "b", at: "2026-12-02T00:00:00Z", commit: "abc" }, evidence: null, evidence_valid: false }] }] as unknown as Task["pulls"],
          }),
          timeline: [said(proxied("合併"), "2026-12-01T01:00:00Z"), said(approval("tasks"), "2026-12-01T02:00:00Z")],
        },
        {
          runs: { ok: true, value: { status: "ok", more: false, runs: [{ n: 1, station: "實作", started_at: "2026-12-03T00:00:00Z", result: "success", log: "none" }] } },
          ci: { ok: true, value: [{ pull: 5, runs: [{ id: 1, workflow: "CI", status: "completed", conclusion: "success", at: "2026-12-02T01:00:00Z", url: "", head_sha: "a", jobs: [] }] }] },
          deploy: { ok: true, value: { commit: "986835cb".padEnd(40, "0"), at: "2026-12-04T00:00:00Z", result: "ok", issues: [7] } },
          number: 7,
        },
      ),
    );
    // 「規格」併進決定列：靠 also 篩得到。
    expect([...new Set(ok.entries.flatMap((e) => [e.source, ...(e.also ?? [])]))].sort()).toEqual([...HISTORY_SOURCES].sort());
    expect(ok.failed).toEqual([]);
    const bad = buildHistory(input({ timeline: [said(proxied("合併"), "2026-12-01T01:00:00Z")] }, { ci: { ok: false, reason: "CI 讀不到" } }));
    expect(bad.failed).toEqual([{ source: "ci", reason: "CI 讀不到" }]);
    expect(bad.entries).toHaveLength(1);
    const deployBad = buildHistory(input({}, { deploy: { ok: false, reason: "狀態檔壞" } }));
    expect(deployBad.failed).toEqual([{ source: "ship", reason: "狀態檔壞" }]);
  });

  it("pr：風險說明、證據、合併、佇列各一列", () => {
    const t = task({
      pulls: [
        {
          number: 11,
          rounds: [
            {
              commit: "abcdef1234",
              risk_note: { body: "b", at: "2026-12-02T00:00:00Z", commit: "abcdef1" },
              evidence: { body: "b", at: "2026-12-02T01:00:00Z", commit: "abcdef1" },
              evidence_valid: true,
            },
          ],
        },
      ] as unknown as Task["pulls"],
    });
    const r = buildHistory(
      input(
        { task: t, pulls: [{ number: 11, state: "merged", merged_at: "2026-12-02T03:00:00Z", comments: [] } as unknown as PullInfo] },
        { queues: { ok: true, value: [{ pull: 11, trail: { status: "ok", enqueued: 1, removed: 0, events: [{ at: "2026-12-02T02:00:00Z", kind: "enqueued", reason: null, ci_url: null }] } }] } },
      ),
    );
    expect(r.entries.every((e) => e.source === "pr")).toBe(true);
    expect(r.entries).toHaveLength(4);
    expect(r.entries[0]?.at).toBe("2026-12-02T03:00:00Z");
  });

  it("佇列讀不到只讓 pr 進 failed，其他 pr 列照放", () => {
    const t = task({
      pulls: [{ number: 11, rounds: [{ commit: "abc", risk_note: { body: "b", at: "2026-12-02T00:00:00Z", commit: "abc" }, evidence: null, evidence_valid: false }] }] as unknown as Task["pulls"],
    });
    const r = buildHistory(input({ task: t }, { queues: { ok: false, reason: "佇列壞了" } }));
    expect(r.failed).toEqual([{ source: "pr", reason: "佇列壞了" }]);
    expect(r.entries).toHaveLength(1);
  });

  it("run：每一輪一列；started_at 為 null 的輪不列，failed 寫出輪數", () => {
    const runs: RunsResult = {
      status: "ok",
      more: false,
      runs: [
        { n: 3, station: "審查", started_at: null, result: null, log: "none" },
        { n: 2, station: "實作", started_at: "2026-12-03T00:00:00Z", result: "failure", log: "saved" },
        { n: 1, station: "分辨", started_at: "2026-12-02T00:00:00Z", result: "success", log: "saved" },
      ],
    };
    const r = buildHistory(input({}, { runs: { ok: true, value: runs } }));
    expect(r.entries.map((e) => e.run)).toEqual([2, 1]);
    expect(r.entries[0]?.text).toContain("失敗");
    expect(r.entries[1]?.text).toContain("成功");
    expect(r.failed).toHaveLength(1);
    expect(r.failed[0]?.source).toBe("run");
    expect(r.failed[0]?.reason).toContain("3");
  });

  it("run 讀不到只讓 run 進 failed", () => {
    const r = buildHistory(input({ timeline: [said(approval("design"), "2026-12-01T00:00:00Z")] }, { runs: { ok: false, reason: "目錄壞了" } }));
    expect(r.failed).toEqual([{ source: "run", reason: "目錄壞了" }]);
    expect(r.entries).toHaveLength(1);
  });

  it("task 那一組讀不到：status、pr、decision、dispatch 一起進 failed，run 的列還在", () => {
    const runs: RunsResult = { status: "ok", more: false, runs: [{ n: 1, station: "實作", started_at: "2026-12-03T00:00:00Z", result: null, log: "none" }] };
    const r = buildHistory({ ...input({}, { runs: { ok: true, value: runs } }), core: { ok: false, reason: "壞了" } });
    expect(r.failed.map((f) => f.source).sort()).toEqual(["decision", "pr", "spec", "status"]);
    expect(r.entries.map((e) => e.source)).toEqual(["run"]);
  });

  it("entries 新到舊；同一個 at 保持來源順序", () => {
    const t = task({ label_events: [{ label: "fac-kind-bug", action: "labeled", at: "2026-12-01T00:00:00Z", actor: "u" }] });
    const runs: RunsResult = { status: "ok", more: false, runs: [{ n: 1, station: "實作", started_at: "2026-12-05T00:00:00Z", result: null, log: "none" }] };
    const r = buildHistory(input({ task: t, timeline: [said(proxied("合併"), "2026-12-01T00:00:00Z")] }, { runs: { ok: true, value: runs } }));
    expect(r.entries.map((e) => e.source)).toEqual(["run", "status", "decision"]);
  });
});
