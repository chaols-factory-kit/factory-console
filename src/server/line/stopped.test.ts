import { describe, expect, it } from "vitest";
import type { PullInfo, TimelineEvent } from "../source/types.ts";
import { findDispatchStopped } from "./stopped.ts";

const HEAD = "派工：autopilot 沒有合併這一筆，等你。";
const chain = [{ label: "fac-evidence", at: "2026-12-01T10:00:00Z" }];

function comment(at: string, body: string, actor = "factory-bot"): TimelineEvent {
  return { type: "commented", body, at, actor };
}

const stop = (reason?: string) => (reason === undefined ? `${HEAD}\n` : `${HEAD}\n\n理由：${reason}\n`);

describe("findDispatchStopped", () => {
  it("留言晚於最近的狀態標籤：回 at 與理由", () => {
    const r = findDispatchStopped([comment("2026-12-01T11:00:00Z", stop("要你看差異圖"))], chain, "factory-bot");
    expect(r).toEqual({ at: "2026-12-01T11:00:00Z", reason: "要你看差異圖" });
  });

  it("留言早於最近的狀態標籤：回 null", () => {
    expect(findDispatchStopped([comment("2026-12-01T09:00:00Z", stop("x"))], chain, "factory-bot")).toBeNull();
  });

  it("chain 是空的：算晚", () => {
    expect(findDispatchStopped([comment("2026-12-01T09:00:00Z", stop("x"))], [], "factory-bot")).not.toBeNull();
  });

  it("多則取最新的", () => {
    const r = findDispatchStopped(
      [comment("2026-12-01T12:00:00Z", stop("新")), comment("2026-12-01T11:00:00Z", stop("舊"))],
      chain,
      "factory-bot",
    );
    expect(r).toEqual({ at: "2026-12-01T12:00:00Z", reason: "新" });
  });

  it("最新的一則早於標籤、舊的更早：回 null", () => {
    const r = findDispatchStopped(
      [comment("2026-12-01T08:00:00Z", stop("a")), comment("2026-12-01T09:00:00Z", stop("b"))],
      chain,
      "factory-bot",
    );
    expect(r).toBeNull();
  });

  it("作者不是派工帳號：回 null", () => {
    expect(findDispatchStopped([comment("2026-12-01T11:00:00Z", stop("x"), "someone")], chain, "factory-bot")).toBeNull();
  });

  it("account 是 null：一律回 null", () => {
    expect(findDispatchStopped([comment("2026-12-01T11:00:00Z", stop("x"), "factory-bot")], chain, null)).toBeNull();
  });

  it("開頭不對：回 null", () => {
    expect(findDispatchStopped([comment("2026-12-01T11:00:00Z", `前言\n${HEAD}\n理由：x`)], chain, "factory-bot")).toBeNull();
    expect(findDispatchStopped([comment("2026-12-01T11:00:00Z", "派工：別的事\n理由：x")], chain, "factory-bot")).toBeNull();
  });

  it("沒有理由那一行：reason 是 null", () => {
    expect(findDispatchStopped([comment("2026-12-01T11:00:00Z", stop())], chain, "factory-bot")?.reason).toBeNull();
  });

  it("理由是空的：reason 是 null", () => {
    expect(findDispatchStopped([comment("2026-12-01T11:00:00Z", `${HEAD}\n理由：   \n`)], chain, "factory-bot")?.reason).toBeNull();
  });

  it("理由超過 80 字：截斷並補「…」", () => {
    const r = findDispatchStopped([comment("2026-12-01T11:00:00Z", stop("長".repeat(200)))], chain, "factory-bot");
    expect(r?.reason).toBe(`${"長".repeat(80)}…`);
  });

  it("理由剛好 80 字：不截斷", () => {
    const r = findDispatchStopped([comment("2026-12-01T11:00:00Z", stop("短".repeat(80)))], chain, "factory-bot");
    expect(r?.reason).toBe("短".repeat(80));
  });

  it("理由只取第一行；內容原樣當字串", () => {
    const r = findDispatchStopped([comment("2026-12-01T11:00:00Z", `${HEAD}\n理由：<b>x</b>\n第二行`)], chain, "factory-bot");
    expect(r?.reason).toBe("<b>x</b>");
  });

  it("沒有留言：回 null", () => {
    expect(findDispatchStopped([], chain, "factory-bot")).toBeNull();
  });

  describe("merged_at", () => {
    const stopC = [comment("2026-12-01T11:00:00Z", stop("x"))];
    const pull = (state: PullInfo["state"], merged_at?: string): PullInfo => ({
      number: 1,
      title: "t",
      body: "",
      branch: "b",
      state,
      head_sha: "s",
      ci: "success",
      reviews: [],
      comments: [],
      ...(merged_at === undefined ? {} : { merged_at }),
    });
    const run = (pulls: PullInfo[]) => findDispatchStopped(stopC, chain, "factory-bot", pulls);

    it("合併晚於留言：填 merged_at", () => {
      expect(run([pull("merged", "2026-12-01T12:00:00Z")])?.merged_at).toBe("2026-12-01T12:00:00Z");
    });
    it("合併早於留言：不填", () => {
      expect(run([pull("merged", "2026-12-01T10:30:00Z")])).not.toHaveProperty("merged_at");
    });
    it("沒有 PR：不填", () => {
      expect(run([])).not.toHaveProperty("merged_at");
    });
    it("時間壞掉：不填", () => {
      expect(run([pull("merged", "不是時間")])).not.toHaveProperty("merged_at");
    });
    it("沒合併的 PR 不算", () => {
      expect(run([pull("open"), pull("closed", "2026-12-01T12:00:00Z")])).not.toHaveProperty("merged_at");
    });
    it("多個取最晚", () => {
      const r = run([pull("merged", "2026-12-01T12:00:00Z"), pull("merged", "2026-12-01T14:00:00Z"), pull("merged", "2026-12-01T13:00:00Z")]);
      expect(r?.merged_at).toBe("2026-12-01T14:00:00Z");
    });
  });
});
