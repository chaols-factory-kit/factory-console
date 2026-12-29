import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { EventResult } from "../../shared/model.ts";
import type { ScaffoldView } from "../../shared/scaffold-diff.ts";
import { createApp } from "../app.ts";
import { createEventContext, type EventRequester } from "../events/context.ts";
import type { ReadSource, UpgradeRequest } from "../source/types.ts";

// 腳手架的三支送出路由。能不能送見 specs/scaffold-diff/design.md 6.2。

const PORT = 4873;
const HOST = `127.0.0.1:${PORT}`;
const ORIGIN = `http://127.0.0.1:${PORT}`;
const ROOT = resolve(import.meta.dirname, "..", "..", "..");

const OLD = "1111111aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const NEW = "2222222bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb";
const NEWER = "3333333ccccccccccccccccccccccccccccccccc";

const CREATE = "POST /repos/{owner}/{repo}/issues";
const LABELS = "POST /repos/{owner}/{repo}/issues/{issue_number}/labels";

const STALE = "內容變了，請重新看一次";
const SKIP_PENDING = "剛剛按了略過，等它處理完再升級";

const LOOSER = [
  { title: "放鬆甲", gates: ["看風險說明", "看證據後合併"] },
  { title: "放鬆乙", gates: [] as string[] },
];
const UNKNOWN = ["分不出的"];
// 畫面送的：放鬆的加分不出的，照它看到的樣子。
const RELEASED = [...LOOSER, ...UNKNOWN];

interface FileOpts {
  latest?: string;
  installed?: string;
  untouched?: boolean;
  manual?: boolean;
  looser?: unknown[];
  unknown?: string[];
  job?: { issue: number; state: string; target?: string };
  error?: string;
}

let dir: string;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  dir = mkdtempSync(join(tmpdir(), "scaffold-actions-"));
});
afterEach(() => {
  vi.useRealTimers();
  rmSync(dir, { recursive: true, force: true });
});

const files = () => ({ upgradeFile: join(dir, "dispatch-upgrade.json"), manifestFile: join(dir, "manifest.json") });

let writeCount = 0;
function writeFiles(o: FileOpts = {}) {
  writeCount += 1;
  const latest = o.latest ?? NEW;
  const looser = o.looser ?? [];
  const unknown = o.unknown ?? [];
  const diff = o.error
    ? { checked_at: "2026-12-04T11:00:00Z", error: o.error }
    : {
        checked_at: "2026-12-04T11:00:00Z",
        current: { commit: OLD, date: null },
        latest: { commit: latest, date: null },
        up_to_date: false,
        changes: [
          { title: "第一項", noted: false },
          { title: "第二項", noted: false },
        ],
        checks: {
          untouched: { ok: o.untouched ?? true, files: [] },
          gates: { ok: looser.length === 0 && unknown.length === 0, looser, unknown },
          manual: { ok: o.manual ?? true, files: [] },
        },
      };
  const job = o.job ? { target: latest, ...o.job } : undefined;
  // fs 快取看大小與時間，多塞一個欄位讓每次寫的內容長度都不一樣。
  writeFileSync(files().upgradeFile, JSON.stringify({ diff, job, pad: "x".repeat(writeCount) }));
  writeFileSync(files().manifestFile, JSON.stringify({ scaffold: { commit: o.installed ?? OLD } }));
}

const upgradeTask = (number: number, over: Partial<UpgradeRequest> = {}, commit = NEW): UpgradeRequest => ({
  number,
  state: "open",
  labels: ["fac-upgrade"],
  title: `升級腳手架 ${commit}`,
  body: "",
  ...over,
});
const skipTask = (number: number, over: Partial<UpgradeRequest> = {}, commit = NEW): UpgradeRequest => ({
  number,
  state: "closed",
  labels: ["fac-upgrade-skip"],
  title: `略過腳手架 ${commit}`,
  body: "- 第一項\n- 第二項",
  ...over,
});

interface AppOpts {
  file?: FileOpts;
  tasks?: UpgradeRequest[];
  credential?: boolean;
  failWrites?: boolean;
  unreadable?: boolean;
}

function make(o: AppOpts = {}) {
  writeFiles(o.file);
  // GitHub 上的升級任務。送出的事件真的會改它，第二次按才看得到差別。
  const tasks: UpgradeRequest[] = structuredClone(o.tasks ?? []);
  const calls: { route: string; params: Record<string, unknown> }[] = [];
  const octokit: EventRequester = {
    request: async (route, params = {}) => {
      calls.push({ route, params });
      if (o.failWrites) throw Object.assign(new Error("GitHub 說不行"), { status: 422 });
      if (route === CREATE) {
        tasks.push({
          number: 900 + tasks.length,
          state: "open",
          labels: [...(params.labels as string[])],
          title: String(params.title),
          body: String(params.body),
        });
        return { data: { html_url: "u" } };
      }
      if (route === LABELS) {
        tasks.find((t) => t.number === params.issue_number)?.labels.push(...(params.labels as string[]));
        return { data: [] };
      }
      throw new Error(`沒有假的 ${route}`);
    },
  };
  const listUpgradeRequests = vi.fn(async () => {
    if (o.unreadable) throw new Error("壞了");
    return structuredClone(tasks);
  });
  // 只給 listUpgradeRequests：路由叫到別的讀取方法就會丟錯。
  const reader = { listUpgradeRequests } as unknown as ReadSource;
  const app = createApp({
    port: PORT,
    repo: "o/r",
    source: "github",
    hasCredential: () => o.credential ?? true,
    webRoot: dir,
    reader,
    events: createEventContext({ octokit, owner: "o", repo: "r", reader, account: "owner" }),
    scaffoldFiles: files(),
  });
  const post = async (path: "upgrade" | "skip" | "confirm", body: unknown): Promise<EventResult> => {
    const res = await app.request(`/api/scaffold-diff/${path}`, {
      method: "POST",
      body: JSON.stringify(body),
      headers: { Host: HOST, Origin: ORIGIN, "Content-Type": "application/json" },
    });
    return (await res.json()) as EventResult;
  };
  const view = async (): Promise<ScaffoldView> =>
    (await (await app.request("/api/scaffold-diff", { headers: { Host: HOST } })).json()) as ScaffoldView;
  return { post, view, calls, tasks, listUpgradeRequests };
}

const writes = (t: ReturnType<typeof make>) =>
  t.calls.map((c) => {
    const { owner: _o, repo: _r, ...params } = c.params;
    return { route: c.route, ...params };
  });

async function refused(t: ReturnType<typeof make>, path: "upgrade" | "skip" | "confirm", body: unknown) {
  expect(await t.post(path, body)).toEqual({ ok: false, error: STALE });
  expect(t.calls).toHaveLength(0);
}

// 停下來等確認的那一版：job 指到開著的 #50。
const WAITING: AppOpts = {
  file: { looser: LOOSER, unknown: UNKNOWN, job: { issue: 50, state: "waiting-owner" } },
  tasks: [upgradeTask(50)],
};
const STOPPED: AppOpts = {
  file: { job: { issue: 50, state: "stopped" } },
  tasks: [upgradeTask(50, { state: "closed" })],
};
const CONFIRM = { target: NEW, issue: 50, released: RELEASED };

describe("POST /api/scaffold-diff/upgrade", () => {
  it.each([
    ["available", {}],
    ["skipped", { tasks: [skipTask(40)] }],
  ] as const)("%s：開一筆升級任務", async (state, o) => {
    const t = make(o as AppOpts);
    expect(await t.view()).toMatchObject({ state });
    expect(await t.post("upgrade", { target: NEW })).toEqual({ ok: true, url: "u" });
    expect(writes(t)).toEqual([{ route: CREATE, title: `升級腳手架 ${NEW}`, body: "控制台按了升級。", labels: ["fac-upgrade"] }]);
  });

  it("別版開著的升級與略過任務不擋", async () => {
    const t = make({ tasks: [upgradeTask(40, {}, OLD), skipTask(41, { state: "open" }, OLD)] });
    expect((await t.post("upgrade", { target: NEW })).ok).toBe(true);
    expect(t.calls).toHaveLength(1);
  });

  // 派工先處理比較新的升級、再處理舊的略過，會把剛開的升級關掉。
  it("同版的略過任務還開著：不送，一個事件都沒有", async () => {
    const t = make({ tasks: [skipTask(40, { state: "open" })] });
    expect(await t.post("upgrade", { target: NEW })).toEqual({ ok: false, error: SKIP_PENDING });
    expect(t.calls).toHaveLength(0);
  });

  it("按了略過馬上按升級不送；派工關掉那一筆略過之後送得出去", async () => {
    const t = make();
    expect((await t.post("skip", { target: NEW })).ok).toBe(true);
    expect(await t.post("upgrade", { target: NEW })).toEqual({ ok: false, error: SKIP_PENDING });
    expect(t.calls).toHaveLength(1);

    t.tasks[0]!.state = "closed";
    vi.advanceTimersByTime(60_000);
    expect((await t.post("upgrade", { target: NEW })).ok).toBe(true);
    expect(writes(t)[1]).toMatchObject({ route: CREATE, labels: ["fac-upgrade"] });
  });

  it.each<[string, AppOpts, unknown]>([
    ["沒帶版本", {}, {}],
    ["版本不是最新版", {}, { target: OLD }],
    ["版本只給了開頭幾位", {}, { target: NEW.slice(0, 7) }],
    ["出了更新的版本", { file: { latest: NEWER } }, { target: NEW }],
    ["已經是最新的", { file: { installed: NEW } }, { target: NEW }],
    ["改過共用檔案", { file: { untouched: false } }, { target: NEW }],
    ["有要手動改的檔案", { file: { manual: false } }, { target: NEW }],
    ["停下來等確認", WAITING, { target: NEW }],
    ["停下來了", STOPPED, { target: NEW }],
    ["正在升級", { tasks: [upgradeTask(40)] }, { target: NEW }],
    ["已略過，但同版的升級任務還開著", { tasks: [upgradeTask(40), skipTask(41)] }, { target: NEW }],
    [
      "已略過，但還在等確認",
      { file: WAITING.file, tasks: [upgradeTask(50), skipTask(51)] },
      { target: NEW },
    ],
    ["派工寫的是查不到", { file: { error: "連不上" } }, { target: NEW }],
    ["讀不到 GitHub", { unreadable: true }, { target: NEW }],
  ])("%s：不送", async (_name, o, body) => {
    await refused(make(o), "upgrade", body);
  });
});

describe("POST /api/scaffold-diff/skip", () => {
  it.each([
    ["available", {}],
    ["waiting-owner", WAITING],
    ["stopped", STOPPED],
  ] as const)("%s：開一筆略過任務，內文是畫面上的每一項", async (state, o) => {
    const t = make(o as AppOpts);
    expect(await t.view()).toMatchObject({ state });
    expect(await t.post("skip", { target: NEW })).toEqual({ ok: true, url: "u" });
    expect(writes(t)).toEqual([
      { route: CREATE, title: `略過腳手架 ${NEW}`, body: "- 第一項\n- 第二項", labels: ["fac-upgrade-skip"] },
    ]);
    // 送成功後下一次讀到的就是已略過，不用等 10 秒。
    expect(await t.view()).toMatchObject({ state: "skipped" });
  });

  it.each<[string, AppOpts, unknown]>([
    ["版本不是最新版", {}, { target: OLD }],
    ["已經是最新的", { file: { installed: NEW } }, { target: NEW }],
    ["已經略過", { tasks: [skipTask(40)] }, { target: NEW }],
    ["正在升級", { tasks: [upgradeTask(40)] }, { target: NEW }],
    ["同版的略過任務還開著", { file: STOPPED.file, tasks: [skipTask(40, { state: "open" }), ...STOPPED.tasks!] }, { target: NEW }],
    ["讀不到 GitHub", { unreadable: true }, { target: NEW }],
  ])("%s：不送", async (_name, o, body) => {
    await refused(make(o), "skip", body);
  });
});

describe("POST /api/scaffold-diff/confirm", () => {
  it("在停下來的那一筆貼確認標籤，不開新的", async () => {
    const t = make(WAITING);
    expect(await t.view()).toMatchObject({ state: "waiting-owner", confirmIssue: 50 });
    expect(await t.post("confirm", CONFIRM)).toEqual({ ok: true });
    expect(writes(t)).toEqual([{ route: LABELS, issue_number: 50, labels: ["fac-upgrade-confirm"] }]);
    expect(await t.view()).toMatchObject({ state: "upgrading", confirmIssue: null });
  });

  it("項目與格子的先後不算", async () => {
    const t = make(WAITING);
    const released = ["分不出的", LOOSER[1], { title: "放鬆甲", gates: ["看證據後合併", "看風險說明"] }];
    expect(await t.post("confirm", { ...CONFIRM, released })).toEqual({ ok: true });
  });

  it("同版的略過任務已經關掉、那一筆升級還開著：仍然可以確認", async () => {
    const t = make({ file: WAITING.file, tasks: [upgradeTask(50), skipTask(51)] });
    expect(await t.view()).toMatchObject({ state: "skipped", confirmIssue: 50 });
    expect((await t.post("confirm", CONFIRM)).ok).toBe(true);
  });

  // 停下來等確認的那一版，「升級」鈕走的是這一支。派工處理略過時會把那一筆升級收掉。
  it("同版的略過任務還開著：不送，一個事件都沒有", async () => {
    const t = make({ file: WAITING.file, tasks: [upgradeTask(50), skipTask(51, { state: "open" })] });
    expect(await t.post("confirm", CONFIRM)).toEqual({ ok: false, error: SKIP_PENDING });
    expect(t.calls).toHaveLength(0);
  });

  it.each<[string, AppOpts, unknown]>([
    ["任務編號不對", WAITING, { ...CONFIRM, issue: 51 }],
    ["任務編號是字串", WAITING, { ...CONFIRM, issue: "50" }],
    ["版本不是最新版", WAITING, { ...CONFIRM, target: OLD }],
    ["出了新版", { ...WAITING, file: { ...WAITING.file, latest: NEWER } }, CONFIRM],
    [
      "放掉的項目變多",
      { ...WAITING, file: { ...WAITING.file, looser: [...LOOSER, { title: "放鬆丙", gates: [] }] } },
      CONFIRM,
    ],
    ["分不出的項目變多", { ...WAITING, file: { ...WAITING.file, unknown: [...UNKNOWN, "又一項"] } }, CONFIRM],
    [
      "同一項後來多放掉一格",
      {
        ...WAITING,
        file: { ...WAITING.file, looser: [{ title: "放鬆甲", gates: [...LOOSER[0]!.gates, "拆任務"] }, LOOSER[1]] },
      },
      CONFIRM,
    ],
    ["沒寫格子的那一項後來寫了", WAITING, { ...CONFIRM, released: [LOOSER[0], { title: "放鬆乙", gates: ["拆任務"] }, ...UNKNOWN] }],
    ["畫面少了一項", WAITING, { ...CONFIRM, released: LOOSER }],
    ["只送名稱、沒送格子", WAITING, { ...CONFIRM, released: ["放鬆甲", "放鬆乙", ...UNKNOWN] }],
    ["放鬆的當成分不出的送", WAITING, { ...CONFIRM, released: [LOOSER[0], "放鬆乙", ...UNKNOWN] }],
    ["沒帶 released", WAITING, { target: NEW, issue: 50 }],
    ["released 裡有看不懂的東西", WAITING, { ...CONFIRM, released: [...RELEASED, 3] }],
    ["格子不是字串清單", WAITING, { ...CONFIRM, released: [{ title: "放鬆甲", gates: "看風險說明" }, LOOSER[1], ...UNKNOWN] }],
    ["那一筆已經關掉", { ...WAITING, tasks: [upgradeTask(50, { state: "closed" })] }, CONFIRM],
    ["那一筆已經確認過", { ...WAITING, tasks: [upgradeTask(50, { labels: ["fac-upgrade", "fac-upgrade-confirm"] })] }, CONFIRM],
    ["派工沒有在等確認", { ...WAITING, file: { ...WAITING.file, job: { issue: 50, state: "waiting-ci" } } }, CONFIRM],
    ["讀不到 GitHub", { ...WAITING, unreadable: true }, CONFIRM],
  ])("%s：不送", async (_name, o, body) => {
    await refused(make(o), "confirm", body);
  });
});

describe("三支送出路由共同的規則", () => {
  const ALL = [
    ["upgrade", {}, { target: NEW }],
    ["skip", {}, { target: NEW }],
    ["confirm", WAITING, CONFIRM],
  ] as const;

  it.each(ALL)("%s：沒有憑證不送，也不讀", async (path, o, body) => {
    const t = make({ ...(o as AppOpts), credential: false });
    expect(await t.post(path, body)).toEqual({ ok: false, error: "沒有憑證，按鈕不會送出" });
    expect(t.calls).toHaveLength(0);
    expect(t.listUpgradeRequests).not.toHaveBeenCalled();
  });

  it.each(ALL)("%s：送出前重讀，不用 10 秒內記住的那一份", async (path, o, body) => {
    const t = make(o as AppOpts);
    await t.view();
    // 畫面打開之後，別處已經處理掉了。
    t.tasks.splice(0, t.tasks.length, upgradeTask(60));
    await refused(t, path, body);
  });

  it.each(ALL)("%s：請求預算，按一次讀一次升級任務、寫一次", async (path, o, body) => {
    const t = make(o as AppOpts);
    expect((await t.post(path, body)).ok).toBe(true);
    expect(t.listUpgradeRequests).toHaveBeenCalledTimes(1);
    expect(t.calls).toHaveLength(1);
  });

  it.each(ALL)("%s：連按兩下只送一次", async (path, o, body) => {
    const t = make(o as AppOpts);
    const results = await Promise.all([t.post(path, body), t.post(path, body)]);
    expect(results.map((r) => r.ok).sort()).toEqual([false, true]);
    expect(t.calls).toHaveLength(1);
  });

  it.each(ALL)("%s：GitHub 失敗回失敗原因，不回成功", async (path, o, body) => {
    const t = make({ ...(o as AppOpts), failWrites: true });
    expect(await t.post(path, body)).toEqual({ ok: false, status: 422, error: "GitHub 說不行" });
  });

  it("預覽的 seed-action 照舊有效，一個事件都不送", async () => {
    const app = createApp({
      port: PORT,
      repo: "o/r",
      source: "seed",
      hasCredential: () => false,
      webRoot: dir,
      seedDir: join(ROOT, "seed"),
    });
    for (const path of ["upgrade", "skip", "confirm"]) {
      const res = await app.request(`/api/scaffold-diff/${path}?seed-action=ok`, {
        method: "POST",
        headers: { Host: HOST, Origin: ORIGIN, "Content-Type": "application/json" },
      });
      expect(await res.json()).toEqual({ ok: true });
    }
  });
});
