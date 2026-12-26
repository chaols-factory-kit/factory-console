import { join, resolve } from "node:path";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { Task } from "../../shared/model.ts";
import { createApp } from "../../server/app.ts";
import { loadDispatchTable } from "../../server/line/table.ts";
import { dispatchStatePath, readDispatchState } from "../../server/local/dispatch-state.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import { StationPanel } from "../line/StationPanel.tsx";
import { TestShell } from "../testing.tsx";
import { Now } from "./Now.tsx";
import { StationTabs } from "./StationTabs.tsx";
import { Walked } from "./Walked.tsx";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const HOST = "127.0.0.1:4870";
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
const get = (p: string) => app.request(p, { headers: { Host: HOST } });
const tasks = ((await (await get("/api/tasks")).json()) as { tasks: Task[] }).tasks;

const render = (el: ReactNode): string => renderToStaticMarkup(<TestShell>{el}</TestShell>);
const idle = { phase: "idle" } as const;
const ICON = '<span class="station-name"><svg';

// 站名前面有圖示：圖示的 svg 緊接在 station-name 後面，字在它之後。
const iconBefore = (html: string, text: string): boolean =>
  new RegExp(`class="station-name"><svg[^>]*aria-hidden="true"[\\s\\S]*?<span class="station-name-text">${text}`).test(html);

describe("任務頁與決定頁的站名帶圖示（station-name-icon 3.1、3.2）", () => {
  const placed = tasks.find((t) => t.place !== null && t.place.box !== "規格關卡" && t.place.box !== "待補充" && t.place.box !== "待裁決");

  it("「目前」有位置：小字與句子的站名前各有圖示", () => {
    const t = tasks.find((x) => x.place?.box === "實作" || x.place?.box === "上線" || x.place?.box === "監控");
    const task = t ?? (placed as Task);
    const html = render(<Now task={task} spec={idle} onSpecDone={() => {}} />);
    const box = (task.place as NonNullable<Task["place"]>).box;
    expect(iconBefore(html, box)).toBe(true);
    expect(html).toContain(`${box}</span>`);
    expect(html.split(ICON).length - 1).toBeGreaterThanOrEqual(1);
  });

  it("「目前」上線站與監控站的句子：站名前有圖示，字仍是「上線站：」", () => {
    const t = tasks.find((x) => x.place?.box === "上線" || x.place?.box === "監控");
    if (!t) return;
    const html = render(<Now task={t} spec={idle} onSpecDone={() => {}} />);
    const box = (t.place as NonNullable<Task["place"]>).box;
    expect(html.split(ICON).length - 1).toBeGreaterThanOrEqual(2);
    // 站名包在兩層 span 裡，比畫面上的字，不比原始 HTML。
    expect(html.replace(/<[^>]+>/g, "")).toContain(`${box}站：`);
  });

  it("「目前」沒位置：沒有圖示，仍寫「已關掉」", () => {
    const task = { ...(placed as Task), place: null };
    const html = render(<Now task={task} spec={idle} onSpecDone={() => {}} />);
    expect(html).toContain("已關掉");
    expect(html).not.toContain("station-name");
  });

  it("「經過」每一站前面有圖示，「（現在）」仍在", () => {
    const task = tasks.find((t) => t.line.edges.length > 0 && t.line.current) as Task;
    const html = render(<Walked line={task.line} />);
    expect(html).toContain("station-name");
    expect(iconBefore(html, task.line.current as string)).toBe(true);
    expect(html).toContain("（現在）");
  });

  it("「各站紀錄」八個分頁各有圖示，沒走過的帶「（沒走過）」", () => {
    const task = tasks.find((t) => t.line.stations.some((s) => !s.visited)) as Task;
    const html = render(<StationTabs task={task} />);
    const tabs = [...html.matchAll(/<button[^>]*role="tab"[\s\S]*?<\/button>/g)].map((m) => m[0]);
    expect(tabs.length).toBe(task.line.stations.length);
    for (const tab of tabs) expect(tab).toContain(ICON);
    expect(html).toContain("（沒走過）");
  });

  it("面板標題有圖示，字仍是「審查站（現在）」這一類", () => {
    const task = tasks[0] as Task;
    const station = { ...(task.line.stations.find((s) => s.station === "審查") as Task["line"]["stations"][number]), current: true };
    const html = render(<StationPanel station={station} pulls={[]} actions={false} />);
    expect(html).toMatch(/<h3[^>]*>[\s\S]*?station-name[\s\S]*?審查站（現在）/);
    expect(iconBefore(html, "審查站（現在）")).toBe(true);
  });
});
