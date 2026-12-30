import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { readPageOpens } from "./page-opens.ts";

// 從日誌數過去 7 天的開頁次數。見 specs/page-opens/design.md 6.2。

const NOW = Date.parse("2026-12-29T12:05:00Z");
// 每週結論同一個窗口：to 取到 10 分鐘，往前 7 天，左閉右開。
const FROM = "2026-12-22T12:00:00.000Z";
const TO = "2026-12-29T12:00:00.000Z";

const open = (t: string, where: string, more: Record<string, unknown> = {}): string =>
  JSON.stringify({ t, path: `/api/page-open#${where}`, status: 204, kind: "", ms: 1, ...more });

function logOf(...lines: string[]): string {
  const file = join(mkdtempSync(join(tmpdir(), "popens-")), "console.jsonl");
  writeFileSync(file, `${lines.join("\n")}\n`);
  return file;
}

describe("readPageOpens", () => {
  it("同一種頁電腦與手機分開數，沒打開過的頁不在 counts 裡", () => {
    const file = logOf(
      open("2026-12-28T00:00:00Z", "desktop/task"),
      open("2026-12-28T00:00:01Z", "desktop/task"),
      open("2026-12-28T00:00:02Z", "mobile/task"),
      open("2026-12-28T00:00:03Z", "mobile/more"),
    );
    expect(readPageOpens(file, NOW)).toMatchObject({
      ok: true,
      from: FROM,
      to: TO,
      counts: { task: { desktop: 2, mobile: 1 }, more: { desktop: 0, mobile: 1 } },
    });
    const r = readPageOpens(file, NOW);
    expect(r.ok && Object.keys(r.counts).sort()).toEqual(["more", "task"]);
  });

  it("窗口左閉右開：剛好在開頭的算，剛好在結尾的與更早的不算", () => {
    const file = logOf(
      open("2026-12-22T11:59:59Z", "desktop/line"),
      open(FROM, "desktop/task"),
      open(TO, "desktop/done"),
      open("2026-12-29T12:04:00Z", "desktop/learn"),
    );
    const r = readPageOpens(file, NOW);
    expect(r.ok && r.counts).toEqual({ task: { desktop: 1, mobile: 0 } });
  });

  it("不合格的行不算：狀態碼不是 204、清單外的字、那一種裝置沒有的頁、多出欄位、壞掉的 JSON、別的路徑", () => {
    const t = "2026-12-28T00:00:00Z";
    const file = logOf(
      open(t, "desktop/task", { status: 403 }),
      open(t, "desktop/zzz"),
      open(t, "desktop/waiting"),
      open(t, "tablet/task"),
      open(t, "desktop/task", { extra: 1 }),
      '{"t":"2026-12-28T00:00:00Z","path":"/api/page-open#desktop/task"',
      JSON.stringify({ t, path: "/api/load", status: 204, kind: "" }),
      JSON.stringify({ t, path: "/api/x/api/page-open#desktop/task", status: 204, kind: "" }),
    );
    expect(readPageOpens(file, NOW)).toEqual({ ok: true, from: FROM, to: TO, since: null, counts: {} });
  });

  it("舊紀錄裡已拿掉的頁（learn）的行不算進任何一頁，其他頁照舊", () => {
    const t = "2026-12-28T00:00:00Z";
    const file = logOf(open(t, "desktop/learn"), open(t, "mobile/learn"), open(t, "desktop/task"));
    const r = readPageOpens(file, NOW);
    expect(r.ok && r.counts).toEqual({ task: { desktop: 1, mobile: 0 } });
  });

  it("上線前形狀的行（四個欄位的開頁行）照樣算", () => {
    const file = logOf(JSON.stringify({ t: "2026-12-28T00:00:00Z", path: "/api/page-open#desktop/usage", status: 204, kind: "" }));
    const r = readPageOpens(file, NOW);
    expect(r.ok && r.counts).toEqual({ usage: { desktop: 1, mobile: 0 } });
  });

  it("整份日誌最早的開頁行晚於窗口開頭：since 是那一行的時間", () => {
    const file = logOf(open("2026-12-27T08:00:00Z", "desktop/task"), open("2026-12-26T08:30:00Z", "desktop/line"));
    const r = readPageOpens(file, NOW);
    expect(r.ok && r.since).toBe("2026-12-26T08:30:00.000Z");
  });

  it("窗口之前就有開頁行：已經記滿 7 天，since 是 null", () => {
    const file = logOf(open("2026-12-01T00:00:00Z", "desktop/task"), open("2026-12-28T00:00:00Z", "desktop/task"));
    const r = readPageOpens(file, NOW);
    expect(r.ok && r.since).toBeNull();
    expect(r.ok && r.counts).toEqual({ task: { desktop: 1, mobile: 0 } });
  });

  it("剛開始記、還沒進窗口：counts 是空的，since 有值", () => {
    const file = logOf(open("2026-12-29T12:03:00Z", "desktop/task"));
    expect(readPageOpens(file, NOW)).toEqual({ ok: true, from: FROM, to: TO, since: "2026-12-29T12:03:00.000Z", counts: {} });
  });

  it("沒有檔案：ok，counts 是空的", () => {
    const file = join(mkdtempSync(join(tmpdir(), "popens-")), "none.jsonl");
    expect(readPageOpens(file, NOW)).toEqual({ ok: true, from: FROM, to: TO, since: null, counts: {} });
  });

  it("讀不到（路徑是目錄）：ok 是假，不帶路徑與原因", () => {
    const dir = join(mkdtempSync(join(tmpdir(), "popens-")), "console.jsonl");
    mkdirSync(dir);
    expect(readPageOpens(dir, NOW)).toEqual({ ok: false });
  });
});
