import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Box, Task } from "../../shared/model.ts";
import { TestShell } from "../testing.tsx";
import { Now } from "./Now.tsx";

function task(box: Box, labels: string[]): Task {
  return {
    number: 1,
    title: "任務",
    body: "",
    state: "open",
    status_labels: labels,
    kind_labels: [],
    place: { box, state: "queued", since: null, blocker_station: false, stopped_from: null },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
    line: {
      anomaly: false,
      anomaly_reasons: [],
      previous_state: null,
      steps: [],
      unknown_labels: [],
      stations: [{ station: "分辨", comments: [{ at: "2026-01-01T00:00:00Z", body: "判斷不做的原因" }] }],
    },
  } as unknown as Task;
}

const html = (t: Task): string =>
  renderToStaticMarkup(
    <TestShell>
      <Now task={t} spec={{ phase: "idle" }} onSpecDone={() => {}} />
    </TestShell>,
  );

describe("任務頁「目前」：不處理", () => {
  it("帶 fac-wont-do：兩個按鈕與理由", () => {
    const out = html(task("不處理", ["fac-wont-do"]));
    expect(out).toContain("關掉");
    expect(out).toContain("送回分辨");
    expect(out).toContain("判斷不做的原因");
  });

  it("別的狀態沒有這兩個按鈕", () => {
    const out = html(task("實作", ["fac-ready"]));
    expect(out).not.toContain("送回分辨");
  });
});
