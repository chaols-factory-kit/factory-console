import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Box, Relations, Task } from "../../shared/model.ts";
import type { RelationsState } from "../relations/useRelations.ts";
import { TestShell } from "../testing.tsx";
import { BlockedNow } from "./BlockedNow.tsx";
import { Now } from "./Now.tsx";

type Stopped = NonNullable<Task["place"]>["stopped_from"];

function task(n: number, over: Partial<Task> & { box?: Box; ps?: "queued" | "waiting" | "running"; stopped_from?: Stopped } = {}): Task {
  const { box = "實作", ps = "queued", stopped_from = null, ...rest } = over;
  return {
    number: n,
    title: `任務 ${n}`,
    body: "",
    state: "open",
    status_labels: [],
    kind_labels: [],
    place: { box, state: ps, since: null, blocker_station: box === "實作", stopped_from },
    pulls: [],
    severity: { level: null, labels: [], conflict: false },
    line: { anomaly: false, anomaly_reasons: [], previous_state: null, steps: [], unknown_labels: [] },
    ...rest,
  } as unknown as Task;
}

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

const html = (t: Task, all: Task[], relations: RelationsState | undefined): string =>
  renderToStaticMarkup(
    <TestShell>
      <BlockedNow task={t} tasks={all} relations={relations} />
    </TestShell>,
  );

describe("詳細頁「目前」段：母任務在等子任務", () => {
  const parent = (): Task => {
    const t = task(1, { box: "規格" });
    t.place = { ...t.place!, blocker_station: false, awaiting_children: true, spec_blocks: 2 } as never;
    return t;
  };
  const kid = (n: number, ps: "queued" | "waiting" | "running", box: Box = "實作"): Task => task(n, { box, ps });

  it("列出還開著的子任務，各有連結；子任務停在待決定時只寫「待決定」不寫來源，母任務不是待決定", () => {
    const me = parent();
    const stuck = kid(11, "waiting", "待裁決");
    stuck.place = { ...stuck.place!, stopped_from: "實作" } as never;
    const out = html(me, [me, kid(10, "running"), stuck], loaded({ 1: rel({ children: [10, 11] }) }));
    expect(out).toContain('data-block="children"');
    expect(out).toContain("等待子任務");
    expect(out).toContain('href="#/task/10"');
    expect(out).toContain('href="#/task/11"');
    expect(out).toContain("待決定");
    expect(out).not.toContain("・");
    expect(out).not.toContain("來源");
    expect(out).not.toContain("待開工");
    expect(out).not.toContain("來源不明");
    expect(out).toContain("等待中");
  });

  it("補開寫已開筆數與塊數；等合併寫固定字", () => {
    const me = parent();
    expect(html(me, [me, kid(10, "running")], loaded({ 1: rel({ children: [10] }) }))).toContain("等待規格站補開子任務 1/2");
    const done = { ...kid(10, "running"), state: "closed", pulls: [{ number: 5, branch: "task/10", state: "open" }] } as unknown as Task;
    const done2 = { ...kid(11, "running"), state: "closed" } as unknown as Task;
    expect(html(me, [me, done, done2], loaded({ 1: rel({ children: [10, 11] }) }))).toContain("子任務都關了，等合併");
  });
});

describe("詳細頁「目前」段：在等誰與來源", () => {
  const blocker = task(10, { box: "實作", ps: "running" });

  it("自己擋：每個編號連到 #/task/N，並附所在站", () => {
    const me = task(1);
    const out = html(me, [me, blocker], loaded({ 1: rel({ blocked_by: [10] }) }));
    expect(out).toContain('data-block="blocked"');
    expect(out).toContain('href="#/task/10"');
    expect(out).toContain("實作");
    expect(out).not.toContain("主任務掛的");
    expect(out).toMatch(/class="station-name"><svg[\s\S]*?<\/svg><span class="station-name-text">實作</);
  });

  it("主任務擋：標「主任務掛的」", () => {
    const me = task(1);
    const out = html(me, [me, blocker], loaded({ 1: rel({ parent: 5 }), 5: rel({ blocked_by: [10] }) }));
    expect(out).toContain('href="#/task/10"');
    expect(out).toContain("主任務掛的");
  });

  it("擋住者不在清單：寫「所在站讀不到」，仍列編號", () => {
    const me = task(1);
    const out = html(me, [me], loaded({ 1: rel({ blocked_by_unlisted: [99] }) }));
    expect(out).toContain('href="#/task/99"');
    expect(out).toContain("所在站讀不到");
  });

  it("待裁決：寫來源，不畫等待中", () => {
    const me = task(1, { box: "待裁決", ps: "waiting", stopped_from: "上線" });
    const out = html(me, [me], loaded({ 1: rel() }));
    expect(out).toContain('data-block="blocked"');
    expect(out).toContain("上線站停下");
    expect(out).not.toContain("等待中");
  });

  it("待裁決讀不出來源：寫「來源不明」，關係讀不到也照樣顯示", () => {
    const me = task(1, { box: "待裁決", ps: "waiting", stopped_from: "來源不明" });
    const out = html(me, [me], { phase: "failed", reason: "x" });
    expect(out).toContain("來源不明");
  });

  it("待開工：BlockedNow 與 Now 都只寫「待開工」", () => {
    const me = task(1, {
      box: "待裁決",
      ps: "waiting",
      stopped_from: "上線",
      status_labels: ["fac-needs-decision"],
      body: "先放著，等廠主說開始。\n標題之外的字",
    });
    const out = html(me, [me], loaded({ 1: rel() }));
    expect(out).toContain("待開工");
    expect(out).not.toContain("上線站停下");
    const now = renderToStaticMarkup(
      <TestShell>
        <Now task={me} spec={{ phase: "idle" } as never} onSpecDone={() => {}} />
      </TestShell>,
    );
    expect(now).toContain("待開工");
    expect(now).not.toContain("來源：待開工");
    expect(now).not.toContain("上線站停下");
  });

  it("等待中：「目前」的所在寫「<框> · 等待中」", () => {
    const me = task(1);
    const out = html(me, [me, blocker], loaded({ 1: rel({ blocked_by: [10] }) }));
    expect(out).toMatch(/實作<\/span><\/span> · 等待中/);
  });

  it("關聯未知", () => {
    const me = task(1);
    const out = html(me, [me], { phase: "failed", reason: "x" });
    expect(out).toContain("讀不到擋住者，關聯未知");
  });

  it("什麼都沒有：整段不畫", () => {
    const me = task(1);
    expect(html(me, [me], loaded({ 1: rel() }))).toBe("");
    expect(html(me, [me], loaded({ 1: rel() }))).not.toContain("data-block");
  });

  it("不新增按鈕", () => {
    const me = task(1);
    const out = html(me, [me, blocker], loaded({ 1: rel({ blocked_by: [10] }) }));
    expect(out).not.toMatch(/<button(?![^>]*help-button)/);
  });

  it("每個擋住者有狀態字：待派工寫「待派工」", () => {
    const me = task(1);
    const queued = task(10, { box: "實作", ps: "queued" });
    const out = html(me, [me, queued], loaded({ 1: rel({ blocked_by: [10] }), 10: rel() }));
    expect(out).toContain("待派工");
  });

  it("擋住者自己也在等：寫「也等待」，每個編號是連結，不再往下一層", () => {
    const me = task(1);
    const holding = task(10, { box: "實作", ps: "queued" });
    const a = task(20, { box: "實作", ps: "running" });
    const b = task(30, { box: "實作", ps: "queued" });
    const out = html(
      me,
      [me, holding, a, b],
      loaded({ 1: rel({ blocked_by: [10] }), 10: rel({ blocked_by: [30, 20] }), 30: rel({ blocked_by: [40] }) }),
    );
    expect(out).toContain("也等待 ");
    expect(out).not.toContain("也等待中");
    expect(out).toMatch(/<a[^>]*href="#\/task\/20"[^>]*>#20</);
    expect(out).toMatch(/<a[^>]*href="#\/task\/30"[^>]*>#30</);
    expect(out.indexOf("#20")).toBeLessThan(out.indexOf("#30"));
    expect(out).not.toContain("#40");
  });

  it("擋住者關聯未知：寫「關聯未知」，仍列編號", () => {
    const me = task(1);
    const queued = task(10, { box: "實作", ps: "queued" });
    const out = html(me, [me, queued], loaded({ 1: rel({ blocked_by: [10] }) }));
    expect(out).toContain("關聯未知");
    expect(out).toContain('href="#/task/10"');
  });

  it("決定頁的 Now：待裁決補來源", () => {
    const me = task(1, { box: "待裁決", ps: "waiting", stopped_from: "上線" });
    const out = renderToStaticMarkup(
      <TestShell>
        <Now task={me} spec={{ phase: "idle" }} onSpecDone={() => {}} />
      </TestShell>,
    );
    expect(out).toContain("來源：上線站停下");
  });
});
