import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { UPGRADE_CONFIRM_LABEL, UPGRADE_LABEL, UPGRADE_SKIP_LABEL, type ScaffoldView } from "../../shared/scaffold-diff.ts";
import { parseUpgradeFile, readInstalledCommit, readUpgradeFile } from "../local/scaffold-upgrade.ts";
import type { UpgradeRequest } from "../source/types.ts";
import { buildScaffoldView } from "./view.ts";

// 狀態推導。規則見 specs/scaffold-diff/design.md 6.1。

const OLD = "1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const NEW = "2222222bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const OTHER = "3333333ccccccccccccccccccccccccccccccccc";
const CHECKED = "2026-12-04T11:00:00Z";

type Json = Record<string, unknown>;

const change = (title: string, over: Json = {}): Json => ({
  title,
  stations: ["規格站", "驗證站"],
  before: "改前的做法",
  after: "改後的做法",
  gates: "same",
  noted: true,
  ...over,
});

const diff = (over: Json = {}): Json => ({
  checked_at: CHECKED,
  reachable: true,
  current: { commit: OLD, date: "2026-12-02T08:00:00Z" },
  latest: { commit: NEW, date: "2026-12-03T09:00:00Z" },
  up_to_date: false,
  changes: [change("第一項"), change("第二項")],
  checks: {
    untouched: { ok: true, files: [] },
    gates: { ok: true, looser: [], unknown: [] },
    manual: { ok: true, files: [] },
  },
  ...over,
});

const job = (state: string, over: Json = {}): Json => ({ issue: 10, target: NEW, state, why: null, ...over });

const request = (number: number, over: Partial<UpgradeRequest> = {}): UpgradeRequest => ({
  number,
  state: "open",
  labels: [UPGRADE_LABEL],
  title: `升級腳手架 ${NEW}`,
  body: "",
  ...over,
});

const skip = (number: number, over: Partial<UpgradeRequest> = {}): UpgradeRequest =>
  request(number, {
    state: "closed",
    labels: [UPGRADE_SKIP_LABEL],
    title: `略過腳手架 ${NEW}`,
    body: "- 第一項\n- 第二項\n",
    ...over,
  });

const confirmed = [UPGRADE_LABEL, UPGRADE_CONFIRM_LABEL];

function view(o: {
  diff?: Json;
  job?: Json;
  requests?: UpgradeRequest[];
  installed?: string | null;
  requestsFail?: string;
} = {}): ScaffoldView {
  return buildScaffoldView({
    file: parseUpgradeFile({ diff: o.diff ?? diff(), ...(o.job ? { job: o.job } : {}) }),
    installed: o.installed === undefined ? OLD : o.installed,
    requests:
      o.requestsFail !== undefined ? { ok: false, reason: o.requestsFail } : { ok: true, list: o.requests ?? [] },
  });
}

const stateOf = (v: ScaffoldView): string => (v.ok ? v.state : "失敗");

describe("推導表", () => {
  it("第 1 列：讀升級檔失敗是 ok: false", () => {
    const v = view({ diff: { checked_at: CHECKED, reachable: false, error: "連不上腳手架的遠端，查不到" } });
    expect(v).toEqual({ ok: false, reason: "連不上腳手架的遠端，查不到", checkedAt: CHECKED, card: null });
  });

  it("第 1 列：升級任務讀不到是 ok: false", () => {
    const v = view({ requestsFail: "伺服器錯誤" });
    expect(v).toMatchObject({ ok: false, reason: "讀不到 GitHub：伺服器錯誤", checkedAt: CHECKED });
  });

  it("安裝版本讀不到是 ok: false，不猜", () => {
    expect(view({ installed: null })).toMatchObject({ ok: false, checkedAt: CHECKED });
  });

  it("第 2 列：安裝版本就是最新版", () => {
    expect(view({ installed: NEW })).toMatchObject({
      ok: true,
      state: "latest",
      newerExists: false,
      installed: { commit: NEW, date: "2026-12-03T09:00:00Z" },
    });
  });

  it("第 2 列：J 是 merged", () => {
    expect(view({ job: job("merged") })).toMatchObject({
      state: "latest",
      newerExists: false,
      installed: { commit: NEW },
    });
  });

  it("merged 的是舊版那一筆就不算", () => {
    expect(stateOf(view({ job: job("merged", { target: OTHER }) }))).toBe("available");
  });

  it("第 3 列：安裝版本跟兩版都不同", () => {
    expect(view({ installed: OTHER })).toMatchObject({ ok: false, reason: "工廠換過版本，派工還沒重查" });
  });

  it("第 4 列：up_to_date", () => {
    expect(view({ diff: diff({ up_to_date: true }) })).toMatchObject({
      state: "latest",
      newerExists: true,
      installed: { commit: OLD, date: "2026-12-02T08:00:00Z" },
    });
  });

  it("第 4 列：changes 是空的", () => {
    expect(view({ diff: diff({ changes: [] }) })).toMatchObject({ state: "latest", newerExists: true });
  });

  it("第 5 列：停下來等確認而且確認過了，是正在升級", () => {
    const v = view({ job: job("waiting-owner"), requests: [request(10, { labels: confirmed })] });
    expect(v).toMatchObject({ state: "upgrading", confirmIssue: null });
  });

  it("第 6 列：最新版的略過任務比升級任務與 J 都新", () => {
    const v = view({ job: job("waiting-owner"), requests: [request(10), skip(11)] });
    expect(v).toMatchObject({ state: "skipped", confirmIssue: 10 });
  });

  it("第 6 列：略過之後又按了升級就不算略過", () => {
    expect(stateOf(view({ requests: [skip(11), request(12)] }))).toBe("upgrading");
  });

  it("第 6 列：略過比 J 舊就不算", () => {
    // 內文清單不齊，第 11 列也不成立。
    const v = view({ job: job("stopped"), requests: [skip(9, { body: "" })] });
    expect(stateOf(v)).toBe("stopped");
  });

  it("第 7 列：派工還沒接的升級任務", () => {
    expect(stateOf(view({ requests: [request(12)] }))).toBe("upgrading");
    expect(stateOf(view({ job: job("stopped"), requests: [request(12)] }))).toBe("upgrading");
  });

  it("第 7 列：關掉的、舊版的升級任務不算", () => {
    expect(stateOf(view({ requests: [request(12, { state: "closed" })] }))).toBe("available");
    expect(stateOf(view({ requests: [request(12, { title: `升級腳手架 ${OTHER}` })] }))).toBe("available");
  });

  it("第 8 列：merging，任務關了也算", () => {
    expect(stateOf(view({ job: job("merging") }))).toBe("upgrading");
  });

  it.each(["upgrading", "waiting-ci"])("第 8 列：%s 而任務開著", (state) => {
    expect(stateOf(view({ job: job(state), requests: [request(10)] }))).toBe("upgrading");
    expect(stateOf(view({ job: job(state), requests: [request(10, { state: "closed" })] }))).toBe("available");
  });

  it("第 9 列：waiting-owner 而任務開著", () => {
    const v = view({ job: job("waiting-owner", { why: "等你確認" }), requests: [request(10)] });
    expect(v).toMatchObject({ state: "waiting-owner", confirmIssue: 10, why: "等你確認" });
  });

  it("confirmIssue 只看那一筆在不在等確認，跟推出哪一種狀態無關", () => {
    const newer = request(12);
    const v = view({ job: job("waiting-owner"), requests: [request(10), newer] });
    expect(v).toMatchObject({ state: "upgrading", confirmIssue: 10 });
  });

  it("第 10 列：stopped", () => {
    const v = view({ job: job("stopped", { why: "CI 紅了" }), requests: [request(10, { state: "closed" })] });
    expect(v).toMatchObject({ state: "stopped", why: "CI 紅了", confirmIssue: null });
  });

  it("第 11 列：最後一筆略過任務列過現在每一項改動", () => {
    const v = view({ requests: [skip(8, { title: `略過腳手架 ${OTHER}` })] });
    expect(v).toMatchObject({ state: "skipped", confirmIssue: null, why: null });
  });

  it("第 11 列：多了一項新的改動就不算", () => {
    const v = view({ requests: [skip(8, { title: `略過腳手架 ${OTHER}`, body: "- 第一項\r\n" })] });
    expect(stateOf(v)).toBe("available");
  });

  it("第 11 列：只看最後一筆略過任務", () => {
    const old = { title: `略過腳手架 ${OTHER}` };
    expect(stateOf(view({ requests: [skip(7, old), skip(8, { ...old, body: "- 第一項" })] }))).toBe("available");
  });

  it("第 11 列：之後有升級任務就不算", () => {
    const old = { title: `略過腳手架 ${OTHER}` };
    const later = request(9, { state: "closed", title: `升級腳手架 ${OTHER}` });
    expect(stateOf(view({ requests: [skip(8, old), later] }))).toBe("available");
  });

  it("第 12 列：available，帶改動與檢查", () => {
    const v = view();
    expect(v).toEqual({
      ok: true,
      state: "available",
      checkedAt: CHECKED,
      current: { commit: OLD, date: "2026-12-02T08:00:00Z" },
      latest: { commit: NEW, date: "2026-12-03T09:00:00Z" },
      changes: [
        { title: "第一項", stations: "規格站、驗證站", before: "改前的做法", after: "改後的做法", gates: "same", noted: true },
        { title: "第二項", stations: "規格站、驗證站", before: "改前的做法", after: "改後的做法", gates: "same", noted: true },
      ],
      checks: {
        untouched: { ok: true, files: [] },
        gates: { ok: true, looser: [], unknown: [] },
        manual: { ok: true, files: [] },
      },
      why: null,
      confirmIssue: null,
      card: null,
    });
  });
});

describe("長短版本", () => {
  it("任務標題寫短版本、升級檔寫完整版本，認得是同一版", () => {
    const short = request(12, { title: `升級腳手架 ${NEW.slice(0, 7)}` });
    expect(stateOf(view({ requests: [short] }))).toBe("upgrading");
  });

  it("job.target 是短版本也認得", () => {
    expect(stateOf(view({ job: job("stopped", { target: NEW.slice(0, 7) }) }))).toBe("stopped");
  });

  it("安裝版本是短的也認得", () => {
    expect(stateOf(view({ installed: NEW.slice(0, 7) }))).toBe("latest");
  });
});

describe("升級卡", () => {
  const waiting = { job: job("waiting-owner"), requests: [request(10)] };
  const stopped = { job: job("stopped", { why: "CI 紅了" }), requests: [request(10, { state: "closed" })] };

  it("waiting-owner 而任務開著又沒帶確認標籤", () => {
    expect(view(waiting).card).toEqual({ issue: 10, state: "waiting-owner", why: null });
  });

  it("stopped，任務關了照樣有", () => {
    expect(view(stopped).card).toEqual({ issue: 10, state: "stopped", why: "CI 紅了" });
  });

  it("別的 job 狀態沒有", () => {
    for (const state of ["upgrading", "waiting-ci", "merging", "merged", "skipped"]) {
      expect(view({ job: job(state), requests: [request(10)] }).card).toBeNull();
    }
    expect(view().card).toBeNull();
  });

  it("waiting-owner 的任務關了、或帶了確認標籤就沒有", () => {
    expect(view({ ...waiting, requests: [request(10, { state: "closed" })] }).card).toBeNull();
    expect(view({ ...waiting, requests: [request(10, { labels: confirmed })] }).card).toBeNull();
  });

  it("比 job 新的略過任務會拿掉；舊的、別版的不會", () => {
    expect(view({ ...stopped, requests: [skip(11)] }).card).toBeNull();
    expect(view({ ...waiting, requests: [request(10), skip(11)] }).card).toBeNull();
    expect(view({ ...stopped, requests: [skip(9)] }).card).not.toBeNull();
    expect(view({ ...stopped, requests: [skip(11, { title: `略過腳手架 ${OTHER}` })] }).card).not.toBeNull();
  });

  it("安裝版本就是目標版本就沒有", () => {
    expect(view({ ...stopped, installed: NEW }).card).toBeNull();
  });

  it("讀得到最新版而目標版本不是它就沒有", () => {
    expect(view({ ...stopped, job: job("stopped", { target: OTHER }) }).card).toBeNull();
  });

  it("讀不到最新版時照 job 畫", () => {
    const v = view({ ...stopped, diff: { checked_at: CHECKED, reachable: false, error: "查不到" } });
    expect(v).toMatchObject({ ok: false, card: { issue: 10, state: "stopped" } });
  });

  it("stopped 之後有新的升級任務就沒有；waiting-owner 不看這一條", () => {
    const newer = request(12, { title: `升級腳手架 ${NEW}` });
    expect(view({ ...stopped, requests: [newer] }).card).toBeNull();
    expect(view({ ...waiting, requests: [request(10), newer] }).card).not.toBeNull();
  });

  it("job 沒寫目標版本就沒有", () => {
    expect(view({ ...stopped, job: job("stopped", { target: undefined }) }).card).toBeNull();
  });

  it("升級任務讀不到就判不出來，沒有卡片", () => {
    expect(view({ job: job("stopped"), requestsFail: "壞了" }).card).toBeNull();
  });
});

describe("升級檔的欄位", () => {
  const bad = { ok: false, reason: "讀不懂派工寫的檔案" };
  const checks = diff().checks as Json;

  it.each<[string, unknown]>([
    ["不是物件", []],
    ["缺 diff", { job: job("stopped") }],
    ["缺 checked_at", { diff: diff({ checked_at: undefined }) }],
    ["缺 current", { diff: diff({ current: undefined }) }],
    ["latest 沒有 commit", { diff: diff({ latest: { date: null } }) }],
    ["缺 up_to_date", { diff: diff({ up_to_date: undefined }) }],
    ["changes 不是陣列", { diff: diff({ changes: {} }) }],
    ["改動沒有標題", { diff: diff({ changes: [change("", {})] }) }],
    ["改動沒有 noted", { diff: diff({ changes: [change("一", { noted: undefined })] }) }],
    ["缺一項檢查", { diff: diff({ checks: { ...checks, manual: undefined } }) }],
    ["檢查沒有 ok", { diff: diff({ checks: { ...checks, untouched: { files: [] } } }) }],
    ["looser 不是陣列", { diff: diff({ checks: { ...checks, gates: { ok: true, unknown: [] } } }) }],
  ])("%s", (_name, raw) => {
    expect(buildScaffoldView({ file: parseUpgradeFile(raw), installed: OLD, requests: { ok: true, list: [] } })).toMatchObject(bad);
  });

  it("noted 是 false 的 gates、before、after 都是 null", () => {
    const v = view({ diff: diff({ changes: [change("沒寫", { noted: false, stations: "派工" })] }) });
    expect(v.ok && v.state !== "latest" && v.changes[0]).toEqual({
      title: "沒寫",
      stations: "派工",
      before: null,
      after: null,
      gates: null,
      noted: false,
    });
  });

  const looserOf = (looser: unknown[]) => {
    const v = view({ diff: diff({ checks: { ...checks, gates: { ok: false, looser, unknown: ["丙"] } } }) });
    return v.ok && v.state !== "latest" ? v.checks.gates : v;
  };

  it("放鬆的項目帶名稱與放掉的格", () => {
    const looser = [
      { title: "甲", gates: ["看風險說明", "看證據後合併"] },
      { title: "乙", gates: [] },
    ];
    expect(looserOf(looser)).toEqual({ ok: false, looser, unknown: ["丙"] });
  });

  it("只有名稱的舊格式讀得懂，格子是空的；沒寫 gates 的物件也是", () => {
    expect(looserOf(["甲", { title: "乙" }, { title: "丁", gates: null }])).toEqual({
      ok: false,
      looser: [
        { title: "甲", gates: [] },
        { title: "乙", gates: [] },
        { title: "丁", gates: [] },
      ],
      unknown: ["丙"],
    });
  });

  it.each<[string, unknown]>([
    ["沒有名稱", { gates: ["看風險說明"] }],
    ["gates 不是陣列", { title: "甲", gates: "看風險說明" }],
    ["gates 裡不是字串", { title: "甲", gates: [1] }],
  ])("放鬆的項目%s就讀不懂", (_name, item) => {
    expect(looserOf([item])).toMatchObject(bad);
  });
});

describe("讀檔", () => {
  let dir: string;
  beforeEach(() => {
    dir = mkdtempSync(join(tmpdir(), "scaffold-"));
  });
  afterEach(() => {
    rmSync(dir, { recursive: true, force: true });
  });

  const viewOfFile = (path: string): ScaffoldView =>
    buildScaffoldView({ file: readUpgradeFile(path), installed: OLD, requests: { ok: true, list: [] } });

  it("檔案不在", () => {
    expect(viewOfFile(join(dir, "dispatch-upgrade.json"))).toEqual({
      ok: false,
      reason: "派工還沒查過。下一次派工跑起來就會查",
      checkedAt: null,
      card: null,
    });
  });

  it("不是 JSON", () => {
    const path = join(dir, "dispatch-upgrade.json");
    writeFileSync(path, "{壞掉");
    expect(viewOfFile(path)).toMatchObject({ ok: false, reason: "讀不懂派工寫的檔案" });
  });

  it("讀不了的原因不帶路徑", () => {
    // 路徑是資料夾：讀取丟 EISDIR。
    const v = viewOfFile(dir);
    expect(v).toMatchObject({ ok: false, reason: "讀不懂派工寫的檔案" });
    expect(JSON.stringify(v)).not.toContain(dir);
  });

  it("派工寫的原因與停下來的原因拿掉本機路徑與憑證，網址與相對路徑留著", () => {
    const why = `開不了 worktree：fatal: '/home/someone/factory/.upgrade' 已經在。看 ~/.local/share/x 與 .github/workflows/ci.yml，https://github.com/o/r/pull/1 ghp_${"a".repeat(30)}`;
    const v = view({ job: job("stopped", { why }) });
    const text = v.card?.why ?? "";
    expect(text).not.toContain("/home/someone");
    expect(text).not.toContain("~/.local");
    expect(text).not.toContain("ghp_");
    expect(text).toContain(".github/workflows/ci.yml");
    expect(text).toContain("https://github.com/o/r/pull/1");

    const failed = view({ diff: { checked_at: CHECKED, error: "腳手架停不到 abc：/var/tmp/clone 壞了" } });
    expect(JSON.stringify(failed)).not.toContain("/var/tmp");
  });

  it("安裝版本讀 manifest.json 的 scaffold.commit", () => {
    const path = join(dir, "manifest.json");
    expect(readInstalledCommit(path)).toBeNull();
    writeFileSync(path, JSON.stringify({ scaffold: { commit: OLD } }));
    expect(readInstalledCommit(path)).toBe(OLD);
    writeFileSync(path, JSON.stringify({ scaffold: { commit: "{{COMMIT}}" } }));
    expect(readInstalledCommit(path)).toBeNull();
  });
});
