import { Octokit } from "octokit";
import { describe, expect, it } from "vitest";
import { createConditionalOctokit } from "../source/conditional.ts";
import { createGithubSource, type OctokitLike } from "../source/github.ts";
import { classifyReadFailure, isReadFailureKind, READ_FAILURE_KINDS } from "./read-failure.ts";

const err = (props: Record<string, unknown>) => Object.assign(new Error("壞了"), props);
const remaining = (n: string) => ({ headers: { "x-ratelimit-remaining": n } });

describe("讀取失敗的種類", () => {
  it("固定六種", () => {
    expect([...READ_FAILURE_KINDS]).toEqual([
      "GitHub 額度用完",
      "GitHub 伺服器出錯",
      "GitHub 拒絕請求",
      "連不上或逾時",
      "GitHub 回應不完整",
      "其他",
    ]);
    for (const k of READ_FAILURE_KINDS) expect(isReadFailureKind(k)).toBe(true);
    for (const k of ["", "TypeError", "NonError", "HttpError", "其他 "]) expect(isReadFailureKind(k)).toBe(false);
  });

  it.each<[string, unknown, string]>([
    ["429", err({ status: 429, response: remaining("10") }), "GitHub 額度用完"],
    ["403 而且剩餘額度是 0", err({ status: 403, response: remaining("0") }), "GitHub 額度用完"],
    ["沒有狀態碼而且剩餘額度是 0", err({ response: remaining("0") }), "GitHub 額度用完"],
    ["502", err({ status: 502, response: { headers: {} } }), "GitHub 伺服器出錯"],
    ["500 有回應", err({ name: "HttpError", status: 500, response: { headers: {} } }), "GitHub 伺服器出錯"],
    ["500 而且剩餘額度是 0 照算伺服器出錯", err({ status: 500, response: remaining("0") }), "GitHub 伺服器出錯"],
    ["403 而且還有額度", err({ status: 403, response: remaining("12") }), "GitHub 拒絕請求"],
    ["401", err({ status: 401 }), "GitHub 拒絕請求"],
    ["404", err({ status: 404, response: { headers: {} } }), "GitHub 拒絕請求"],
    ["AbortError", err({ name: "AbortError", status: 500 }), "連不上或逾時"],
    ["TimeoutError", err({ name: "TimeoutError" }), "連不上或逾時"],
    ["HttpError 沒有回應", err({ name: "HttpError", status: 500 }), "連不上或逾時"],
    ["不完整", err({ incomplete: true, response: remaining("0") }), "GitHub 回應不完整"],
    ["一般的錯", new Error("讀不到 spec 分支清單"), "其他"],
    ["本機讀檔的錯", err({ code: "ENOENT" }), "其他"],
    ["沒有狀態碼而且還有額度", err({ response: remaining("3") }), "其他"],
  ])("%s", (_name, input, kind) => {
    expect(classifyReadFailure(input)).toBe(kind);
  });

  it.each([undefined, null, "字串", 42, true])("不是物件的值 %s 是其他", (v) => {
    expect(classifyReadFailure(v)).toBe("其他");
  });
});

// 用真的 Octokit 加假的 fetch：確認連不上與伺服器出錯時丟出來的形狀。重試與限流外掛關掉。
const octokitWith = (fetch: typeof globalThis.fetch) =>
  new Octokit({ request: { fetch }, retry: { enabled: false }, throttle: { enabled: false } });
const json = { "content-type": "application/json; charset=utf-8" };
const caught = (p: Promise<unknown>): Promise<unknown> => p.then(() => expect.fail("應該丟錯"), (e: unknown) => e);

describe("真的 Octokit 丟出來的錯", () => {
  it("fetch 丟錯：連不上或逾時", async () => {
    const o = octokitWith(async () => {
      throw new TypeError("fetch failed", { cause: new Error("getaddrinfo ENOTFOUND api.github.com") });
    });
    expect(classifyReadFailure(await caught(o.request("GET /repos/{owner}/{repo}", { owner: "o", repo: "r" })))).toBe("連不上或逾時");
  });

  it.each(["AbortError", "TimeoutError"])("fetch 丟 %s：連不上或逾時", async (name) => {
    const o = octokitWith(async () => {
      throw new DOMException("逾時", name);
    });
    expect(classifyReadFailure(await caught(o.request("GET /repos/{owner}/{repo}", { owner: "o", repo: "r" })))).toBe("連不上或逾時");
  });

  it("回 503：GitHub 伺服器出錯", async () => {
    const o = octokitWith(async () => new Response("{}", { status: 503, headers: json }));
    expect(classifyReadFailure(await caught(o.request("GET /repos/{owner}/{repo}", { owner: "o", repo: "r" })))).toBe(
      "GitHub 伺服器出錯",
    );
  });

  it("conditional.ts 丟的不完整回應：GitHub 回應不完整，錯誤原文不變", async () => {
    const o = octokitWith(async () => new Response('[{"number":1', { status: 200, headers: json }));
    const e = await caught(createConditionalOctokit(o).request("GET /repos/{owner}/{repo}/issues", { owner: "o", repo: "r" }));
    expect((e as Error).message).toBe("GitHub 的回應不完整");
    expect(classifyReadFailure(e)).toBe("GitHub 回應不完整");
  });
});

// github.ts 的 GraphQL：拿讀規格分支清單那一條路走。
function graphqlSource(res: { data: unknown; headers?: Record<string, unknown> }) {
  const octokit = { request: async () => res } as OctokitLike;
  return createGithubSource({ octokit, owner: "o", repo: "r" });
}

describe("github.ts 的 GraphQL 丟的錯", () => {
  it("沒有 data：GitHub 回應不完整，錯誤原文不變", async () => {
    const e = await caught(graphqlSource({ data: {}, headers: {} }).listSpecFiles());
    expect((e as Error).message).toBe("GraphQL 沒有回 data");
    expect(classifyReadFailure(e)).toBe("GitHub 回應不完整");
  });

  it("回應有 errors 而且剩餘額度是 0：GitHub 額度用完，錯誤原文不變", async () => {
    const e = await caught(
      graphqlSource({ data: { errors: [{ message: "API rate limit exceeded" }] }, ...remaining("0") }).listSpecFiles(),
    );
    expect((e as Error).message).toBe("API rate limit exceeded");
    expect(classifyReadFailure(e)).toBe("GitHub 額度用完");
  });

  it("回應有 errors 而且還有額度：其他", async () => {
    const e = await caught(graphqlSource({ data: { errors: [{ message: "沒有權限" }] }, ...remaining("4999") }).listSpecFiles());
    expect((e as Error).message).toBe("沒有權限");
    expect(classifyReadFailure(e)).toBe("其他");
  });
});
