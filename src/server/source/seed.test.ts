import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import { dispatchStatePath, readDispatchState } from "../local/dispatch-state.ts";
import { toPullRequest } from "../line/pull.ts";
import { deriveTaskDecisions } from "../line/derive.ts";
import { loadDispatchTable } from "../line/table.ts";
import { computeWaitingItems } from "../line/waiting.ts";
import { readRelations, toEvidenceIndex } from "../routes/read.ts";
import { createSeedSource, failSeedQueue } from "./seed.ts";
import { readSeedIssues, writeSeedIssues, writeSeedPulls } from "./seed-data.ts";
import type { PullInfo } from "./types.ts";

// 請求預算用：數 fs-cache 被要了幾次檔（讀檔與列目錄），包一層，行為不變。
// dirs 另外數列目錄：列一次目錄會逐檔 lstat，貴的是它。
const fsCalls = vi.hoisted(() => ({ n: 0, dirs: 0 }));
vi.mock("../local/fs-cache.ts", async (importOriginal) => {
  const real = await importOriginal<typeof import("../local/fs-cache.ts")>();
  const count =
    <A extends unknown[], R>(fn: (...a: A) => R) =>
    (...a: A): R => {
      fsCalls.n++;
      return fn(...a);
    };
  const listDir = count(real.listDirCached);
  return {
    ...real,
    readTextCached: count(real.readTextCached),
    readBytesCached: count(real.readBytesCached),
    readJsonCached: count(real.readJsonCached),
    listDirCached: (...a: Parameters<typeof listDir>) => {
      fsCalls.dirs++;
      return listDir(...a);
    },
  };
});

const SEED = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "seed");
const src = createSeedSource(SEED);

describe("seed 來源：跟 github 一樣的形狀", () => {
  it("任務開著的與關掉的都有", async () => {
    const tasks = await src.listTasks();
    expect(tasks.some((t) => t.state === "open")).toBe(true);
    expect(tasks.some((t) => t.state === "closed")).toBe(true);
    for (const t of tasks) {
      expect(typeof t.number).toBe("number");
      expect(Array.isArray(t.labels)).toBe(true);
    }
  });

  it("每一筆任務都有 timeline", async () => {
    for (const t of await src.listTasks()) {
      const tl = await src.getTimeline(t.number);
      expect(tl.length).toBeGreaterThan(0);
    }
  });

  it("PR 有 head、CI、留言；diff 讀得到", async () => {
    const pulls = await src.listPulls();
    expect(pulls.length).toBeGreaterThanOrEqual(2);
    for (const p of pulls) {
      expect(p.head_sha).toMatch(/^[0-9a-f]{40}$/);
      expect((await src.getDiff(p.number))?.startsWith("diff --git")).toBe(true);
      expect((await src.getPull(p.number))?.number).toBe(p.number);
    }
    expect(await src.getPull(99999)).toBeUndefined();
    expect(await src.getDiff(99999)).toBeUndefined();
  });

  it("specs 有 spec.json 與三份文件，帶 sha", async () => {
    const files = await src.listSpecFiles();
    expect(files.some((f) => f.path.endsWith("/spec.json"))).toBe(true);
    expect(files.some((f) => f.path.endsWith("/design.md"))).toBe(true);
    for (const f of files) expect(f.sha).toMatch(/^[0-9a-f]{40}$/);
  });

  it("只有 alpha 與 plan-demo 有 ui/ 檔，對到的任務等待項目帶 has_ui，其他等規格關卡的不帶", async () => {
    const files = await src.listSpecFiles();
    expect(files.filter((f) => f.path.includes("/ui/")).map((f) => f.path)).toEqual([
      "specs/alpha/ui/draft.html",
      "specs/plan-demo/ui/blank.html",
      "specs/plan-demo/ui/long-text.html",
    ]);
    const tasks = await src.listTasks();
    let sawOther = false;
    for (const t of tasks) {
      const items = computeWaitingItems({ number: t.number, state: t.state }, [], files).filter((i) => i.kind === "spec-gate");
      for (const i of items) {
        if (t.number === 103) expect(i.has_ui).toBe(true);
        else {
          sawOther = true;
          expect(i).not.toHaveProperty("has_ui");
        }
      }
    }
    expect(tasks.some((t) => t.number === 103 && t.state === "open")).toBe(true);
    expect(sawOther).toBe(true);
  });

  it("證據讀得到，壞路徑讀不到", async () => {
    const pulls = await src.listPulls();
    const withEvidence = [];
    for (const p of pulls) if ((await src.listEvidence(p.number)).length > 0) withEvidence.push(p);
    expect(withEvidence.length).toBeGreaterThanOrEqual(2);
    const p = withEvidence[0]!;
    const first = (await src.listEvidence(p.number))[0]!;
    const blob = await src.readEvidence(p.number, first.name);
    expect(blob?.data.length).toBe(first.size);
    expect(await src.readEvidence(p.number, "../../issues.json")).toBeUndefined();
    expect(await src.readEvidence(p.number, "nope.png")).toBeUndefined();
  });

  it("文章裡的圖情境：多張、一張、讀不到的圖數與順序", async () => {
    const read = async (n: number) => new TextDecoder().decode((await src.readEvidence(n, "summary.md"))!.data);
    // 依出現順序列出：圖、影片、流程圖。
    const kinds = (md: string) =>
      [...md.matchAll(/!\[[^\]]*\]\(([^)]+)\)|<video\s|```mermaid/g)].map((m) =>
        m[0].startsWith("![") ? "img" : m[0].startsWith("<video") ? "video" : "diagram",
      );
    const many = await read(9531);
    expect(kinds(many)).toEqual(["img", "img", "img", "video", "diagram", "img"]);
    const srcs = [...many.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map((m) => m[1]!);
    expect(srcs[2]!.length).toBeGreaterThan(80);
    expect(srcs[3]).toContain("not-exist");
    expect(kinds(await read(9533))).toEqual(["img"]);
    const broken = await read(9532);
    expect(kinds(broken)).toEqual(["img"]);
    expect(await src.readEvidence(9532, "shots/not-exist.png")).toBeUndefined();
  });

  it("文章裡的圖情境：任務內文、留言、提問、規格都引用最新 PR 的截圖，另有一筆沒有 PR", async () => {
    const images = (md: string) => [...md.matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map((m) => m[1]!);
    const task = async (n: number) => {
      const found = await src.getTask(n);
      if (found.kind !== "found") throw new Error(`沒有 #${n}`);
      return found.issue;
    };

    const pulls = await src.listPullsForTask(9782);
    expect(pulls.length).toBeGreaterThan(0);
    const latest = Math.max(...pulls.map((p) => p.number));
    const comments = (await src.getTimeline(9782)).flatMap((e) => (e.type === "commented" ? [e.body ?? ""] : []));
    const isQuestion = (c: string) => c.startsWith("<!-- fac-station: dispatch -->") && c.includes("## 要廠主決定");
    const requirements = (await src.listSpecFiles()).find((f) => f.path === "specs/image-demo/requirements.md")!;

    const articles = {
      內文: (await task(9782)).body,
      留言: comments.find((c) => !isQuestion(c)) ?? "",
      提問: comments.find(isQuestion) ?? "",
      規格: requirements.content,
    };
    const files = (await src.listEvidence(latest)).map((f) => f.name);
    for (const [where, md] of Object.entries(articles)) {
      const srcs = images(md);
      expect(srcs.filter((s) => files.includes(s)).length, `${where} 的截圖`).toBeGreaterThan(0);
      expect(srcs.filter((s) => !files.includes(s)), `${where} 的讀不到的圖`).toEqual(["shots/not-exist.png"]);
    }

    expect(await src.listPullsForTask(9783)).toEqual([]);
    expect(images((await task(9783)).body)).toEqual(images(articles.內文));
    // 共用 PR #9791 不能把原本掛它的任務拿掉。
    expect((await src.listPullsForTask(9780)).map((p) => p.number)).toEqual([latest]);
  });

  it("文章裡的圖情境登記在 contract.json 的 preview.scenarios", () => {
    const contract = JSON.parse(readFileSync(join(SEED, "..", ".factory", "contract.json"), "utf8")) as {
      preview: { scenarios: { name: string; how: string; from: string }[] };
    };
    const found = contract.preview.scenarios.find((s) => s.name === "文章裡的圖：任務內文與留言");
    expect(found?.how).toBeTruthy();
    expect(found?.from).toBeTruthy();
  });

  it("給 commit 與沒給的結果相同", async () => {
    const pulls = await src.listPulls();
    for (const p of pulls) {
      expect(await src.listEvidence(p.number, "abcdef0")).toEqual(await src.listEvidence(p.number));
    }
  });
});

// article-wide-blocks 子任務 1（design 第 6 節「預覽內容」）：#9785 停在驗證關卡，有比中間欄寬的內容。
describe("seed 來源：文章寬度的初始資料", () => {
  it("#9785 停在驗證關卡，對到 PR #9794；寬圖與長圖照尺寸檔產，清單列得出來", async () => {
    const task = await src.getTask(9785);
    if (task.kind !== "found") throw new Error("沒有 #9785");
    expect(task.issue.state).toBe("open");
    expect(task.issue.labels).toContain("fac-evidence");
    const pulls = await src.listPullsForTask(9785);
    expect(pulls.map((p) => p.number)).toEqual([9794]);
    const seven = pulls[0]!.head_sha.slice(0, 7);
    for (const title of ["## 風險說明", "## 證據"]) expect(pulls[0]!.comments.some((c) => c.body.startsWith(`${title} — ${seven}\n`))).toBe(true);
    expect(toEvidenceIndex(await src.listEvidence(9794)).files.map((f) => f.name)).toEqual(["shots/tall.png", "shots/wide.png"]);
    for (const [name, width, height] of [["shots/wide.png", 1600, 900], ["shots/tall.png", 600, 1600]] as const) {
      const data = Buffer.from((await src.readEvidence(9794, name))!.data);
      expect([data.readUInt32BE(16), data.readUInt32BE(20)], name).toEqual([width, height]);
    }
  });

  it("情境登記在 contract.json 的 preview.scenarios", () => {
    const contract = JSON.parse(readFileSync(join(SEED, "..", ".factory", "contract.json"), "utf8")) as {
      preview: { scenarios: { name: string; how: string; from: string }[] };
    };
    const found = contract.preview.scenarios.find((s) => s.name === "文章寬度：表格、程式碼、流程圖、圖片");
    expect(found?.from).toBe("specs/article-wide-blocks/");
    for (const url of ["#/task/9785/body", "#/task/9785/triage", "#/task/9785/review", "#/task/9785/verify", "#/m/task/9785", "#/task/9782/spec/requirements", "#/task/9113"]) {
      expect(found?.how).toContain(url);
    }
  });
});

// evidence-article-layout 子任務 1（design 6.1）：#9784 停在驗證關卡，PR #9793 有兩輪證據文章。
describe("seed 來源：證據文章分章的初始資料", () => {
  const HEADINGS = ["待確認", "任務起源", "功能展示", "未驗證項目", "影響與風險", "驗證紀錄"];
  const article = async (commit: string): Promise<string> => {
    const pull = await src.getPull(9793);
    return pull?.comments.find((c) => c.body.startsWith(`## 證據 — ${commit}\n`))?.body ?? "";
  };
  const section = (md: string, title: string): string => md.split(/^### /m).find((s) => s.startsWith(`${title}\n`)) ?? "";
  // 文章裡直接顯示的圖與錄影。路徑從 commit 資料夾開始，用角括號包住。
  const shown = (md: string): string[] => [...md.matchAll(/!\[[^\]]*\]\(<([^>]+)>\)/g)].map((m) => m[1]!);
  // 這一輪的清單分成：文章用到、沒用到；截圖、錄影各自算。
  const tally = async (commit: string) => {
    const files = toEvidenceIndex(await src.listEvidence(9793), commit).files;
    const used = shown(await article(commit));
    const count = (inArticle: boolean, kind: string) => files.filter((f) => used.includes(f.name) === inArticle && f.kind === kind).length;
    return {
      missing: used.filter((u) => !files.some((f) => f.name === u)),
      used: { image: count(true, "image"), video: count(true, "video") },
      unused: { image: count(false, "image"), video: count(false, "video") },
    };
  };

  it("#9784 開著、停在驗證關卡，對到開著的 PR #9793，head 是 f000002", async () => {
    const task = await src.getTask(9784);
    expect(task.kind === "found" && task.issue.state).toBe("open");
    expect(task.kind === "found" && task.issue.labels).toContain("fac-evidence");
    expect((await src.listPullsForTask(9784)).map((p) => p.number)).toEqual([9793]);
    const pull = await src.getPull(9793);
    expect(pull?.state).toBe("open");
    expect(pull?.head_sha.startsWith("f000002")).toBe(true);
  });

  it("兩則證據照新舊排出兩輪，中間有一次退回", async () => {
    const pull = (await src.getPull(9793))!;
    const rounds = toPullRequest(pull, "seed-owner").rounds!;
    expect(rounds.map((r) => r.commit)).toEqual(["f000002", "0f00001"]);
    const [newest, oldest] = rounds.map((r) => Date.parse(r.evidence!.at));
    const returned = (await src.getTimeline(9784)).filter(
      (e) => e.type === "labeled" && e.label === "fac-ready" && Date.parse(e.at) > oldest! && Date.parse(e.at) < newest!,
    );
    expect(returned).toHaveLength(1);
  });

  it("兩則文章都是六個標題、順序不變", async () => {
    for (const commit of ["0f00001", "f000002"]) {
      const titles = [...(await article(commit)).matchAll(/^### (.+)$/gm)].map((m) => m[1]);
      expect(titles, commit).toEqual(HEADINGS);
    }
  });

  it("新那一輪：待確認有一張圖，驗證紀錄有幾行字", async () => {
    const md = await article("f000002");
    expect(shown(section(md, "待確認"))).toHaveLength(1);
    const lines = section(md, "驗證紀錄").split("\n").slice(1).filter((l) => l.trim() !== "");
    expect(lines.length).toBeGreaterThanOrEqual(3);
  });

  it("新那一輪：用到兩張截圖與一段錄影，沒用到至少四張截圖與一段錄影", async () => {
    const t = await tally("f000002");
    expect(t.missing).toEqual([]);
    expect(t.used).toEqual({ image: 2, video: 1 });
    expect(t.unused.image).toBeGreaterThanOrEqual(4);
    expect(t.unused.video).toBe(1);
  });

  it("舊那一輪：用到一張截圖，沒用到兩張截圖", async () => {
    const t = await tally("0f00001");
    expect(t.missing).toEqual([]);
    expect(t.used).toEqual({ image: 1, video: 0 });
    expect(t.unused).toEqual({ image: 2, video: 0 });
  });

  it("不帶 commit 的清單回新那一輪，不帶舊那一輪的", async () => {
    const names = toEvidenceIndex(await src.listEvidence(9793)).files.map((f) => f.name);
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((n) => !n.startsWith("f000002/"))).toEqual([]);
  });

  it("情境登記在 contract.json 的 preview.scenarios", () => {
    const contract = JSON.parse(readFileSync(join(SEED, "..", ".factory", "contract.json"), "utf8")) as {
      preview: { scenarios: { name: string; how: string; from: string }[] };
    };
    const found = contract.preview.scenarios.find((s) => s.name === "證據文章：分章、其他截圖與錄影、錄影封面");
    for (const url of ["#/task/9784/verify", "#/m/task/9784", "#/m/verify/9784"]) expect(found?.how).toContain(url);
    expect(found?.from).toBe("specs/evidence-article-layout/");
  });
});

describe("seed 來源：請求預算", () => {
  // listTasks() 一次要的檔：現在是 1 個（任務的大檔）。之後一筆一檔，是每筆任務一個加列目錄一次。
  // 預算照任務數算，所以現在與之後都過；多讀任何別的檔（例如每筆任務再讀一次時間線）就會紅。
  it("listTasks() 一次，要檔的次數不超過任務數加 1", async () => {
    const total = readSeedIssues(SEED).length;
    fsCalls.n = 0;
    await src.listTasks();
    expect(fsCalls.n).toBeGreaterThan(0);
    expect(fsCalls.n).toBeLessThanOrEqual(total + 1);
  });

  // 用編號查一筆，只讀那一筆的檔。掃整個 issues/ 的話，讀全部任務的時間線就是任務數的平方（#3015）。
  it.each(["getTimeline", "getRelations", "getTask"] as const)("%s 查一筆，只讀一個檔、不列目錄", async (method) => {
    const found = readSeedIssues(SEED).find((i) => i.timeline.length > 0 && i.relations_fail !== true && i.hidden_until === undefined)!;
    fsCalls.n = 0;
    fsCalls.dirs = 0;
    await src[method](found.number);
    expect({ n: fsCalls.n, dirs: fsCalls.dirs }).toEqual({ n: 1, dirs: 0 });
  });
});

describe("seed 來源：用編號查一筆", () => {
  const base = { body: "", state: "open", labels: [], created_at: "2026-01-01T00:00:00Z" };
  const event = { type: "labeled", label: "fac-ready", at: "2026-01-01T00:00:00Z", actor: "x" };
  const make = () => {
    const dir = mkdtempSync(join(tmpdir(), "seed-one-"));
    writeSeedIssues(dir, [{ ...base, number: 7, title: "範例：原本的標題", timeline: [event] }]);
    return { dir, file: join(dir, "issues", "7.json"), source: createSeedSource(dir) };
  };

  it("沒有那一筆：getTask 是 deleted，時間線與關係是空的", async () => {
    const { source } = make();
    for (const n of [8, -1, 7.5, Number.NaN]) {
      expect(await source.getTask(n)).toEqual({ kind: "deleted" });
      expect(await source.getTimeline(n)).toEqual([]);
      expect(await source.getRelations(n)).toEqual({ sub_issues: [], blocked_by: [], mentioned_by: [] });
    }
  });

  it("檔改了，下一次就讀到新的", async () => {
    const { file, source } = make();
    expect(await source.getTimeline(7)).toHaveLength(1);
    writeFileSync(file, JSON.stringify({ ...base, number: 7, title: "範例：改過的標題", timeline: [event, event] }));
    expect(await source.getTimeline(7)).toHaveLength(2);
    const one = await source.getTask(7);
    expect(one.kind === "found" && one.issue.title).toBe("範例：改過的標題");
  });

  it("檔裡的 number 跟檔名不一致、或不是合法的 JSON，丟錯並指出檔名", async () => {
    const { file, source } = make();
    writeFileSync(file, JSON.stringify({ ...base, number: 9, title: "範例：放錯", timeline: [] }));
    await expect(source.getTask(7)).rejects.toThrow("7.json");
    writeFileSync(file, "{壞掉");
    await expect(source.getTimeline(7)).rejects.toThrow("7.json");
  });
});

describe("seed 來源：改了回傳值，下次再取不受影響", () => {
  it("任務：改 labels 與欄位", async () => {
    const s = createSeedSource(SEED);
    const first = (await s.listTasks())[0]!;
    const before = structuredClone(first);
    first.labels.push("被改過");
    first.title = "被改過";
    const again = (await s.listTasks()).find((t) => t.number === before.number)!;
    expect(again).toEqual(before);
    const one = await s.getTask(before.number);
    if (one.kind !== "found") throw new Error("應該找得到");
    one.issue.labels.push("被改過");
    const two = await s.getTask(before.number);
    expect(two.kind === "found" && two.issue).toEqual(before);
  });

  it("PR：改 listPulls 與 getPull 的回傳值", async () => {
    const s = createSeedSource(SEED);
    const first = (await s.listPulls())[0]!;
    const before = structuredClone(first);
    first.title = "被改過";
    first.comments.length = 0;
    first.reviews.push({ ...(first.reviews[0] ?? {}) } as PullInfo["reviews"][number]);
    const got = (await s.getPull(before.number))!;
    got.title = "也被改過";
    got.comments.length = 0;
    expect(await s.getPull(before.number)).toEqual(before);
    expect((await s.listPulls())[0]).toEqual(before);
  });

  it("時間線：改回傳的陣列與裡面的事件", async () => {
    const s = createSeedSource(SEED);
    const number = (await s.listTasks())[0]!.number;
    const first = await s.getTimeline(number);
    const before = structuredClone(first);
    expect(before.length).toBeGreaterThan(0);
    first.push(first[0]!);
    Object.assign(first[0]!, { 被改過: true });
    expect(await s.getTimeline(number)).toEqual(before);
  });

  it("合併佇列：改清單與經過", async () => {
    const s = createSeedSource(SEED);
    const q = await s.getMergeQueue();
    if (q.status !== "ok") throw new Error("預覽應該有佇列");
    const before = structuredClone(q.entries);
    q.entries.pop();
    const q2 = await s.getMergeQueue();
    expect(q2.status === "ok" && q2.entries).toEqual(before);
    const t = await s.getQueueTrail(203);
    if (t.status !== "ok") throw new Error("應該讀得到");
    t.events.length = 0;
    const t2 = await s.getQueueTrail(203);
    expect(t2.status === "ok" && t2.events).toHaveLength(22);
  });
});

describe("seed 來源：hidden_until", () => {
  it("真的 seed：帶 hidden_until 的任務不在 listTasks，但 listHiddenTasks 讀得到，也沒有 hidden_until 欄位", async () => {
    const all = readSeedIssues(SEED);
    const hidden = all.filter((i) => i.hidden_until !== undefined);
    expect(hidden.map((i) => i.hidden_until)).toEqual(["task-refresh", "done-closed"]);
    const listed = await src.listTasks();
    for (const i of hidden) expect(listed.some((t) => t.number === i.number)).toBe(false);
    expect(listed).toHaveLength(all.length - hidden.length);
    const h = (await src.listHiddenTasks?.()) ?? [];
    expect(h.map((t) => t.number)).toEqual(hidden.map((i) => i.number));
    for (const t of h) {
      expect(Object.keys(t)).not.toContain("hidden_until");
      expect((await src.getTimeline(t.number)).length).toBeGreaterThan(0);
    }
  });
});

describe("seed 來源：relations_fail（一筆任務的關係讀不到）", () => {
  const dir = mkdtempSync(join(tmpdir(), "seed-relfail-"));
  const base = { body: "", state: "open", labels: [], created_at: "2026-01-01T00:00:00Z", timeline: [] };
  writeSeedIssues(dir, [
    { ...base, number: 1, title: "範例：壞的一筆", relations_fail: true, relations: { sub_issues: [2] } },
    { ...base, number: 2, title: "範例：好的一筆", relations: { parent: 1 } },
  ]);
  const s = createSeedSource(dir);

  it("getRelations 對那一筆丟例外，別筆照常", async () => {
    await expect(s.getRelations(1)).rejects.toThrow();
    expect(await s.getRelations(2)).toEqual({ parent: 1, sub_issues: [], blocked_by: [], mentioned_by: [] });
  });

  it("listTasks 把 relations.parent 帶進 parent；沒有的不帶，也不帶 relations", async () => {
    const tasks = await s.listTasks();
    expect(tasks.find((t) => t.number === 2)?.parent).toBe(1);
    expect(Object.keys(tasks.find((t) => t.number === 1)!)).not.toContain("parent");
    for (const t of tasks) expect(Object.keys(t)).not.toContain("relations");
  });

  it("例外的訊息是寫死的，listTasks 不帶 relations_fail", async () => {
    await expect(s.getRelations(1)).rejects.toThrow("預覽模擬的關係讀取失敗");
    for (const t of await s.listTasks()) expect(Object.keys(t)).not.toContain("relations_fail");
  });

  it("readRelations：壞的是 unreadable、好的是 ok", async () => {
    const issues = await s.listTasks();
    const body = await readRelations(s, issues);
    expect(body.relations[1]?.status).toBe("unreadable");
    expect(body.relations[2]?.status).toBe("ok");
  });

  it("真的 seed：恰好有兩筆 relations_fail，而且都在關卡上", async () => {
    const all = readSeedIssues(SEED);
    const failing = all.filter((i) => i.relations_fail === true);
    // #167 是 gate-related-tasks 的；#9922 是 task-split-order 的子任務。
    expect(failing.map((i) => i.number)).toEqual([167, 9922]);
    const body = await readRelations(src, await src.listTasks());
    for (const f of failing) {
      expect(f.labels.some((l) => ["fac-review-flagged", "fac-evidence", "fac-needs-spec"].includes(l))).toBe(true);
      await expect(src.getRelations(f.number)).rejects.toThrow();
      expect(body.relations[f.number]?.status).toBe("unreadable");
    }
    expect(Object.values(body.relations).filter((r) => r.status === "unreadable")).toHaveLength(2);
  });

  // task-split-order 1.1：新任務與五份規格讀得到；只有 #9922 的關係會失敗。
  it("真的 seed：task-split-order 的任務與規格讀得到", async () => {
    for (const n of [9901, 9902, 9910, 9911, 9912, 9913, 9914, 9915, 9916, 9917, 9920, 9921, 9922, 9930, 9931]) {
      expect((await src.getTask(n)).kind, `#${n}`).toBe("found");
      if (n !== 9922) await expect(src.getRelations(n)).resolves.toBeDefined();
    }
    expect((await src.getRelations(9916)).blocked_by).toEqual([9914, 9915, 9917]);
    const files = new Set((await src.listSpecFiles()).map((f) => f.path));
    for (const name of ["split-wait", "split-plain", "split-open", "split-unreadable", "split-single"]) {
      for (const file of ["spec.json", "requirements.md", "design.md", "tasks.md"]) {
        expect(files.has(`specs/${name}/${file}`), `specs/${name}/${file}`).toBe(true);
      }
    }
  });
});

describe("seed 來源：onProgress 與延遲", () => {
  it("listPulls：先 (0, 總數)，最後是 (總數, 總數)", async () => {
    const total = (await src.listPulls()).length;
    const seen: [number, number][] = [];
    await src.listPulls((d, t) => seen.push([d, t]));
    expect(seen[0]).toEqual([0, total]);
    expect(seen[seen.length - 1]).toEqual([total, total]);
    expect(seen).toHaveLength(total + 1);
  });

  it("listSpecFiles：先 (0, 總數)，最後是 (總數, 總數)", async () => {
    const total = (await src.listSpecFiles()).length;
    const seen: [number, number][] = [];
    await src.listSpecFiles((d, t) => seen.push([d, t]));
    expect(seen[0]).toEqual([0, total]);
    expect(seen[seen.length - 1]).toEqual([total, total]);
    expect(seen).toHaveLength(total + 1);
  });

  it("0 筆只收到 (0, 0)", async () => {
    const dir = mkdtempSync(join(tmpdir(), "seed-empty-"));
    writeSeedPulls(dir, []);
    const seen: [number, number][] = [];
    await createSeedSource(dir).listPulls((d, t) => seen.push([d, t]));
    await createSeedSource(dir).listSpecFiles((d, t) => seen.push([d, t]));
    expect(seen).toEqual([[0, 0], [0, 0]]);
  });

  it("delayMs：每讀一筆等那麼久；沒給就不等", async () => {
    const n = 3;
    const slow = createSeedSource(SEED, { delayMs: 15 });
    const t0 = Date.now();
    for (const t of (await slow.listTasks()).slice(0, n)) {
      await slow.getTimeline(t.number);
      await slow.getRelations(t.number).catch(() => undefined);
    }
    expect(Date.now() - t0).toBeGreaterThanOrEqual(n * 2 * 15 - 20);
    // 列清單要讀一筆一檔的目錄，不屬於「等 delayMs」，放在計時之外。
    const first = (await src.listTasks()).slice(0, n);
    const t1 = Date.now();
    for (const t of first) await src.getTimeline(t.number);
    expect(Date.now() - t1).toBeLessThan(n * 15);
  }, 20000);
});

describe("seed 來源：關係", () => {
  const dir = mkdtempSync(join(tmpdir(), "seed-rel-"));
  const write = (issues: unknown[]) => writeSeedIssues(dir, issues);
  const base = { title: "範例：", body: "", state: "open", labels: [], created_at: "a", timeline: [] };

  it("沒有 relations 欄位回「沒有」，不丟例外", async () => {
    write([{ ...base, number: 1 }]);
    expect(await createSeedSource(dir).getRelations(1)).toEqual({ sub_issues: [], blocked_by: [], mentioned_by: [] });
  });

  it("不在檔案裡的任務也回「沒有」", async () => {
    write([{ ...base, number: 1 }]);
    expect(await createSeedSource(dir).getRelations(5)).toEqual({ sub_issues: [], blocked_by: [], mentioned_by: [] });
  });

  it("只回四個欄位，全是編號；缺的欄位補空", async () => {
    write([{ ...base, number: 1, relations: { parent: 2, blocked_by: [3], extra: "x" } }]);
    const r = await createSeedSource(dir).getRelations(1);
    expect(r).toEqual({ parent: 2, sub_issues: [], blocked_by: [3], mentioned_by: [] });
  });

  it("每一次呼叫重讀", async () => {
    const s = createSeedSource(dir);
    write([{ ...base, number: 1, relations: { sub_issues: [2] } }]);
    expect((await s.getRelations(1)).sub_issues).toEqual([2]);
    write([{ ...base, number: 1, relations: { sub_issues: [3] } }]);
    expect((await s.getRelations(1)).sub_issues).toEqual([3]);
  });

  it("現有的 seed 照樣讀得到", async () => {
    const failing = new Set(
      readSeedIssues(SEED)
        .filter((i) => i.relations_fail === true)
        .map((i) => i.number),
    );
    for (const t of await src.listTasks()) {
      if (failing.has(t.number)) continue; // 標了 relations_fail 的那一筆本來就丟例外，見上一節
      const r = await src.getRelations(t.number);
      expect(Array.isArray(r.sub_issues)).toBe(true);
    }
  });
});

describe("seed 來源：合併佇列", () => {
  it("getMergeQueue 回 ok，清單至少一筆，項目指到 seed 裡真的有的 PR", async () => {
    const src = createSeedSource(SEED);
    const q = await src.getMergeQueue();
    expect(q.status).toBe("ok");
    if (q.status !== "ok") return;
    expect(q.entries.length).toBeGreaterThanOrEqual(1);
    for (const e of q.entries) expect(await src.getPull(e.pull)).toBeDefined();
  });

  it("getQueueTrail：從沒進過回空陣列", async () => {
    const t = await createSeedSource(SEED).getQueueTrail(201);
    expect(t).toEqual({ status: "ok", events: [], enqueued: 0, removed: 0 });
  });

  it("getQueueTrail：被踢過回 22 筆，依時間排，最後一筆是被移出，含很長的原因與 ci_url", async () => {
    const t = await createSeedSource(SEED).getQueueTrail(203);
    expect(t.status).toBe("ok");
    if (t.status !== "ok") return;
    expect(t.events).toHaveLength(22);
    expect(t.enqueued).toBe(11);
    expect(t.removed).toBe(11);
    const times = t.events.map((e) => Date.parse(e.at));
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(t.events[21]?.kind).toBe("removed");
    expect(t.events.some((e) => (e.reason ?? "").length >= 300)).toBe(true);
    expect(t.events.some((e) => e.ci_url !== null)).toBe(true);
  });

  it("getQueueTrail：merge-queue.json 的 merged 有這個 PR 就帶 merged_at，沒有就不帶欄位", async () => {
    const dir = mkdtempSync(join(tmpdir(), "seed-merged-"));
    writeFileSync(join(dir, "merge-queue.json"), JSON.stringify({ merged: { "7": "2026-12-14T04:00:00Z" } }));
    const src = createSeedSource(dir);
    expect(await src.getQueueTrail(7)).toMatchObject({ status: "ok", merged_at: "2026-12-14T04:00:00Z" });
    expect("merged_at" in (await src.getQueueTrail(8))).toBe(false);
  });

  it("初始資料的佇列三筆都有排進去的時間，PR 202 是現在減 5 分鐘", async () => {
    const q = await createSeedSource(SEED).getMergeQueue();
    if (q.status !== "ok") throw new Error("unreachable");
    expect(q.entries).toHaveLength(3);
    for (const e of q.entries) expect(Number.isNaN(Date.parse(e.enqueued_at ?? ""))).toBe(false);
    expect(q.entries.find((e) => e.pull === 202)?.enqueued_at).toBe("2026-12-04T11:55:00Z");
  });

  it("getMergeCheckDurations：讀 merge-checks.json，含至少一個不到 1 分鐘的", async () => {
    const list = await createSeedSource(SEED).getMergeCheckDurations!();
    expect(list.length).toBeGreaterThanOrEqual(5);
    expect(list.some((ms) => ms < 60_000)).toBe(true);
  });

  it("getMergeCheckDurations：檔案不在回空清單", async () => {
    const src = createSeedSource(mkdtempSync(join(tmpdir(), "seed-nochecks-")));
    expect(await src.getMergeCheckDurations!()).toEqual([]);
  });

  it("failSeedQueue（?seed-fail=queue）：兩個都回 unreadable，不是 off", async () => {
    const src = failSeedQueue(createSeedSource(SEED));
    expect((await src.getMergeQueue()).status).toBe("unreadable");
    expect((await src.getQueueTrail(203)).status).toBe("unreadable");
    expect((await src.listPulls()).length).toBeGreaterThan(0);
  });
});

describe("contract.json：合併佇列的預覽情境", () => {
  it("是合法 JSON，三個情境 from 都是 specs/merge-queue-visible/", () => {
    const path = join(SEED, "..", ".factory", "contract.json");
    const c = JSON.parse(readFileSync(path, "utf8")) as { preview: { scenarios: { name: string; how: string; from: string }[] } };
    const mine = c.preview.scenarios.filter((s) => s.from === "specs/merge-queue-visible/");
    expect(mine).toHaveLength(3);
    expect(mine.map((s) => s.name).join("|")).toMatch(/在佇列裡.*被踢過.*讀不到/);
    expect(mine.some((s) => s.how.includes("?seed-fail=queue"))).toBe(true);
  });
});

describe("mobile-task-info 的預覽資料", () => {
  it("#9590 的經過有 8 筆，含很長的原因、沒寫原因的被移出、CI 網址，而且不在佇列裡", async () => {
    const src = createSeedSource(SEED);
    const t = await src.getQueueTrail(9590);
    expect(t.status).toBe("ok");
    if (t.status !== "ok") return;
    expect(t.events).toHaveLength(8);
    expect(t.enqueued).toBe(4);
    expect(t.removed).toBe(4);
    const times = t.events.map((e) => Date.parse(e.at));
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(t.events.some((e) => (e.reason ?? "").length >= 200)).toBe(true);
    expect(t.events.some((e) => e.kind === "removed" && e.reason === null)).toBe(true);
    expect(t.events.some((e) => e.ci_url !== null)).toBe(true);
    const q = await src.getMergeQueue();
    expect(q.status === "ok" && q.entries.some((e) => e.pull === 9590)).toBe(false);
  });

  it("#2473 新的那一筆決定寫得很長，是派工過的", async () => {
    const timeline = await createSeedSource(SEED).getTimeline(2473);
    const decisions = deriveTaskDecisions(timeline, [], loadDispatchTable(join(SEED, "..")));
    expect(decisions).toHaveLength(2);
    expect(decisions[1]?.what.startsWith("派工：autopilot ")).toBe(true);
    expect(decisions[1]?.who).toBe("auto");
    expect(decisions[1]?.result.length).toBeGreaterThanOrEqual(60);
  });

  it("contract.json 登記了三條手機任務頁的情境", () => {
    const path = join(SEED, "..", ".factory", "contract.json");
    const c = JSON.parse(readFileSync(path, "utf8")) as { preview: { scenarios: { name: string; how: string; from: string }[] } };
    const mine = c.preview.scenarios.filter((s) => s.from === "specs/mobile-task-info/");
    expect(mine.map((s) => s.name)).toEqual(["手機任務頁：停下來的原因", "手機任務頁：PR 卡住的提示", "手機任務頁：可以點的決定"]);
    expect(mine.every((s) => s.how.startsWith("seed 模式"))).toBe(true);
  });
});

describe("seed 模式下的 local 檔案", () => {
  it("dispatchStatePath：seed 讀 seed/，github 讀 local_path 底下", () => {
    expect(dispatchStatePath({ source: "seed", local_path: "/x", seedDir: "/s" })).toBe("/s/dispatch-state.json");
    expect(dispatchStatePath({ source: "github", local_path: "/x", seedDir: "/s" })).toBe(
      "/x/.factory/dispatch-state.json",
    );
  });

  it("seed/dispatch-state.json 兩種格式都有", () => {
    const state = readDispatchState(join(SEED, "dispatch-state.json"));
    const records = Object.values(state);
    expect(records.some((r) => r.label !== undefined && r.phase === undefined)).toBe(true);
    expect(records.some((r) => r.phase !== undefined && r.marks !== undefined)).toBe(true);
  });
});
