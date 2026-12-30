// GET /api/outer-loop/sources：找那一輪、停哪裡、差幾倍、遮憑證。specs/outer-loop-page 子任務 6。
import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { OuterSourcesResponse, ResolvedSource } from "../../shared/outer-loop.ts";
import { sentenceIdOf } from "../../shared/run-position.ts";
import { createApp } from "../app.ts";
import type { DockerRun } from "../docker/docker.ts";
import { startedAtOf } from "../runs/run-record.ts";

// 數資料夾被列了幾次：包一層，行為不變。
const listed = vi.hoisted((): string[] => []);
vi.mock("../local/fs-cache.ts", async (original) => {
  const actual = await original<typeof import("../local/fs-cache.ts")>();
  return {
    ...actual,
    listDirCached: (dir: string, o?: { suffix?: string }) => {
      listed.push(dir);
      return actual.listDirCached(dir, o);
    },
  };
});

const PORT = 4878;
const HOST = `127.0.0.1:${PORT}`;
// 拼起來寫：整串放在原始碼裡會被推送掃描擋下。
const FAKE = "ghp_" + "a1B2".repeat(9);

const roots: string[] = [];
afterEach(() => {
  for (const d of roots.splice(0)) rmSync(d, { recursive: true, force: true });
});

const use = (id: string, name: string, input: unknown) => ({ type: "tool_use", id, t: 100, name, input });
const got = (id: string, failed = false) => ({ type: "tool_result", id, t: 101, is_error: failed });
const end = (result: string, tokens = 1000) => ({
  type: "result",
  subtype: "success",
  is_error: false,
  result,
  duration_ms: 90_000,
  usage: { input_tokens: tokens, output_tokens: 0 },
});

const trace = (task: number, skill: string, ms: number, tokens: number, id: string) => ({
  resourceSpans: [
    {
      scopeSpans: [
        {
          spans: [
            {
              spanId: id,
              startTimeUnixNano: "1000000000000000000",
              endTimeUnixNano: String(1000000000000000000n + BigInt(ms) * 1_000_000n),
              attributes: [
                { key: "fac.task", value: { intValue: String(task) } },
                { key: "fac.skill", value: { stringValue: skill } },
                { key: "llm.token_count.total", value: { intValue: String(tokens) } },
              ],
            },
          ],
        },
      ],
    },
  ],
});

interface Src {
  task: number;
  run: string;
  action: string;
  quote: string | null;
}
const src = (task: number, run: string, action = "Bash npm test", quote: string | null = null): Src => ({ task, run, action, quote });

function setup(kind: "error" | "slow" | "tokens", sources: Src[], runs: Record<string, unknown[]> = {}, traces: Record<string, unknown> = {}) {
  const root = mkdtempSync(join(tmpdir(), "outer-src-"));
  roots.push(root);
  const [outerDir, runsDir, traceDir] = ["outer", "runs", "traces"].map((n) => {
    mkdirSync(join(root, n));
    return join(root, n);
  }) as [string, string, string];
  writeFileSync(
    join(outerDir, "90.json"),
    JSON.stringify({ issue: 90, stage: "decide", find: { since: "2026-12-21", problems: [{ title: "問題", station: "實作站", kind, count: sources.length, sources }] } }),
  );
  for (const [stem, events] of Object.entries(runs)) writeFileSync(join(runsDir, `${stem}.jsonl`), events.map((e) => JSON.stringify(e)).join("\n"));
  for (const [stem, doc] of Object.entries(traces)) writeFileSync(join(traceDir, `${stem}.json`), JSON.stringify(doc));
  const docker = vi.fn<DockerRun>();
  const app = createApp({
    port: PORT,
    repo: "a/b",
    source: "github",
    hasCredential: () => true,
    webRoot: "/nonexistent",
    outerDir,
    runs: { runsDir, traceDir },
    docker,
  });
  const request = (query: string) => app.request(`/api/outer-loop/sources?${query}`, { headers: { Host: HOST } });
  const json = async (query: string) => {
    const res = await request(query);
    expect(res.status, query).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    return (await res.json()) as OuterSourcesResponse;
  };
  const list = async (from = 0, take = 10): Promise<ResolvedSource[]> => {
    const r = await json(`issue=90&problem=0&from=${from}&take=${take}`);
    if (!r.ok) throw new Error(r.reason);
    // 只讀檔，不問 Docker。
    expect(docker).not.toHaveBeenCalled();
    return r.sources;
  };
  // 任務抽屜那支路由會問 Docker：給它一個「沒有容器」。
  const round = async (task: number, key: string) => {
    docker.mockResolvedValue({ code: 0, stdout: "", stderr: "" });
    return (await app.request(`/api/tasks/${task}/rounds/${key}`, { headers: { Host: HOST } })).json() as Promise<Record<string, unknown>>;
  };
  return { request, json, list, round, outerDir, runsDir, traceDir };
}

const KEY = "20261203-101500-fac-implement";
const STEM = `${KEY}-7`;

describe("找那一輪", () => {
  it("run 是整個檔名、檔名加副檔名、只有時間、時間加 skill 都找得到", async () => {
    const runs = [STEM, `${STEM}.jsonl`, "20261203-101500", KEY].map((run) => src(7, run));
    const { list } = setup("error", runs, { [STEM]: [end("好了")] });
    const out = await list();
    expect(out.map((s) => s.link?.key)).toEqual([KEY, KEY, KEY, KEY]);
    expect(out[0]).toMatchObject({ task: 7, station: "實作站", kind: "error", at: startedAtOf(STEM) });
  });

  it("站照那一輪的 skill，不照問題的站", async () => {
    const { list } = setup("error", [src(7, "20261203-101500")], { "20261203-101500-fac-verify-7": [end("好了")] });
    expect((await list())[0]!.station).toBe("驗證站");
  });

  it("找不到的輪回 link: null，站照問題寫、時間照 run 寫", async () => {
    const { list } = setup("error", [src(7, "20261101-090000"), src(8, "20261203-101500")], { [STEM]: [end("好了")] });
    const out = await list();
    expect(out.map((s) => s.link)).toEqual([null, null]);
    expect(out[0]).toMatchObject({ station: "實作站", at: startedAtOf("20261101-090000"), numbers: null });
  });

  it("run 只拿來比對，不拼路徑，也不比對半個時間", async () => {
    const { list } = setup("error", [src(7, "../runs/20261203-101500-fac-implement-7"), src(7, "20261203"), src(7, "20261203-10150"), src(7, "")], {
      [STEM]: [end("好了")],
    });
    expect((await list()).map((s) => s.link)).toEqual([null, null, null, null]);
  });

  it("只讀列出的那幾筆，照資料給的順序", async () => {
    const all = [1, 2, 3, 4, 5].map((task) => src(task, "20261203-101500"));
    const { list } = setup("error", all);
    expect((await list(0, 3)).map((s) => s.task)).toEqual([1, 2, 3]);
    expect((await list(3, 10)).map((s) => s.task)).toEqual([4, 5]);
  });
});

describe("停哪裡", () => {
  const calls = [
    use("a", "Read", { file_path: "npm test" }),
    use("b", "Bash", { command: "npm run build" }),
    got("b", true),
    use("c", "Bash", { command: "npm test -- alpha" }),
    got("c"),
    use("d", "Bash", { command: "timeout 60 npm test" }),
    got("d", true),
    use("e", "Bash", { command: "test npm" }),
    got("e", true),
  ];
  const posOf = async (kind: "error" | "slow" | "tokens", action: string, quote: string | null = null, summary = "好了") => {
    const { list } = setup(kind, [src(7, "20261203-101500", action, quote)], { [STEM]: [...calls, end(summary)] });
    return (await list())[0]!.link!.pos;
  };

  it("有引句而且工人說的話裡有這一行：那一句", async () => {
    const summary = "做完了。\n\n- 預覽起了兩次才起來\n\n## 工廠回饋\n\n- 缺：沒寫逾時";
    for (const quote of ["預覽起了兩次才起來", "缺：沒寫逾時"]) {
      expect(await posOf("slow", "Bash npm test", quote, summary)).toEqual({ kind: "said", id: sentenceIdOf(quote) });
    }
  });

  it("引句不在工人說的話裡：照沒有引句的走", async () => {
    expect(await posOf("error", "Bash npm test", "沒有這一行")).toEqual({ kind: "action", index: 4 });
  });

  it("錯誤：第一個同類而且失敗的動作（工具名相同，其餘的詞依序出現）", async () => {
    expect(await posOf("error", "Bash npm test")).toEqual({ kind: "action", index: 4 });
    expect(await posOf("error", "Bash npm build")).toEqual({ kind: "action", index: 2 });
  });

  it("錯誤：同類的都沒失敗，停第一個同類的", async () => {
    expect(await posOf("error", "Bash npm alpha")).toEqual({ kind: "action", index: 3 });
    expect(await posOf("error", "Read npm")).toEqual({ kind: "action", index: 1 });
  });

  it("太久、太花 token，或什麼都對不到：那一輪的總數", async () => {
    expect(await posOf("slow", "Bash npm test")).toEqual({ kind: "total" });
    expect(await posOf("tokens", "Bash npm test")).toEqual({ kind: "total" });
    expect(await posOf("error", "Bash git push")).toEqual({ kind: "total" });
  });
});

describe("差幾倍要用的數字", () => {
  const traces = {
    [STEM]: trace(7, "fac-implement", 600_000, 9000, "r1"),
    "20261201-090000-fac-implement-1": trace(1, "fac-implement", 60_000, 1000, "r2"),
    "20261202-090000-fac-implement-2": trace(2, "fac-implement", 60_000, 1000, "r3"),
  };

  it("跟任務抽屜那一輪的數字一樣", async () => {
    const { list, round } = setup("slow", [src(7, "20261203-101500")], { [STEM]: [end("好了", 9000)] }, traces);
    const numbers = (await list())[0]!.numbers;
    const drawer = await round(7, KEY);
    expect(numbers).toEqual({ duration_ms: 600_000, typical_duration_ms: 60_000, tokens: 9000, typical_tokens: 1000 });
    expect(drawer).toMatchObject({ duration_ms: numbers!.duration_ms, typical: { duration_ms: numbers!.typical_duration_ms, tokens: numbers!.typical_tokens } });
  });

  it("平常算不出來：平常是 null", async () => {
    const stem = "20261203-101500-fac-ship-7";
    const { list } = setup("tokens", [src(7, "20261203-101500")], { [stem]: [end("好了", 500)] }, traces);
    expect((await list())[0]!.numbers).toEqual({ duration_ms: 90_000, typical_duration_ms: null, tokens: 500, typical_tokens: null });
  });

  it("錯誤的來源不帶數字", async () => {
    const { list } = setup("error", [src(7, "20261203-101500")], { [STEM]: [end("好了")] }, traces);
    expect((await list())[0]!.numbers).toBeNull();
  });
});

describe("一次查很多筆", () => {
  const ids = Array.from({ length: 42 }, (_, i) => i + 1);
  const stemOf = (n: number) => `20261203-1015${String(n).padStart(2, "0")}-fac-implement-${n}`;
  const many = () =>
    setup(
      "slow",
      ids.map((n) => src(n, stemOf(n))),
      Object.fromEntries(ids.map((n) => [stemOf(n), [end("好了")]])),
      Object.fromEntries(ids.map((n) => [stemOf(n), trace(n, "fac-implement", 60_000, 1000, `r${n}`)])),
    );

  it("執行紀錄與動作紀錄兩個資料夾各只列一次", async () => {
    const { list, runsDir, traceDir } = many();
    listed.length = 0;
    const out = await list(0, 42);
    expect(out.filter((s) => s.link !== null && s.numbers?.typical_duration_ms === 60_000)).toHaveLength(42);
    expect(listed.filter((d) => d === runsDir || d === realpathSync(runsDir))).toHaveLength(1);
    expect(listed.filter((d) => d === realpathSync(traceDir))).toHaveLength(1);
  });

  it("查的中間讓控制台做別的事：每一筆之間都讓出一次", async () => {
    const { list } = many();
    let turns = 0;
    let done = false;
    const count = () => {
      if (done) return;
      turns += 1;
      setImmediate(count);
    };
    setImmediate(count);
    await list(0, 42);
    done = true;
    expect(turns).toBeGreaterThanOrEqual(41);
  });

  it("只在同一次請求裡共用那一次掃描：下一次請求看得到新的一輪", async () => {
    const { list, runsDir } = setup("error", [src(7, "20261203-101500")]);
    expect((await list())[0]!.link).toBeNull();
    writeFileSync(join(runsDir, `${STEM}.jsonl`), JSON.stringify(end("好了")));
    expect((await list())[0]!.link?.key).toBe(KEY);
  });
});

describe("遮憑證與拒絕", () => {
  it("引句與動作裡的假憑證已遮", async () => {
    const { json } = setup("error", [src(7, "20261203-101500", `Bash curl ${FAKE}`, `權杖是 ${FAKE}`)], { [STEM]: [end("好了")] });
    const body = JSON.stringify(await json("issue=90&problem=0&from=0&take=3"));
    expect(body).not.toContain(FAKE);
    expect(body.split("[已遮]").length - 1).toBe(2);
  });

  it.each(["", "issue=90&problem=0&from=0", "issue=../90&problem=0&from=0&take=3", "issue=90&problem=-1&from=0&take=3", "issue=90&problem=0&from=x&take=3", "issue=90&problem=0&from=0&take=0"])(
    "參數不合法回 400：%s",
    async (query) => {
      expect((await setup("error", []).request(query)).status).toBe(400);
    },
  );

  it("沒有那一份狀態檔、沒有那一個問題、狀態檔壞掉：回原因", async () => {
    const { json, outerDir } = setup("error", []);
    expect(await json("issue=91&problem=0&from=0&take=3")).toEqual({ ok: false, reason: "找不到這一次外迴圈的狀態" });
    expect(await json("issue=90&problem=5&from=0&take=3")).toEqual({ ok: false, reason: "沒有這一個問題" });
    writeFileSync(join(outerDir, "92.json"), "{ 壞掉");
    expect(await json("issue=92&problem=0&from=0&take=3")).toEqual({ ok: false, reason: "狀態檔 92.json 讀不了" });
  });
});
