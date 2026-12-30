import { describe, expect, it } from "vitest";
import {
  isQueued,
  kickedWithoutOwner,
  ROUND_MS,
  typicalMinutes,
  whoIsMoving,
  type MovingInput,
  type QueueEvent,
} from "./queue.ts";

const base: MovingInput = { entry: null, openBlockers: [], ownerReason: "還沒按合併" };

describe("typicalMinutes：平常幾分鐘", () => {
  const min = (n: number): number => n * 60_000;

  it("空清單是 null", () => {
    expect(typicalMinutes([])).toBeNull();
  });

  it("4 個是 null，5 個才算", () => {
    expect(typicalMinutes([1, 2, 3, 4].map(min))).toBeNull();
    expect(typicalMinutes([5, 1, 4, 2, 3].map(min))).toEqual({ min: 1, max: 5 });
  });

  it("超過 20 個只算前 20 個（新的在前）", () => {
    const recent = Array.from({ length: 20 }, (_, i) => min(i + 1));
    const old = Array.from({ length: 10 }, () => min(100));
    expect(typicalMinutes([...recent, ...old])).toEqual({ min: 2, max: 18 });
  });

  it("不到 1 分鐘的不算，剛好 1 分鐘算", () => {
    expect(typicalMinutes([59_999, 30_000, min(6), min(6), min(6), min(6)])).toBeNull();
    expect(typicalMinutes([59_999, min(1), min(6), min(6), min(6), min(6)])).toEqual({ min: 1, max: 6 });
  });

  it("各自四捨五入到分鐘", () => {
    expect(typicalMinutes([329_000, 330_000, 330_000, 330_000, 569_000])).toEqual({ min: 5, max: 9 });
  });

  it("不改傳進來的清單", () => {
    const list = [5, 1, 4, 2, 3].map(min);
    typicalMinutes(list);
    expect(list).toEqual([5, 1, 4, 2, 3].map(min));
  });
});

describe("isQueued", () => {
  it("開著的 PR 帶 queue 才算", () => {
    expect(isQueued({ pulls: [{ state: "open", queue: { position: 1, state: "QUEUED" } }] })).toBe(true);
    expect(isQueued({ pulls: [{ state: "open", queue: null }] })).toBe(false);
    expect(isQueued({ pulls: [{ state: "open" }] })).toBe(false);
    expect(isQueued({ pulls: [{ state: "closed", queue: { position: 1, state: "QUEUED" } }] })).toBe(false);
    expect(isQueued({ pulls: [{ state: "merged", queue: { position: 1, state: "QUEUED" } }] })).toBe(false);
  });
});

describe("whoIsMoving：Requirement 2", () => {
  it("2.3 下一輪處理這一筆", () => {
    const r = whoIsMoving({ ...base, nextRound: { since: "2026-12-14T01:00:00Z" } });
    expect(r).toEqual({ kind: "moving", who: "派工", text: "派工：下一輪處理這一筆", since: "2026-12-14T01:00:00Z" });
  });
  it("2.4 PR 的檢查在跑", () => {
    const r = whoIsMoving({ ...base, checksRunning: { since: "t" } });
    expect(r).toEqual({ kind: "moving", who: "GitHub CI", text: "GitHub CI：跑 PR 的檢查", since: "t" });
  });
  it("2.5 讓 PR 跟上 main", () => {
    const r = whoIsMoving({ ...base, behind: { since: "t" } });
    expect(r).toMatchObject({ kind: "moving", text: "派工：讓 PR 跟上 main" });
  });
  it("2.6 等 #N 先合併", () => {
    const r = whoIsMoving({ ...base, openBlockers: [12, 15] });
    expect(r).toMatchObject({ kind: "moving", who: "派工", text: "派工：等 #12、#15 先合併" });
  });
  it("2.7 佇列排隊，第 N 位", () => {
    const r = whoIsMoving({ ...base, entry: { position: 3, state: "QUEUED" }, entrySince: "t" });
    expect(r).toEqual({ kind: "moving", who: "合併佇列", text: "合併佇列：排隊，第 3 位", since: "t" });
  });
  it("2.8 佇列拿 main 加上這一筆重跑", () => {
    const r = whoIsMoving({ ...base, entry: { position: 1, state: "AWAITING_CHECKS" } });
    expect(r).toMatchObject({ kind: "moving", who: "GitHub CI", text: "GitHub CI：在佇列裡拿 main 加上這一筆重跑" });
  });
  it("2.9 被移出，CI 還沒停", () => {
    const r = whoIsMoving({ ...base, removedCiRunning: { since: "t" } });
    expect(r).toMatchObject({ kind: "moving", text: "派工：被移出佇列，等 CI 停下來" });
  });
  it("2.10 CI 被取消，重新送進（第 n 次）", () => {
    const r = whoIsMoving({ ...base, requeuedAfterCancel: { n: 2, since: "t" } });
    expect(r).toMatchObject({ kind: "moving", text: "派工：CI 被取消，重新送進佇列（第 2 次）" });
  });
  it("2.11 沒有人在動：等廠主與理由", () => {
    expect(whoIsMoving(base)).toEqual({ kind: "owner", reason: "還沒按合併" });
    expect(whoIsMoving({ ...base, ownerReason: "CI 紅了" })).toEqual({ kind: "owner", reason: "CI 紅了" });
  });
  it("2.12 讀不到就是讀不到，不管別的條件", () => {
    const r = whoIsMoving({ ...base, unreadable: "502 Bad Gateway", entry: { position: 1, state: "QUEUED" }, behind: { since: "t" } });
    expect(r).toEqual({ kind: "unreadable", reason: "502 Bad Gateway" });
  });
  it("順序：同時被移出又落後，寫被移出", () => {
    const r = whoIsMoving({ ...base, removedCiRunning: { since: "t" }, behind: { since: "t" } });
    expect(r).toMatchObject({ text: "派工：被移出佇列，等 CI 停下來" });
  });
  it("順序：落後又等別筆，寫落後；等別筆又檢查在跑，寫等別筆", () => {
    expect(whoIsMoving({ ...base, behind: { since: "t" }, openBlockers: [1] })).toMatchObject({ text: "派工：讓 PR 跟上 main" });
    expect(whoIsMoving({ ...base, openBlockers: [1], checksRunning: { since: "t" } })).toMatchObject({ text: "派工：等 #1 先合併" });
  });
  it("順序：在佇列裡優先於被移出", () => {
    const r = whoIsMoving({ ...base, entry: { position: 2, state: "QUEUED" }, removedCiRunning: { since: "t" } });
    expect(r).toMatchObject({ who: "合併佇列" });
  });
});

describe("kickedWithoutOwner", () => {
  const now = Date.parse("2026-12-14T12:00:00Z");
  const ev = (kind: QueueEvent["kind"], msAgo: number): QueueEvent => ({
    at: new Date(now - msAgo).toISOString(),
    kind,
    reason: kind === "removed" ? "failed_checks" : null,
    ci_url: null,
  });

  it("剛好一輪不算，多一毫秒才算", () => {
    expect(kickedWithoutOwner({ pullOpen: true, events: [ev("removed", ROUND_MS)] }, now)).toBe(false);
    expect(kickedWithoutOwner({ pullOpen: true, events: [ev("removed", ROUND_MS + 1)] }, now)).toBe(true);
  });
  it("PR 已關掉不算", () => {
    expect(kickedWithoutOwner({ pullOpen: false, events: [ev("removed", ROUND_MS * 3)] }, now)).toBe(false);
  });
  it("後來又被送進去不算", () => {
    const events = [ev("enqueued", ROUND_MS * 4), ev("removed", ROUND_MS * 3), ev("enqueued", ROUND_MS * 2)];
    expect(kickedWithoutOwner({ pullOpen: true, events }, now)).toBe(false);
  });
  it("事件順序亂的也看最近一次；沒有事件不算", () => {
    const events = [ev("removed", ROUND_MS * 2), ev("enqueued", ROUND_MS * 3)];
    expect(kickedWithoutOwner({ pullOpen: true, events }, now)).toBe(true);
    expect(kickedWithoutOwner({ pullOpen: true, events: [] }, now)).toBe(false);
  });
});
