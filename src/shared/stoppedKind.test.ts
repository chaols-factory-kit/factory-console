import { describe, expect, it } from "vitest";
import { isDispatchComment } from "../web/actions/decision.ts";
import type { Task } from "./model.ts";
import { stoppedKind } from "./stoppedKind.ts";
import { extractOutput, stoppedText } from "./stoppedText.ts";
import { decideLayout } from "../web/task/stations/triageScene.ts";

const NOTE = "<!-- fac-station: dispatch -->";
const NOW = Date.parse("2026-12-24T12:00:00Z");

interface Over {
  state?: "open" | "closed";
  box?: string;
  stopped_from?: string | null;
  labels?: string[];
  code?: string;
  at?: unknown;
  comments?: { body: string; at: string }[];
}
function task(o: Over = {}): Task {
  return {
    number: 9200,
    title: "t",
    body: "",
    state: o.state ?? "open",
    status_labels: o.labels ?? ["fac-ready"],
    place: { box: o.box ?? "實作", state: "waiting", since: null, stopped_from: o.stopped_from ?? null },
    line: {
      waiting: [],
      stations: [{ station: "實作", comments: (o.comments ?? []).map((c) => ({ ...c, station: null, presumed: false, impersonated: false })) }],
    },
    ...(o.code === undefined
      ? {}
      : { waiting_note: { code: o.code, human: false, reason: "", ...(o.at === undefined ? {} : { at: o.at }) } }),
  } as unknown as Task;
}

const failedBody = `${NOTE}\n派工：\`fac-implement\` 的工人失敗了（結束碼 1）。任務的狀態沒有往前。\n\n下面是它最後的輸出。\n\n~~~~text\n第一行\n第二行\n~~~~\n`;
const cutBody = `${NOTE}\n派工：\`fac-implement\` 的工人連續 3 次跑到一半被砍掉（機器重開）。派工停下來，不再重派。\n`;

describe("isDispatchComment", () => {
  it("第一行是 dispatch 註記才算", () => {
    expect(isDispatchComment(`${NOTE}\n內文`)).toBe(true);
    expect(isDispatchComment("內文\n" + NOTE)).toBe(false);
    expect(isDispatchComment("<!-- fac-station: fac-review -->\n內文")).toBe(false);
  });
});

describe("stoppedKind：前三種只認等待代號", () => {
  it.each([
    ["worker-failed", "failed"],
    ["worker-stopped", "stopped"],
    ["advanced-stuck", "stuck"],
  ])("%s 認成 %s", (code, kind) => {
    expect(stoppedKind(task({ code }))).toBe(kind);
  });
  it("代號對、留言沒有也認得（stuck 常常沒有留言）", () => {
    expect(stoppedKind(task({ code: "advanced-stuck", comments: [] }))).toBe("stuck");
  });
  it.each(["dispatched-before", "slots-full", "held", "ci-running"])("還在等派工的代號 %s 回 null", (code) => {
    expect(stoppedKind(task({ code }))).toBeNull();
  });
  it("分辨站回 null", () => {
    expect(stoppedKind(task({ code: "worker-failed", box: "分辨" }))).toBeNull();
  });
  it("關掉的任務回 null", () => {
    expect(stoppedKind(task({ code: "worker-failed", state: "closed" }))).toBeNull();
  });
  it("沒有等待代號、沒有留言回 null", () => {
    expect(stoppedKind(task())).toBeNull();
  });
});

describe("stoppedKind：cut", () => {
  const cut = (o: Over = {}) =>
    task({ labels: ["fac-needs-decision"], box: "待裁決", comments: [{ body: cutBody, at: "2026-12-24T10:00:00Z" }], ...o });
  it("標籤只有待裁決、最新派工留言含片語，認成 cut", () => {
    expect(stoppedKind(cut())).toBe("cut");
  });
  it("留言沒有那個片語回 null", () => {
    expect(stoppedKind(cut({ comments: [{ body: `${NOTE}\n派工：停下來了。\n`, at: "2026-12-24T10:00:00Z" }] }))).toBeNull();
  });
  it("不是派工貼的（沒有註記）回 null", () => {
    expect(stoppedKind(cut({ comments: [{ body: cutBody.replace(NOTE + "\n", ""), at: "2026-12-24T10:00:00Z" }] }))).toBeNull();
  });
  it("別人在第二行寫同一句不算", () => {
    const body = `${NOTE}\n別的話\n派工：跑到一半被砍掉\n`;
    expect(stoppedKind(cut({ comments: [{ body, at: "2026-12-24T10:00:00Z" }] }))).toBeNull();
  });
  it("最新一則不含片語就回 null（舊的被砍掉留言不算）", () => {
    const later = { body: `${NOTE}\n派工：停下來了。\n`, at: "2026-12-24T11:00:00Z" };
    expect(stoppedKind(cut({ comments: [{ body: cutBody, at: "2026-12-24T10:00:00Z" }, later] }))).toBeNull();
  });
  it("標籤不只待裁決回 null", () => {
    expect(stoppedKind(cut({ labels: ["fac-needs-decision", "fac-ready"] }))).toBeNull();
  });
  it("分辨站停下來的回 null", () => {
    expect(stoppedKind(cut({ stopped_from: "分辨" }))).toBeNull();
  });
  it("關掉的任務回 null", () => {
    expect(stoppedKind(cut({ state: "closed" }))).toBeNull();
  });
  it("cut 與 #2636 的提問標題同時存在時回 cut，decideLayout 排在它後面", () => {
    const body = `${NOTE}\n派工：連續 3 次跑到一半被砍掉。\n\n## 要廠主決定\n\n### 問題 1：怎麼辦\n\n| 選項 | 做法 | 影響 |\n|---|---|---|\n| A | x | y |\n\n建議：A。\n`;
    const t = cut({ comments: [{ body, at: "2026-12-24T10:00:00Z" }] });
    expect(stoppedKind(t)).toBe("cut");
    // 兩邊同時成立，所以呼叫的一側要先判 cut。
    expect(decideLayout(t)).toBe(true);
  });
});

describe("stoppedText", () => {
  const withComment = (code = "worker-failed") => task({ code, comments: [{ body: failedBody, at: "2026-12-24T10:00:00Z" }] });
  const rows = [
    ["failed", "工人失敗", "工人失敗了，任務的狀態沒有往前"],
    ["stopped", "工人停了", "工人停下來了，沒有寫問題"],
    ["stuck", "標籤沒變", "工人記成往前了，標籤卻沒變"],
    ["cut", "連續被砍掉", "工人連續跑到一半被砍掉"],
  ] as const;
  it.each(rows)("%s 的種類名與標題照 design 6.2", (kind, name, title) => {
    const t = stoppedText(withComment(), kind, NOW);
    expect(t.head.kindName).toBe(name);
    expect(t.title).toBe(title);
    expect(t.head.who).toBe("派工");
    expect(t.todo).toHaveLength(3);
  });
  it("三步照 design 6.3：failed、stopped、stuck、cut 各自不同開頭", () => {
    const first = rows.map(([k]) => stoppedText(withComment(), k, NOW).todo[0]);
    expect(first).toEqual([
      "看最後的輸出。",
      "看最後的輸出，確認做完沒。",
      "看執行紀錄，確認工人有沒有做。",
      "先看這台機器怎麼了（重開、記憶體、行程被砍）。",
    ]);
  });
  it("步驟不放按鈕、不寫 dispatch.py run --only", () => {
    for (const [k] of rows) {
      const joined = stoppedText(withComment(), k, NOW).todo.join("\n");
      expect(joined).not.toContain("--only");
      expect(joined).not.toContain("dispatch.py");
    }
  });
  it("副標是派工留言第一句原文加標籤那一句", () => {
    const t = stoppedText(withComment(), "failed", NOW);
    expect(t.subtitle).toBe("派工：`fac-implement` 的工人失敗了（結束碼 1）。任務的狀態沒有往前。 標籤現在是 fac-ready。");
  });
  it("沒有派工留言時副標只有標籤那一句，不補字", () => {
    const t = stoppedText(task({ code: "advanced-stuck" }), "stuck", NOW);
    expect(t.subtitle).toBe("標籤現在是 fac-ready。");
  });
  it("副標第一句超過 300 字截斷補「…」", () => {
    const body = `${NOTE}\n${"字".repeat(350)}\n`;
    const t = stoppedText(task({ code: "worker-failed", comments: [{ body, at: "2026-12-24T10:00:00Z" }] }), "failed", NOW);
    expect(t.subtitle.startsWith("字".repeat(300) + "…")).toBe(true);
  });
  it("最後輸出拆得出：取第一組 ~~~~text 之間的原文", () => {
    expect(stoppedText(withComment(), "failed", NOW).output).toBe("第一行\n第二行");
  });
  it("最後輸出拆不出：沒有圍欄、沒有關、空的都回 null", () => {
    expect(extractOutput(`${NOTE}\n沒有圍欄`)).toBeNull();
    expect(extractOutput("~~~~text\n沒關")).toBeNull();
    expect(extractOutput("~~~~text\n~~~~\n")).toBeNull();
    expect(stoppedText(task({ code: "advanced-stuck" }), "stuck", NOW).output).toBeNull();
  });
  it("字頭的時間：有留言用留言的，沒有留言用等待檔的 at，都沒有是 null", () => {
    const a = stoppedText(withComment(), "failed", NOW).head;
    expect(a.at).toBe("2026-12-24T10:00:00Z");
    expect(a.waitedMs).toBe(2 * 3600 * 1000);
    const b = stoppedText(task({ code: "advanced-stuck", at: "2026-12-24T11:00:00Z" }), "stuck", NOW).head;
    expect(b.at).toBe("2026-12-24T11:00:00Z");
    expect(b.waitedMs).toBe(3600 * 1000);
    const c = stoppedText(task({ code: "advanced-stuck" }), "stuck", NOW).head;
    expect(c.at).toBeNull();
    expect(c.waitedMs).toBeNull();
    const d = stoppedText(task({ code: "advanced-stuck", at: "不是時間" }), "stuck", NOW).head;
    expect(d.at).toBeNull();
  });
  it("站名取 place.box", () => {
    expect(stoppedText(withComment(), "failed", NOW).head.station).toBe("實作");
  });
});

describe("請求預算：stoppedKind 與 stoppedText 不呼叫任何來源", () => {
  it("沒有 fetch、沒有讀檔，同一份輸入同一份輸出", () => {
    const realFetch = globalThis.fetch;
    let calls = 0;
    globalThis.fetch = (() => {
      calls += 1;
      throw new Error("不該打網路");
    }) as typeof fetch;
    try {
      const t = task({ code: "worker-failed", comments: [{ body: failedBody, at: "2026-12-24T10:00:00Z" }] });
      const a = stoppedText(t, stoppedKind(t) ?? "failed", NOW);
      const b = stoppedText(t, stoppedKind(t) ?? "failed", NOW);
      expect(a).toEqual(b);
      expect(calls).toBe(0);
    } finally {
      globalThis.fetch = realFetch;
    }
  });
});
