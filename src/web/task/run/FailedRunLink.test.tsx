import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Task } from "../../../shared/model.ts";
import { FailedRunLink } from "./FailedRunLink.tsx";
import type { RunShare } from "./RunRail.tsx";

const task = (over: Partial<Task> = {}): Task =>
  ({
    number: 77,
    state: "open",
    waiting_note: { code: "worker-failed" },
    line: { stations: [] },
    ...over,
  }) as unknown as Task;

const run = (n: number, station: string, result: "success" | "failure" | null) => ({
  n,
  station,
  skill: "fac-implement",
  result,
  started_at: "2026-12-05T14:00:00Z",
  log: "ok",
});

const share = (runs: unknown[]): RunShare =>
  ({ list: { phase: "loaded", result: { status: "ok", runs } }, live: null }) as unknown as RunShare;

const draw = (t: Task, s: RunShare | null): string => renderToStaticMarkup(<FailedRunLink task={t} station="implement" share={s} />);

describe("FailedRunLink", () => {
  it("清單沒讀到：寫讀取中，不畫連結", () => {
    expect(draw(task(), null)).toContain("讀取中");
    expect(draw(task(), null)).not.toContain("<a");
    expect(draw(task(), { list: { phase: "loading" }, live: null })).not.toContain("<a");
  });
  it("工人失敗：連到那一站最新一輪失敗的那一輪", () => {
    const html = draw(task(), share([run(3, "實作", "failure"), run(2, "實作", "failure"), run(1, "實作", "success")]));
    expect(html).toContain('href="#/task/77/run/3"');
    expect(html).toContain("看這一輪的執行紀錄");
  });
  it("不是工人失敗：不畫", () => {
    expect(draw(task({ waiting_note: undefined }), share([run(1, "實作", "failure")]))).toBe("");
  });
  it("別的站失敗：不畫", () => {
    expect(draw(task(), share([run(1, "審查", "failure")]))).toBe("");
  });
});
