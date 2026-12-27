import { describe, expect, it } from "vitest";
import { arrivals, pendingGates, type PendingGate } from "./gate-notify.ts";
import type { HandlingCtx } from "./handling.ts";
import type { GateSettings, Task } from "./model.ts";

function task(number: number, labels: string[], opts: { state?: "open" | "closed"; title?: string } = {}): Task {
  return {
    number,
    title: opts.title ?? `任務 ${number}`,
    state: opts.state ?? "open",
    status_labels: labels,
  } as Task;
}

describe("pendingGates", () => {
  it("fac-needs-spec 落在規格關卡", () => {
    expect(pendingGates([task(1, ["fac-needs-spec"])])).toEqual([
      { number: 1, title: "任務 1", gate: "規格關卡", key: "1:規格關卡", handling: "owner" },
    ]);
  });

  describe("auto", () => {
    const settings = {
      status: "ok",
      gates: [],
      presets: [],
      cells: { requirements: "stop", design: "auto", tasks: "stop", review: "auto", verify: "auto" },
      reviewed_label: "fac-gate-reviewed",
    } as unknown as GateSettings;
    const ctx: HandlingCtx = { settings, parent: () => null };
    const autoTask = (n: number, labels: string[]): Task =>
      ({
        ...task(n, labels),
        gate_labels: [],
        place: { box: "驗證關卡", state: "waiting", since: null },
        severity: { level: null, labels: [], conflict: false },
        line: { waiting: [], waiting_items: [{ cell: "verify" }] },
      }) as unknown as Task;

    it("設定讀得到、格子是 auto：三個關卡 auto 為 true", () => {
      expect(pendingGates([autoTask(1, ["fac-evidence"])], ctx)[0]!.handling).toBe("auto");
    });

    it("沒給 ctx 或設定讀不到：不標代處理", () => {
      expect(pendingGates([autoTask(1, ["fac-evidence"])])[0]!.handling).toBe("owner");
      const bad = { settings: { ...settings, status: "unreadable" } as GateSettings, parent: () => null };
      expect(pendingGates([autoTask(1, ["fac-evidence"])], bad)[0]!.handling).toBe("owner");
    });

    it("待補充、待裁決不標代處理", () => {
      const out = pendingGates([autoTask(1, ["fac-needs-info"]), autoTask(2, ["fac-needs-decision"])], ctx);
      expect(out.map((p) => p.handling)).toEqual(["owner", "owner"]);
    });

    it("handling 不進 key", () => {
      expect(pendingGates([autoTask(1, ["fac-evidence"])], ctx)[0]!.key).toBe("1:驗證關卡");
    });

    it("待開工不進 pendingGates；第一行拿掉之後判成要介入，下一次讀取是新到，之後不重發", () => {
      const parked = { ...autoTask(1, ["fac-needs-decision"]), body: "先放著，等廠主說開始。\n內文" } as Task;
      const known = new Set<string>();
      expect(pendingGates([parked], ctx)).toEqual([]);
      const started = { ...parked, body: "內文" } as Task;
      const now = pendingGates([started], ctx);
      expect(arrivals(now, known).map((p) => [p.key, p.handling])).toEqual([["1:待裁決", "owner"]]);
      for (const g of now) known.add(g.key);
      expect(arrivals(pendingGates([started], ctx), known)).toEqual([]);
    });
  });

  it("fac-in-pr 加審查標籤落在審查關卡（clean 與 flagged 都算）", () => {
    const out = pendingGates([task(2, ["fac-in-pr", "fac-review-clean"]), task(3, ["fac-in-pr", "fac-review-flagged"])]);
    expect(out.map((p) => [p.number, p.gate])).toEqual([
      [2, "審查關卡"],
      [3, "審查關卡"],
    ]);
  });

  it("fac-in-pr 沒有審查標籤不算", () => {
    expect(pendingGates([task(4, ["fac-in-pr"])])).toEqual([]);
  });

  it("只有審查標籤、沒有 fac-in-pr 不算", () => {
    expect(pendingGates([task(4, ["fac-review-clean"])])).toEqual([]);
  });

  it("fac-evidence 落在驗證關卡", () => {
    expect(pendingGates([task(5, ["fac-evidence"])])[0].gate).toBe("驗證關卡");
  });

  it("合併過、等上線或上線中的不算關卡；上線沒成功的照舊", () => {
    const shipped = (n: number, ship: "waiting" | "running" | "failed"): Task =>
      ({ ...task(n, ["fac-evidence"]), place: { box: "上線", state: "queued", since: null, ship } }) as unknown as Task;
    expect(pendingGates([shipped(1, "waiting"), shipped(2, "running"), shipped(3, "failed")]).map((p) => [p.number, p.gate])).toEqual([
      [3, "驗證關卡"],
    ]);
  });

  it("fac-needs-info 落在待補充", () => {
    expect(pendingGates([task(6, ["fac-needs-info"])])[0].gate).toBe("待補充");
  });

  it("fac-needs-decision 落在待裁決", () => {
    expect(pendingGates([task(7, ["fac-needs-decision"])])[0].gate).toBe("待裁決");
  });

  it("其他標籤不算", () => {
    expect(pendingGates([task(8, ["fac-ready"]), task(9, ["fac-triage"]), task(10, [])])).toEqual([]);
  });

  it("關著的任務不算", () => {
    expect(pendingGates([task(11, ["fac-needs-decision"], { state: "closed" })])).toEqual([]);
  });

  it("空陣列回 []", () => {
    expect(pendingGates([])).toEqual([]);
  });

  it("標題空字串照回", () => {
    expect(pendingGates([task(12, ["fac-evidence"], { title: "" })])[0].title).toBe("");
  });

  it("輸出照任務編號由小到大", () => {
    const out = pendingGates([task(30, ["fac-evidence"]), task(5, ["fac-needs-info"]), task(12, ["fac-needs-spec"])]);
    expect(out.map((p) => p.number)).toEqual([5, 12, 30]);
  });

  it("同時落在兩格就回兩筆，key 不同，順序照表由上到下", () => {
    const out = pendingGates([task(1, ["fac-needs-decision", "fac-needs-spec"])]);
    expect(out.map((p) => p.gate)).toEqual(["規格關卡", "待裁決"]);
    expect(new Set(out.map((p) => p.key)).size).toBe(2);
  });

  it("不改傳入的陣列順序", () => {
    const input = [task(3, ["fac-evidence"]), task(1, ["fac-evidence"])];
    pendingGates(input);
    expect(input.map((t) => t.number)).toEqual([3, 1]);
  });
});

const pg = (number: number, gate: PendingGate["gate"] = "待裁決"): PendingGate => ({
  number,
  title: `t${number}`,
  gate,
  key: `${number}:${gate}`,
  handling: "owner",
});

describe("arrivals", () => {
  const pending = [pg(1), pg(2), pg(3)];

  it("已知集合是空的：全部是新到", () => {
    expect(arrivals(pending, new Set())).toEqual(pending);
  });

  it("已知集合是滿的：沒有新到", () => {
    expect(arrivals(pending, new Set(pending.map((p) => p.key)))).toEqual([]);
  });

  it("一部分：只回不在集合裡的，順序不變", () => {
    expect(arrivals(pending, new Set(["2:待裁決"])).map((p) => p.number)).toEqual([1, 3]);
  });

  it("呼叫前後已知集合的內容相同", () => {
    const known = new Set(["2:待裁決"]);
    arrivals(pending, known);
    expect([...known]).toEqual(["2:待裁決"]);
  });

  it("同一個編號換了關卡是新的 key，會回", () => {
    expect(arrivals([pg(1, "驗證關卡")], new Set(["1:待裁決"]))).toHaveLength(1);
  });

  it("同一個 key 在已知集合裡就不再回", () => {
    expect(arrivals([pg(1)], new Set(["1:待裁決"]))).toEqual([]);
  });
});
