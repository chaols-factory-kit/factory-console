// @vitest-environment jsdom
import { act } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { Box, Task } from "../../shared/model.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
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

  it("任務已關閉：沒有按鈕也沒有理由", () => {
    const t = task("不處理", ["fac-wont-do"]);
    t.state = "closed";
    const out = html(t);
    expect(out).not.toContain("關掉");
    expect(out).not.toContain("送回分辨");
    expect(out).not.toContain("判斷不做的原因");
  });

  it("同時帶別的狀態標籤：沒有按鈕也沒有理由", () => {
    const out = html(task("不處理", ["fac-wont-do", "fac-needs-decision"]));
    expect(out).not.toContain("關掉");
    expect(out).not.toContain("送回分辨");
    expect(out).not.toContain("判斷不做的原因");
  });

  it("按鈕打的路由：關掉打 /close、送回分辨打 /retriage", async () => {
    const calls: string[] = [];
    vi.stubGlobal(
      "fetch",
      vi.fn(async (path: string) => {
        calls.push(path);
        return new Response(JSON.stringify({ ok: false, error: "測試" }), { status: 400 });
      }),
    );
    (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
    window.matchMedia ??= ((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      dispatchEvent: () => false,
    })) as typeof window.matchMedia;
    const host = document.createElement("div");
    document.body.append(host);
    await act(async () => {
      createTestRoot(host).render(
        <TestShell>
          <Now task={task("不處理", ["fac-wont-do"])} spec={{ phase: "idle" }} onSpecDone={() => {}} />
        </TestShell>,
      );
    });
    for (const label of ["關掉", "送回分辨"]) {
      const b = [...host.querySelectorAll("button")].find((x) => x.textContent === label)!;
      await act(async () => void b.click());
    }
    expect(calls).toEqual(["/api/tasks/1/close", "/api/tasks/1/retriage"]);
    cleanupTestRoots();
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
  });
});
