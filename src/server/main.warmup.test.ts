import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createTypicalCache, type ReadLite } from "./local/typical-cache.ts";
import { readTraceLite } from "./local/traces.ts";
import { startServer } from "./main.ts";

let root: string;
let traceDir: string;
let runningFile: string;

beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), "warmup-"));
  traceDir = join(root, "traces");
  mkdirSync(traceDir);
  runningFile = join(root, "dispatch-running.json");
  writeFileSync(runningFile, "[]");
  writeFileSync(
    join(traceDir, "a.json"),
    JSON.stringify({
      resourceSpans: [
        {
          scopeSpans: [
            {
              spans: [
                {
                  spanId: "a",
                  startTimeUnixNano: "1767225600000000000",
                  endTimeUnixNano: "1767225660000000000",
                  attributes: [
                    { key: "fac.task", value: { intValue: "1" } },
                    { key: "fac.skill", value: { stringValue: "fac-implement" } },
                    { key: "fac.result", value: { stringValue: "success" } },
                  ],
                },
              ],
            },
          ],
        },
      ],
    }),
  );
});
afterEach(() => {
  rmSync(root, { recursive: true, force: true });
});

const wait = () => new Promise<void>((r) => setTimeout(r, 50));

// Host 守衛比對的是設定的埠，所以先借一個空閒的埠號。
async function freePort(): Promise<number> {
  const srv = createServer();
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  const port = (srv.address() as { port: number }).port;
  await new Promise<void>((r) => srv.close(() => r()));
  return port;
}

async function base() {
  return { port: await freePort(), repo: "a/b", source: "seed" as const, hasCredential: () => false, webRoot: "/x" };
}

describe("啟動預熱", () => {
  it("起好後、沒有請求就已讀檔；第一個請求不再讀檔", async () => {
    let calls = 0;
    const read: ReadLite = (d, n) => {
      calls += 1;
      return readTraceLite(d, n);
    };
    const standingCache = createTypicalCache(traceDir, read);
    const s = await startServer({ ...(await base()), standing: { runningFile, traceDir }, standingCache });
    try {
      await wait();
      expect(calls).toBe(1);
      const res = await fetch(`http://127.0.0.1:${s.address.port}/api/standing/runs`);
      expect(res.status).toBe(200);
      expect(calls).toBe(1);
    } finally {
      s.close();
    }
  });

  it("預熱丟錯：伺服器照樣起得來並回應", async () => {
    const standingCache = {
      get: (): never => {
        throw new Error("壞了");
      },
    };
    const s = await startServer({ ...(await base()), standing: { runningFile, traceDir }, standingCache });
    try {
      await wait();
      const res = await fetch(`http://127.0.0.1:${s.address.port}/api/standing/runs`);
      expect(res.status).toBe(200);
    } finally {
      s.close();
    }
  });

  it("沒給 standing：不預熱", async () => {
    let calls = 0;
    const standingCache = {
      get: () => {
        calls += 1;
        return {};
      },
    };
    const s = await startServer({ ...(await base()), standingCache });
    try {
      await wait();
      expect(calls).toBe(0);
    } finally {
      s.close();
    }
  });
});
