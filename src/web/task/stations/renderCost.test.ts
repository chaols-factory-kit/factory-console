import { describe, expect, it } from "vitest";
import { calibrateMs, minOf, normalizedMs, REF_CALIB_MS, SAMPLES } from "./renderCost.ts";

// 固定的、與元件無關的工作量。n 越大做越多。
function work(n: number): number {
  let h = 0;
  for (let i = 0; i < n; i++) {
    h = (h * 31 + JSON.stringify({ i, s: "x".repeat(8) }).length) | 0;
  }
  return h;
}

async function timeOnce(n: number): Promise<number> {
  const t0 = performance.now();
  work(n);
  return performance.now() - t0;
}

const W = 40000;

describe("renderCost", () => {
  it("SAMPLES 是 5，REF_CALIB_MS 是正數", () => {
    expect(SAMPLES).toBe(5);
    expect(REF_CALIB_MS).toBeGreaterThan(0);
  });

  it("前幾次被拉長，minOf 仍回最小值", async () => {
    const seq = [90, 80, 12, 15, 11.5];
    let i = 0;
    const got = await minOf(seq.length, async () => seq[i++]);
    expect(got).toBe(11.5);
    expect(i).toBe(seq.length);
  });

  it("runs 小於 1 時 minOf 丟錯", async () => {
    await expect(minOf(0, async () => 1)).rejects.toThrow();
    await expect(minOf(-1, async () => 1)).rejects.toThrow();
  });

  it("量到的毫秒與校準同乘 3，換算後相同", () => {
    const a = normalizedMs(7, 2);
    const b = normalizedMs(7 * 3, 2 * 3);
    expect(b).toBeCloseTo(a, 9);
    expect(a).toBeCloseTo((7 * REF_CALIB_MS) / 2, 9);
  });

  it("calibrateMs 不小於 0.05", () => {
    expect(calibrateMs()).toBeGreaterThanOrEqual(0.05);
  });

  it("做 2W 份計算的換算值大於 W 的 1.7 倍，而且超過 W 的 1.5 倍上限", async () => {
    // 先暖機，免得第一個量測背著 JIT 的成本
    work(W * 2);
    work(W * 2);
    // 其他測試檔同時在跑時，一段時間內的樣本可能全被排程打斷。
    // 所以 W 與 2W 交錯著量：忙的那一段兩邊一起挨，不會只拉高其中一邊的最小值。
    // 樣本越多最小值只會更準；比值到 1.7 就停，斷言本身不變。
    let one = Number.POSITIVE_INFINITY;
    let two = Number.POSITIVE_INFINITY;
    for (let round = 0; round < SAMPLES * 12; round++) {
      one = Math.min(one, await timeOnce(W));
      two = Math.min(two, await timeOnce(W * 2));
      if (round >= SAMPLES * 6 - 1 && two > one * 1.7) break;
    }
    // 兩個量測共用同一個校準值，兩次校準之間的機器負載差不會變成比值的誤差
    const calib = calibrateMs();
    const n1 = normalizedMs(one, calib);
    const n2 = normalizedMs(two, calib);
    expect(n2).toBeGreaterThan(n1 * 1.7);
    // 上限放在 W 的 1.5 倍，2W 超過
    expect(n2).toBeGreaterThan(n1 * 1.5);
  });
});
