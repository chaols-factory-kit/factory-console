import { describe, expect, it } from "vitest";
import { taskHandling, type Handling, type HandlingCtx } from "./handling.ts";
import type { GateSettings, Task } from "./model.ts";
import { waitingLine, waitingTitle } from "./waitingLine.ts";

const settings = {
  status: "ok",
  gates: [],
  presets: [],
  cells: { requirements: "auto", design: "auto", tasks: "auto", review: "auto", verify: "auto" },
  reviewed_label: "fac-gate-reviewed",
} as unknown as GateSettings;
const ctx: HandlingCtx = { settings, parent: () => null };

function task(labels: string[], code?: string, o: { human?: boolean; reason?: string; cause?: string } = {}): Task {
  return {
    number: 1,
    title: "t",
    state: "open",
    status_labels: labels,
    gate_labels: [],
    place: { box: "驗證", state: "waiting", since: "2026-01-01T00:00:00Z" },
    severity: { level: "normal", labels: ["fac-sev-normal"], conflict: false },
    line: { waiting: [], waiting_items: [{ cell: "verify" }] },
    ...(code === undefined ? {} : { waiting_note: { code, human: o.human ?? false, reason: o.reason ?? "", ...(o.cause === undefined ? {} : { cause: o.cause }) } }),
  } as unknown as Task;
}

const line = (t: Task): string | null => waitingLine(t, taskHandling(t, ctx));

describe("停下來的三個代號與被砍掉", () => {
  it.each(["worker-stopped", "advanced-stuck"])("%s 任何標籤都是 owner", (code) => {
    for (const l of ["fac-ready", "fac-in-pr", "fac-review-clean", "fac-evidence"]) {
      expect(taskHandling(task([l], code), ctx)).toBe("owner");
    }
  });
  it("第三行各寫各的", () => {
    expect(line(task(["fac-ready"], "worker-stopped"))).toBe("工人停了，看最後的輸出");
    expect(line(task(["fac-ready"], "advanced-stuck"))).toBe("標籤沒變，看執行紀錄");
  });
  it("被砍掉：標籤只有待裁決、最新派工留言含片語，第三行寫被砍掉", () => {
    const t = task(["fac-needs-decision"]);
    (t.line as unknown as { stations: unknown[] }).stations = [
      {
        station: "實作",
        comments: [{ body: "<!-- fac-station: dispatch -->\n派工：工人連續 3 次跑到一半被砍掉。", at: "2026-12-24T10:00:00Z" }],
      },
    ];
    expect(line(t)).toBe("連續被砍掉，先看這台機器");
  });
  it("一般待裁決沒有第三行", () => {
    expect(line(task(["fac-needs-decision"]))).toBeNull();
  });
});

describe("taskHandling：waiting_note 三條改判 owner", () => {
  it("worker-failed 任何標籤都是 owner", () => {
    for (const l of ["fac-ready", "fac-in-pr", "fac-review-clean", "fac-evidence"]) {
      expect(taskHandling(task([l], "worker-failed"), ctx)).toBe("owner");
    }
  });
  it.each(["pr-missing", "held"])("fac-evidence 加 %s 是 owner", (c) => {
    expect(taskHandling(task(["fac-evidence"], c), ctx)).toBe("owner");
  });
  it("pr-missing 在別的標籤不改判", () => {
    expect(taskHandling(task(["fac-in-pr"], "pr-missing"), ctx)).toBe("auto");
  });
  it("human: true 是 owner", () => {
    expect(taskHandling(task(["fac-in-pr"], "whatever", { human: true }), ctx)).toBe("owner");
  });
  it("其他代號與沒有 waiting_note 照舊", () => {
    expect(taskHandling(task(["fac-evidence"], "ci-running"), ctx)).toBe("auto");
    expect(taskHandling(task(["fac-evidence"]), ctx)).toBe("auto");
  });
  it("停手排在前面，先放著不被改判", () => {
    const parked = { ...task(["fac-needs-decision"], "worker-failed"), body: "先放著，等廠主說開始。" } as Task;
    expect(taskHandling(parked, ctx)).toBe("parked");
  });
});

describe("waitingLine：合併之後（Place.ship）", () => {
  const shipped = (ship: "waiting" | "running" | "failed", t: Task): Task =>
    ({ ...t, place: { box: "上線", state: "queued", since: null, ship } }) as Task;
  const stoppedMerged = (t: Task): Task => ({ ...t, dispatch_stopped: { at: "2026-01-02T00:00:00Z", reason: "派工停手", merged_at: "2026-01-03T00:00:00Z" } }) as Task;

  it.each(["waiting", "running"] as const)("%s 沒有第三行，停手過、代號 merged 都一樣", (ship) => {
    expect(waitingLine(shipped(ship, task(["fac-evidence"], "merged")), "auto")).toBeNull();
    expect(waitingLine(shipped(ship, stoppedMerged(task(["fac-evidence"]))), "auto")).toBeNull();
    expect(waitingLine(shipped(ship, task(["fac-evidence"], "worker-failed")), "owner")).toBeNull();
  });
  it.each(["worker-failed", "station-full", "main-diverged"])("failed 不論代號是 %s 都寫上線沒成功", (code) => {
    expect(waitingLine(shipped("failed", task(["fac-evidence"], code)), "owner")).toBe("上線沒成功，看留言");
  });
  it("準備上線那一行不再出現", () => {
    expect(line(stoppedMerged(task(["fac-evidence"], "merged")))).toBeNull();
    expect(line(stoppedMerged(task(["fac-evidence"])))).toBeNull();
    expect(line(task(["fac-evidence"], "main-checkout-busy"))).toBeNull();
  });
});

describe("waitingLine：design 6.2 表", () => {
  it("工人失敗", () => {
    expect(line(task(["fac-in-pr"], "worker-failed"))).toBe("工人失敗，看留言");
  });
  it("PR 不見了", () => {
    expect(line(task(["fac-evidence"], "pr-missing"))).toBe("PR 不見了，看要重做還是關掉");
  });
  it.each([
    ["major", "重大，親自決定"],
    ["mismatch", "兩次新版畫面不同，看差異"],
    ["mismatch-no-diff", "兩次新版畫面不同，看差異"],
    ["queue-kicked", "合併沒成功，看留言"],
    ["merge-failed", "合併沒成功，看留言"],
    ["ci-red", "退回過但沒修好，看留言"],
    ["conflict", "退回過但沒修好，看留言"],
    ["risk-stale", "說明或證據不能用，要重跑"],
    ["evidence-stale", "說明或證據不能用，要重跑"],
    ["risk-no-level", "說明或證據不能用，要重跑"],
    ["ci-not-green", "派工停下來了，看留言"],
    ["other", "派工停下來了，看留言"],
    ["不認得", "派工停下來了，看留言"],
  ])("held 的 cause %s 對到表上那一句", (cause, text) => {
    expect(line(task(["fac-evidence"], "held", { cause }))).toBe(text);
  });
  it("held 沒有 cause 是派工停下來了", () => {
    expect(line(task(["fac-evidence"], "held"))).toBe("派工停下來了，看留言");
  });
  it("改掉 reason，第三行不變", () => {
    const a = line(task(["fac-evidence"], "held", { cause: "mismatch", reason: "甲" }));
    const b = line(task(["fac-evidence"], "held", { cause: "mismatch", reason: "乙乙乙" }));
    expect(a).toBe(b);
  });
  it("fac-needs-spec 的 spec-hold 是親自決定，寫規格有問題", () => {
    const t = task(["fac-needs-spec"], "held", { cause: "spec-hold" });
    expect(taskHandling(t, ctx)).toBe("owner");
    expect(line(t)).toBe("規格有問題要你回答");
  });
  it("fac-needs-spec 的 held 不是 spec-hold 回 null", () => {
    expect(line(task(["fac-needs-spec"], "held", { cause: "other" }))).toBeNull();
  });
  it("verify-rerun 在自動，寫重跑驗證中", () => {
    const t = task(["fac-evidence"], "verify-rerun");
    expect(taskHandling(t, ctx)).toBe("auto");
    expect(line(t)).toBe("重跑驗證中");
  });
  it("waitingTitle：有第三行而且 reason 不是空字串才回 reason", () => {
    const t = task(["fac-evidence"], "held", { cause: "mismatch", reason: "完整理由" });
    expect(waitingTitle(t, "owner")).toBe("完整理由");
    expect(waitingTitle(task(["fac-evidence"], "held", { cause: "mismatch", reason: "" }), "owner")).toBeUndefined();
    expect(waitingTitle(task(["fac-evidence"], "nope", { reason: "x" }), "owner")).toBeUndefined();
  });
  it("自動三種", () => {
    expect(line(task(["fac-review-flagged"], "slots-full"))).toBe("工人忙線");
    expect(line(task(["fac-evidence"], "ci-running"))).toBe("CI 進行中");
    expect(line(task(["fac-evidence"], "mergeable-pending"))).toBe("GitHub 檢查衝突中");
  });
  it("代號不在表回 null", () => {
    expect(line(task(["fac-evidence"], "nope"))).toBeNull();
    expect(line(task(["fac-in-pr"], "ci-running"))).toBeNull();
  });
  it("human: true 而代號不在表，沒有第三行", () => {
    expect(line(task(["fac-in-pr"], "nope", { human: true }))).toBeNull();
  });
  it("沒有 waiting_note 回 null", () => {
    expect(line(task(["fac-evidence"]))).toBeNull();
  });
  it("已標合併中回 null", () => {
    const t = { ...task(["fac-evidence"], "ci-running"), pulls: [{ state: "open", queue: { position: 1 } }] } as unknown as Task;
    expect(waitingLine(t, "auto")).toBeNull();
  });
  it("parked 回 null", () => {
    expect(waitingLine(task(["fac-evidence"], "ci-running"), "parked" as Handling)).toBeNull();
  });
});
