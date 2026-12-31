// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Relations, RelationsResponse } from "../../shared/model.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import {
  loadRelations,
  mergeRelations,
  relationOf,
  relationsUrl,
  unheld,
  useClosedRelations,
  useRelationsFollowPoll,
  type RelationsState,
} from "./useRelations.ts";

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

describe("補讀的網址：預覽情境", () => {
  async function urlFor(search: string, numbers: number[] = [5, 6], fresh = false): Promise<string> {
    vi.stubGlobal("location", { search });
    const urls: string[] = [];
    const doFetch = (async (url: string) => {
      urls.push(url);
      return new Response(JSON.stringify({ status: "ok", relations: {} }));
    }) as unknown as typeof fetch;
    await loadRelations(doFetch, numbers, fresh);
    return urls[0] ?? "";
  }

  it("沒帶參數：網址不變", async () => {
    expect(await urlFor("")).toBe("/api/relations?numbers=5,6");
    expect(await urlFor("", [5], true)).toBe("/api/relations?numbers=5&fresh=1");
  });
  it("seed-closed-relations 只帶 fail", async () => {
    expect(await urlFor("?seed-closed-relations=fail")).toBe("/api/relations?numbers=5,6&seed-closed-relations=fail");
    expect(await urlFor("?seed-closed-relations=missing")).toBe("/api/relations?numbers=5,6");
    expect(await urlFor("?seed-closed-relations=yes")).toBe("/api/relations?numbers=5,6");
  });
  it("seed-relations-slow 只帶整數，接在 fresh 後面", async () => {
    expect(await urlFor("?seed-relations-slow=5000", [5], true)).toBe("/api/relations?numbers=5&fresh=1&seed-relations-slow=5000");
    expect(await urlFor("?seed-relations-slow=abc")).toBe("/api/relations?numbers=5,6");
    expect(await urlFor("?seed-relations-slow=1%261")).toBe("/api/relations?numbers=5,6");
  });
  it("seed-fail=relations 不帶到補讀", async () => {
    expect(await urlFor("?seed-fail=relations")).toBe("/api/relations?numbers=5,6");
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

const OPTS = { paused: false, baseMs: 10_000 };

// 推進假時鐘，並讓排著的 promise 跑完。
async function advance(ms: number): Promise<void> {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(ms);
  });
}

describe("useRelationsFollowPoll：輪詢合併", () => {
  function Probe({
    base,
    stamp,
    out,
    opts = OPTS,
  }: {
    base: RelationsState;
    stamp: string | null;
    out: { state?: RelationsState; failed?: boolean };
    opts?: { paused: boolean; baseMs: number };
  }): ReactNode {
    const r = useRelationsFollowPoll(base, stamp, opts);
    out.state = r.state;
    out.failed = r.failed;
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

describe("useRelationsFollowPoll：自己重讀", () => {
  function Probe({
    stamp,
    opts,
    out,
  }: {
    stamp: string | null;
    opts: { paused: boolean; baseMs: number };
    out: { failed?: boolean };
  }): ReactNode {
    out.failed = useRelationsFollowPoll(loaded({ 1: rel() }), stamp, opts).failed;
    return null;
  }

  it("連續失敗：依序在 20、40 秒重讀；讀到後 failed 回假", async () => {
    vi.useFakeTimers();
    try {
      const f = stubFetch();
      const out: { failed?: boolean } = {};
      const render = await mount(<Probe stamp={null} opts={OPTS} out={out} />);
      await render(<Probe stamp="t1" opts={OPTS} out={out} />);
      expect(f.urls.length).toBe(1);
      await f.fail();
      expect(out.failed).toBe(true);
      await advance(19_000);
      expect(f.urls.length).toBe(1);
      await advance(1_000);
      expect(f.urls.length).toBe(2);
      await f.fail();
      await advance(39_000);
      expect(f.urls.length).toBe(2);
      await advance(1_000);
      expect(f.urls.length).toBe(3);
      await f.ok({ 1: rel() });
      expect(out.failed).toBe(false);
      // 讀到之後沒有計時器再讀：輪詢沒換 stamp，就不再有請求。
      await advance(600_000);
      expect(f.urls.length).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("打開時就讀失敗、沒有輪詢（stamp 一直是 null）：自己在 20 秒重讀，讀到後停", async () => {
    vi.useFakeTimers();
    try {
      const f = stubFetch();
      const out: { failed?: boolean } = {};
      const failedBase: RelationsState = { phase: "failed", reason: "500" };
      function FailedProbe(): ReactNode {
        out.failed = useRelationsFollowPoll(failedBase, null, OPTS).failed;
        return null;
      }
      await mount(<FailedProbe />);
      expect(f.urls.length).toBe(0);
      await advance(19_000);
      expect(f.urls.length).toBe(0);
      await advance(1_000);
      expect(f.urls.length).toBe(1);
      await f.fail();
      await advance(40_000);
      expect(f.urls.length).toBe(2);
      await f.ok({ 1: rel() });
      expect(out.failed).toBe(false);
      await advance(600_000);
      expect(f.urls.length).toBe(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it("失敗退避期間 stamp 換了也不讀；讀到後下一次 stamp 照讀", async () => {
    vi.useFakeTimers();
    try {
      const f = stubFetch();
      const out: { failed?: boolean } = {};
      const render = await mount(<Probe stamp="t1" opts={OPTS} out={out} />);
      await f.fail();
      await render(<Probe stamp="t2" opts={OPTS} out={out} />);
      expect(f.urls.length).toBe(1);
      await advance(20_000);
      expect(f.urls.length).toBe(2);
      await f.ok({ 1: rel() });
      await render(<Probe stamp="t3" opts={OPTS} out={out} />);
      expect(f.urls.length).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("paused：請求數 0；變回假後 10 秒內讀一次", async () => {
    vi.useFakeTimers();
    try {
      const f = stubFetch();
      const out: { failed?: boolean } = {};
      const paused = { paused: true, baseMs: 10_000 };
      const render = await mount(<Probe stamp="t1" opts={paused} out={out} />);
      await render(<Probe stamp="t2" opts={paused} out={out} />);
      await advance(600_000);
      expect(f.urls.length).toBe(0);
      await render(<Probe stamp="t2" opts={OPTS} out={out} />);
      await advance(9_000);
      expect(f.urls.length).toBe(0);
      await advance(1_000);
      expect(f.urls.length).toBe(1);
      await f.ok({ 1: rel() });
    } finally {
      vi.useRealTimers();
    }
  });

  it("頁面不在前景：請求數 0；回到前景讀一次", async () => {
    vi.useFakeTimers();
    const hide = (state: "hidden" | "visible"): void => {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => state });
      document.dispatchEvent(new Event("visibilitychange"));
    };
    try {
      hide("hidden");
      const f = stubFetch();
      const out: { failed?: boolean } = {};
      const render = await mount(<Probe stamp="t1" opts={OPTS} out={out} />);
      await render(<Probe stamp="t2" opts={OPTS} out={out} />);
      await advance(600_000);
      expect(f.urls.length).toBe(0);
      await act(async () => {
        hide("visible");
      });
      await advance(10_000);
      expect(f.urls.length).toBe(1);
      await f.ok({ 1: rel() });
    } finally {
      Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "visible" });
      vi.useRealTimers();
    }
  });

  it("輪詢比開站的關聯先回來：開站的到了，輪詢沒帶的那幾筆留著", async () => {
    const f = stubFetch();
    const out: { state?: RelationsState } = {};
    function Late({ base }: { base: RelationsState }): ReactNode {
      out.state = useRelationsFollowPoll(base, "t1", OPTS).state;
      return null;
    }
    const render = await mount(<Late base={{ phase: "loading" }} />);
    await f.ok({ 1: rel({ parent: 9 }) });
    await render(<Late base={loaded({ 1: rel(), 2: rel() })} />);
    expect(out.state).toEqual(loaded({ 1: rel({ parent: 9 }), 2: rel() }));
  });

  it("卸載清計時器：失敗後卸載，再久也不發請求", async () => {
    vi.useFakeTimers();
    try {
      const f = stubFetch();
      const out: { failed?: boolean } = {};
      const host = document.createElement("div");
      document.body.append(host);
      const root = createTestRoot(host);
      await act(async () => {
        root.render(<Probe stamp="t1" opts={OPTS} out={out} />);
      });
      await f.fail();
      await act(async () => {
        root.unmount();
      });
      await advance(600_000);
      expect(f.urls.length).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("useClosedRelations：頁面打開時讀", () => {
  const CLOSED_OPTS = { paused: false, baseMs: 10_000 };
  function Probe({
    base,
    numbers,
    pageKey,
    out,
    opts = CLOSED_OPTS,
  }: {
    base: RelationsState;
    numbers: number[];
    pageKey: string | null;
    out: { state?: RelationsState; failed?: boolean };
    opts?: { paused: boolean; baseMs: number };
  }): ReactNode {
    const r = useClosedRelations(base, numbers, pageKey, opts);
    out.state = r.state;
    out.failed = r.failed;
    return null;
  }

  it("200 個編號、第二批失敗：重讀只送第二批；全部讀到後再推 10 分鐘請求數不增加", async () => {
    vi.useFakeTimers();
    try {
      const f = stubFetch();
      const out: { state?: RelationsState } = {};
      const numbers = Array.from({ length: 400 }, (_, i) => i + 1);
      await mount(<Probe base={loaded({})} numbers={numbers} pageKey="done" out={out} />);
      await f.ok({});
      await f.fail();
      expect(f.urls.length).toBe(2);
      await advance(20_000);
      expect(f.urls.length).toBe(3);
      expect(f.urls[2]).toBe(`/api/relations?numbers=${numbers.slice(200).join(",")}`);
      await f.ok({});
      await advance(600_000);
      expect(f.urls.length).toBe(3);
    } finally {
      vi.useRealTimers();
    }
  });

  it("key 換了：失敗次數歸零，下一次失敗又從 20 秒起", async () => {
    vi.useFakeTimers();
    try {
      const f = stubFetch();
      const out: { state?: RelationsState } = {};
      const render = await mount(<Probe base={loaded({})} numbers={[5]} pageKey="a" out={out} />);
      await f.fail();
      await advance(20_000);
      await f.fail();
      // 這時失敗 2 次，下一次是 40 秒。換 key 之後第一次失敗要回到 20 秒。
      await render(<Probe base={loaded({})} numbers={[6]} pageKey="b" out={out} />);
      expect(f.urls.length).toBe(3);
      await f.fail();
      await advance(20_000);
      expect(f.urls.length).toBe(4);
      await f.ok({ 6: rel() });
    } finally {
      vi.useRealTimers();
    }
  });

  describe("key 沒換、編號多了", () => {
    it("只讀多出來的；編號沒變不再讀", async () => {
      const f = stubFetch();
      const out: { state?: RelationsState } = {};
      const render = await mount(<Probe base={loaded({})} numbers={[5]} pageKey="done" out={out} />);
      await f.ok({ 5: rel() });
      await render(<Probe base={loaded({})} numbers={[5, 6]} pageKey="done" out={out} />);
      expect(f.urls).toEqual(["/api/relations?numbers=5", "/api/relations?numbers=6"]);
      // 還在讀的那一筆先不寫成讀不到。
      expect(out.state).toEqual(loaded({ 5: rel() }));
      await f.ok({ 6: rel({ parent: 5 }) });
      expect(out.state).toEqual(loaded({ 5: rel(), 6: rel({ parent: 5 }) }));
      await render(<Probe base={loaded({})} numbers={[5, 6]} pageKey="done" out={out} />);
      expect(f.urls.length).toBe(2);
    });

    it("讀到一半又多了：這一輪讀完再讀一輪", async () => {
      const f = stubFetch();
      const out: { state?: RelationsState } = {};
      const render = await mount(<Probe base={loaded({})} numbers={[5]} pageKey="done" out={out} />);
      await render(<Probe base={loaded({})} numbers={[5, 6]} pageKey="done" out={out} />);
      expect(f.urls.length).toBe(1);
      await f.ok({ 5: rel() });
      expect(f.urls[1]).toBe("/api/relations?numbers=6");
      await f.ok({ 6: rel() });
      expect(f.urls.length).toBe(2);
    });

    it("試過沒成功的照原本的退避，不因為多了新的就立刻重試", async () => {
      vi.useFakeTimers();
      try {
        const f = stubFetch();
        const out: { state?: RelationsState; failed?: boolean } = {};
        const render = await mount(<Probe base={loaded({})} numbers={[5]} pageKey="done" out={out} />);
        await f.fail();
        await render(<Probe base={loaded({})} numbers={[5, 6]} pageKey="done" out={out} />);
        expect(f.urls[1]).toBe("/api/relations?numbers=6");
        await f.ok({ 6: rel() });
        expect(f.urls.length).toBe(2);
        // 舊的那一筆照舊是讀不到。
        expect(out.failed).toBe(true);
        expect((out.state as Extract<RelationsState, { phase: "loaded" }>).relations[5]!.status).toBe("unreadable");
        await advance(20_000);
        expect(f.urls[2]).toBe("/api/relations?numbers=5");
        await f.ok({ 5: rel() });
        expect(out.failed).toBe(false);
        await advance(600_000);
        expect(f.urls.length).toBe(3);
      } finally {
        vi.useRealTimers();
      }
    });

    it("重試的時間到了、新的還沒讀完：新的讀完之後補上這次重試", async () => {
      vi.useFakeTimers();
      try {
        const f = stubFetch();
        const out: { state?: RelationsState; failed?: boolean } = {};
        const render = await mount(<Probe base={loaded({})} numbers={[5]} pageKey="done" out={out} />);
        await f.fail();
        await render(<Probe base={loaded({})} numbers={[5, 6]} pageKey="done" out={out} />);
        await advance(20_000);
        expect(f.urls.length).toBe(2);
        await f.ok({ 6: rel() });
        expect(f.urls[2]).toBe("/api/relations?numbers=5");
        await f.ok({ 5: rel() });
        expect(out.failed).toBe(false);
        await advance(600_000);
        expect(f.urls.length).toBe(3);
      } finally {
        vi.useRealTimers();
      }
    });

    it("重試的時間到了、新的還沒讀完又失敗：不立刻重試，隔一段時間兩筆一起再讀", async () => {
      vi.useFakeTimers();
      try {
        const f = stubFetch();
        const out: { state?: RelationsState; failed?: boolean } = {};
        const render = await mount(<Probe base={loaded({})} numbers={[5]} pageKey="done" out={out} />);
        await f.fail();
        await render(<Probe base={loaded({})} numbers={[5, 6]} pageKey="done" out={out} />);
        await advance(20_000);
        await f.fail();
        expect(f.urls.length).toBe(2);
        await advance(40_000);
        expect(f.urls[2]).toBe("/api/relations?numbers=5,6");
        await f.ok({ 5: rel(), 6: rel() });
        expect(out.failed).toBe(false);
        await advance(600_000);
        expect(f.urls.length).toBe(3);
      } finally {
        vi.useRealTimers();
      }
    });
  });

  it("paused：不讀；變回假後 10 秒內讀", async () => {
    vi.useFakeTimers();
    try {
      const f = stubFetch();
      const out: { state?: RelationsState } = {};
      const render = await mount(<Probe base={loaded({})} numbers={[5]} pageKey="a" out={out} opts={{ paused: true, baseMs: 10_000 }} />);
      await advance(600_000);
      expect(f.urls.length).toBe(0);
      await render(<Probe base={loaded({})} numbers={[5]} pageKey="a" out={out} />);
      await advance(10_000);
      expect(f.urls.length).toBe(1);
      await f.ok({ 5: rel() });
    } finally {
      vi.useRealTimers();
    }
  });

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
    expect(f.urls).toEqual(["/api/relations?numbers=5&fresh=1"]);
  });

  it("(d) 單筆任務頁（task:7）帶 fresh=1；done、spec: 開頭不帶", async () => {
    for (const [key, expected] of [
      ["task:7", "/api/relations?numbers=7&fresh=1"],
      ["done", "/api/relations?numbers=7"],
      ["spec:x:7", "/api/relations?numbers=7"],
    ] as const) {
      const f = stubFetch();
      const out: { state?: RelationsState } = {};
      await mount(<Probe base={loaded({})} numbers={[7]} pageKey={key} out={out} />);
      expect(f.urls).toEqual([expected]);
      await f.ok({ 7: rel() });
      document.body.innerHTML = "";
    }
  });

  describe("reuseHeld：用開站讀到的", () => {
    const loading: RelationsState = { phase: "loading" };
    type Out = { state?: RelationsState; failed?: boolean; settled?: boolean };
    function Reuse({ base, numbers, pageKey, out }: { base: RelationsState; numbers: number[]; pageKey: string | null; out: Out }): ReactNode {
      const r = useClosedRelations(base, numbers, pageKey, CLOSED_OPTS, true);
      out.state = r.state;
      out.failed = r.failed;
      out.settled = r.settled;
      return null;
    }
    const of = (out: Out, n: number): ReturnType<typeof relationOf> => relationOf(out.state!, n);

    it("unheld：手上沒有、或狀態不是 ok 的編號；還沒讀到就是全部", () => {
      const held = loaded({ 1: rel(), 2: rel({ status: "unreadable" }) });
      expect(unheld(held, [1, 2, 3])).toEqual([2, 3]);
      expect(unheld(loading, [1, 2])).toEqual([1, 2]);
      expect(unheld({ phase: "failed", reason: "x" }, [1])).toEqual([1]);
    });

    it("開站的關聯還在讀：不發請求、還沒讀完；讀到而且都有：不發請求、讀完", async () => {
      const f = stubFetch();
      const out: Out = {};
      const render = await mount(<Reuse base={loading} numbers={[5, 6]} pageKey="done" out={out} />);
      expect(f.urls).toEqual([]);
      expect(out.settled).toBe(false);
      expect(out.state).toEqual(loading);
      const held = loaded({ 5: rel(), 6: rel({ parent: 5 }) });
      await render(<Reuse base={held} numbers={[5, 6]} pageKey="done" out={out} />);
      expect(f.urls).toEqual([]);
      expect(out.settled).toBe(true);
      expect(out.state).toBe(held);
    });

    it("缺兩筆（含上次沒讀到的）：只讀那兩個一次，讀到前還沒讀完", async () => {
      const f = stubFetch();
      const out: Out = {};
      const held = loaded({ 5: rel(), 6: rel({ status: "unreadable" }) });
      await mount(<Reuse base={held} numbers={[5, 6, 7]} pageKey="done" out={out} />);
      expect(f.urls).toEqual(["/api/relations?numbers=6,7"]);
      expect(out.settled).toBe(false);
      await f.ok({ 6: rel({ parent: 5 }), 7: rel() });
      expect(out.settled).toBe(true);
      expect(out.state).toEqual(loaded({ 5: rel(), 6: rel({ parent: 5 }), 7: rel() }));
      expect(f.urls.length).toBe(1);
    });

    it("讀完之後多出編號：背景補讀，一直算讀完", async () => {
      const f = stubFetch();
      const out: Out = {};
      const held = loaded({ 5: rel() });
      const render = await mount(<Reuse base={held} numbers={[5]} pageKey="done" out={out} />);
      await render(<Reuse base={held} numbers={[5, 6]} pageKey="done" out={out} />);
      expect(f.urls).toEqual(["/api/relations?numbers=6"]);
      expect(out.settled).toBe(true);
      expect(of(out, 6)).toEqual({ status: "loading" });
      await f.ok({ 6: rel() });
      expect(of(out, 6)).toMatchObject({ status: "ok" });
    });

    it("多出來的那一筆手上已經有：不讀", async () => {
      const f = stubFetch();
      const out: Out = {};
      const render = await mount(<Reuse base={loaded({ 5: rel() })} numbers={[5]} pageKey="done" out={out} />);
      await render(<Reuse base={loaded({ 5: rel(), 6: rel() })} numbers={[5, 6]} pageKey="done" out={out} />);
      expect(f.urls).toEqual([]);
    });

    it("離開再回來：讀到的不重讀，上次沒讀到的再讀", async () => {
      const f = stubFetch();
      const out: Out = {};
      const held = loaded({ 5: rel() });
      const render = await mount(<Reuse base={held} numbers={[5, 6, 7]} pageKey="done" out={out} />);
      await f.ok({ 6: rel(), 7: rel({ status: "unreadable" }) });
      await render(<Reuse base={held} numbers={[]} pageKey={null} out={out} />);
      await render(<Reuse base={held} numbers={[5, 6, 7]} pageKey="done" out={out} />);
      expect(f.urls).toEqual(["/api/relations?numbers=6,7", "/api/relations?numbers=7"]);
      await f.ok({ 7: rel() });
      expect(of(out, 7)).toMatchObject({ status: "ok" });
    });

    it("別處讀到的那一筆是讀不到、手上的是 ok：用手上的", async () => {
      const f = stubFetch();
      const out: Out = {};
      const held = loaded({ 5: rel({ parent: 2 }) });
      // 先在別的頁（那時手上沒有）讀到一筆讀不到的。
      const render = await mount(<Reuse base={loaded({})} numbers={[5]} pageKey="task:5" out={out} />);
      await f.ok({ 5: rel({ status: "unreadable" }) });
      await render(<Reuse base={held} numbers={[5]} pageKey="done" out={out} />);
      expect(of(out, 5)).toMatchObject({ status: "ok", parent: 2 });
      expect(f.urls.length).toBe(1);
    });

    it("開站整份讀失敗：全部都讀", async () => {
      const f = stubFetch();
      const out: Out = {};
      await mount(<Reuse base={{ phase: "failed", reason: "x" }} numbers={[5, 6]} pageKey="done" out={out} />);
      expect(f.urls).toEqual(["/api/relations?numbers=5,6"]);
      await f.ok({ 5: rel(), 6: rel() });
      expect(out.settled).toBe(true);
    });

    it("沒有憑證：不發請求、讀完", async () => {
      const f = stubFetch();
      const out: Out = {};
      await mount(<Reuse base={{ phase: "loaded", status: "no-credential", relations: {} }} numbers={[5]} pageKey="done" out={out} />);
      expect(f.urls).toEqual([]);
      expect(out.settled).toBe(true);
    });

    it("補讀失敗：缺的那一筆寫原因，讀完", async () => {
      const f = stubFetch();
      const out: Out = {};
      await mount(<Reuse base={loaded({ 5: rel() })} numbers={[5, 6]} pageKey="done" out={out} />);
      await f.fail();
      expect(of(out, 6)).toMatchObject({ status: "unreadable" });
      expect(out.failed).toBe(true);
      expect(out.settled).toBe(true);
    });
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

  it("回 502：手上沒有就是 unreadable、failed 為真；20 秒後自己重讀，讀到就換進來", async () => {
    vi.useFakeTimers();
    try {
      const f = stubFetch();
      const out: { state?: RelationsState; failed?: boolean } = {};
      await mount(<Probe base={loaded({})} numbers={[5]} pageKey="task:5" out={out} />);
      await f.fail();
      expect(relationOf(out.state!, 5).status).toBe("unreadable");
      expect(out.failed).toBe(true);
      await advance(20_000);
      await f.ok({ 5: rel({ parent: 2 }) });
      expect(relationOf(out.state!, 5)).toMatchObject({ status: "ok", parent: 2 });
      expect(out.failed).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });

  it("回 502：手上有的留著，不算失敗", async () => {
    const f = stubFetch();
    const out: { state?: RelationsState; failed?: boolean } = {};
    await mount(<Probe base={loaded({ 5: rel({ parent: 2 }) })} numbers={[5]} pageKey="task:5" out={out} />);
    await f.fail();
    expect(relationOf(out.state!, 5)).toMatchObject({ status: "ok", parent: 2 });
    expect(out.failed).toBe(false);
  });

  it("手上原本有 blocks：換進新的之後 blocks 不變", async () => {
    const f = stubFetch();
    const out: { state?: RelationsState } = {};
    await mount(<Probe base={loaded({ 5: rel({ blocks: [8], parent: 1 }) })} numbers={[5]} pageKey="task:5" out={out} />);
    await f.ok({ 5: rel({ blocks: [], parent: 3 }) });
    expect(relationOf(out.state!, 5)).toMatchObject({ parent: 3, blocks: [8] });
  });
});
