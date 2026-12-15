// @vitest-environment jsdom
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Relations } from "../../shared/model.ts";
import { Header } from "../decide/Header.tsx";
import { Providers } from "../Providers.tsx";
import { SubtaskProvider } from "./SubtaskContext.tsx";
import type { RelationsState } from "./useRelations.ts";
import type { Task } from "../../shared/model.ts";

const rel = (parent: number | null): Relations => ({
  status: "ok",
  parent,
  children: [],
  blocked_by: [],
  blocked_by_unlisted: [],
  blocks: [],
  mentioned_by: [],
});

const FULL = "demo-foo 第 3 塊：畫面";
const mk = (number: number, title: string): Task =>
  ({
    number,
    title,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    line: { stations: [], edges: [] },
    label_events: [],
    place: { box: "實作", state: "running", since: "2026-01-01T00:00:00Z" },
    pulls: [],
    severity: { level: null, conflict: false, labels: [] },
  }) as unknown as Task;

const parent = mk(7, "很長的主任務標題");
const child = mk(8, FULL);
const loaded: RelationsState = { phase: "loaded", status: "ok", relations: { 7: rel(null), 8: rel(7) } };

const NOW = "2026-01-02T00:00:00Z";
const pages = {
  任務頁頂端: (t: Task) => <Header task={t} now={NOW} />,
};

function render(node: (t: Task) => ReactNode, t: Task, tasks: Task[], relations: RelationsState): string {
  return renderToStaticMarkup(
    <Providers>
      <SubtaskProvider tasks={tasks} relations={relations}>
        {node(t)}
      </SubtaskProvider>
    </Providers>,
  );
}

describe.each(Object.entries(pages))("%s標題行", (_name, node) => {
  it("子任務：of #M 主任務標題連到 #/task/M，標題不含代號，title 是完整原標題", () => {
    const out = render(node, child, [parent, child], loaded);
    expect(out).toContain('href="#/task/7"');
    expect(out).toContain("of #7 很長的主任務標題");
    expect(out).toContain("#8　畫面");
    expect(out).not.toContain("demo-foo 第 3 塊：畫面<");
    expect(out).toContain(`title="${FULL}"`);
  });
  it("主任務全名讀不到：只寫 of #M，仍是連結", () => {
    const blank = mk(7, "");
    const out = render(node, child, [blank, child], loaded);
    expect(out).toMatch(/<a class="of-parent" href="#\/task\/7"[^>]*>of #7<\/a>/);
  });
  it("非子任務與關係讀不到：與改之前逐字相同", () => {
    const orphan: RelationsState = { phase: "loaded", status: "ok", relations: { 8: rel(null) } };
    for (const rs of [orphan, { phase: "loading" } as RelationsState]) {
      const out = render(node, child, [parent, child], rs);
      expect(out).toContain(`#8　${FULL}`);
      expect(out).not.toContain("of-parent");
    }
    const out = render(node, parent, [parent, child], loaded);
    expect(out).toContain("#7　很長的主任務標題");
    expect(out).not.toContain("of-parent");
  });
});
