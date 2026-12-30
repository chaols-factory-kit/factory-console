// #3335 的預覽資料：主任務的子任務都關了，主任務的工人失敗。
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { createApp } from "../../server/app.ts";
import { createLineContext } from "../../server/main.ts";
import { createSeedSource } from "../../server/source/seed.ts";
import type { Task } from "../../shared/model.ts";
import { awaitingSubtasks } from "./steps.ts";

const ROOT = resolve(import.meta.dirname, "..", "..", "..");
const HOST = "127.0.0.1:4876";

describe("seed 的 #9995：主任務工人失敗", () => {
  it("在規格框、拆完、派工沒在跑它，但工人失敗，所以不開「子任務」", async () => {
    const app = createApp({
      port: 4876,
      repo: "a/b",
      source: "seed",
      hasCredential: () => false,
      webRoot: "/nonexistent",
      reader: createSeedSource(join(ROOT, "seed")),
      line: createLineContext({ source: "seed", local_path: ROOT }, ROOT),
    });
    const { tasks } = (await (await app.request("/api/tasks", { headers: { Host: HOST } })).json()) as { tasks: Task[] };
    const parent = tasks.find((t) => t.number === 9995)!;
    expect(parent.place).toMatchObject({ box: "規格", state: "queued", awaiting_children: true });
    expect(parent.waiting_note?.code).toBe("worker-failed");
    expect(tasks.find((t) => t.number === 9996)?.state).toBe("closed");
    expect(awaitingSubtasks(parent, "parent")).toBe(false);
  });
});
