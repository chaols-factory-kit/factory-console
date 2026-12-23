import { describe, expect, it } from "vitest";
import { deriveDecisions } from "./decider.ts";
import type { RawComment } from "./comments.ts";

const c = (body: string, at = "2026-01-01T00:00:00Z", actor = "o"): RawComment => ({ body, at, actor, source: "issue" });

const OWNER = "**代設核准：`design`**\n\n廠主原話：\n\n> 這道核准\n\n| | |\n|---|---|\n| 出處 | 對話 |";
const SETTING = "**核准（依關卡設定）：`tasks`**\n\n| | |\n|---|---|\n| 依據 | 設定 |";
const MERGE = "派工：autopilot 合併了 `abc1234`。\n\n| | |";

describe("decider", () => {
  it("approve-spec 的核准留言（帶廠主原話）是 owner", () => {
    const [d] = deriveDecisions([c(OWNER)]);
    expect(d?.who).toBe("owner");
    expect(d?.station).toBe("spec");
  });

  it("依關卡設定的核准與派工合併是 auto", () => {
    const r = deriveDecisions([c(SETTING, "2026-01-01T00:00:00Z"), c(MERGE, "2026-01-02T00:00:00Z")]);
    expect(r.map((d) => d.who)).toEqual(["auto", "auto"]);
    expect(r[1]?.station).toBe("verify");
  });

  it("標題像核准、內容不符（沒有廠主原話）是 unknown", () => {
    const r = deriveDecisions([c("**代設核准：`design`**\n\n我說的算", "2026-01-01T00:00:00Z", "o")]);
    expect(r[0]?.who).toBe("unknown");
  });

  it("廠主原話後面沒有引文是 unknown", () => {
    expect(deriveDecisions([c("**代設核准：`design`**\n\n廠主原話：\n\n")])[0]?.who).toBe("unknown");
  });

  it("冒充的帳號寫了假的自動通過標題，內容不符仍是 unknown", () => {
    const r = deriveDecisions([c("核准了，大家放心", "2026-01-01T00:00:00Z", "attacker")]);
    expect(r[0]?.who).toBe("unknown");
  });

  it("不看帳號：同樣內容換帳號結果一樣", () => {
    expect(deriveDecisions([c(OWNER, undefined, "someone-else")])[0]?.who).toBe("owner");
  });

  it("工人請廠主核准的留言不算決定", () => {
    expect(deriveDecisions([c("第一道 requirements 寫好了，已推到 `spec/1`。請核准或退回。")])).toEqual([]);
  });

  it("#2492 那句「核准或退回」不產生決定", () => {
    expect(deriveDecisions([c("第二道 `design` 寫好了，已推到 `spec/2492`。核准或退回。")])).toEqual([]);
  });

  it("gate 三道各一例", () => {
    const mk = (g: string): string => `**代設核准：\`${g}\`**\n\n廠主原話：\n\n> 好\n\n| | |\n|---|---|\n| 出處 | 對話 |`;
    const r = deriveDecisions([
      c(mk("requirements"), "2026-01-01T00:00:00Z"),
      c(mk("design"), "2026-01-01T00:01:00Z"),
      c(mk("tasks"), "2026-01-01T00:02:00Z"),
    ]);
    expect(r.map((d) => d.gate)).toEqual(["requirements", "design", "tasks"]);
  });

  it("沒有 gate 的決定不填 gate", () => {
    expect(deriveDecisions([c(MERGE)])[0]).not.toHaveProperty("gate");
  });

  it("quote 取廠主原話的引文，去掉 > 與署名行", () => {
    const body = "**代設核准：`design`**\n\n廠主原話：\n\n> 2468 requirements 核准\n> 第二行\n> —— 廠主，對話\n\n| | |\n|---|---|\n| 出處 | 對話 |";
    expect(deriveDecisions([c(body)])[0]?.quote).toBe("2468 requirements 核准\n第二行");
  });

  it("沒有原話不填 quote", () => {
    const d = deriveDecisions([c(SETTING)])[0]!;
    expect(d).not.toHaveProperty("quote");
    expect(d.gate).toBe("tasks");
  });

  it("出處是 factory.json 的 dispatch.autopilot 的預先核准是 auto", () => {
    const body =
      "**預先核准**：廠主看過嚴重性之後確認。\n\n廠主原話：\n\n> 整座工廠都開\n\n| | |\n|---|---|\n| 出處 | factory.json 的 dispatch.autopilot（對話） |";
    expect(deriveDecisions([c(body)])[0]?.who).toBe("auto");
  });

  it("一般留言不算決定", () => {
    expect(deriveDecisions([c("看起來不錯"), c("## 證據 — abc1234")])).toEqual([]);
  });

  it("每站只留最近 20 筆，由舊到新", () => {
    const many = Array.from({ length: 25 }, (_, i) => c(OWNER, `2026-01-01T00:${String(i).padStart(2, "0")}:00Z`));
    const r = deriveDecisions(many);
    expect(r).toHaveLength(20);
    expect(r[0]?.at).toBe("2026-01-01T00:05:00Z");
    expect(r.at(-1)?.at).toBe("2026-01-01T00:24:00Z");
  });
});
