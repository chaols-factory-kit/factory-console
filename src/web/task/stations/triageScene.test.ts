import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { screenName } from "../../../shared/check-note.ts";
import type { Task } from "../../../shared/model.ts";
import { parseWorkerText } from "../decide/WorkerText.ts";
import { decideLayout,sumTokens, triageScene, waitReason, WAIT_REASONS } from "./triageScene.ts";

const comment = (body: string, extra: Record<string, unknown> = {}) => ({
  body,
  at: "2026-01-01T00:00:00Z",
  station: "分辨",
  presumed: false,
  impersonated: false,
  ...extra,
});

function task(extra: Record<string, unknown> = {}, comments: unknown[] = []): Task {
  return {
    number: 7,
    title: "任務7",
    body: "要做的事",
    state: "open",
    status_labels: ["fac-triage"],
    kind_labels: [],
    line: {
      current: "分辨",
      stations: [{ station: "分辨", visited: true, current: true, skill: "", label_events: [], comments, dispatch: null, trace: null }],
      edges: [],
      waiting: [],
      unknown_labels: [],
    },
    label_events: [],
    place: { box: "分辨", state: "queued", since: null },
    pulls: [],
    ...extra,
  } as unknown as Task;
}

describe("decideLayout：待裁決任務頁用不用新排版", () => {
  const ask = "<!-- fac-station: dispatch -->\n## 要廠主決定\n\n標題\n\n### 問題 1：選哪個\n| 選項 | 做法 |\n|---|---|\n| A | 甲 |\n";
  const dispatched = (body: string) => comment(body, { station: "實作" });

  it("待裁決、不是先放著、挑得到派工那一則：用新排版", () => {
    const t = task({ status_labels: ["fac-needs-decision"] }, [dispatched(ask)]);
    expect(decideLayout(t)).toBe(true);
  });

  it("挑不到派工那一則：不用", () => {
    const t = task({ status_labels: ["fac-needs-decision"] }, [dispatched("<!-- fac-station: verify -->\n## 證據\n")]);
    expect(decideLayout(t)).toBe(false);
    expect(decideLayout(task({ status_labels: ["fac-needs-decision"] }, []))).toBe(false);
  });

  it("先放著：不用", () => {
    const t = task({ status_labels: ["fac-needs-decision"], body: "先放著，等廠主說開始。" }, [dispatched(ask)]);
    expect(decideLayout(t)).toBe(false);
  });

  it("待核准規格、看風險說明、看證據、待補充：不用", () => {
    for (const label of ["fac-needs-spec", "fac-review-flagged", "fac-review-clean", "fac-evidence", "fac-needs-info"]) {
      expect(decideLayout(task({ status_labels: [label] }, [dispatched(ask)]))).toBe(false);
    }
  });

  it("標籤不只一個：不用", () => {
    const t = task({ status_labels: ["fac-needs-decision", "fac-ready"] }, [dispatched(ask)]);
    expect(decideLayout(t)).toBe(false);
  });
});

describe("triageScene", () => {
  it("先放著：待裁決而且內文第一行是先放著", () => {
    const t = task({ status_labels: ["fac-needs-decision"], body: "先放著，等廠主說開始。\n\n內文", place: { box: "待裁決", state: "waiting", since: null } });
    expect(triageScene(t, null).scene).toBe("parked");
  });

  it("待裁決：第一行不是先放著", () => {
    const t = task({ status_labels: ["fac-needs-decision"], place: { box: "待裁決", state: "waiting", since: null } });
    expect(triageScene(t, null).scene).toBe("deciding");
  });

  it("待補充", () => {
    const t = task({ status_labels: ["fac-needs-info"], place: { box: "待補充", state: "waiting", since: null } });
    expect(triageScene(t, null).scene).toBe("asking");
  });

  it("正在跑：在分辨站而且 running", () => {
    expect(triageScene(task({ place: { box: "分辨", state: "running", since: null } }), null).scene).toBe("running");
  });

  it("工人失敗：等待檔的代號是 worker-failed", () => {
    const t = task({ waiting_note: { code: "worker-failed", human: true, reason: "" } });
    expect(triageScene(t, null).scene).toBe("failed");
  });

  it("工人失敗：最新一輪的結果是失敗", () => {
    expect(triageScene(task(), { outcome: "failure" }).scene).toBe("failed");
  });

  it("待派工：在分辨站、沒在跑、上一輪沒失敗", () => {
    expect(triageScene(task(), null).scene).toBe("waiting");
    expect(triageScene(task(), { outcome: "success" }).scene).toBe("waiting");
  });

  it("有結果：不在分辨站，最新一則路線說明，以前的新的在前", () => {
    const t = task(
      { place: { box: "實作", state: "running", since: null }, status_labels: ["fac-ready"] },
      [comment("路線：fac-needs-spec\n第一版"), comment("路線：fac-ready\n第二版")],
    );
    const r = triageScene(t, null);
    expect(r.scene).toBe("result");
    expect(r.latest?.body).toContain("第二版");
    expect(r.previous.map((c) => c.body)).toEqual(["路線：fac-needs-spec\n第一版"]);
  });

  it("有結果：已關掉的任務", () => {
    const t = task({ place: null, state: "closed", status_labels: [] }, [comment("路線：fac-wont-do\n不做")]);
    // 狀態標籤 0 個，是不正常；底下照常判成有結果
    const r = triageScene(t, null);
    expect(r.scene).toBe("abnormal");
    expect(r.under).toBe("result");
    expect(triageScene({ ...t, status_labels: ["fac-wont-do"] } as Task, null).scene).toBe("result");
  });

  it("第二輪以上：照待派工、正在跑、工人失敗顯示，上一輪的路線說明帶出來", () => {
    const comments = [comment("路線：fac-needs-info\n上一輪"), comment("冒充", { impersonated: true }), comment("問題？")];
    const waiting = triageScene(task({}, comments), null);
    expect(waiting.scene).toBe("waiting");
    expect(waiting.latest).toBeNull();
    expect(waiting.previous.map((c) => c.body)).toEqual(["路線：fac-needs-info\n上一輪"]);
    const running = triageScene(task({ place: { box: "分辨", state: "running", since: null } }, comments), null);
    expect(running.scene).toBe("running");
    expect(running.previous).toHaveLength(1);
    const failed = triageScene(task({}, comments), { outcome: "failure" });
    expect(failed.scene).toBe("failed");
    expect(failed.previous).toHaveLength(1);
  });

  it("不正常：狀態標籤 0 個或兩個以上，下面照常判", () => {
    const none = triageScene(task({ status_labels: [] }), null);
    expect(none.scene).toBe("abnormal");
    expect(none.under).toBe("waiting");
    const two = triageScene(task({ status_labels: ["fac-triage", "fac-ready"], place: { box: "分辨", state: "running", since: null } }), null);
    expect(two.scene).toBe("abnormal");
    expect(two.under).toBe("running");
  });
});

describe("sumTokens", () => {
  const step = (tokens: unknown) => ({ calls: [], tokens, cost_usd: null, cost_approx: true }) as never;
  it("四種加起來，null 的步驟跳過", () => {
    const t = { input: 1, output: 2, cache_read: 3, cache_creation: 4 };
    expect(sumTokens({ steps: [step(t), step(null), step(t)] })).toBe(20);
  });
  it("全部都是 null 或沒有步驟：null", () => {
    expect(sumTokens({ steps: [step(null)] })).toBeNull();
    expect(sumTokens({ steps: [] })).toBeNull();
  });
});

describe("waitReason", () => {
  it("代號對短句；不認得、沒有等待檔都是 null", () => {
    expect(waitReason(task({ waiting_note: { code: "slots-full", human: false, reason: "x" } }))).toBe("並行的位子滿了");
    expect(waitReason(task({ waiting_note: { code: "blocked-by", human: false, reason: "x" } }))).toBe("等待 blocked-by 的任務合併");
    expect(waitReason(task({ waiting_note: { code: "children", human: false, reason: "x" } }))).toBe("等待子任務");
    expect(waitReason(task({ waiting_note: { code: "no-such-code", human: false, reason: "x" } }))).toBeNull();
    expect(waitReason(task())).toBeNull();
  });

  it("初始資料的 decide-partial（#9191）：挑得到提問，用新排版，工人的字認不出", () => {
    const seed = JSON.parse(readFileSync("seed/issues/9191.json", "utf8")) as { number: number; timeline: { type: string; body?: string }[] };
    const body = seed.timeline.find((e) => e.type === "commented")?.body ?? "";
    const t = task({ status_labels: ["fac-needs-decision"] }, [comment(body)]);
    expect(decideLayout(t)).toBe(true);
    expect(parseWorkerText(body)).toBeNull();
  });

  it("跟 dispatch.py 的 WAIT_CODES 一模一樣，只把名稱換成畫面上的", () => {
    const src = readFileSync(".factory/dispatch.py", "utf8");
    const block = src.slice(src.indexOf("WAIT_CODES = {"), src.indexOf("}\n", src.indexOf("WAIT_CODES = {")));
    const parsed: Record<string, string> = {};
    for (const m of block.matchAll(/^\s*"([a-z-]+)": \((?:True|False), "([^"]*)"\),?$/gm)) {
      if (!(m[2] as string).includes("等廠主")) parsed[m[1] as string] = screenName(m[2] as string);
    }
    expect(Object.keys(parsed).length).toBeGreaterThan(30);
    expect(WAIT_REASONS).toEqual(parsed);
  });
});
