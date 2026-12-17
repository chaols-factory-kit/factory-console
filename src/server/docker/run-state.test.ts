import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "vitest";
import { DockerRunError, type DockerResult, type DockerRun } from "./docker.ts";
import { dockerLogOf, findRunContainer } from "./run-state.ts";

const ID1 = "a".repeat(64);
const ID2 = "b".repeat(64);
const STARTED = "2026-12-17T10:00:00.000Z";

interface Fake {
  run: DockerRun;
  calls: string[][];
}

function fake(handler: (args: readonly string[]) => DockerResult | Error): Fake {
  const calls: string[][] = [];
  const run: DockerRun = async (args) => {
    calls.push([...args]);
    const r = handler(args);
    if (r instanceof Error) throw r;
    return r;
  };
  return { run, calls };
}

function ok(stdout: string): DockerResult {
  return { stdout, stderr: "", code: 0 };
}

function row(id: string, over: { skill?: string; task?: string; status?: string; startedAt?: string } = {}) {
  return {
    Id: id,
    Config: { Labels: { "fac.task": over.task ?? "7", "fac.skill": over.skill ?? "fac-implement" } },
    State: { Status: over.status ?? "running", StartedAt: over.startedAt ?? "2026-12-17T10:00:05.000Z" },
  };
}

function docker(rows: unknown[]) {
  return fake((args) => {
    if (args[0] === "ps") return ok(rows.map((r) => (r as { Id: string }).Id).join("\n"));
    if (args[0] === "inspect") return ok(JSON.stringify(rows));
    return { stdout: "", stderr: "unexpected", code: 1 };
  });
}

test("在跑的容器得到 running", async () => {
  const d = docker([row(ID1)]);
  const r = await findRunContainer(7, "fac-implement", STARTED, d.run);
  assert.deepEqual(r, { status: "found", id: ID1, running: true });
});

for (const s of ["restarting", "paused", "created"]) {
  test(`${s} 算還在`, async () => {
    const d = docker([row(ID1, { status: s })]);
    const r = await findRunContainer(7, "fac-implement", STARTED, d.run);
    assert.deepEqual(r, { status: "found", id: ID1, running: true });
  });
}

test("已結束的容器 running 是 false", async () => {
  const d = docker([row(ID1, { status: "exited" })]);
  const r = await findRunContainer(7, "fac-implement", STARTED, d.run);
  assert.deepEqual(r, { status: "found", id: ID1, running: false });
});

test("沒有容器是 absent", async () => {
  const d = fake(() => ok(""));
  const r = await findRunContainer(7, "fac-implement", STARTED, d.run);
  assert.deepEqual(r, { status: "absent" });
  assert.equal(d.calls.length, 1);
});

test("skill 不符是 absent", async () => {
  const d = docker([row(ID1, { skill: "fac-review" })]);
  const r = await findRunContainer(7, "fac-implement", STARTED, d.run);
  assert.deepEqual(r, { status: "absent" });
});

test("比這一輪早超過 60 秒的容器不算", async () => {
  const d = docker([row(ID1, { startedAt: "2026-12-17T09:58:00.000Z" })]);
  const r = await findRunContainer(7, "fac-implement", STARTED, d.run);
  assert.deepEqual(r, { status: "absent" });
});

test("早 60 秒以內的容器算", async () => {
  const d = docker([row(ID1, { startedAt: "2026-12-17T09:59:30.000Z" })]);
  const r = await findRunContainer(7, "fac-implement", STARTED, d.run);
  assert.deepEqual(r, { status: "found", id: ID1, running: true });
});

test("同站兩個容器挑啟動最早且不早於這一輪的", async () => {
  const d = docker([
    row(ID1, { startedAt: "2026-12-17T10:30:00.000Z" }),
    row(ID2, { startedAt: "2026-12-17T10:01:00.000Z", status: "exited" }),
    row("c".repeat(64), { startedAt: "2026-12-17T08:00:00.000Z" }),
  ]);
  const r = await findRunContainer(7, "fac-implement", STARTED, d.run);
  assert.deepEqual(r, { status: "found", id: ID2, running: false });
});

test("ps 逾時是 unreadable，不是 absent", async () => {
  const d = fake(() => new DockerRunError("timeout"));
  const r = await findRunContainer(7, "fac-implement", STARTED, d.run);
  assert.equal(r.status, "unreadable");
});

test("連不上 Docker 是 unreadable", async () => {
  const d = fake(() => ({ stdout: "", stderr: "Cannot connect to the Docker daemon", code: 1 }));
  const r = await findRunContainer(7, "fac-implement", STARTED, d.run);
  assert.equal(r.status, "unreadable");
});

test("inspect 失敗是 unreadable", async () => {
  const d = fake((args) => (args[0] === "ps" ? ok(ID1) : new DockerRunError("too-large")));
  const r = await findRunContainer(7, "fac-implement", STARTED, d.run);
  assert.equal(r.status, "unreadable");
});

test("inspect 回的不是 JSON 是 unreadable", async () => {
  const d = fake((args) => (args[0] === "ps" ? ok(ID1) : ok("not json")));
  const r = await findRunContainer(7, "fac-implement", STARTED, d.run);
  assert.equal(r.status, "unreadable");
});

test("不合格式的 id 不會送去 inspect", async () => {
  const d = fake((args) => (args[0] === "ps" ? ok("--all\n../x\n") : ok("[]")));
  const r = await findRunContainer(7, "fac-implement", STARTED, d.run);
  assert.deepEqual(r, { status: "absent" });
  assert.deepEqual(
    d.calls.map((c) => c[0]),
    ["ps"],
  );
});

test("一次 findRunContainer 只下一組 ps 加 inspect，沒有 logs", async () => {
  const d = docker([row(ID1), row(ID2)]);
  await findRunContainer(7, "fac-implement", STARTED, d.run);
  assert.deepEqual(
    d.calls.map((c) => c[0]),
    ["ps", "inspect"],
  );
});

test("每一組參數第一個都是 ps、inspect、logs 之一", async () => {
  const d = fake((args) => {
    if (args[0] === "ps") return ok(ID1);
    if (args[0] === "inspect") return ok(JSON.stringify([row(ID1)]));
    return ok("2026-12-17T10:00:06.000000000Z 你好\n");
  });
  await findRunContainer(7, "fac-implement", STARTED, d.run);
  await dockerLogOf(ID1, d.run);
  for (const c of d.calls) assert.ok(["ps", "inspect", "logs"].includes(c[0]!), c[0]);
  assert.ok(d.calls.some((c) => c[0] === "logs"));
});

test("dockerLogOf 回最後 200 行", async () => {
  const lines = Array.from({ length: 300 }, (_, i) => `2026-12-17T10:00:00.${String(i).padStart(9, "0")}Z 行${i}`);
  const d = fake((args) => (args[0] === "logs" && args.includes("--tail") ? ok(lines.slice(-200).join("\n") + "\n") : ok(lines.join("\n"))));
  const r = await dockerLogOf(ID1, d.run);
  assert.equal(r.status, "ok");
  if (r.status === "ok") assert.equal(r.lines.length, 200);
});

test("dockerLogOf 的 id 不合格式就不下指令", async () => {
  const d = fake(() => ok(""));
  const r = await dockerLogOf("--all", d.run);
  assert.equal(r.status, "unreadable");
  assert.equal(d.calls.length, 0);
});

test("run-state.ts 原始碼沒有 ps、inspect、logs 以外的子指令", () => {
  const src = readFileSync(new URL("./run-state.ts", import.meta.url), "utf8");
  const bad = /["'`](rm|kill|stop|exec|run|start|restart|pause|unpause|create|cp|attach|prune|pull|push|build|commit|update|rename|wait)["'`]/;
  assert.equal(bad.test(src), false);
  assert.doesNotMatch(src, /\b(writeFile|unlink|rmSync|appendFile)\b/);
});
