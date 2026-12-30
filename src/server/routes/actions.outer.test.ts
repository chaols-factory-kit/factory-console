// 原有的任務動作碰到外迴圈任務（fac-outer）一律拒絕。見 specs/outer-loop-page/design.md 第 6 節。
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp } from "../app.ts";
import { createEventContext, type EventRequester } from "../events/context.ts";
import { dispatchStatePath, readDispatchState } from "../local/dispatch-state.ts";
import type { WaitingRecord } from "../local/dispatch-waiting.ts";
import { loadDispatchTable } from "../line/table.ts";
import { createSeedSource } from "../source/seed.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const PORT = 4879;
const HOST = `127.0.0.1:${PORT}`;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const seedDir = join(ROOT, "seed");
const table = loadDispatchTable(ROOT);

const GATES = JSON.stringify({
  rerun_label: "fac-gate-rerun",
  reviewed_label: "fac-gate-reviewed",
  // 關卡代號要是真的那幾個之一：/gate 用它算每一關的狀態。
  gates: [{ id: "verify", name: "驗證" }],
  presets: [{ id: "pm", label: "fac-gate-pm", name: "PM", gates: { verify: "stop" } }],
  always_stop: [],
});

function make(labels: string[], body: string, waiting: WaitingRecord | null) {
  const calls: { route: string }[] = [];
  const octokit: EventRequester = {
    request: async (route) => {
      calls.push({ route });
      if (route === "GET /repos/{owner}/{repo}/issues/{issue_number}") {
        return { data: { state: "open", labels: labels.map((name) => ({ name })) } };
      }
      return { data: {} };
    },
  };
  const seedReader = createSeedSource(seedDir);
  const reader = {
    ...seedReader,
    readDefaultBranchFile: async () => ({ content: GATES, sha: "g1" }),
    listTasks: async () => (await seedReader.listTasks()).map((i) => (i.number !== 105 ? i : { ...i, labels, state: "open" as const, body })),
  };
  const events = createEventContext({ octokit, owner: "o", repo: "r", reader, account: "seed-owner" });
  const app = createApp({
    port: PORT,
    repo: "o/r",
    source: "seed",
    hasCredential: () => true,
    webRoot: "/nonexistent",
    reader,
    events,
    line: {
      table,
      account: "seed-owner",
      dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir })),
      traces: () => ({ get: () => [] }),
      runningTasks: () => new Set(),
      waitingRecords: () => (waiting === null ? ({} as Record<number, WaitingRecord>) : { 105: waiting }),
    },
  });
  const post = async (action: string, payload: unknown) => {
    const res = await app.request(`/api/tasks/105/${action}`, {
      method: "POST",
      body: JSON.stringify(payload),
      headers: { Host: HOST, Origin: ORIGIN, "Content-Type": "application/json" },
    });
    return (await res.json()) as { ok: boolean; error?: string };
  };
  const writes = () => calls.filter((c) => !c.route.startsWith("GET "));
  return { post, writes };
}

const NEEDS_DECISION = ["fac-needs-decision"];
const FAILED: WaitingRecord = { label: "fac-ready", code: "worker-failed", human: false, reason: "x" };

// 名稱、路徑、狀態標籤、請求內容、任務內文、等待紀錄。
const ACTIONS: [string, string, string[], unknown, string, WaitingRecord | null][] = [
  ["回答", "answer", NEEDS_DECISION, { body: "好", seen: NEEDS_DECISION }, "內文", null],
  ["換狀態", "status", NEEDS_DECISION, { to: "fac-triage", seen: NEEDS_DECISION }, "內文", null],
  ["重跑", "rerun", ["fac-ready"], { seen: ["fac-ready"] }, "內文", FAILED],
  ["關閉", "close", ["fac-wont-do"], { seen: ["fac-wont-do"] }, "內文", null],
  ["改模式", "gate", NEEDS_DECISION, { seen: [], cells: { verify: "stop" }, ack: null }, "內文", null],
  ["開始（換狀態）", "start", NEEDS_DECISION, { seen: NEEDS_DECISION }, "先放著，等廠主說開始。\n\n內文", null],
  ["退回上一個標籤（換狀態）", "step-back", NEEDS_DECISION, { from: "fac-needs-decision", to: "fac-triage" }, "內文", null],
  ["送回分辨（換狀態）", "retriage", ["fac-wont-do"], { seen: ["fac-wont-do"] }, "內文", null],
];

describe("原有的動作不碰外迴圈任務", () => {
  // step-back 要時間軸上有上一個標籤才走得到送出，對照組不驗它。
  it.each(ACTIONS.filter(([, action]) => action !== "step-back"))(
    "對照：%s 在一般任務上會送出",
    async (_name, action, labels, payload, body, waiting) => {
      const t = make(labels, body, waiting);
      expect(await t.post(action, payload)).toMatchObject({ ok: true });
      expect(t.writes().length).toBeGreaterThan(0);
    },
  );

  it.each(ACTIONS)("%s：拒絕，沒有送出任何事件", async (_name, action, labels, payload, body, waiting) => {
    const t = make(["fac-outer", ...labels], body, waiting);
    const r = await t.post(action, payload);
    expect(r).toEqual({ ok: false, error: "這是外迴圈任務，請到「工廠外迴圈」頁處理" });
    expect(t.writes()).toHaveLength(0);
  });
});
