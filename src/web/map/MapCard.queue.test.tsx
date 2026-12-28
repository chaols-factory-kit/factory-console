// @vitest-environment jsdom
import { MantineProvider } from "@mantine/core";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Task } from "../../shared/model.ts";
import { deriveSeverity } from "../../shared/severity.ts";
import { MapCard } from "./MapCard.tsx";

const NOW = "2026-12-04T12:00:00Z";

function task(queue?: { position: number; state: string } | null): Task {
  const pull = {
    number: 9,
    branch: "task/5",
    state: "open",
    ci: "success",
    head_sha: "abc1234",
    risk_note: null,
    evidence: null,
    evidence_valid: false,
    impersonated_notes: [],
    ...(queue === undefined ? {} : { queue }),
  };
  return {
    number: 5,
    title: "任務 5",
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { waiting: [] },
    label_events: [],
    place: { box: "驗證關卡", state: "running", since: "2026-12-04T03:00:00Z" },
    pulls: [pull],
    severity: deriveSeverity([]),
  } as unknown as Task;
}

function html(t: Task): string {
  return renderToStaticMarkup(
    <MantineProvider withCssVariables={false} withGlobalClasses={false}>
      <MapCard task={t} now={NOW} />
    </MantineProvider>,
  );
}

describe("卡片的合併中標記", () => {
  it("有 queue 的卡片含「合併中」，沒有的不含", () => {
    expect(html(task({ position: 1, state: "QUEUED" }))).toContain("合併中");
    expect(html(task())).not.toContain("合併中");
    expect(html(task(null))).not.toContain("合併中");
  });

  it("除了標記，卡片的 DOM 與沒有 queue 時相同", () => {
    const withMark = html(task({ position: 3, state: "QUEUED" })).replace(/<span class="mc-merging" data-fact="merging" data-merging="">合併中<\/span>/, "");
    expect(withMark).toBe(html(task()));
  });

  it("標記在標題正下方，不在第一行", () => {
    const host = document.createElement("div");
    host.innerHTML = html(task({ position: 1, state: "QUEUED" }));
    expect(host.querySelector(".mc-head [data-merging]")).toBeNull();
    const title = host.querySelector("[data-title]")!;
    expect(title.nextElementSibling?.hasAttribute("data-merging")).toBe(true);
  });

  it("標記不帶位置", () => {
    expect(html(task({ position: 7, state: "QUEUED" }))).toContain('data-merging="">合併中</span>');
  });
});
