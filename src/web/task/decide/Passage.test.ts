import { describe, expect, it } from "vitest";
import type { HistoryEntry } from "../../../shared/history.ts";
import { PASSAGE_MAX, passageEntries } from "./Passage.tsx";

const entry = (text: string, over: Partial<HistoryEntry> = {}): HistoryEntry => ({ at: "2026-12-22T01:00:00Z", source: "status", text, parts: [], ...over });
const texts = (entries: HistoryEntry[]): string[] => passageEntries(entries).map((e) => e.text);

describe("passageEntries（新到舊進來，舊到新出去）", () => {
  it("不列省略的", () => {
    expect(texts([entry("新"), entry("略過 1 次", { extra: true }), entry("舊")])).toEqual(["舊", "新"]);
  });

  it("從你上一次回答之後算起；代你決定與自動不算你的回答", () => {
    const entries = [
      entry("之後"),
      entry("審查：代你決定", { source: "decision" }),
      entry("驗證：自動合併", { source: "decision" }),
      entry("規格：你核准需求", { source: "decision", answered: true }),
      entry("之前"),
    ];
    expect(texts(entries)).toEqual(["驗證：自動合併", "審查：代你決定", "之後"]);
  });

  it("省略的不占最多行數", () => {
    const entries = [...Array.from({ length: PASSAGE_MAX }, () => entry("略", { extra: true })), entry("舊")];
    expect(texts(entries)).toEqual(["舊"]);
  });
});
