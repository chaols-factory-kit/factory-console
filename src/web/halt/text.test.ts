import { describe, expect, it } from "vitest";
import type { DispatchHalt } from "../../shared/dispatch-halt.ts";
import type { Quota } from "../../shared/model.ts";
import { haltText, mergesQuota, quotaReason, sinceText, type Part } from "./text.ts";

const plain = (parts: Part[]): string => parts.map((p) => (typeof p === "number" ? `#${p}` : p)).join("");

const halted = (code: string, over: Partial<Extract<DispatchHalt, { kind: "halted" }>> = {}): DispatchHalt => ({
  kind: "halted",
  code,
  reason: "派工寫的那一句",
  since: null,
  running: [9702],
  ...over,
});

// requirements「每一種原因寫什麼字」那張表，一字不差。
const TABLE: [string, DispatchHalt, "auto" | "act", string, string][] = [
  [
    "換成新版",
    halted("code-changed"),
    "auto",
    "派工程式換了新版，等 #9702 做完就換過去。會自己恢復。",
    "派工換成新版，要先等 #9702 做完。恢復後會接著排這一筆。",
  ],
  ["用量上限", halted("usage-limit"), "auto", "撞到用量上限，正在冷卻。會自己恢復。", "撞到用量上限，正在冷卻。恢復後會接著排這一筆。"],
  [
    "Docker",
    halted("docker-down"),
    "act",
    "Docker 連不到，工人起不來。請打開 Docker Desktop，連上之後會自己恢復。",
    "Docker 連不到，工人起不來。請打開 Docker Desktop，恢復後會接著排這一筆。",
  ],
  [
    "派工沒有回報",
    { kind: "silent", last_at: "2026-12-04T11:40:00Z" },
    "act",
    "派工超過 5 分鐘沒有回報，可能沒有在跑。請看一下主機。",
    "派工超過 5 分鐘沒有回報，不知道什麼時候會排這一筆。",
  ],
  [
    "GitHub 額度",
    halted("github-quota"),
    "auto",
    "GitHub 額度低於派工的門檻。額度重置後會自己恢復。",
    "GitHub 額度低於派工的門檻。恢復後會接著排這一筆。",
  ],
  ["問 GitHub 失敗", halted("github-down"), "auto", "派工問 GitHub 失敗，下一次會再試。會自己恢復。", "派工問 GitHub 失敗。恢復後會接著排這一筆。"],
  ["網路", halted("network-down"), "auto", "連不到模型的服務，正在等網路恢復。會自己恢復。", "連不到模型的服務。恢復後會接著排這一筆。"],
  ["工人上限", halted("max-starts"), "auto", "連續起的工人到上限了，下一次派工會接著做。會自己恢復。", "連續起的工人到上限了。恢復後會接著排這一筆。"],
  [
    "GitHub App",
    halted("github-app"),
    "act",
    "換不到 GitHub App 的權杖。請檢查主機上 GitHub App 的設定，修好後會自己恢復。",
    "換不到 GitHub App 的權杖。請檢查主機上 GitHub App 的設定，恢復後會接著排這一筆。",
  ],
  [
    "不在預設分支",
    halted("off-default-branch"),
    "act",
    "主機上的工廠資料夾不在預設分支上。請切回預設分支，之後會自己恢復。",
    "主機上的工廠資料夾不在預設分支上。請切回預設分支，恢復後會接著排這一筆。",
  ],
];

describe("haltText：每一種原因寫什麼字", () => {
  it.each(TABLE)("%s", (_name, halt, tone, home, task) => {
    const t = haltText(halt);
    expect(t.title).toBe(halt.kind === "halted" ? "派工暫停中" : "不知道派工的狀態");
    expect(t.tone).toBe(tone);
    expect(plain(t.home)).toBe(home);
    expect(plain(t.task)).toBe(task);
  });

  it("換成新版而手上沒有任何編號：寫「等手上的工人結束」", () => {
    const t = haltText(halted("code-changed", { running: [] }));
    expect(plain(t.home)).toBe("派工程式換了新版，等手上的工人結束就換過去。會自己恢復。");
    expect(plain(t.task)).toBe("派工換成新版，要先等手上的工人結束。恢復後會接著排這一筆。");
  });

  it("換成新版而手上好幾筆：全部列出，編號是獨立的一段", () => {
    const t = haltText(halted("code-changed", { running: [9702, 9703, 9710] }));
    expect(plain(t.home)).toBe("派工程式換了新版，等 #9702、#9703、#9710 做完就換過去。會自己恢復。");
    expect(plain(t.task)).toBe("派工換成新版，要先等 #9702、#9703、#9710 做完。恢復後會接著排這一筆。");
    expect(t.home.filter((p) => typeof p === "number")).toEqual([9702, 9703, 9710]);
    expect(t.task.filter((p) => typeof p === "number")).toEqual([9702, 9703, 9710]);
  });

  it("不認得的代號：灰色，照抄派工寫的那一句", () => {
    const t = haltText(halted("something-new", { reason: "派工說的話" }));
    expect(t).toMatchObject({ title: "派工暫停中", tone: "auto" });
    expect(plain(t.home)).toBe("派工說的話");
    expect(plain(t.task)).toBe("派工說的話。恢復後會接著排這一筆。");
  });

  it("不認得的代號，原因本來就有句號：任務頁不重複句號", () => {
    expect(plain(haltText(halted("x", { reason: "派工說的話。" })).task)).toBe("派工說的話。恢復後會接著排這一筆。");
  });

  it("代號剛好是物件本來就有的名字：當成不認得", () => {
    expect(plain(haltText(halted("constructor")).home)).toBe("派工寫的那一句");
  });

  it("紀錄讀不懂", () => {
    const t = haltText({ kind: "unreadable" });
    expect(t).toMatchObject({ title: "不知道派工的狀態", tone: "act" });
    expect(plain(t.home)).toBe("派工的紀錄讀不到。請看一下主機。");
    expect(plain(t.task)).toBe("派工的紀錄讀不到，不知道什麼時候會排這一筆。");
  });
});

// 用本機時間造，時區不同結果一樣。
const at = (day: number, h: number, m: number, s = 0): string => new Date(2026, 11, day, h, m, s).toISOString();

describe("sinceText：停了多久與最後一次紀錄", () => {
  const now = at(4, 12, 0);
  const since = (iso: string | null): string => sinceText(halted("usage-limit", { since: iso }), now);

  it.each([
    [at(4, 11, 59, 30), "不到 1 分鐘"],
    [at(4, 11, 59), "已 1 分鐘"],
    [at(4, 11, 37), "已 23 分鐘"],
    [at(4, 11, 0, 30), "已 59 分鐘"],
    [at(4, 11, 0), "已 1 小時"],
    [at(4, 10, 55), "已 1 小時 5 分鐘"],
    [at(3, 10, 0), "已 26 小時"],
  ])("since %s → %s", (iso, text) => {
    expect(since(iso)).toBe(text);
  });

  it("算不出來就不寫", () => {
    expect(since(null)).toBe("");
    expect(since("不是時間")).toBe("");
  });

  it("沒有回報：同一天只寫時間，不是今天加日期", () => {
    expect(sinceText({ kind: "silent", last_at: at(4, 11, 40) }, now)).toBe("最後一次紀錄 11:40");
    expect(sinceText({ kind: "silent", last_at: at(3, 23, 46) }, now)).toBe("最後一次紀錄 12-03 23:46");
  });

  it("紀錄讀不懂：右邊沒有字", () => {
    expect(sinceText({ kind: "unreadable" }, now)).toBe("");
  });
});

describe("合併額度橫幅", () => {
  const low: Quota = { state: "low", remaining: 120, reset_at: at(4, 13, 5) };
  const out: Quota = { state: "out", remaining: 0, reset_at: at(4, 13, 5) };

  it("只有原因是額度而且手上有 Quota 時合併", () => {
    expect(mergesQuota(halted("github-quota"), low)).toBe(true);
    expect(mergesQuota(halted("github-quota"), out)).toBe(true);
    expect(mergesQuota(halted("github-quota"), null)).toBe(false);
    expect(mergesQuota(halted("usage-limit"), low)).toBe(false);
    expect(mergesQuota({ kind: "unreadable" }, low)).toBe(false);
    expect(mergesQuota(null, low)).toBe(false);
  });

  it("還沒用完：剩幾次與重置時間", () => {
    expect(quotaReason(low, at(4, 12, 0))).toBe("GitHub 額度低於派工的門檻。剩 120 次，13:05 重置。");
  });

  it("用完：畫面停在哪個時間、恢復時間", () => {
    expect(quotaReason(out, at(4, 11, 58))).toBe("GitHub 額度用完，畫面停在 11:58。13:05 恢復。");
  });

  it("用完而沒有 readAt：省掉「畫面停在」那一句", () => {
    expect(quotaReason(out, null)).toBe("GitHub 額度用完。13:05 恢復。");
  });
});
