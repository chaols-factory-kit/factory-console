// @vitest-environment jsdom
import { act, type ReactNode } from "react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import type { Task } from "../../shared/model.ts";
import { cleanupTestRoots, createTestRoot } from "../testRoots.ts";
import {
  OK_GIVE_UP_MS,
  clearSentDecisions,
  heldPhase,
  lockButton,
  settleButton,
  signatureOf,
  useHeld,
  type HeldCards,
} from "./sentDecision.ts";

// specs/sent-card-map/design.md 第 6 節 B1 的邊界情況表，一列一條。
type State = "running" | "waiting" | "queued";
const SINCE = "2026-12-01T00:00:00Z";
const task = (number: number, box = "待裁決", state: State = "waiting", since = SINCE): Task =>
  ({ number, place: { box, state, since } }) as unknown as Task;

beforeAll(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
});

afterEach(() => {
  clearSentDecisions();
  expect(cleanupTestRoots(), "測試結束時還有沒清掉的計時器").toBe(0);
  vi.useRealTimers();
  vi.unstubAllGlobals();
  document.body.innerHTML = "";
});

const press = (key: string, t: Task): void => lockButton(key, t.number, signatureOf(t));

async function probe(tasks: Task[]): Promise<{ latest: () => HeldCards; renders: () => number; set: (next: Task[]) => Promise<void> }> {
  let held: HeldCards = new Map();
  let renders = 0;
  const Probe = ({ list }: { list: Task[] }): ReactNode => {
    held = useHeld(list);
    renders += 1;
    return null;
  };
  const host = document.createElement("div");
  document.body.append(host);
  const root = createTestRoot(host);
  const set = async (next: Task[]): Promise<void> => {
    await act(async () => root.render(<Probe list={next} />));
  };
  await set(tasks);
  return { latest: () => held, renders: () => renders, set };
}

describe("已送出的判定", () => {
  it("同一筆有好幾把鎖，任一把還沒有結果：sent", () => {
    const t = task(1);
    press("1:answer", t);
    press("1:back", t);
    settleButton("1:answer", true);
    expect(heldPhase(t)).toBe("sent");
  });

  it("剩下的都成功了：ok；失敗的那一把刪掉", () => {
    const t = task(1);
    press("1:answer", t);
    press("1:back", t);
    settleButton("1:back", false);
    settleButton("1:answer", true);
    expect(heldPhase(t)).toBe("ok");
  });

  it("只有一把而且失敗：不算已送出", () => {
    const t = task(1);
    press("1:answer", t);
    settleButton("1:answer", false);
    expect(heldPhase(t)).toBeNull();
  });

  it("沒有任何鎖：回空的結果，不掃任務", async () => {
    let reads = 0;
    const spy = {
      get number(): number {
        reads += 1;
        return 1;
      },
      get place(): Task["place"] {
        reads += 1;
        return null;
      },
    } as unknown as Task;
    const p = await probe([spy]);
    expect(p.latest().size).toBe(0);
    expect(reads).toBe(0);
  });

  it("成功超過 120 秒：那一筆不在結果裡；請求 0 次，到期只多重畫一次", async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const t = task(1);
    const p = await probe([t]);
    await act(async () => press("1:answer", t));
    await act(async () => settleButton("1:answer", true));
    expect(p.latest().get(1)).toBe("ok");
    const before = p.renders();
    await act(async () => {
      vi.advanceTimersByTime(OK_GIVE_UP_MS);
    });
    expect(p.latest().get(1)).toBe("ok");
    expect(p.renders()).toBe(before);
    await act(async () => {
      vi.advanceTimersByTime(1000);
    });
    expect(p.latest().has(1)).toBe(false);
    expect(p.renders()).toBe(before + 1);
    expect(fetchMock).toHaveBeenCalledTimes(0);
  });

  it("還沒有結果的不算時間", () => {
    const t = task(1);
    press("1:answer", t);
    expect(heldPhase(t, Date.now() + OK_GIVE_UP_MS * 10)).toBe("sent");
  });

  it("晚到的舊資料：鎖還在，照樣算已送出", async () => {
    const t = task(1);
    const p = await probe([t]);
    await act(async () => press("1:answer", t));
    await act(async () => settleButton("1:answer", true));
    await p.set([task(1, "待開工", "queued", "2026-12-02T00:00:00Z")]);
    expect(p.latest().has(1)).toBe(false);
    await p.set([task(1)]);
    expect(p.latest().get(1)).toBe("ok");
  });

  it("「判定不做」成功後讀到新資料：框變成不處理，不算已送出", () => {
    press("1:wont-do", task(1));
    settleButton("1:wont-do", true);
    expect(heldPhase(task(1, "不處理", "waiting", "2026-12-02T00:00:00Z"))).toBeNull();
  });

  it("不處理的任務按「關掉」：按下時就在不處理框，算已送出", () => {
    const t = task(1, "不處理");
    press("1:close", t);
    expect(heldPhase(t)).toBe("sent");
  });

  it("起始時間跟按下時不一樣：不算", () => {
    press("1:answer", task(1));
    expect(heldPhase(task(1, "待裁決", "waiting", "2026-12-02T00:00:00Z"))).toBeNull();
  });

  it("進行中、等廠主、排隊跟按下時不一樣：不算（合併送進佇列之後只有這一項變）", () => {
    press("1:merge:9", task(1, "驗證關卡", "waiting"));
    settleButton("1:merge:9", true);
    expect(heldPhase(task(1, "驗證關卡", "queued"))).toBeNull();
    expect(heldPhase(task(1, "驗證關卡", "running"))).toBeNull();
    expect(heldPhase(task(1, "驗證關卡", "waiting"))).toBe("ok");
  });

  it("useHeld 一次算出這份清單裡每一筆", async () => {
    const list = [task(1), task(2), task(3)];
    const p = await probe(list);
    await act(async () => {
      press("1:answer", list[0]!);
      press("3:answer", list[2]!);
    });
    await act(async () => settleButton("3:answer", true));
    expect([...p.latest()]).toEqual([
      [1, "sent"],
      [3, "ok"],
    ]);
  });
});
