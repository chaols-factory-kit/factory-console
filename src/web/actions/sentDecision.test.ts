import { afterEach, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import {
  OK_GIVE_UP_MS,
  beginDecision,
  clearSentDecisions,
  closeBar,
  reconcile,
  settleDecision,
  signatureOf,
} from "./sentDecision.ts";
import * as mod from "./sentDecision.ts";

const task = (number: number, box = "實作", since = "2026-12-01T00:00:00Z"): Task =>
  ({ number, place: { box, state: "waiting", since } }) as unknown as Task;

// 讀目前的記錄：用訂閱拿，不靠 React。
function snapshot(): ReadonlyMap<number, mod.Sent> {
  // useSentDecisions 要 React；這裡走同一個 store，用 settle 之外的方式讀不到，所以借 reconcile 之後的行為驗證。
  return seen;
}
let seen: ReadonlyMap<number, mod.Sent> = new Map();
vi.mock("react", async (orig) => {
  const real = await orig<typeof import("react")>();
  return {
    ...real,
    useSyncExternalStore: (sub: (l: () => void) => () => void, get: () => ReadonlyMap<number, mod.Sent>) => {
      sub(() => {});
      return get();
    },
  };
});
const read = (): ReadonlyMap<number, mod.Sent> => {
  seen = mod.useSentDecisions();
  return snapshot();
};

afterEach(() => {
  clearSentDecisions();
  vi.unstubAllGlobals();
});

describe("sentDecision", () => {
  it("按下去記 sent 並開著條", () => {
    beginDecision(1, signatureOf(task(1)));
    const s = read().get(1);
    expect(s?.phase).toBe("sent");
    expect(s?.barOpen).toBe(true);
  });

  it("sent → ok → 那一筆不在待決定就放手", () => {
    beginDecision(1, signatureOf(task(1)));
    settleDecision(1, true, 1000);
    expect(read().get(1)).toMatchObject({ phase: "ok", okAt: 1000 });
    reconcile([task(1)], 2000);
    expect(read().has(1)).toBe(true);
    reconcile([task(2)], 3000);
    expect(read().has(1)).toBe(false);
  });

  it("sent 時輪詢回來不放手", () => {
    beginDecision(1, signatureOf(task(1)));
    reconcile([], 5000);
    expect(read().has(1)).toBe(true);
  });

  it("失敗整筆刪掉", () => {
    beginDecision(1, signatureOf(task(1)));
    settleDecision(1, false);
    expect(read().has(1)).toBe(false);
  });

  it("place 的站變了放手", () => {
    beginDecision(1, signatureOf(task(1, "實作")));
    settleDecision(1, true, 1000);
    reconcile([task(1, "審查")], 2000);
    expect(read().has(1)).toBe(false);
  });

  it("同一筆又有東西要決定（since 變了）放手", () => {
    beginDecision(1, signatureOf(task(1, "實作", "2026-12-01T00:00:00Z")));
    settleDecision(1, true, 1000);
    reconcile([task(1, "實作", "2026-12-02T00:00:00Z")], 2000);
    expect(read().has(1)).toBe(false);
  });

  it("120 秒保底", () => {
    beginDecision(1, signatureOf(task(1)));
    settleDecision(1, true, 1000);
    reconcile([task(1)], 1000 + OK_GIVE_UP_MS);
    expect(read().has(1)).toBe(true);
    reconcile([task(1)], 1000 + OK_GIVE_UP_MS + 1);
    expect(read().has(1)).toBe(false);
  });

  it("closeBar 只關條，記錄留著", () => {
    beginDecision(1, signatureOf(task(1)));
    closeBar(1);
    expect(read().get(1)).toMatchObject({ phase: "sent", barOpen: false });
  });

  const bar = (n: number): mod.Sent | null => mod.useBar(n);

  it("成功後那一筆不在待決定：記錄放手，條留著，留在這裡才收", () => {
    beginDecision(1, signatureOf(task(1)));
    settleDecision(1, true, 1000);
    reconcile([], 2000);
    expect(read().has(1)).toBe(false);
    expect(bar(1)).toMatchObject({ phase: "ok", barOpen: true });
    closeBar(1);
    expect(bar(1)).toBeNull();
  });

  it("成功後那一筆往下走到不用廠主的地方：條留著", () => {
    beginDecision(1, signatureOf(task(1, "實作")));
    settleDecision(1, true, 1000);
    reconcile([task(1, "審查")], 2000, () => false);
    expect(bar(1)).not.toBeNull();
  });

  it("留著的條：那一筆又要廠主決定就收掉，換回它自己的按鈕", () => {
    beginDecision(1, signatureOf(task(1)));
    settleDecision(1, true, 1000);
    reconcile([], 2000);
    reconcile([task(1, "審查")], 3000);
    expect(bar(1)).toBeNull();
  });

  it("條已經收掉的，放手之後不留", () => {
    beginDecision(1, signatureOf(task(1)));
    closeBar(1);
    settleDecision(1, true, 1000);
    reconcile([], 2000);
    expect(bar(1)).toBeNull();
  });

  it("請求預算：連續決定兩筆並跑 10 輪 reconcile，fetch 上限 0", () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    beginDecision(1, signatureOf(task(1)));
    settleDecision(1, true, 0);
    beginDecision(2, signatureOf(task(2)));
    settleDecision(2, true, 0);
    for (let i = 0; i < 10; i += 1) reconcile([task(1), task(2)], i * 1000);
    expect(fetchMock).toHaveBeenCalledTimes(0);
  });
});
