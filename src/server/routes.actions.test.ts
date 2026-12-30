import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { MAX_BODY_BYTES } from "../shared/annotate.ts";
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

// 假 Octokit 讀到的標籤。照 seed/issues/。
const LABELS: Record<number, string[]> = {
  101: ["fac-triage", "fac-kind-feature"],
  102: ["fac-ready", "fac-kind-copy"],
  104: ["fac-needs-info", "fac-kind-bug"],
  105: ["fac-needs-decision", "fac-kind-chore"],
  106: ["fac-wont-do", "fac-kind-feature"],
  108: ["fac-review-clean", "fac-kind-feature"],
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

function make(
  opts: { failRoutes?: string[]; queueOff?: boolean; queueUnreadable?: boolean; t105?: Override105; labels105?: string[] } = {},
) {
  const calls: { route: string; params: Record<string, unknown> }[] = [];
  const octokit: EventRequester = {
    request: async (route, params = {}) => {
      calls.push({ route, params });
      if (opts.failRoutes?.includes(route)) throw Object.assign(new Error("GitHub 說不行"), { status: 422 });
      // 證據標示圖的 commit 要讀預設分支與 feedback 分支。feedback 分支一律當作不存在。
      if (route === "GET /repos/{owner}/{repo}") return { data: { default_branch: "main" } };
      if (route === "GET /repos/{owner}/{repo}/branches/main") return { data: { commit: { sha: "d1" } } };
      if (route.startsWith("GET /repos/{owner}/{repo}/branches/feedback/")) {
        throw Object.assign(new Error("Not Found"), { status: 404 });
      }
      if (route === "GET /repos/{owner}/{repo}/git/commits/{commit_sha}") return { data: { tree: { sha: "t0" } } };
      if (route === "POST /repos/{owner}/{repo}/git/blobs") return { data: { sha: "b" } };
      if (route === "POST /repos/{owner}/{repo}/git/trees") return { data: { sha: "t1" } };
      if (route === "POST /repos/{owner}/{repo}/git/commits") return { data: { sha: "c1", html_url: "https://example.test/c" } };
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
  const base = opts.queueOff
    ? { ...seedReader, getMergeQueue: async () => ({ status: "off" as const }) }
    : opts.queueUnreadable
      ? { ...seedReader, getMergeQueue: async () => ({ status: "unreadable" as const, reason: "讀不到" }) }
      : seedReader;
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
  const post = async (path: string, body: unknown, headers: Record<string, string> = {}) => {
    const res = await app.request(path, {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
      headers: { Host: HOST, Origin: ORIGIN, "Content-Type": "application/json", ...headers },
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

  it("fac-needs-info 的任務可以送回 fac-triage（送回分辨），只換標籤、不留言", async () => {
    const t = make();
    const r = await t.post("/api/tasks/104/status", { to: "fac-triage", seen: ["fac-needs-info"] });
    expect(r.json.ok).toBe(true);
    expect(t.writes().map((c) => c.route)).toEqual([LABELS_ROUTE, REMOVE_ROUTE]);
    expect(t.writes()[0]!.params.labels).toEqual(["fac-triage"]);
    expect(t.writes()[1]!.params.name).toBe("fac-needs-info");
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

  it("驗證（fac-evidence）退回換成 fac-ready，不管上一個標籤是什麼", async () => {
    const t = make();
    const r = await t.post("/api/tasks/110/step-back", { from: "fac-evidence", to: "fac-ready" });
    expect(r.json.ok).toBe(true);
    expect(t.writes()[0]!.params.labels).toEqual(["fac-ready"]);
    expect(t.writes()[1]!.params.name).toBe("fac-evidence");
  });

  it("審查（fac-review-clean）退回換成 fac-ready", async () => {
    const t = make();
    const r = await t.post("/api/tasks/401/step-back", { from: "fac-review-clean", to: "fac-ready" });
    expect(r.json.ok).toBe(true);
    expect(t.writes()[0]!.params.labels).toEqual(["fac-ready"]);
    expect(t.writes()[1]!.params.name).toBe("fac-review-clean");
  });

  it("驗證、審查的退回，to 兩個都不是時寫入次數是 0", async () => {
    const t = make();
    const r = await t.post("/api/tasks/110/step-back", { from: "fac-evidence", to: "fac-needs-spec" });
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  it("關掉的任務不退回", async () => {
    const t = make();
    expect((await t.post("/api/tasks/113/step-back", { from: "fac-ready", to: "fac-triage" })).json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  // #9841 的 PR 已經合併（specs/merged-awaiting-ship/design.md 第 6 節 C）。
  it("PR 已經合併的任務不退回：說明已經合併，不 commit 圖、不留言、不換標籤", async () => {
    const t = make();
    const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(8, 1)]);
    const r = await t.post("/api/tasks/9841/step-back", {
      from: "fac-evidence",
      to: "fac-ready",
      body: "這一段要改",
      images: [{ name: "annot-1.png", data: png.toString("base64") }],
      images_dir: "20261220-101500",
    });
    expect(r.json.ok).toBe(false);
    expect(r.json.error).toContain("已經合併");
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

// 驗證退回帶標示圖（media-annotate 第 2 塊）。
describe("POST /api/tasks/:number/step-back 帶 images", () => {
  const PNG_HEAD = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const png = (extra = 8) => Buffer.concat([PNG_HEAD, Buffer.alloc(extra, 1)]);
  const img = (name: string, buf: Buffer = png()) => ({ name, data: buf.toString("base64") });
  const DIR = "20261220-101500";
  const BLOB_ROUTE = "POST /repos/{owner}/{repo}/git/blobs";
  const COMMIT_ROUTE = "POST /repos/{owner}/{repo}/git/commits";
  const MKREF_ROUTE = "POST /repos/{owner}/{repo}/git/refs";
  const PATCH_REF_ROUTE = "PATCH /repos/{owner}/{repo}/git/refs/{ref}";
  const base = { from: "fac-ready", to: "fac-review-flagged", body: "框住的地方有問題", images_dir: DIR };
  const go = (t: ReturnType<typeof make>, extra: Record<string, unknown>, issue = 112) =>
    t.post(`/api/tasks/${issue}/step-back`, { ...base, ...extra });

  it("順序是 commit、留言、換標籤", async () => {
    const t = make();
    const r = await go(t, { images: [img("annot-1.png"), img("annot-1-end.png")] });
    expect(r.json.ok).toBe(true);
    expect(t.writes().map((c) => c.route)).toEqual([
      MKREF_ROUTE,
      BLOB_ROUTE,
      BLOB_ROUTE,
      "POST /repos/{owner}/{repo}/git/trees",
      COMMIT_ROUTE,
      PATCH_REF_ROUTE,
      COMMENT_ROUTE,
      LABELS_ROUTE,
      REMOVE_ROUTE,
    ]);
  });

  it("寫入的分支是 feedback/<路徑上的任務編號>，檔案路徑也帶那個編號", async () => {
    const t = make();
    await go(t, { images: [img("annot-1.png")] });
    expect(t.writes().find((c) => c.route === MKREF_ROUTE)!.params.ref).toBe("refs/heads/feedback/112");
    expect(t.writes().find((c) => c.route === PATCH_REF_ROUTE)!.params).toMatchObject({ ref: "heads/feedback/112", force: false });
    const tree = t.writes().find((c) => c.route === "POST /repos/{owner}/{repo}/git/trees")!;
    expect((tree.params.tree as { path: string }[]).map((x) => x.path)).toEqual([`feedback/112/${DIR}/annot-1.png`]);
  });

  it("請求自己帶分支或路徑欄位也不看", async () => {
    const t = make();
    await go(t, { images: [img("annot-1.png")], branch: "main", ref: "heads/main", dir: "x", issue: 999 });
    for (const c of t.writes()) {
      expect(JSON.stringify(c.params)).not.toContain("heads/main");
      expect(JSON.stringify(c.params)).not.toContain("999");
    }
  });

  it("commit 失敗：沒有留言、沒有換標籤", async () => {
    const t = make({ failRoutes: [COMMIT_ROUTE] });
    const r = await go(t, { images: [img("annot-1.png")] });
    expect(r.json.ok).toBe(false);
    const routes = t.writes().map((c) => c.route);
    expect(routes).not.toContain(COMMENT_ROUTE);
    expect(routes).not.toContain(LABELS_ROUTE);
    expect(routes).not.toContain(REMOVE_ROUTE);
  });

  it("留言失敗：沒有換標籤，訊息寫圖已經 commit", async () => {
    const t = make({ failRoutes: [COMMENT_ROUTE] });
    const r = await go(t, { images: [img("annot-1.png")] });
    expect(r.json.ok).toBe(false);
    expect(r.json.error).toMatch(/圖已 commit/);
    expect(r.json.error).toMatch(/GitHub 說不行/);
    const routes = t.writes().map((c) => c.route);
    expect(routes).toContain(PATCH_REF_ROUTE);
    expect(routes).not.toContain(LABELS_ROUTE);
    expect(routes).not.toContain(REMOVE_ROUTE);
  });

  it("沒帶 images、或 images 是空清單：行為與現在一樣", async () => {
    for (const extra of [{}, { images: [] }]) {
      const t = make();
      const r = await t.post("/api/tasks/112/step-back", { from: "fac-ready", to: "fac-review-flagged", body: "x", ...extra });
      expect(r.json.ok).toBe(true);
      expect(t.writes().map((c) => c.route)).toEqual([COMMENT_ROUTE, LABELS_ROUTE, REMOVE_ROUTE]);
    }
  });

  const rejected = (why: string, extra: () => Record<string, unknown>) =>
    it(`整個被拒、什麼都沒寫：${why}`, async () => {
      const t = make();
      const r = await go(t, extra());
      expect(r.json.ok).toBe(false);
      expect(t.writes()).toHaveLength(0);
    });

  rejected("檔名不合", () => ({ images: [img("shot.png")] }));
  rejected("檔名帶路徑", () => ({ images: [img("../annot-1.png")] }));
  rejected("其中一張檔名不合", () => ({ images: [img("annot-1.png"), img("evil.png")] }));
  rejected("檔名重複", () => ({ images: [img("annot-1.png"), img("annot-1.png")] }));
  rejected("檔頭不是 PNG", () => ({ images: [img("annot-1.png", Buffer.from("GIF89a-not-png-xxxx"))] }));
  rejected("是 SVG", () => ({ images: [img("annot-1.png", Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>"))] }));
  rejected("超過 5 MB", () => ({ images: [img("annot-1.png", png(5 * 1024 * 1024))] }));
  rejected("超過 40 張", () => ({ images: Array.from({ length: 41 }, (_, i) => img(`annot-${i + 1}.png`)) }));
  rejected("images 不是清單", () => ({ images: "annot-1.png" }));
  rejected("某一張不是物件", () => ({ images: [5] }));
  rejected("不是合法的 base64", () => ({ images: [{ name: "annot-1.png", data: "!!!not base64" }] }));
  rejected("有圖沒字（沒帶 body）", () => ({ images: [img("annot-1.png")], body: undefined }));
  rejected("有圖沒字（全空白）", () => ({ images: [img("annot-1.png")], body: "  \n " }));
  rejected("沒有時間資料夾", () => ({ images: [img("annot-1.png")], images_dir: undefined }));
  rejected("時間資料夾不合", () => ({ images: [img("annot-1.png")], images_dir: "../../x" }));

  it("剛好 40 張、剛好 5 MB 收得進來", async () => {
    const t = make();
    const r = await go(t, { images: [img("annot-1.png", png(5 * 1024 * 1024 - 8))] });
    expect(r.json.ok).toBe(true);
    const t2 = make();
    const r2 = await go(t2, { images: Array.from({ length: 40 }, (_, i) => img(`annot-${i + 1}.png`)) });
    expect(r2.json.ok).toBe(true);
    expect(t2.writes().filter((c) => c.route === BLOB_ROUTE)).toHaveLength(40);
  });

  it("帶圖但原有的檢查不過：什麼都沒寫", async () => {
    const t = make();
    const r = await t.post("/api/tasks/112/step-back", { ...base, to: "fac-triage", images: [img("annot-1.png")] });
    expect(r.json.ok).toBe(false);
    expect(t.writes()).toHaveLength(0);
  });

  // 請求大小的上限：實測。上限是 60 MB（MAX_BODY_BYTES），step-back 與 annotate 同一個。
  describe("請求大小", () => {
    it("宣告的 content-length 超過上限：413，什麼都沒寫", async () => {
      const t = make();
      const r = await t.post("/api/tasks/112/step-back", "{}", { "Content-Length": String(MAX_BODY_BYTES + 1) });
      expect(r.status).toBe(413);
      expect(r.json.ok).toBe(false);
      expect(t.writes()).toHaveLength(0);
    });

    it("實際內容超過上限（沒宣告）：413，什麼都沒寫", async () => {
      const t = make();
      const r = await t.post("/api/tasks/112/step-back", JSON.stringify({ ...base, pad: "a".repeat(MAX_BODY_BYTES + 1) }));
      expect(r.status).toBe(413);
      expect(t.writes()).toHaveLength(0);
    });

    it("40 張各約 1 MB 的標示圖（約 56 MB 的請求）在上限內，收得進來", async () => {
      const t = make();
      const one = png(1024 * 1024 - 8);
      const body = JSON.stringify({ ...base, images: Array.from({ length: 40 }, (_, i) => img(`annot-${i + 1}.png`, one)) });
      expect(Buffer.byteLength(body)).toBeLessThan(MAX_BODY_BYTES);
      expect(Buffer.byteLength(body)).toBeGreaterThan(MAX_BODY_BYTES * 0.85);
      const r = await t.post("/api/tasks/112/step-back", body);
      expect(r.json.ok).toBe(true);
    });

    it("40 張各接近 5 MB 的理論上限超過請求上限：413", async () => {
      const t = make();
      const big = png(4 * 1024 * 1024);
      const body = JSON.stringify({ ...base, images: Array.from({ length: 40 }, (_, i) => img(`annot-${i + 1}.png`, big)) });
      expect(Buffer.byteLength(body)).toBeGreaterThan(MAX_BODY_BYTES);
      const r = await t.post("/api/tasks/112/step-back", body);
      expect(r.status).toBe(413);
      expect(t.writes()).toHaveLength(0);
    });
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

// merging-line 子任務 2：送出前擋下。預覽資料裡 #108 的 PR 202 排在合併佇列裡。
describe("PR 已經在合併佇列裡", () => {
  const IN_QUEUE = { ok: false, error: "這個 PR 已經在合併佇列裡", in_queue: true };
  const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(8, 1)]);

  it("退回：回 in_queue，不 commit 圖、不留言、不換標籤", async () => {
    const t = make();
    const r = await t.post("/api/tasks/108/step-back", {
      from: "fac-review-clean",
      to: "fac-ready",
      body: "這一段要改",
      images: [{ name: "annot-1.png", data: png.toString("base64") }],
      images_dir: "20261220-101500",
    });
    expect(r.json).toEqual(IN_QUEUE);
    expect(t.writes()).toHaveLength(0);
  });

  it("合併：回 in_queue，寫入 0 次", async () => {
    const t = make();
    const r = await t.post("/api/pulls/202/merge", { headSha: "2b3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e" });
    expect(r.json).toEqual(IN_QUEUE);
    expect(t.writes()).toHaveLength(0);
  });

  it("佇列讀不到：退回照送", async () => {
    const t = make({ queueUnreadable: true });
    const r = await t.post("/api/tasks/108/step-back", { from: "fac-review-clean", to: "fac-ready" });
    expect(r.json.ok).toBe(true);
    expect(t.writes().map((c) => c.route)).toEqual([LABELS_ROUTE, REMOVE_ROUTE]);
  });

  it("佇列讀不到：合併照舊不送", async () => {
    const t = make({ queueUnreadable: true });
    const r = await t.post("/api/pulls/203/merge", { headSha: "3c4d5e6f708192a3b4c5d6e7f8091a2b3c4d5e6f" });
    expect(r.json).toEqual({ ok: false, error: "讀不到合併佇列，不送：讀不到" });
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
    // PR 202 在預覽資料裡排在佇列中，會先被佇列擋掉。這一條要看的是證據。
    const t = make({ queueOff: true });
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
