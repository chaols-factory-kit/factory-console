import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp } from "./app.ts";
import { createEventContext, type EventRequester } from "./events/context.ts";
import { dispatchStatePath, readDispatchState } from "./local/dispatch-state.ts";
import { loadDispatchTable } from "./line/table.ts";
import { createSeedSource } from "./source/seed.ts";

const ROOT = resolve(import.meta.dirname, "..", "..");
const PORT = 4870;
const HOST = `127.0.0.1:${PORT}`;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const seedDir = join(ROOT, "seed");
const table = loadDispatchTable(ROOT);

// 假 Octokit 讀到的標籤。照 seed/issues.json。
const LABELS: Record<number, string[]> = {
  101: ["fac-triage", "fac-kind-feature"],
  102: ["fac-ready", "fac-kind-copy"],
  104: ["fac-needs-info", "fac-kind-bug"],
  105: ["fac-needs-decision", "fac-kind-chore"],
  106: ["fac-wont-do", "fac-kind-feature"],
  110: ["fac-evidence", "fac-kind-copy"],
  111: ["fac-ready", "fac-in-pr", "fac-kind-bug"],
  112: ["fac-ready", "fac-kind-feature"],
  113: [],
  401: ["fac-review-clean", "fac-kind-feature"],
  402: ["fac-ready", "fac-gate-pm", "fac-kind-feature"],
};

// 任務 105 的內文與時間線可以蓋掉，測待裁決的三種來源。
interface Override105 {
  body?: string;
  prior?: string;
}

function make(opts: { failRoutes?: string[]; queueOff?: boolean; t105?: Override105; labels105?: string[] } = {}) {
  const calls: { route: string; params: Record<string, unknown> }[] = [];
  const octokit: EventRequester = {
    request: async (route, params = {}) => {
      calls.push({ route, params });
      if (opts.failRoutes?.includes(route)) throw Object.assign(new Error("GitHub 說不行"), { status: 422 });
      if (route === "GET /repos/{owner}/{repo}/issues/{issue_number}") {
        const n = params.issue_number as number;
        const names = n === 105 && opts.labels105 ? opts.labels105 : (LABELS[n] ?? []);
        return { data: { labels: names.map((name) => ({ name })) } };
      }
      return { data: { html_url: "https://example.test/x" } };
    },
  };
  const seedReader = createSeedSource(seedDir);
  // 預覽資料現在開著合併佇列。要測直接合併就明講佇列沒開。
  const base = opts.queueOff ? { ...seedReader, getMergeQueue: async () => ({ status: "off" as const }) } : seedReader;
  const o = opts.t105;
  const reader = o
    ? {
        ...base,
        listTasks: async () =>
          (await base.listTasks()).map((i) => {
            if (i.number !== 105) return i;
            return { ...i, ...(o.body !== undefined ? { body: o.body } : {}), ...(opts.labels105 ? { labels: opts.labels105 } : {}) };
          }),
        getTimeline: async (n: number) => {
          const tl = await base.getTimeline(n);
          if (n !== 105 || !o.prior) return tl;
          // 在 fac-triage 之前先放一個來源狀態，讓 previous_state 是它。
          return [
            { type: "labeled" as const, label: o.prior, at: "2026-01-07T08:00:00Z", actor: "seed-owner" },
            { type: "unlabeled" as const, label: o.prior, at: "2026-01-07T09:00:01Z", actor: "seed-owner" },
            ...tl.filter((e) => !((e.type === "labeled" || e.type === "unlabeled") && e.label === "fac-triage")),
          ];
        },
      }
    : base;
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
    },
  });
  const writes = () => calls.filter((c) => !c.route.startsWith("GET "));
  const post = async (path: string, body: unknown) => {
    const res = await app.request(path, {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { Host: HOST, Origin: ORIGIN, "Content-Type": "application/json" },
    });
    return { status: res.status, json: (await res.json()) as { ok: boolean; error?: string } };
  };
  return { post, calls, writes };
}

const LABELS_ROUTE = "POST /repos/{owner}/{repo}/issues/{issue_number}/labels";
const REMOVE_ROUTE = "DELETE /repos/{owner}/{repo}/issues/{issue_number}/labels/{name}";
const COMMENT_ROUTE = "POST /repos/{owner}/{repo}/issues/{issue_number}/comments";

describe("POST /api/tasks（開任務）", () => {
  it("開任務時假 Octokit 收到的 labels 是空的", async () => {
    const t = make();
    const r = await t.post("/api/tasks", { title: "一句話", body: "內文" });
    expect(r.json.ok).toBe(true);
    expect(t.writes()).toHaveLength(1);
    expect(t.writes()[0]!.route).toBe("POST /repos/{owner}/{repo}/issues");
    expect(t.writes()[0]!.params.labels).toBeUndefined();
  });

  it("請求帶狀態標籤等非模式標籤：被拒，寫入次數是 0", async () => {
    const t = make();
    const r = await t.post("/api/tasks", { title: "a", body: "b", labels: ["fac-ready"] });
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("請求帶模式標籤：建立時一起送，不帶狀態標籤", async () => {
    const t = make();
    const r = await t.post("/api/tasks", { title: "a", body: "b", labels: ["fac-gate-pm"] });
    expect(r.json.ok).toBe(true);
    expect(t.writes()).toHaveLength(1);
    expect(t.writes()[0]!.params.labels).toEqual(["fac-gate-pm"]);
  });

  it("labels 不是字串清單：被拒", async () => {
    const t = make();
    expect((await t.post("/api/tasks", { title: "a", body: "b", labels: "fac-gate-pm" })).json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("標題空白回失敗、寫入次數是 0", async () => {
    const t = make();
    expect((await t.post("/api/tasks", { title: "  ", body: "b" })).json.ok).toBe(false);
    expect((await t.post("/api/tasks", { body: "b" })).json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("請求不是 JSON 回失敗", async () => {
    const t = make();
    expect((await t.post("/api/tasks", "不是 json")).json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });
});

describe("POST /api/tasks/:number/gate 與 /reviewed", () => {
  it("換模式：先貼新的、再撕舊的，只作用在路徑上那一筆", async () => {
    const t = make();
    const r = await t.post("/api/tasks/402/gate", { seen: ["fac-gate-pm"], add: "fac-gate-general" });
    expect(r.json.ok).toBe(true);
    expect(t.writes().map((c) => c.route)).toEqual([LABELS_ROUTE, REMOVE_ROUTE]);
    expect(t.writes().every((c) => c.params.issue_number === 402)).toBe(true);
  });

  it("add 是 null：照預設，只撕", async () => {
    const t = make();
    expect((await t.post("/api/tasks/402/gate", { seen: ["fac-gate-pm"], add: null })).json.ok).toBe(true);
    expect(t.writes().map((c) => c.route)).toEqual([REMOVE_ROUTE]);
  });

  it("缺 seen、缺 add、add 不是字串：被拒，寫入次數是 0", async () => {
    const t = make();
    for (const body of [{ add: "fac-gate-pm" }, { seen: [] }, { seen: [], add: 3 }, { seen: [], add: "fac-ready" }]) {
      expect((await t.post("/api/tasks/402/gate", body)).json.ok).toBe(false);
    }
    expect(t.writes()).toHaveLength(0);
  });

  it("看過了：只貼 fac-gate-reviewed，不動狀態標籤", async () => {
    const t = make();
    expect((await t.post("/api/tasks/401/reviewed", {})).json.ok).toBe(true);
    expect(t.writes().map((c) => c.route)).toEqual([LABELS_ROUTE]);
    expect(t.writes()[0]!.params).toMatchObject({ issue_number: 401, labels: ["fac-gate-reviewed"] });
  });

  it("看過了帶 seen：跟現在的狀態標籤不同回 STALE，不送；相同照送", async () => {
    const t = make();
    const stale = await t.post("/api/tasks/401/reviewed", { seen: ["fac-evidence"] });
    expect(stale.json.ok).toBe(false);
    expect(stale.json.error).toContain("舊了");
    expect(t.writes()).toHaveLength(0);
    expect((await t.post("/api/tasks/401/reviewed", { seen: ["fac-review-clean"] })).json.ok).toBe(true);
    expect(t.writes().map((c) => c.route)).toEqual([LABELS_ROUTE]);
  });

  it("任務編號不合法：被拒", async () => {
    const t = make();
    expect((await t.post("/api/tasks/abc/reviewed", {})).json.ok).toBe(false);
    expect((await t.post("/api/tasks/abc/gate", { seen: [], add: null })).json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });
});

describe("POST /api/tasks/:number/answer", () => {
  it("回答之後留言一則、換標籤一次（fac-needs-info 換 fac-triage）", async () => {
    const t = make();
    const r = await t.post("/api/tasks/104/answer", { body: "每週一的報表", seen: ["fac-needs-info"] });
    expect(r.json.ok).toBe(true);
    const w = t.writes();
    expect(w.map((c) => c.route)).toEqual([COMMENT_ROUTE, LABELS_ROUTE, REMOVE_ROUTE]);
    expect(w[0]!.params.body).toBe("每週一的報表");
    expect(w[1]!.params.labels).toEqual(["fac-triage"]);
    expect(w[2]!.params.name).toBe("fac-needs-info");
  });

  it("任務不是 fac-needs-info 時不送", async () => {
    const t = make();
    const r = await t.post("/api/tasks/102/answer", { body: "x", seen: ["fac-ready"] });
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("回答空白不送", async () => {
    const t = make();
    expect((await t.post("/api/tasks/104/answer", { body: "   ", seen: ["fac-needs-info"] })).json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("留言失敗就不換標籤", async () => {
    const t = make({ failRoutes: [COMMENT_ROUTE] });
    const r = await t.post("/api/tasks/104/answer", { body: "x", seen: ["fac-needs-info"] });
    expect(r.json.ok).toBe(false);
    expect(t.writes().map((c) => c.route)).toEqual([COMMENT_ROUTE]);
  });

  it("畫面的狀態標籤跟現在的不同時不送", async () => {
    const t = make();
    const r = await t.post("/api/tasks/104/answer", { body: "x", seen: ["fac-triage"] });
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });
});

describe("POST /api/tasks/:number/answer（待裁決）", () => {
  const ask = { body: "選 A", seen: ["fac-needs-decision"] };

  it.each([
    ["fac-ready", "fac-ready"],
    ["fac-needs-spec", "fac-needs-spec"],
    ["fac-triage", "fac-triage"],
  ])("來源是 %s：留言一則、換成 %s", async (prior, target) => {
    const t = make({ t105: { prior } });
    const r = await t.post("/api/tasks/105/answer", ask);
    expect(r.json.ok).toBe(true);
    const w = t.writes();
    expect(w.map((c) => c.route)).toEqual([COMMENT_ROUTE, LABELS_ROUTE, REMOVE_ROUTE]);
    expect(w[0]!.params.body).toBe("選 A");
    expect(w[1]!.params.labels).toEqual([target]);
    expect(w[2]!.params.name).toBe("fac-needs-decision");
  });

  it("請求帶別的標籤不影響換成哪個", async () => {
    const t = make({ t105: { prior: "fac-needs-spec" } });
    const r = await t.post("/api/tasks/105/answer", { ...ask, add: "fac-wont-do", to: "fac-ready", labels: ["fac-ready"] });
    expect(r.json.ok).toBe(true);
    expect(t.writes()[1]!.params.labels).toEqual(["fac-needs-spec"]);
  });

  it("畫面的狀態標籤過期：不送", async () => {
    const t = make();
    const r = await t.post("/api/tasks/105/answer", { body: "選 A", seen: ["fac-triage"] });
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("待開工（內文第一行以先放著開頭）：不送", async () => {
    const t = make({ t105: { body: "  先放著，等廠主說開始。\n內文" } });
    const r = await t.post("/api/tasks/105/answer", ask);
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("同時帶兩個狀態標籤：不送", async () => {
    const t = make({ t105: {}, labels105: ["fac-needs-decision", "fac-ready"] });
    const r = await t.post("/api/tasks/105/answer", { body: "選 A", seen: ["fac-needs-decision", "fac-ready"] });
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("留言失敗就不換標籤", async () => {
    const t = make({ failRoutes: [COMMENT_ROUTE] });
    const r = await t.post("/api/tasks/105/answer", ask);
    expect(r.json.ok).toBe(false);
    expect(t.writes().map((c) => c.route)).toEqual([COMMENT_ROUTE]);
  });
});

describe("POST /api/tasks/:number/status", () => {
  it("送 fac-in-pr 回失敗、寫入次數是 0", async () => {
    const t = make();
    const r = await t.post("/api/tasks/102/status", { to: "fac-in-pr", seen: ["fac-ready"] });
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("改判只認五個：fac-triage 也不行（不是 fac-needs-decision 的任務）", async () => {
    const t = make();
    expect((await t.post("/api/tasks/102/status", { to: "fac-triage", seen: ["fac-ready"] })).json.ok).toBe(false);
    expect((await t.post("/api/tasks/102/status", { to: "fac-evidence", seen: ["fac-ready"] })).json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("五個都可以：先貼新、再撕舊", async () => {
    for (const to of ["fac-needs-spec", "fac-needs-info", "fac-needs-decision", "fac-wont-do"]) {
      const t = make();
      const r = await t.post("/api/tasks/102/status", { to, seen: ["fac-ready"] });
      expect(r.json.ok, to).toBe(true);
      expect(t.writes().map((c) => c.route)).toEqual([LABELS_ROUTE, REMOVE_ROUTE]);
      expect(t.writes()[0]!.params.labels).toEqual([to]);
      expect(t.writes()[1]!.params.name).toBe("fac-ready");
    }
    const t = make();
    expect((await t.post("/api/tasks/101/status", { to: "fac-ready", seen: ["fac-triage"] })).json.ok).toBe(true);
  });

  it("fac-needs-decision 的任務送 fac-ready 回失敗", async () => {
    const t = make();
    const r = await t.post("/api/tasks/105/status", { to: "fac-ready", seen: ["fac-needs-decision"] });
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("fac-needs-decision 的任務可以送 fac-triage 與 fac-wont-do", async () => {
    for (const to of ["fac-triage", "fac-wont-do"]) {
      const t = make();
      const r = await t.post("/api/tasks/105/status", { to, seen: ["fac-needs-decision"] });
      expect(r.json.ok, to).toBe(true);
      expect(t.writes()[0]!.params.labels).toEqual([to]);
    }
  });

  it("帶兩個狀態標籤的任務不改判", async () => {
    const t = make();
    const r = await t.post("/api/tasks/111/status", { to: "fac-wont-do", seen: ["fac-ready", "fac-in-pr"] });
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("畫面的狀態標籤跟現在的不同時不送", async () => {
    const t = make();
    expect((await t.post("/api/tasks/102/status", { to: "fac-wont-do", seen: ["fac-triage"] })).json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });
});

describe("POST /api/tasks/:number/kind", () => {
  it("送 fac-kind-x 回失敗、寫入次數是 0", async () => {
    const t = make();
    const r = await t.post("/api/tasks/102/kind", { to: "fac-kind-x", seen: ["fac-kind-copy"] });
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("送狀態標籤也不行", async () => {
    const t = make();
    expect((await t.post("/api/tasks/102/kind", { to: "fac-ready", seen: ["fac-kind-copy"] })).json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("改判類型：貼新的、撕舊的", async () => {
    const t = make();
    const r = await t.post("/api/tasks/102/kind", { to: "fac-kind-bug", seen: ["fac-kind-copy"] });
    expect(r.json.ok).toBe(true);
    expect(t.writes().map((c) => c.route)).toEqual([LABELS_ROUTE, REMOVE_ROUTE]);
    expect(t.writes()[0]!.params.labels).toEqual(["fac-kind-bug"]);
    expect(t.writes()[1]!.params.name).toBe("fac-kind-copy");
  });
});

describe("POST /api/tasks/:number/step-back", () => {
  it("退回：貼上一個狀態、撕現在的", async () => {
    const t = make();
    const r = await t.post("/api/tasks/112/step-back", { from: "fac-ready", to: "fac-review-flagged" });
    expect(r.json.ok).toBe(true);
    expect(t.writes().map((c) => c.route)).toEqual([LABELS_ROUTE, REMOVE_ROUTE]);
    expect(t.writes()[0]!.params.labels).toEqual(["fac-review-flagged"]);
    expect(t.writes()[1]!.params.name).toBe("fac-ready");
  });

  it("請求帶的 Y 跟 server 重算的不同時寫入次數是 0", async () => {
    const t = make();
    const r = await t.post("/api/tasks/112/step-back", { from: "fac-ready", to: "fac-triage" });
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("請求帶的 X 不是現在的狀態標籤時寫入次數是 0", async () => {
    const t = make();
    const r = await t.post("/api/tasks/112/step-back", { from: "fac-in-pr", to: "fac-review-flagged" });
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("帶兩個狀態標籤的任務不退回", async () => {
    const t = make();
    const r = await t.post("/api/tasks/111/step-back", { from: "fac-ready", to: "fac-triage" });
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("沒有上一個狀態的任務不退回", async () => {
    const t = make();
    const r = await t.post("/api/tasks/101/step-back", { from: "fac-triage", to: "fac-ready" });
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("關掉的任務不退回", async () => {
    const t = make();
    expect((await t.post("/api/tasks/113/step-back", { from: "fac-ready", to: "fac-triage" })).json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("找不到的任務回失敗", async () => {
    const t = make();
    expect((await t.post("/api/tasks/9999/step-back", { from: "a", to: "b" })).json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("有 body：先留言，再換標籤，都在這一筆", async () => {
    const t = make();
    const r = await t.post("/api/tasks/112/step-back", { from: "fac-ready", to: "fac-review-flagged", body: " 第二點要改 " });
    expect(r.json.ok).toBe(true);
    const w = t.writes();
    expect(w.map((c) => c.route)).toEqual([COMMENT_ROUTE, LABELS_ROUTE, REMOVE_ROUTE]);
    expect(w[0]!.params.body).toBe("第二點要改");
    expect(w[1]!.params.labels).toEqual(["fac-review-flagged"]);
    expect(w[2]!.params.name).toBe("fac-ready");
    expect(w.every((c) => c.params.issue_number === 112)).toBe(true);
  });

  it("body 沒帶、空字串或全空白：只換標籤", async () => {
    for (const extra of [{}, { body: "" }, { body: "  \n " }]) {
      const t = make();
      const r = await t.post("/api/tasks/112/step-back", { from: "fac-ready", to: "fac-review-flagged", ...extra });
      expect(r.json.ok).toBe(true);
      expect(t.writes().map((c) => c.route)).toEqual([LABELS_ROUTE, REMOVE_ROUTE]);
    }
  });

  it("留言失敗：回失敗，換標籤的呼叫次數是 0", async () => {
    const t = make({ failRoutes: [COMMENT_ROUTE] });
    const r = await t.post("/api/tasks/112/step-back", { from: "fac-ready", to: "fac-review-flagged", body: "x" });
    expect(r.json.ok).toBe(false);
    expect(t.writes().map((c) => c.route)).toEqual([COMMENT_ROUTE]);
  });

  it("body 不是字串：回失敗，不送", async () => {
    for (const body of [5, null, ["x"], { a: 1 }, true]) {
      const t = make();
      const r = await t.post("/api/tasks/112/step-back", { from: "fac-ready", to: "fac-review-flagged", body });
      expect(r.json.ok).toBe(false);
      expect(t.writes()).toHaveLength(0);
    }
  });

  it("有 body 但原有的檢查不過：不留言", async () => {
    const t = make();
    const r = await t.post("/api/tasks/112/step-back", { from: "fac-ready", to: "fac-triage", body: "x" });
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });
});

const ISSUE_ROUTE = "PATCH /repos/{owner}/{repo}/issues/{issue_number}";

describe("POST /api/tasks/:number/close 與 /retriage", () => {
  it("關掉：只 PATCH 路徑上那一筆，不動標籤", async () => {
    const t = make();
    const r = await t.post("/api/tasks/106/close", { seen: ["fac-wont-do"] });
    expect(r.json.ok).toBe(true);
    expect(t.writes().map((c) => c.route)).toEqual([ISSUE_ROUTE]);
    const { owner: _o, repo: _r, ...rest } = t.writes()[0]!.params;
    expect(rest).toEqual({ issue_number: 106, state: "closed", state_reason: "not_planned" });
  });

  it("送回分辨（有理由）：先留言，再貼 fac-triage、撕 fac-wont-do，都在這一筆", async () => {
    const t = make();
    const r = await t.post("/api/tasks/106/retriage", { seen: ["fac-wont-do"], reason: " 再看一次 " });
    expect(r.json.ok).toBe(true);
    const w = t.writes();
    expect(w.map((c) => c.route)).toEqual([COMMENT_ROUTE, LABELS_ROUTE, REMOVE_ROUTE]);
    expect(w[0]!.params.body).toBe("再看一次");
    expect(w[1]!.params.labels).toEqual(["fac-triage"]);
    expect(w[2]!.params.name).toBe("fac-wont-do");
    expect(w.every((c) => c.params.issue_number === 106)).toBe(true);
  });

  it("reason 全空白或沒附：沒有留言", async () => {
    for (const body of [{ seen: ["fac-wont-do"], reason: "  \n " }, { seen: ["fac-wont-do"] }]) {
      const t = make();
      expect((await t.post("/api/tasks/106/retriage", body)).json.ok).toBe(true);
      expect(t.writes().map((c) => c.route)).toEqual([LABELS_ROUTE, REMOVE_ROUTE]);
    }
  });

  it("留言失敗就不換標籤", async () => {
    const t = make({ failRoutes: [COMMENT_ROUTE] });
    const r = await t.post("/api/tasks/106/retriage", { seen: ["fac-wont-do"], reason: "x" });
    expect(r.json.ok).toBe(false);
    expect(t.writes().map((c) => c.route)).toEqual([COMMENT_ROUTE]);
  });

  it("seen 舊了回 STALE，不送", async () => {
    for (const path of ["close", "retriage"]) {
      const t = make();
      const r = await t.post(`/api/tasks/106/${path}`, { seen: ["fac-triage"] });
      expect(r.json).toEqual({ ok: false, error: "畫面上的狀態已經舊了，請重新整理" });
      expect(t.writes()).toHaveLength(0);
    }
  });

  it("任務不是 fac-wont-do：被拒，不送", async () => {
    for (const path of ["close", "retriage"]) {
      const t = make();
      const r = await t.post(`/api/tasks/102/${path}`, { seen: ["fac-ready"], reason: "x" });
      expect(r.json.ok).toBe(false);
      expect(t.writes()).toHaveLength(0);
    }
  });

  it("缺 seen 或編號不合法：被拒，不送", async () => {
    const t = make();
    expect((await t.post("/api/tasks/106/close", {})).json.ok).toBe(false);
    expect((await t.post("/api/tasks/abc/retriage", { seen: ["fac-wont-do"] })).json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("沒憑證：不呼叫 GitHub", async () => {
    const calls: string[] = [];
    const octokit: EventRequester = {
      request: async (route) => {
        calls.push(route);
        return { data: {} };
      },
    };
    const reader = createSeedSource(seedDir);
    const app = createApp({
      port: PORT,
      repo: "o/r",
      source: "seed",
      hasCredential: () => false,
      webRoot: "/nonexistent",
      reader,
      events: createEventContext({ octokit, owner: "o", repo: "r", reader, account: "seed-owner" }),
    });
    for (const path of ["close", "retriage"]) {
      const res = await app.request(`/api/tasks/106/${path}`, {
        method: "POST",
        body: JSON.stringify({ seen: ["fac-wont-do"] }),
        headers: { Host: HOST, Origin: ORIGIN, "Content-Type": "application/json" },
      });
      expect(((await res.json()) as { ok: boolean }).ok).toBe(false);
    }
    expect(calls).toEqual([]);
  });
});

describe("POST /api/pulls/:number/review", () => {
  it("送出的 review 是評論型", async () => {
    const t = make();
    const r = await t.post("/api/pulls/203/review", { body: "第三行再看一下" });
    expect(r.json.ok).toBe(true);
    expect(t.writes()).toHaveLength(1);
    expect(t.writes()[0]!.params.event).toBe("COMMENT");
    expect(t.writes()[0]!.params.pull_number).toBe(203);
  });

  it("請求帶 event 也被忽略", async () => {
    const t = make();
    await t.post("/api/pulls/203/review", { body: "x", event: "APPROVE" });
    expect(t.writes()[0]!.params.event).toBe("COMMENT");
  });

  it("內容空白不送", async () => {
    const t = make();
    expect((await t.post("/api/pulls/203/review", { body: " " })).json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });
});

describe("POST /api/pulls/:number/merge", () => {
  it("證據算數、head sha 對得上就合併", async () => {
    const t = make({ queueOff: true });
    const r = await t.post("/api/pulls/203/merge", { headSha: "3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f" });
    expect(r.json.ok).toBe(true);
    expect(t.writes()[0]!.route).toBe("PUT /repos/{owner}/{repo}/pulls/{pull_number}/merge");
  });

  it("證據 commit 過期的 PR 不合併", async () => {
    const t = make();
    const r = await t.post("/api/pulls/202/merge", { headSha: "2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e" });
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("沒給 head sha 不送", async () => {
    const t = make();
    expect((await t.post("/api/pulls/203/merge", {})).json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });
});

describe("路徑上的編號", () => {
  it("編號不是數字不送", async () => {
    const t = make();
    const r = await t.post("/api/tasks/abc/kind", { to: "fac-kind-bug", seen: [] });
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });
});
