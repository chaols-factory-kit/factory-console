import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import type { PollResponse } from "../../shared/model.ts";
import { createApp } from "../app.ts";
import { loadDispatchTable } from "../line/table.ts";
import { dispatchStatePath, readDispatchState } from "../local/dispatch-state.ts";
import { parseOpen } from "../routes/poll.ts";
import { createGithubSource, type OctokitLike } from "../source/github.ts";
import { createSeedSource } from "../source/seed.ts";
import type { GetTaskResult, IssueRef, ReadSource } from "../source/types.ts";
import { GONE_PER_ROUND } from "./light-read.ts";
import { applyChange } from "./overlay.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const PORT = 4870;
const HOST = `127.0.0.1:${PORT}`;
const seedDir = join(ROOT, "seed");
const table = loadDispatchTable(ROOT);
const NOW = "2026-02-01T00:00:00Z";

function make(reader: ReadSource) {
  return createApp({
    port: PORT,
    repo: "a/b",
    source: "seed",
    hasCredential: () => false,
    webRoot: "/nonexistent",
    now: () => NOW,
    seedDir,
    reader,
    line: {
      table,
      account: "seed-owner",
      dispatchRecords: () => readDispatchState(dispatchStatePath({ source: "seed", local_path: ROOT, seedDir })),
      traces: () => ({ get: () => [] }),
    },
  });
}
const poll = async (reader: ReadSource, query: string) => {
  const res = await make(reader).request(`/api/poll${query}`, { headers: { Host: HOST } });
  return { res, text: res.status === 200 ? "" : await res.text(), body: res.status === 200 ? ((await res.json()) as PollResponse) : undefined };
};

describe("github 來源：開著的清單與單筆", () => {
  const ISSUES = "GET /repos/{owner}/{repo}/issues";
  const ONE = "GET /repos/{owner}/{repo}/issues/{issue_number}";
  function fake(handlers: Record<string, (p: Record<string, unknown>) => unknown>) {
    const calls: { route: string; params: Record<string, unknown> }[] = [];
    const octokit: OctokitLike = {
      request: async (route, params = {}) => {
        calls.push({ route, params });
        const h = handlers[route];
        if (!h) throw Object.assign(new Error(`沒有假的 ${route}`), { status: 500 });
        return { data: h(params) };
      },
    };
    return { src: createGithubSource({ octokit, owner: "o", repo: "r" }), calls };
  }
  const raw = (number: number, over: Record<string, unknown> = {}) => ({
    number,
    title: `t${number}`,
    body: "b",
    state: "closed",
    labels: [{ name: "fac-kind-bug" }],
    created_at: "2026-01-01T00:00:00Z",
    closed_at: "2026-01-02T00:00:00Z",
    updated_at: "2026-01-02T00:00:00Z",
    repository_url: "https://api.github.com/repos/o/r",
    ...over,
  });

  it("listOpenTasks 只發 state=open，排掉 PR", async () => {
    const { src, calls } = fake({ [ISSUES]: () => [raw(1, { state: "open" }), raw(2, { state: "open", pull_request: {} })] });
    const list = await src.listOpenTasks();
    expect(list.map((t) => t.number)).toEqual([1]);
    expect(calls.length).toBe(1);
    expect(calls.every((c) => c.params.state === "open")).toBe(true);
  });

  it("getTask：找到", async () => {
    const { src, calls } = fake({ [ONE]: () => raw(7) });
    const r = await src.getTask(7);
    expect(r.kind).toBe("found");
    expect(r.kind === "found" && r.issue.state).toBe("closed");
    expect(calls[0]?.params.issue_number).toBe(7);
  });

  it.each([404, 410])("getTask：%i 是 deleted", async (status) => {
    const { src } = fake({
      [ONE]: () => {
        throw Object.assign(new Error("x"), { status });
      },
    });
    expect(await src.getTask(7)).toEqual({ kind: "deleted" });
  });

  it("getTask：轉址是 moved（丟出轉址狀態，或回別的 repo 的那一筆）", async () => {
    const thrown = fake({
      [ONE]: () => {
        throw Object.assign(new Error("x"), { status: 301 });
      },
    });
    expect(await thrown.src.getTask(7)).toEqual({ kind: "moved" });
    const other = fake({ [ONE]: () => raw(7, { repository_url: "https://api.github.com/repos/o/other" }) });
    expect(await other.src.getTask(7)).toEqual({ kind: "moved" });
  });

  it("getTask：編號其實是 PR 是 deleted", async () => {
    const { src } = fake({ [ONE]: () => raw(7, { pull_request: {} }) });
    expect(await src.getTask(7)).toEqual({ kind: "deleted" });
  });

  it("getTask：其他錯誤丟例外", async () => {
    const { src } = fake({
      [ONE]: () => {
        throw Object.assign(new Error("伺服器壞了"), { status: 500 });
      },
    });
    await expect(src.getTask(7)).rejects.toThrow("伺服器壞了");
  });

  it("listOpenPullsLight 只發 state=open", async () => {
    const PULLS = "GET /repos/{owner}/{repo}/pulls";
    const { src, calls } = fake({ [PULLS]: () => [] });
    await src.listOpenPullsLight?.({ pull: async (_n, _u, _s, read) => read() });
    expect(calls.map((c) => c.params.state)).toEqual(["open"]);
  });
});

describe("seed 與 overlay：新方法與舊方法一致", () => {
  it("seed 的 listOpenTasks 是 listTasks 裡開著的；getTask 找得到與找不到", async () => {
    const seed = createSeedSource(seedDir);
    const all = await seed.listTasks();
    expect((await seed.listOpenTasks()).map((t) => t.number)).toEqual(all.filter((t) => t.state === "open").map((t) => t.number));
    const closed = all.find((t) => t.state === "closed") as IssueRef;
    const r = await seed.getTask(closed.number);
    expect(r.kind === "found" && r.issue).toEqual(closed);
    expect(await seed.getTask(999999)).toEqual({ kind: "deleted" });
  });

  it("overlay「變了」：labels 蓋在 listOpenTasks 與 getTask 上，同 listTasks", async () => {
    const seed = createSeedSource(seedDir);
    const open = (await seed.listOpenTasks())[0] as IssueRef;
    const over = applyChange(seed, { issues: [{ number: open.number, labels: ["fac-needs-decision"] }] });
    expect(((await over.listOpenTasks()).find((t) => t.number === open.number) as IssueRef).labels).toEqual(["fac-needs-decision"]);
    expect(((await over.listTasks()).find((t) => t.number === open.number) as IssueRef).labels).toEqual(["fac-needs-decision"]);
    const one = (await over.getTask(open.number)) as Extract<GetTaskResult, { kind: "found" }>;
    expect(one.issue.labels).toEqual(["fac-needs-decision"]);
  });
});

describe("parseOpen", () => {
  it("丟掉非正整數與重複的，空字串是空的，最多 500 個", () => {
    expect(parseOpen("")).toEqual([]);
    expect(parseOpen("3,1,3,0,-2,x,1.5,01,2")).toEqual([3, 1, 2]);
    expect(parseOpen(Array.from({ length: 800 }, (_, i) => i + 1).join(",")).length).toBe(500);
  });
});

describe("GET /api/poll?open=", () => {
  async function pick() {
    const seed = createSeedSource(seedDir);
    const all = await seed.listTasks();
    const open = all.filter((t) => t.state === "open");
    const closed = all.filter((t) => t.state === "closed");
    return { seed, open, closed };
  }

  it("帶 open：tasks 只含開著的；欄位與沒帶時的同一筆相同", async () => {
    const { seed, open } = await pick();
    const withOpen = (await poll(seed, `?open=${open[0]?.number}`)).body as PollResponse;
    expect(withOpen.tasks.every((t) => t.state === "open")).toBe(true);
    expect(withOpen.tasks.length).toBe(open.length);
    expect(withOpen.gone).toEqual([]);
    const all = (await poll(seed, "")).body as PollResponse;
    for (const t of withOpen.tasks) expect(t).toEqual(all.tasks.find((x) => x.number === t.number));
  });

  it("開著的任務的 PR 已合併：清單只列開著的，仍用時間線補讀，站位與沒帶 open 時相同", async () => {
    const { seed, open } = await pick();
    const pulls = await seed.listPulls();
    const reader: ReadSource = { ...seed, listPulls: async () => pulls.filter((p) => p.state === "open") };
    const want = (await poll(seed, "")).body as PollResponse;
    const got = (await poll(reader, `?open=${open[0]?.number}`)).body as PollResponse;
    const withMerged = want.tasks.filter((t) => t.state === "open" && t.pulls.some((p) => p.state === "merged"));
    expect(withMerged.length).toBeGreaterThan(0);
    for (const t of withMerged) expect(got.tasks.find((x) => x.number === t.number)).toEqual(t);
  });

  it("沒帶 open：等於空的 open，只讀開著的，沒有過渡的讀全部", async () => {
    const { seed } = await pick();
    const body = (await poll(seed, "")).body as PollResponse;
    expect(body.tasks.length).toBeGreaterThan(0);
    expect(body.tasks.every((t) => t.state === "open")).toBe(true);
    expect(body.gone ?? []).toEqual([]);
  });

  it("空的 open：gone 是 []，沒有任何 getTask 請求", async () => {
    const { seed } = await pick();
    let n = 0;
    const reader: ReadSource = { ...seed, getTask: async (x) => (n++, seed.getTask(x)) };
    const body = (await poll(reader, "?open=")).body as PollResponse;
    expect(body.gone).toEqual([]);
    expect(n).toBe(0);
  });

  it("消失的：關掉、刪掉、轉走各得到 closed（瘦的任務）、deleted、moved", async () => {
    const { seed, closed } = await pick();
    const [c, d, m] = [closed[0], closed[1], closed[2]] as IssueRef[];
    const reader: ReadSource = {
      ...seed,
      getTask: async (x) => (x === d.number ? { kind: "deleted" } : x === m.number ? { kind: "moved" } : seed.getTask(x)),
    };
    const body = (await poll(reader, `?open=${c.number},${d.number},${m.number}`)).body as PollResponse;
    expect(body.gone?.map((g) => [g.number, g.result])).toEqual(
      [[c.number, "closed"], [d.number, "deleted"], [m.number, "moved"]].sort((a, b) => (a[0] as number) - (b[0] as number)),
    );
    const g = body.gone?.find((x) => x.number === c.number);
    expect(g?.task?.state).toBe("closed");
    expect(g?.task?.slim).toBe(true);
    expect(body.gone?.filter((x) => x.result !== "closed").every((x) => x.task === undefined)).toBe(true);
    expect(body.tasks.some((t) => t.number === c.number)).toBe(false);
  });

  it("讀那一筆失敗：gone 沒有它，gaps 有 { key: gone }", async () => {
    const { seed, closed } = await pick();
    const [a, b] = [closed[0], closed[1]] as IssueRef[];
    const reader: ReadSource = {
      ...seed,
      getTask: async (x) => {
        if (x === a.number) throw new Error("斷線");
        return seed.getTask(x);
      },
    };
    const body = (await poll(reader, `?open=${a.number},${b.number}`)).body as PollResponse;
    expect(body.gone?.map((g) => g.number)).toEqual([b.number]);
    expect(body.gaps.map((g) => g.key)).toEqual(["gone"]);
    expect(body.gaps[0]?.reason).toContain("斷線");
  });

  it("開著的清單丟例外：502，不看消失", async () => {
    const { seed, closed } = await pick();
    let n = 0;
    const reader: ReadSource = {
      ...seed,
      listOpenTasks: async () => {
        throw new Error("斷線");
      },
      getTask: async (x) => (n++, seed.getTask(x)),
    };
    const r = await poll(reader, `?open=${closed[0]?.number}`);
    expect(r.res.status).toBe(502);
    expect(r.text).toBe("讀取失敗：斷線");
    expect(n).toBe(0);
  });

  it(`消失 30 個：這一輪只讀由小到大前 ${GONE_PER_ROUND} 個`, async () => {
    const { seed, closed } = await pick();
    const nums = closed.slice(0, 30).map((t) => t.number);
    const asked: number[] = [];
    const reader: ReadSource = { ...seed, getTask: async (x) => (asked.push(x), seed.getTask(x)) };
    const body = (await poll(reader, `?open=${[...nums].reverse().join(",")}`)).body as PollResponse;
    const want = [...nums].sort((a, b) => a - b).slice(0, GONE_PER_ROUND);
    expect(asked.sort((a, b) => a - b)).toEqual(want);
    expect(body.gone?.map((g) => g.number)).toEqual(want);
  });

  it("開著的 PR 清單丟例外：502", async () => {
    const { seed } = await pick();
    const reader: ReadSource = {
      ...seed,
      listPulls: async () => {
        throw new Error("PR 斷線");
      },
    };
    expect((await poll(reader, "?open=")).res.status).toBe(502);
  });
});
