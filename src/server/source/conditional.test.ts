import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { createConditionalOctokit } from "./conditional.ts";
import type { OctokitLike } from "./github.ts";

type Res = { data: unknown; headers?: Record<string, string> };
type Call = { route: string; params: Record<string, unknown> };

function fake(respond: (call: Call, n: number) => Promise<Res> | Res) {
  const calls: Call[] = [];
  const inner = {
    request: async (route: string, params: Record<string, unknown> = {}) => {
      calls.push({ route, params });
      return respond({ route, params }, calls.length);
    },
  } as OctokitLike;
  return { inner, calls };
}

const notModified = () => Object.assign(new Error("Not Modified"), { status: 304 });
const GET = "GET /repos/{owner}/{repo}/issues";

function inm(c: Call): unknown {
  return (c.params.headers as Record<string, string> | undefined)?.["if-none-match"];
}

describe("createConditionalOctokit", () => {
  it("(a) 第二次同一個請求帶了第一次回應的 etag", async () => {
    const { inner, calls } = fake((_c, n) => {
      if (n === 1) return { data: [1], headers: { etag: '"v1"' } };
      throw notModified();
    });
    const o = createConditionalOctokit(inner);
    await o.request(GET, { page: 1 });
    await o.request(GET, { page: 1 });
    expect(inm(calls[1])).toBe('"v1"');
  });

  it("(b) 304 時回第一次的 data", async () => {
    const { inner } = fake((_c, n) => {
      if (n === 1) return { data: ["first"], headers: { etag: '"v1"' } };
      throw notModified();
    });
    const o = createConditionalOctokit(inner);
    await o.request(GET);
    const r = await o.request(GET);
    expect(r.data).toEqual(["first"]);
  });

  it("(c) 新 data 與新 etag 之後，第三次帶新 etag", async () => {
    const { inner, calls } = fake((_c, n) =>
      n === 1
        ? { data: "a", headers: { etag: '"v1"' } }
        : n === 2
          ? { data: "b", headers: { etag: '"v2"' } }
          : (() => {
              throw notModified();
            })(),
    );
    const o = createConditionalOctokit(inner);
    await o.request(GET);
    const second = await o.request(GET);
    expect(second.data).toBe("b");
    const third = await o.request(GET);
    expect(inm(calls[2])).toBe('"v2"');
    expect(third.data).toBe("b");
  });

  it("(d) 第一次沒有 etag 時沒有 if-none-match，之後也不帶", async () => {
    const { inner, calls } = fake(() => ({ data: "x" }));
    const o = createConditionalOctokit(inner);
    await o.request(GET);
    await o.request(GET);
    expect(inm(calls[0])).toBeUndefined();
    expect(inm(calls[1])).toBeUndefined();
  });

  it("不同參數是不同的鍵，參數順序不影響鍵", async () => {
    const { inner, calls } = fake(() => ({ data: "x", headers: { etag: '"e"' } }));
    const o = createConditionalOctokit(inner);
    await o.request(GET, { page: 1, per_page: 100 });
    await o.request(GET, { per_page: 100, page: 1 });
    await o.request(GET, { page: 2, per_page: 100 });
    expect(inm(calls[1])).toBe('"e"');
    expect(inm(calls[2])).toBeUndefined();
  });

  it("(e) 同時發出的同鍵請求只呼叫一次，兩邊拿到同一份", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const { inner, calls } = fake(async () => {
      await gate;
      return { data: { v: 1 }, headers: { etag: '"e"' } };
    });
    const o = createConditionalOctokit(inner);
    const p1 = o.request(GET);
    const p2 = o.request(GET);
    release();
    const [r1, r2] = await Promise.all([p1, p2]);
    expect(calls).toHaveLength(1);
    expect(r1).toBe(r2);
  });

  it("(f) 完成後再發一個，會呼叫第二次", async () => {
    const { inner, calls } = fake(() => ({ data: 1 }));
    const o = createConditionalOctokit(inner);
    await o.request(GET);
    await o.request(GET);
    expect(calls).toHaveLength(2);
  });

  it("(g) reject 時兩個等待者拿到同一個錯誤，之後重發，錯誤不存", async () => {
    const boom = Object.assign(new Error("boom"), { status: 500 });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const { inner, calls } = fake(async (_c, n) => {
      if (n === 1) {
        await gate;
        throw boom;
      }
      return { data: "ok" };
    });
    const o = createConditionalOctokit(inner);
    const p1 = o.request(GET).catch((e) => e);
    const p2 = o.request(GET).catch((e) => e);
    release();
    const [e1, e2] = await Promise.all([p1, p2]);
    expect(e1).toBe(boom);
    expect(e2).toBe(boom);
    expect(calls).toHaveLength(1);
    const r = await o.request(GET);
    expect(calls).toHaveLength(2);
    expect(inm(calls[1])).toBeUndefined();
    expect(r.data).toBe("ok");
  });

  it("304 以外的錯誤原樣丟出，且不覆蓋已存的 etag", async () => {
    const boom = Object.assign(new Error("boom"), { status: 500 });
    const { inner, calls } = fake((_c, n) => {
      if (n === 1) return { data: "a", headers: { etag: '"v1"' } };
      if (n === 2) throw boom;
      throw notModified();
    });
    const o = createConditionalOctokit(inner);
    await o.request(GET);
    await expect(o.request(GET)).rejects.toBe(boom);
    const r = await o.request(GET);
    expect(inm(calls[2])).toBe('"v1"');
    expect(r.data).toBe("a");
  });

  const json = { "content-type": "application/json; charset=utf-8" };

  it("JSON 回應的 data 是字串（解析失敗）：丟「GitHub 的回應不完整」，不存，下一次不帶條件", async () => {
    const { inner, calls } = fake((_c, n) =>
      n === 1 ? { data: '[{"number":1', headers: { ...json, etag: '"bad"' } } : { data: [1], headers: { ...json, etag: '"v1"' } },
    );
    const o = createConditionalOctokit(inner);
    await expect(o.request(GET)).rejects.toThrow("GitHub 的回應不完整");
    const r = await o.request(GET);
    expect(inm(calls[1])).toBeUndefined();
    expect(r.data).toEqual([1]);
  });

  it("壞的回應不蓋掉先前存的那一份，丟出的錯帶著回應標頭", async () => {
    const { inner, calls } = fake((_c, n) => {
      if (n === 1) return { data: ["good"], headers: { ...json, etag: '"v1"' } };
      if (n === 2) return { data: "", headers: { ...json, etag: '"bad"', "x-ratelimit-remaining": "9" } };
      throw notModified();
    });
    const o = createConditionalOctokit(inner);
    await o.request(GET);
    await expect(o.request(GET)).rejects.toMatchObject({ response: { headers: { "x-ratelimit-remaining": "9" } } });
    const r = await o.request(GET);
    expect(inm(calls[2])).toBe('"v1"');
    expect(r.data).toEqual(["good"]);
  });

  it.each(["text/plain; charset=utf-8", "application/vnd.github.diff; charset=utf-8"])(
    "本來就是文字的回應照舊交出去、照舊存（%s）",
    async (type) => {
      const { inner, calls } = fake(() => ({ data: "diff --git", headers: { "content-type": type, etag: '"t"' } }));
      const o = createConditionalOctokit(inner);
      expect((await o.request(GET)).data).toBe("diff --git");
      await o.request(GET);
      expect(inm(calls[1])).toBe('"t"');
    },
  );

  it("(h) 非 GET 原樣轉給 inner，不加條件也不合併", async () => {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const { inner, calls } = fake(async () => {
      await gate;
      return { data: "w", headers: { etag: '"w"' } };
    });
    const o = createConditionalOctokit(inner);
    const route = "POST /repos/{owner}/{repo}/issues/{issue_number}/comments";
    const params = { issue_number: 1, body: "x" };
    const p1 = o.request(route, params);
    const p2 = o.request(route, params);
    release();
    await Promise.all([p1, p2]);
    await o.request(route, params);
    expect(calls).toHaveLength(3);
    expect(calls.every((c) => inm(c) === undefined)).toBe(true);
    expect(calls[0].params).toBe(params);
  });

  it("(i) 該檔沒有 fs 的匯入", () => {
    const src = readFileSync(new URL("./conditional.ts", import.meta.url), "utf8");
    expect(src).not.toMatch(/from\s+["'](node:)?fs(\/promises)?["']/);
    expect(src).not.toMatch(/require\(\s*["'](node:)?fs/);
  });
});
