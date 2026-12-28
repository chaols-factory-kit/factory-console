import { describe, expect, it } from "vitest";
import type { Relations, Task } from "../../../shared/model.ts";
import { parseTasks } from "../../docs/parseTasks.ts";
import type { RelationsState } from "../../relations/useRelations.ts";
import { tasksGraph, type TasksGraph } from "./tasksWaves.ts";

const rel = (over: Partial<Relations> = {}): Relations => ({
  status: "ok",
  parent: null,
  children: [],
  blocked_by: [],
  blocked_by_unlisted: [],
  blocks: [],
  mentioned_by: [],
  ...over,
});
const loaded = (relations: Record<number, Relations>): RelationsState => ({ phase: "loaded", status: "ok", relations });
const task = (number: number, title: string): Task => ({ number, title, state: "open" }) as unknown as Task;

// 三個頂層項目。deps 是每一項底下要放的行。indent 是那幾行前面的空白。
function md(deps: (string | string[])[], indent = "  "): string {
  return [
    "# 實作任務 — demo",
    "",
    "順序：1 最先。",
    "",
    ...deps.flatMap((d, i) => [
      `- [ ] ${i + 1}. 第${"一二三四"[i]}項`,
      ...(Array.isArray(d) ? d : [d]).filter((x) => x !== "").map((x) => `${indent}- ${x}`),
      `- [ ] ${i + 1}.1 子項`,
      "  - 做一件事",
      "",
    ]),
    "## 跟別的規格重疊",
    "",
    "沒有。",
  ].join("\n");
}

const PLAIN = md(["_Depends: none_", "_Depends: 1_", "_Depends: 1, 2, #9917_"]);

function graph(
  source: string,
  over: { phase?: string | null; issue?: number | null; tasks?: Task[]; relations?: RelationsState } = {},
): TasksGraph {
  return tasksGraph({
    rows: parseTasks(source),
    source,
    phase: "tasks-generated",
    issue: 7,
    tasks: [],
    relations: loaded({ 7: rel() }),
    ...over,
  });
}

// 一批一列，一筆寫「編號 名稱｜等誰」。
const shape = (g: TasksGraph): string[][] | TasksGraph["kind"] =>
  g.kind === "waves" ? g.waves.map((w) => w.nodes.map((n) => `${n.order} ${n.name}｜${n.wait}`)) : g.kind;

const DRAWN = [["1 第一項｜"], ["2 第二項｜等 1"], ["3 第三項｜等 1、2、#9917"]];

const CHILDREN = [11, 12, 13];
const SUBTASKS = [task(11, "demo 子任務 1：甲"), task(12, "demo 子任務 2：乙"), task(13, "demo 子任務 3：丙")];
// 開齊之後的 blocked-by：2 與 3 都只等 1，3 另外等別的功能。跟 _Depends: 不一樣，看得出讀的是哪一邊。
const OPENED: Record<number, Relations> = {
  7: rel({ children: CHILDREN, blocked_by: [500] }),
  11: rel(),
  12: rel({ blocked_by: [11] }),
  13: rel({ blocked_by: [11], blocked_by_unlisted: [2897] }),
};
const BY_RELATIONS = [["1 第一項｜"], ["2 第二項｜等 1", "3 第三項｜等 1、#2897"]];
const UNREADABLE = { kind: "note", text: "讀不到子任務的先後關係" };
const CYCLE = { kind: "note", text: "有幾筆互相等，排不出先後順序" };

describe("tasksGraph：判斷順序（specs/task-split-order/design.md 的 B4）", () => {
  it("1. 頂層項目少於兩個：不畫", () => {
    expect(graph(md(["_Depends: none_"]))).toEqual({ kind: "none" });
  });

  it("2. 主任務的關係還在讀：不畫，不寫字", () => {
    expect(graph(PLAIN, { relations: { phase: "loading" } })).toEqual({ kind: "none" });
    expect(graph(PLAIN, { relations: loaded({}), phase: "implementing" })).toEqual({ kind: "none" });
  });

  it.each(["implementing", "done"])("3. 主任務的關係讀不到而 phase 是 %s：寫讀不到", (phase) => {
    expect(graph(PLAIN, { phase, relations: loaded({ 7: rel({ status: "unreadable" }) }) })).toEqual(UNREADABLE);
    expect(graph(PLAIN, { phase, relations: { phase: "failed", reason: "x" } })).toEqual(UNREADABLE);
  });

  it("3. 主任務的關係讀不到但子任務還不會開（phase 是別的或解析不了）：照 _Depends: 畫", () => {
    for (const phase of ["tasks-generated", null]) {
      expect(shape(graph(PLAIN, { phase, relations: { phase: "failed", reason: "x" } }))).toEqual(DRAWN);
    }
  });

  it("4. 每一個頂層項目都對到子任務：讀 blocked-by，名稱照 tasks.md，主任務自己的不畫", () => {
    const g = graph(PLAIN, { phase: "implementing", tasks: SUBTASKS, relations: loaded(OPENED) });
    expect(shape(g)).toEqual(BY_RELATIONS);
  });

  it("4. 子任務開齊了就讀 blocked-by，沒有 _Depends: 也畫", () => {
    const g = graph(md(["", "", ""]), { tasks: SUBTASKS, relations: loaded(OPENED) });
    expect(shape(g)).toEqual(BY_RELATIONS);
  });

  it("4. 有一筆子任務的關係還在讀：不畫", () => {
    const { 12: _gone, ...some } = OPENED;
    expect(graph(PLAIN, { tasks: SUBTASKS, relations: loaded(some) })).toEqual({ kind: "none" });
  });

  it("4. 有一筆子任務的關係讀不到：寫讀不到，不退回 _Depends:", () => {
    const relations = loaded({ ...OPENED, 12: rel({ status: "unreadable" }) });
    expect(graph(PLAIN, { tasks: SUBTASKS, relations })).toEqual(UNREADABLE);
  });

  it("4. blocked-by 互相等：寫排不出來", () => {
    const relations = loaded({ ...OPENED, 11: rel({ blocked_by: [12] }) });
    expect(graph(PLAIN, { tasks: SUBTASKS, relations })).toEqual(CYCLE);
  });

  it.each(["implementing", "done"])("5. 沒對齊，有子任務找不到而 phase 是 %s：寫讀不到", (phase) => {
    expect(graph(PLAIN, { phase, tasks: SUBTASKS.slice(0, 2), relations: loaded(OPENED) })).toEqual(UNREADABLE);
  });

  it("6. 沒對齊而子任務都找得到（還沒開齊）：讀 _Depends:", () => {
    const relations = loaded({ 7: rel({ children: [11] }), 11: rel() });
    expect(shape(graph(PLAIN, { phase: "implementing", tasks: SUBTASKS, relations }))).toEqual(DRAWN);
  });

  it("6. 有子任務找不到但 phase 還沒到實作：讀 _Depends:", () => {
    expect(shape(graph(PLAIN, { relations: loaded(OPENED) }))).toEqual(DRAWN);
  });

  it("沒有來源任務的規格：讀 _Depends:", () => {
    expect(shape(graph(PLAIN, { issue: null, phase: "done", relations: { phase: "loading" } }))).toEqual(DRAWN);
  });
});

describe("tasksGraph：_Depends: 的格式（requirements.md 3.1）", () => {
  it("縮排與不縮排畫出同一張圖", () => {
    const deps = ["_Depends: none_", "_Depends: 1_", "_Depends: 1, 2, #9917_"];
    expect(shape(graph(md(deps, "  ")))).toEqual(DRAWN);
    expect(shape(graph(md(deps, "")))).toEqual(DRAWN);
  });

  it("子項目底下的行算在那一個頂層項目裡；同一個範圍兩行合起來", () => {
    const source = [
      "- [ ] 1. 第一項",
      "  - _Depends: none_",
      "- [ ] 2. 第二項",
      "  - _Depends: none_",
      "- [ ] 3. 第三項",
      "  - _Depends: 1_",
      "- [ ] 3.1 子項",
      "  - _Depends: 2, #9917_",
    ].join("\n");
    expect(shape(graph(source))).toEqual([["1 第一項｜", "2 第二項｜"], ["3 第三項｜等 1、2、#9917"]]);
  });

  it.each([
    ["有一項沒寫", ""],
    ["全形逗號", "_Depends: 1，2_"],
    ["寫成文字", "_Depends: 等 1_"],
    ["空的", "_Depends: _"],
    ["後面多了字", "_Depends: 1_（說明）"],
    ["指到不存在的編號", "_Depends: 9_"],
    ["指到 1.1", "_Depends: 1.1_"],
    ["none 混著編號", "_Depends: none, 1_"],
  ])("%s：不畫", (_name, line) => {
    expect(graph(md(["_Depends: none_", "_Depends: 1_", line]))).toEqual({ kind: "none" });
  });

  it("同一個範圍裡有一行認不得：不畫，不只照認得的那一行", () => {
    expect(graph(md(["_Depends: none_", "_Depends: 1_", ["_Depends: 1_", "_Depends: 和 2_"]]))).toEqual({ kind: "none" });
  });

  it("下一個標題之後的行不算在最後一項裡", () => {
    const source = `${md(["_Depends: none_", ""])}\n\n- _Depends: 1_`;
    expect(graph(source)).toEqual({ kind: "none" });
  });

  it("程式碼區塊裡的範例不算", () => {
    const source = [
      "- [ ] 1. 第一項",
      "  - _Depends: none_",
      "- [ ] 2. 第二項",
      "  - _Depends: 1_",
      "",
      "```markdown",
      "_Depends: 9_",
      "## 假的標題",
      "```",
    ].join("\n");
    expect(shape(graph(source))).toEqual([["1 第一項｜"], ["2 第二項｜等 1"]]);
  });

  it("互相等、自己等自己：寫排不出來", () => {
    expect(graph(md(["_Depends: 2_", "_Depends: 1_"]))).toEqual(CYCLE);
    expect(graph(md(["_Depends: none_", "_Depends: 2_"]))).toEqual(CYCLE);
  });
});
