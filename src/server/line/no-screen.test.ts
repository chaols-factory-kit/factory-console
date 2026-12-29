import { describe, expect, it } from "vitest";
import type { IssueRef, PullInfo } from "../source/types.ts";
import { toTask, type LineContext } from "../routes/read.ts";
import { levelOfNote, nothingToSee } from "./no-screen.ts";
import type { DispatchTable } from "./table.ts";

const HEAD = "abcdef1234567890abcdef1234567890abcdef12";

const note = (body: string, at: string, actor = "bot") => ({ body, at, actor });
const risk = (over: { sha?: string; cell?: string; at?: string; actor?: string } = {}) =>
  note(
    `## 風險說明 — ${over.sha ?? "abcdef1"}\n\n落在哪一格：${over.cell ?? "好撤銷 × 小範圍"}。直接合併。`,
    over.at ?? "2026-01-01T01:00:00Z",
    over.actor ?? "bot",
  );
const evidence = (over: { sha?: string; lines?: string; at?: string; actor?: string } = {}) =>
  note(
    `## 證據 — ${over.sha ?? "abcdef1"}\n\n${over.lines ?? "整筆沒有可操作的畫面：是"}\n\n### 看到了什麼`,
    over.at ?? "2026-01-01T02:00:00Z",
    over.actor ?? "bot",
  );

function pull(over: Partial<PullInfo> = {}): PullInfo {
  return {
    number: 9, title: "t", body: "", branch: "task/7", state: "open",
    head_sha: HEAD, ci: "success", reviews: [], comments: [risk(), evidence()], ...over,
  };
}
const LINE = "驗證：沒有可操作的畫面";
const sees = (over: Partial<PullInfo> = {}): boolean => nothingToSee([pull(over)], "bot", LINE);
const seesBody = (body: unknown): boolean => nothingToSee([pull()], "bot", body);

describe("nothingToSee：任務內文那一行", () => {
  it.each([
    ["單獨一行", "驗證：沒有可操作的畫面"],
    ["清單符號", "- 驗證：沒有可操作的畫面"],
    ["引用符號、半形冒號", "> 驗證: 沒有可操作的畫面"],
    ["整行粗體", "**驗證：沒有可操作的畫面**"],
    ["前後有別的行", "做這件事。\n\n驗證：沒有可操作的畫面\n\n其他。"],
    ["CRLF 換行", "做這件事。\r\n驗證：沒有可操作的畫面\r\n其他。\r\n"],
    ["半形冒號、沒有空格", "驗證:沒有可操作的畫面"],
  ])("算：%s", (_name, body) => {
    expect(seesBody(body)).toBe(true);
  });

  it.each([
    ["在句子中間", "內文要寫「驗證：沒有可操作的畫面」"],
    ["粗體只包「驗證」", "**驗證**：沒有可操作的畫面"],
    ["沒有那一行", "做這件事。"],
    ["空字串", ""],
    ["undefined", undefined],
    ["null", null],
  ])("不算：%s", (_name, body) => {
    expect(seesBody(body)).toBe(false);
  });
});

describe("nothingToSee：其他七個條件全部成立", () => {
  it("全部成立回 true", () => {
    expect(sees()).toBe(true);
  });

  describe("1 開著的 PR 剛好一個", () => {
    it("沒有開著的", () => {
      expect(nothingToSee([], "bot", LINE)).toBe(false);
      expect(sees({ state: "merged" })).toBe(false);
      expect(sees({ state: "closed" })).toBe(false);
    });
    it("兩個開著的", () => {
      expect(nothingToSee([pull(), pull({ number: 10 })], "bot", LINE)).toBe(false);
    });
    it("旁邊有關掉的不算數", () => {
      expect(nothingToSee([pull({ number: 8, state: "closed", comments: [] }), pull()], "bot", LINE)).toBe(true);
    });
  });

  describe("2 兩種留言都要有，而且是工廠帳號寫的", () => {
    it("沒有證據", () => {
      expect(sees({ comments: [risk()] })).toBe(false);
    });
    it("沒有風險說明", () => {
      expect(sees({ comments: [evidence()] })).toBe(false);
    });
    it("別人寫的不算", () => {
      expect(sees({ comments: [risk(), evidence({ actor: "someone" })] })).toBe(false);
      expect(sees({ comments: [risk({ actor: "someone" }), evidence()] })).toBe(false);
    });
    it("帳號問不到回 false", () => {
      expect(nothingToSee([pull()], null, LINE)).toBe(false);
    });
    it("第一行是站名註記照樣認得", () => {
      const tagged = { ...evidence(), body: `<!-- fac-station: fac-verify -->\n${evidence().body}` };
      expect(sees({ comments: [risk(), tagged] })).toBe(true);
    });
  });

  describe("3 兩則的 commit 碼都對得上 head", () => {
    it("證據對不上", () => {
      expect(sees({ comments: [risk(), evidence({ sha: "1111111" })] })).toBe(false);
    });
    it("風險說明對不上", () => {
      expect(sees({ comments: [risk({ sha: "1111111" }), evidence()] })).toBe(false);
    });
    it("較舊而對得上的證據後面還有一則新的、對不上的：回 false", () => {
      expect(sees({ comments: [risk(), evidence(), evidence({ sha: "1111111", at: "2026-01-02T00:00:00Z" })] })).toBe(false);
    });
    it("最新照留言時間，不照排列順序", () => {
      expect(sees({ comments: [risk(), evidence({ sha: "1111111", at: "2026-01-02T00:00:00Z" }), evidence()] })).toBe(false);
    });
  });

  it("4 證據沒有那一行", () => {
    expect(sees({ comments: [risk(), evidence({ lines: "看得到畫面" })] })).toBe(false);
    expect(sees({ comments: [risk(), evidence({ lines: "整筆沒有可操作的畫面：是，但首頁看得到" })] })).toBe(false);
    expect(sees({ comments: [risk(), evidence({ lines: "- 整筆沒有可操作的畫面：是" })] })).toBe(false);
  });

  it("5 證據寫了兩次比對不一致", () => {
    expect(sees({ comments: [risk(), evidence({ lines: "整筆沒有可操作的畫面：是\n兩次比對不一致：是" })] })).toBe(false);
  });

  it("6 風險說明不是好撤銷 × 小範圍，或讀不出格", () => {
    for (const cell of ["好撤銷 × 大範圍", "難撤銷 × 小範圍", "難撤銷 × 大範圍", "看不出來"]) {
      expect(sees({ comments: [risk({ cell }), evidence()] })).toBe(false);
    }
  });

  it("7 CI：全綠、在跑、紅而派工會接手才算", () => {
    expect(sees({ ci: "success" })).toBe(true);
    expect(sees({ ci: "pending" })).toBe(true);
    expect(sees({ ci: "failure", ci_followup: true })).toBe(true);
    expect(sees({ ci: "failure" })).toBe(false);
    expect(sees({ ci: "none" })).toBe(false);
  });
});

const checkNote = (level: string, extra = "") =>
  `<!-- fac-station: fac-review -->\n## 程式檢查結果 — abcdef1\n\n${level}\n\n建議：通過。沒有要你看的\n${extra}`;

describe("levelOfNote：新寫法", () => {
  it.each([
    ["一般（好撤銷，影響少數人）", "好撤銷", "小範圍"],
    ["留意（好撤銷，影響很多人）", "好撤銷", "大範圍"],
    ["重要（難撤銷，影響少數人）", "難撤銷", "小範圍"],
    ["重大（難撤銷，影響很多人）", "難撤銷", "大範圍"],
  ])("%s", (level, reversibility, scope) => {
    expect(levelOfNote(checkNote(`等級：${level}`))).toEqual({ reversibility, scope });
    expect(levelOfNote(checkNote(`等級：${level}`).replaceAll("\n", "\r\n"))).toEqual({ reversibility, scope });
  });

  it.each([
    ["名稱與括號矛盾", "等級：一般（難撤銷，影響很多人）"],
    ["只有一半矛盾", "等級：一般（好撤銷，影響很多人）"],
    ["半形括號", "等級：一般(好撤銷，影響少數人)"],
    ["缺等級行", ""],
    ["只有舊寫法那一行", "落在哪一格：好撤銷 × 小範圍。"],
    ["後面多了字", "等級：一般（好撤銷，影響少數人）？重大"],
  ])("讀不出：%s", (_name, level) => {
    expect(levelOfNote(checkNote(level))).toBeNull();
  });

  it("只看第一個等級行", () => {
    expect(levelOfNote(checkNote("等級：看不出來", "等級：一般（好撤銷，影響少數人）"))).toBeNull();
  });
});

describe("levelOfNote：舊寫法", () => {
  it("照舊讀「落在哪一格」，不讀等級行", () => {
    expect(levelOfNote(risk({ cell: "難撤銷 × 大範圍" }).body)).toEqual({ reversibility: "難撤銷", scope: "大範圍" });
    expect(levelOfNote("## 風險說明 — abcdef1\n\n等級：一般（好撤銷，影響少數人）")).toBeNull();
  });
});

describe("nothingToSee：新寫法", () => {
  const sees = (body: string): boolean =>
    nothingToSee([pull({ comments: [note(body, "2026-01-01T01:00:00Z"), evidence()] })], "bot", LINE);

  it("好撤銷 × 小範圍才算", () => {
    expect(sees(checkNote("等級：一般（好撤銷，影響少數人）"))).toBe(true);
    for (const level of ["留意（好撤銷，影響很多人）", "重要（難撤銷，影響少數人）", "重大（難撤銷，影響很多人）"]) {
      expect(sees(checkNote(`等級：${level}`)), level).toBe(false);
    }
  });

  it("讀不出就不算，後面的逐點寫著舊寫法的格也一樣", () => {
    expect(sees(checkNote("等級：一般(好撤銷，影響少數人)", "落在哪一格：好撤銷 × 小範圍"))).toBe(false);
    expect(sees(checkNote("", ""))).toBe(false);
  });
});

describe("toTask 的 nothing_to_see", () => {
  const table: DispatchTable = {
    entries: { "fac-evidence": ["fac-ship", "evidence"] },
    statusLabels: new Set(["fac-evidence", "fac-in-pr"]),
    nodeOf: (label: string) => ({ kind: "station", station: label === "fac-in-pr" ? "審查" : "驗證" }),
  } as unknown as DispatchTable;
  const line: LineContext = { table, dispatchRecords: () => ({}), account: "bot", traces: () => ({ get: () => [] }) };
  const build = (labels: string[], over: Partial<IssueRef> = {}, pulls: PullInfo[] = [pull()]) =>
    toTask(
      { number: 7, title: "t", body: LINE, state: "open", labels, created_at: "2026-01-01T00:00:00Z", ...over } as IssueRef,
      [], pulls, [], line, { get: () => [] },
    );

  it("停在驗證關卡而條件成立：true", () => {
    expect(build(["fac-evidence", "fac-sev-normal"]).nothing_to_see).toBe(true);
  });

  it("同一筆任務內文加上那一行才有，拿掉就沒有", () => {
    const labels = ["fac-evidence", "fac-sev-normal"];
    expect(build(labels, { body: "做這件事。" })).not.toHaveProperty("nothing_to_see");
    expect(build(labels, { body: `做這件事。\n\n${LINE}` }).nothing_to_see).toBe(true);
    expect(build(labels, { body: "做這件事。" })).not.toHaveProperty("nothing_to_see");
  });

  it("不在驗證關卡沒有這個欄位", () => {
    expect(build(["fac-in-pr"])).not.toHaveProperty("nothing_to_see");
    expect(build([])).not.toHaveProperty("nothing_to_see");
  });

  it("帶兩個狀態標籤沒有這個欄位", () => {
    expect(build(["fac-evidence", "fac-in-pr"])).not.toHaveProperty("nothing_to_see");
  });

  it("任務關掉了沒有這個欄位", () => {
    expect(build(["fac-evidence"], { state: "closed" })).not.toHaveProperty("nothing_to_see");
  });

  it("條件不成立沒有這個欄位，不是寫 false", () => {
    expect(build(["fac-evidence"], {}, [pull({ ci: "none" })])).not.toHaveProperty("nothing_to_see");
  });
});
