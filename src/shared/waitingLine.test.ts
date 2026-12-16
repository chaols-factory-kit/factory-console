import { describe, expect, it } from "vitest";
import { taskHandling, type Handling, type HandlingCtx } from "./handling.ts";
import type { GateSettings, Task } from "./model.ts";
import { waitingLine } from "./waitingLine.ts";

const settings = {
  status: "ok",
  gates: [],
  presets: [],
  cells: { requirements: "auto", design: "auto", tasks: "auto", review: "auto", verify: "auto" },
  reviewed_label: "fac-gate-reviewed",
} as unknown as GateSettings;
const ctx: HandlingCtx = { settings, parent: () => null };

function task(labels: string[], code?: string, o: { human?: boolean; reason?: string } = {}): Task {
  return {
    number: 1,
    title: "t",
    state: "open",
    status_labels: labels,
    gate_labels: [],
    place: { box: "驗證", state: "waiting", since: "2026-01-01T00:00:00Z" },
    severity: { level: "normal", labels: ["fac-sev-normal"], conflict: false },
    line: { waiting: [], waiting_items: [{ cell: "verify" }] },
    ...(code === undefined ? {} : { waiting_note: { code, human: o.human ?? false, reason: o.reason ?? "" } }),
  } as unknown as Task;
}

const line = (t: Task): string | null => waitingLine(t, taskHandling(t, ctx));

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

describe("waitingLine：design 6.2 表", () => {
  it("工人失敗", () => {
    expect(line(task(["fac-in-pr"], "worker-failed"))).toBe("工人失敗，看留言");
  });
  it("PR 不見了", () => {
    expect(line(task(["fac-evidence"], "pr-missing"))).toBe("PR 不見了，看要重做還是關掉");
  });
  it("held 用 reason，空的回 null", () => {
    expect(line(task(["fac-evidence"], "held", { reason: "兩次比對不一致" }))).toBe("兩次比對不一致");
    expect(line(task(["fac-evidence"], "held", { reason: "" }))).toBeNull();
  });
  it("自動四種", () => {
    expect(line(task(["fac-review-flagged"], "slots-full"))).toBe("工人忙線");
    expect(line(task(["fac-evidence"], "ci-running"))).toBe("CI 進行中");
    expect(line(task(["fac-evidence"], "mergeable-pending"))).toBe("GitHub 檢查衝突中");
    expect(line(task(["fac-evidence"], "merged"))).toBe("準備上線");
    expect(line(task(["fac-evidence"], "main-checkout-busy"))).toBe("準備上線");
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
