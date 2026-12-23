// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { interpretSettings } from "../../server/settings/gates.ts";
import { REVIEW_GATE } from "../../shared/effective.ts";
import type { GateSettings, Task } from "../../shared/model.ts";
import { decisionQueue } from "../decide/queue.ts";
import { waitingTasks } from "../map/PipelineMap.tsx";
import { GateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { usePlacedTasks } from "./useHandlingCtx.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});
afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

const base: GateSettings = interpretSettings(
  { ok: true, content: readFileSync("seed/factory/gates.json", "utf8"), sha: "g" },
  { ok: true, content: readFileSync("seed/factory/factory-preset.json", "utf8"), sha: "f" },
);
const stop: GateSettings = { ...base, cells: { ...base.cells, [REVIEW_GATE]: "stop" } };

const task = (number: number, over: Partial<Task> = {}): Task =>
  ({
    number,
    title: `t${number}`,
    body: "",
    state: "open",
    status_labels: ["fac-review-clean"],
    kind_labels: [],
    gate_labels: [],
    line: { waiting: [] },
    label_events: [],
    place: { box: "驗證", state: "queued", since: "2026-01-10T09:00:00Z" },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
    ...over,
  }) as unknown as Task;

function run(tasks: Task[], settings: GateSettings | null): Task[] {
  let out: Task[] = [];
  function Probe() {
    out = usePlacedTasks(tasks);
    return null;
  }
  const root = createRoot(document.body.appendChild(document.createElement("div")));
  act(() => {
    root.render(
      <GateSettingsContext.Provider value={settings}>
        <Probe />
      </GateSettingsContext.Provider>,
    );
  });
  act(() => root.unmount());
  return out;
}

describe("usePlacedTasks", () => {
  it("一致性：符合的那一筆在各處都算待決定，不算待派工", () => {
    const hit = task(1);
    const other = task(2, { gate_labels: [stop.reviewed_label] });
    const out = run([hit, other], stop);
    const placed = out.find((t) => t.number === 1);
    expect(placed?.place).toMatchObject({ box: "審查關卡", state: "waiting" });
    // 產線圖、首頁卡、手機清單、任務頁共用的待決定判法
    expect(waitingTasks(out).map((t) => t.number)).toEqual([1]);
    // 決定頁
    expect(decisionQueue(out, { settings: stop, parentOf: () => null }).map((t) => t.number)).toEqual([1]);
    // 沒有一處算在待派工
    expect(out.filter((t) => t.place?.state === "queued").map((t) => t.number)).toEqual([2]);
  });

  it("設定沒到：清單與現在相同", () => {
    const ts = [task(1)];
    expect(run(ts, null)).toBe(ts);
  });

  it("請求預算：fetch 次數為 0", () => {
    const spy = vi.fn();
    vi.stubGlobal("fetch", spy);
    run([task(1)], stop);
    expect(spy).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});
