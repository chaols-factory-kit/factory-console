// 首頁重讀的間隔。server 的額度估算（specs/pipeline-standing/design.md 第 4 節）以它為準。
export const POLL_INTERVAL_MS = 10000;

// 預覽（seed 模式）才讀的網址參數。見 specs/pipeline-standing/design.md 6.3。
// seed-poll-ms：重讀間隔，500 到 60000。seed-poll-script：照 server 的 seed-script 原樣帶過去。
// seed-speed：時鐘加速，1 到 3600。範圍外的一律丟掉。
export const SEED_POLL_MS_PARAM = "seed-poll-ms";
export const SEED_POLL_SCRIPT_PARAM = "seed-poll-script";
export const SEED_SPEED_PARAM = "seed-speed";
// seed-stale-after-ms：重讀失敗幾毫秒後升成中級，100 到 3600000。只在 seed 模式讀（呼叫端判斷），沒給回 null。
export const SEED_STALE_AFTER_PARAM = "seed-stale-after-ms";

function inRange(raw: string | null, min: number, max: number): number | null {
  if (raw === null || raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= min && n <= max ? n : null;
}

export function parseSeedPollMs(search: string): number {
  return inRange(new URLSearchParams(search).get(SEED_POLL_MS_PARAM), 500, 60000) ?? POLL_INTERVAL_MS;
}

export function parseSeedStaleAfterMs(search: string): number | null {
  return inRange(new URLSearchParams(search).get(SEED_STALE_AFTER_PARAM), 100, 3600000);
}

export function parseSeedSpeed(search: string): number {
  return inRange(new URLSearchParams(search).get(SEED_SPEED_PARAM), 1, 3600) ?? 1;
}

export function parseSeedPollScript(search: string): string | null {
  const v = new URLSearchParams(search).get(SEED_POLL_SCRIPT_PARAM);
  return v === null || v === "" ? null : v;
}
