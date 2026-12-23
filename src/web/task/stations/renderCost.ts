// 重畫時間測試用的量測工具。只給測試用，產品程式不讀它。
// 做法見 specs/running-log-timing-flaky/design.md 第 6.1 節。

/** 每個量測連量幾次、取最小。兩支重畫時間測試共用。 */
export const SAMPLES = 5;

/**
 * 參考機器上 `calibrateMs()` 的毫秒數。
 * 怎麼量的：機器閒置時（沒有別的測試或建置在跑），在 node 下連續呼叫 `calibrateMs()` 10 次，
 * 取這 10 個值的中位數。量到 2.23 到 3.97 毫秒，中位數約 2.57，取 2.6。
 */
export const REF_CALIB_MS = 2.6;

const CALIB_FLOOR_MS = 0.05;
const CALIB_ROUNDS = 20000;

function calibrateOnce(): number {
  const t0 = performance.now();
  let h = 0;
  for (let i = 0; i < CALIB_ROUNDS; i++) {
    h = (h * 31 + JSON.stringify({ i, s: "calibrate" }).length) | 0;
  }
  const elapsed = performance.now() - t0;
  // 讓結果被用到，避免整段被最佳化掉
  return h === Number.MIN_SAFE_INTEGER ? 0 : elapsed;
}

/** 跑一段固定的、與元件無關的計算，連跑 SAMPLES 次，回傳最小毫秒。不小於 0.05。 */
export function calibrateMs(): number {
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < SAMPLES; i++) {
    best = Math.min(best, calibrateOnce());
  }
  return Math.max(best, CALIB_FLOOR_MS);
}

/** 呼叫 `run` 共 `runs` 次，每次回傳一次毫秒數，回傳最小的。`runs` 小於 1 丟錯。 */
export async function minOf(runs: number, run: () => Promise<number>): Promise<number> {
  if (!(runs >= 1)) {
    throw new Error(`minOf: runs 要 >= 1，收到 ${runs}`);
  }
  let best = Number.POSITIVE_INFINITY;
  for (let i = 0; i < runs; i++) {
    best = Math.min(best, await run());
  }
  return best;
}

/** 換算成參考機器上的毫秒：measuredMs × REF_CALIB_MS ÷ calibMs。 */
export function normalizedMs(measuredMs: number, calibMs: number): number {
  return (measuredMs * REF_CALIB_MS) / calibMs;
}
