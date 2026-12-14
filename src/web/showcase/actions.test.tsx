// 3.2：展示版（SHOWCASE 為真）下，動作元件什麼都不畫。
// 做法：把每個元件的輸出跟「空內容」同一個外殼的輸出比，一樣就是空的。
import { join, resolve } from "node:path";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import type { GateSettings, Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { Merge } from "../actions/Merge.tsx";
import { NewTask } from "../actions/NewTask.tsx";
import { Review, ReviewPanel } from "../actions/Review.tsx";
import { StepBack } from "../actions/StepBack.tsx";
import { Triage } from "../actions/Triage.tsx";
import { CacheNote } from "../detail/CacheNote.tsx";
import { Reviewed } from "../decide/Reviewed.tsx";
import { DispatchTrigger, DispatchView } from "../dispatch/DispatchButton.tsx";
import { MobileAnswer } from "../mobile/MobileAnswer.tsx";
import { ActionMenu } from "../nav/ActionMenu.tsx";
import { NewTaskDialog } from "../nav/NewTaskDialog.tsx";
import { GateCard } from "../settings/GateCard.tsx";
import { ApprovalBar } from "../specs/ApprovalBar.tsx";
import { SpecEditor } from "../specs/SpecEditor.tsx";
import { TestShell } from "../testing.tsx";
import { SnapshotTime } from "./SnapshotTime.tsx";
import { formatSnapshotTime } from "./snapshotTime.ts";

vi.mock("./flag.ts", () => ({ SHOWCASE: true }));

const ROOT = resolve(import.meta.dirname, "..", "..", "..");

async function loadSeedTasks(): Promise<Task[]> {
  const app = createApp({
    port: 4870,
    repo: "seed/example",
    source: "seed",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    reader: createSeedSource(join(ROOT, "seed")),
    line: {
      table: loadDispatchTable(ROOT),
      account: "seed-owner",
      dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir: join(ROOT, "seed") })),
      traces: () => ({ get: () => [] }),
    },
  });
  const res = await app.request("/api/tasks", { headers: { Host: "127.0.0.1:4870" } });
  return ((await res.json()) as { tasks: Task[] }).tasks;
}

const tasks = await loadSeedTasks();
const render = (el: ReactNode): string => renderToStaticMarkup(<TestShell>{el}</TestShell>);
const EMPTY = render(<></>);
const noop = (): void => {};

// 這幾筆在沒有旗標時一定有東西畫，所以「是空的」才是旗標的功勞。
const withPull = tasks.find((t) => t.pulls.some((p) => p.state === "open" && p.evidence_valid)) ?? (tasks.find((t) => t.pulls.length > 0) as Task);
const pull = withPull.pulls[0]!;
const openOne = tasks.find((t) => t.state === "open" && t.status_labels.length === 1 && !t.line.anomaly) as Task;
const cached = { ...openOne, cached_at: "2026-12-12T00:00:00Z" } as Task;
const settings = { status: "ok", reviewed_label: "fac-gate-reviewed" } as unknown as GateSettings;
const feature = { name: "x", issue: 1, files: {} } as never;

const CASES: [string, ReactNode][] = [
  ["Merge", <Merge key="a" task={withPull} pull={pull} />],
  ["Review", <Review key="b" pull={pull} diff="" />],
  ["ReviewPanel", <ReviewPanel key="c" pull={pull} />],
  ["StepBack", <StepBack key="d" task={openOne} />],
  ["Triage", <Triage key="e" task={openOne} />],
  ["NewTask", <NewTask key="f" settings={null} />],
  ["NewTask（有設定）", <NewTask key="f2" settings={{ ...settings, gates: [], presets: [], cells: {}, saveable: true } as unknown as GateSettings} />],
  ["Reviewed", <Reviewed key="g" task={openOne} settings={settings} />],
  ["DispatchTrigger", <DispatchTrigger key="h" running={false} onRun={noop} />],
  ["DispatchView", <DispatchView key="i" run={null} onRun={noop} />],
  ["CacheNote", <CacheNote key="j" task={cached} now="2026-12-12T01:00:00Z" onReloaded={noop} />],
  ["ApprovalBar", <ApprovalBar key="k" feature={feature} onDone={noop} />],
  ["SpecEditor", <SpecEditor key="l" feature={feature} file="requirements.md" onSaved={noop} />],
  ["GateCard", <GateCard key="m" task={openOne} settings={settings} />],
  ["MobileAnswer", <MobileAnswer key="n" task={openOne} failure={null} number={openOne.number} />],
  ["ActionMenu", <ActionMenu key="o" dispatch={{ run: null, error: undefined, onRun: noop }} />],
  ["NewTaskDialog", <NewTaskDialog key="p" opened onClose={noop} />],
];

describe("展示版：動作元件回傳空", () => {
  for (const [name, el] of CASES) {
    it(`${name} 在 SHOWCASE 下輸出為空`, () => {
      expect(render(el)).toBe(EMPTY);
    });
  }

  it("快照時間在 SHOWCASE 下畫出來", () => {
    const out = render(<SnapshotTime at="2026-12-12T03:00:00.000Z" />);
    expect(out).toContain("展示版快照時間：");
    expect(out).toContain(formatSnapshotTime("2026-12-12T03:00:00.000Z"));
    expect(out).not.toContain("2026-12-12T03:00:00.000Z");
  });

  it("快照時間是本地時間，不是 ISO 字串", () => {
    const at = "2026-12-12T03:00:00.000Z";
    const s = formatSnapshotTime(at);
    expect(s).not.toMatch(/T\d\d:\d\d.*Z/);
    const d = new Date(at);
    expect(s).toContain(String(d.getFullYear()));
    expect(s).toContain(String(d.getDate()));
    expect(formatSnapshotTime("壞掉")).toBe("不明");
  });
});
