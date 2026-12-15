// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Relations, RelationsResponse } from "../../shared/model.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import {
  mergeRelations,
  relationOf,
  relationsUrl,
  useClosedRelations,
  useRelationsFollowPoll,
  type RelationsState,
} from "./useRelations.ts";
import type { RelationsRetry } from "./RelationsRetryContext.ts";

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  document.body.innerHTML = "";
  vi.unstubAllGlobals();
});

const rel = (over: Partial<Relations> = {}): Relations => ({
  status: "ok",
  parent: null,
  children: [],
  blocked_by: [],
  blocked_by_unlisted: [],
  blocks: [],
  mentioned_by: [],
  ...over,
});
const loaded = (relations: Record<number, Relations>): RelationsState => ({ phase: "loaded", status: "ok", relations });

describe("relationsUrl：預覽情境", () => {
  it("沒有 seed-fail：不帶", () => {
    expect(relationsUrl("")).toBe("/api/relations");
  });
  it("relations：帶 relations", () => {
    expect(relationsUrl("?seed-fail=relations")).toBe("/api/relations?seed-fail=relations");
  });
  it("relations-once：不帶", () => {
    expect(relationsUrl("?seed-fail=relations-once")).toBe("/api/relations");
  });
  it("relations-no-credential：每次重讀都帶，可與其他值並存", () => {
    expect(relationsUrl("?seed-fail=relations-no-credential")).toBe("/api/relations?seed-fail=relations-no-credential");
    expect(relationsUrl("?seed-fail=specs,relations-no-credential")).toBe("/api/relations?seed-fail=relations-no-credential");
  });
});

describe("mergeRelations", () => {
  it("新的有的編號換掉，手上有、新的沒有的留著", () => {
    const held = loaded({ 1: rel({ children: [9] }), 2: rel({ parent: 5 }) });
    const merged = mergeRelations(held, loaded({ 1: rel({ children: [] }) }));
    expect(relationOf(merged, 1)).toMatchObject({ children: [] });
    expect(relationOf(merged, 2)).toMatchObject({ parent: 5 });
  });
  it("手上是讀取中或失敗：直接用新的", () => {
    const next = loaded({ 1: rel() });
    expect(mergeRelations({ phase: "loading" }, next)).toBe(next);
    expect(mergeRelations({ phase: "failed", reason: "x" }, next)).toBe(next);
  });
  it("最上層 no-credential：用新的，不合併", () => {
    const next: RelationsState = { phase: "loaded", status: "no-credential", relations: {} };
    expect(mergeRelations(loaded({ 2: rel() }), next)).toBe(next);
  });
});

// fetch 由測試控制：每一個請求排一個，release 才回。
function stubFetch() {
  const urls: string[] = [];
  const pending: Array<{ resolve: (r: Response) => void }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn((url: string) => {
      urls.push(url);
      return new Promise<Response>((resolve) => pending.push({ resolve }));
    }),
  );
  const answer = async (res: Response): Promise<void> => {
    await act(async () => {
      pending.shift()?.resolve(res);
    });
  };
  return {
    urls,
    ok: (relations: Record<number, Relations>) => answer(new Response(JSON.stringify({ status: "ok", relations } satisfies RelationsResponse))),
    fail: () => answer(new Response("boom", { status: 502 })),
  };
}

async function mount(node: ReactNode): Promise<(next: ReactNode) => Promise<void>> {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  await act(async () => {
    root.render(node);
  });
  return async (next) => {
    await act(async () => {
      root.render(next);
    });
  };
}

describe("useRelationsFollowPoll：輪詢合併", () => {
  function Probe({ base, stamp, out }: { base: RelationsState; stamp: string | null; out: { state?: RelationsState } }): ReactNode {
    out.state = useRelationsFollowPoll(base, stamp).state;
    return null;
  }

  it("手上有開著的 A 與已關的 B，輪詢只回 A：A 是新的、B 是原來的", async () => {
    const f = stubFetch();
    const out: { state?: RelationsState } = {};
    const base = loaded({ 1: rel({ children: [] }), 2: rel({ parent: 7 }) });
    const render = await mount(<Probe base={base} stamp={null} out={out} />);
    await render(<Probe base={base} stamp="t1" out={out} />);
    expect(f.urls).toEqual(["/api/relations"]);
    await f.ok({ 1: rel({ children: [3] }) });
    expect(relationOf(out.state!, 1)).toMatchObject({ children: [3] });
    expect(relationOf(out.state!, 2)).toMatchObject({ parent: 7 });
  });

  it("輪詢失敗：A 與 B 都留著並標 refreshFailed", async () => {
    const f = stubFetch();
    const out: { state?: RelationsState } = {};
    const base = loaded({ 1: rel(), 2: rel({ parent: 7 }) });
    const render = await mount(<Probe base={base} stamp={null} out={out} />);
    await render(<Probe base={base} stamp="t1" out={out} />);
    await f.fail();
    expect(out.state).toMatchObject({ phase: "loaded", refreshFailed: true });
    expect(relationOf(out.state!, 1).status).toBe("ok");
    expect(relationOf(out.state!, 2)).toMatchObject({ parent: 7 });
  });
});

describe("useClosedRelations：頁面打開時讀", () => {
  function Probe({
    base,
    numbers,
    pageKey,
    out,
  }: {
    base: RelationsState;
    numbers: number[];
    pageKey: string | null;
    out: { state?: RelationsState; retry?: RelationsRetry };
  }): ReactNode {
    const r = useClosedRelations(base, numbers, pageKey);
    out.state = r.state;
    out.retry = r.retry;
    return null;
  }

  it("496 個已關編號分 3 批，依序發", async () => {
    const f = stubFetch();
    const out: { state?: RelationsState } = {};
    const numbers = Array.from({ length: 496 }, (_, i) => i + 1);
    await mount(<Probe base={loaded({})} numbers={numbers} pageKey="done" out={out} />);
    expect(f.urls.length).toBe(1);
    expect(f.urls[0]).toBe(`/api/relations?numbers=${numbers.slice(0, 200).join(",")}`);
    await f.ok({});
    expect(f.urls.length).toBe(2);
    await f.ok({});
    expect(f.urls.length).toBe(3);
    expect(f.urls[2]).toBe(`/api/relations?numbers=${numbers.slice(400).join(",")}`);
    await f.ok({});
    expect(f.urls.length).toBe(3);
  });

  it("鍵沒變就不再讀：重畫、手上換了新的都不發", async () => {
    const f = stubFetch();
    const out: { state?: RelationsState } = {};
    const render = await mount(<Probe base={loaded({})} numbers={[5]} pageKey="task:5" out={out} />);
    await f.ok({ 5: rel() });
    await render(<Probe base={loaded({ 1: rel() })} numbers={[5]} pageKey="task:5" out={out} />);
    expect(f.urls).toEqual(["/api/relations?numbers=5"]);
  });

  it("鍵是 null：不發請求", async () => {
    const f = stubFetch();
    const out: { state?: RelationsState } = {};
    await mount(<Probe base={loaded({})} numbers={[]} pageKey={null} out={out} />);
    expect(f.urls).toEqual([]);
  });

  it("請求未回：手上沒有就是 loading", async () => {
    stubFetch();
    const out: { state?: RelationsState } = {};
    await mount(<Probe base={loaded({})} numbers={[5]} pageKey="task:5" out={out} />);
    expect(relationOf(out.state!, 5)).toEqual({ status: "loading" });
  });

  it("回 502：手上沒有就是 unreadable，重試按鈕條件成立；重試成功就換進來", async () => {
    const f = stubFetch();
    const out: { state?: RelationsState; retry?: RelationsRetry } = {};
    await mount(<Probe base={loaded({})} numbers={[5]} pageKey="task:5" out={out} />);
    await f.fail();
    expect(relationOf(out.state!, 5).status).toBe("unreadable");
    expect(out.retry!.failed).toBe(true);
    await act(async () => {
      out.retry!.retry();
    });
    await f.ok({ 5: rel({ parent: 2 }) });
    expect(relationOf(out.state!, 5)).toMatchObject({ status: "ok", parent: 2 });
    expect(out.retry!.failed).toBe(false);
  });

  it("回 502：手上有的留著，不算失敗", async () => {
    const f = stubFetch();
    const out: { state?: RelationsState; retry?: RelationsRetry } = {};
    await mount(<Probe base={loaded({ 5: rel({ parent: 2 }) })} numbers={[5]} pageKey="task:5" out={out} />);
    await f.fail();
    expect(relationOf(out.state!, 5)).toMatchObject({ status: "ok", parent: 2 });
    expect(out.retry!.failed).toBe(false);
  });

  it("手上原本有 blocks：換進新的之後 blocks 不變", async () => {
    const f = stubFetch();
    const out: { state?: RelationsState } = {};
    await mount(<Probe base={loaded({ 5: rel({ blocks: [8], parent: 1 }) })} numbers={[5]} pageKey="task:5" out={out} />);
    await f.ok({ 5: rel({ blocks: [], parent: 3 }) });
    expect(relationOf(out.state!, 5)).toMatchObject({ parent: 3, blocks: [8] });
  });
});
