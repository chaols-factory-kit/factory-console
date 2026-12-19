// @vitest-environment jsdom
import { act } from "react";
import { afterEach, beforeAll, describe, expect, it } from "vitest";
import type { Relations, Task } from "../../shared/model.ts";
import type { RelationsState } from "../relations/useRelations.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import { SubtaskList } from "./SubtaskList.tsx";

const NOW = "2026-12-17T10:00:00Z";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
});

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
const loaded = (relations: Record<number, Relations> = {}): RelationsState => ({ phase: "loaded", status: "ok", relations });

const open = (number: number, title: string): Task =>
  ({ number, title, state: "open", place: { box: "實作", state: "running", since: "2026-12-17T09:30:00Z" }, line: { current: null } }) as unknown as Task;
const closed = (number: number, title: string): Task =>
  ({ number, title, state: "closed", place: null, closed_at: "2026-12-17T09:00:00Z", line: { current: null } }) as unknown as Task;

async function mount(children: number[], tasks: Task[], relations: RelationsState | undefined): Promise<HTMLElement> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(<SubtaskList children={children} tasks={tasks} relations={relations} now={NOW} />);
  });
  return host;
}

describe("SubtaskList", () => {
  const tasks = [closed(11, "foo 第 1 塊：清單資料"), open(12, "foo 第 2 塊：畫面"), open(13, "foo 第 3 塊：收尾"), open(14, "沒有塊號")];
  const relations = loaded({ 13: rel({ blocked_by: [12] }) });

  it("一列一個子任務：標題、編號、第幾塊、站或已上線、時間，連結指到子任務", async () => {
    const host = await mount([13, 11, 12, 14, 99], tasks, relations);
    const rows = [...host.querySelectorAll('[data-part="subtask-row"]')];
    expect(rows.map((r) => r.querySelector("a")!.getAttribute("href"))).toEqual([
      "#/task/11",
      "#/task/12",
      "#/task/13",
      "#/task/14",
      "#/task/99",
    ]);
    expect(rows.map((r) => r.querySelector(".subtask-index")?.textContent)).toEqual(["1", "2", "3", "4", undefined]);
    expect(host.textContent).not.toMatch(/第 \d+ 塊|前一塊/);
    expect(host.querySelector(".subtask-block")).toBeNull();
    expect(rows[0]!.textContent).toContain("清單資料");
    expect(rows[0]!.textContent).toContain("#11");
    expect(rows[0]!.textContent).toContain("已上線");
    expect(rows[0]!.textContent).toContain("60 分鐘前");
    expect(rows[1]!.textContent).toContain("實作，在跑");
    expect(rows[1]!.textContent).toContain("30 分鐘前");
    expect(rows[2]!.textContent).toContain("等前一項");
    expect(rows[3]!.textContent).not.toContain("第");
    expect(rows[4]!.textContent).toBe("#99 讀不到");
  });

  it("標題旁寫已上線幾塊、共幾塊", async () => {
    const host = await mount([11, 12, 13, 14], tasks, relations);
    expect(host.querySelector("h3")!.textContent).toBe("子任務已上線 1／4");
  });

  it("同樣的輸入畫出同樣的內容（三站放同一份）", async () => {
    const a = await mount([11, 12, 13], tasks, relations);
    const htmlA = a.innerHTML;
    document.body.innerHTML = "";
    const b = await mount([11, 12, 13], tasks, relations);
    expect(b.innerHTML).toBe(htmlA);
  });

  it("讀取中、讀取失敗、沒有子任務各寫一句", async () => {
    expect((await mount([11], tasks, { phase: "loading" })).textContent).toContain("還在讀");
    document.body.innerHTML = "";
    expect((await mount([11], tasks, undefined)).textContent).toContain("還在讀");
    document.body.innerHTML = "";
    expect((await mount([11], tasks, { phase: "failed", reason: "壞了" })).textContent).toContain("讀取失敗：壞了");
    document.body.innerHTML = "";
    expect((await mount([], tasks, loaded())).textContent).toContain("還沒有子任務");
  });
});
