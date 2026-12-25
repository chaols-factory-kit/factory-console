import { execFileSync } from "node:child_process";
import type { Source } from "./config.ts";

type RunGh = (args: string[]) => string;

const runGh: RunGh = (args) => execFileSync("gh", args, { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });

// seed 資料裡工廠的帳號。
export const SEED_ACCOUNT = "seed-owner";

// 只有這個帳號寫的證據與風險說明算數。工廠的工人都用這個帳號留言。
// 設定檔明寫就用它；沒寫就問 gh（跟 gh auth token 同一個帳號）；問不到就是 null，不猜。
// 問不到時每隔多久再問一次。
export const RETRY_INTERVAL_MS = 30_000;

export interface AccountHolder {
  get(): string | null;
  // 只在 get() 是 null 時再問一次。問不到維持 null，不丟錯。
  retry(): void;
  // 帳號是 null 才起計時，每 RETRY_INTERVAL_MS 呼叫 retry，問到就清掉。已經有帳號就什麼都不做。
  start(): void;
  stop(): void;
}

// 帳號的持有者。起始值照 resolveAccount 的順序；問不到之後可以再問，問到就不再變。
export function createAccountHolder(
  config: { source: Source; account?: string },
  run: RunGh = runGh,
): AccountHolder {
  let account = resolveAccount(config, run);
  let asking = false;
  let timer: ReturnType<typeof setInterval> | undefined;
  const stop = (): void => {
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
  };
  const retry = (): void => {
    if (account !== null || asking) return;
    asking = true;
    try {
      account = resolveAccount(config, run);
    } finally {
      asking = false;
    }
    if (account !== null) stop();
  };
  return {
    get: () => account,
    retry,
    start: () => {
      if (account !== null || timer !== undefined) return;
      timer = setInterval(retry, RETRY_INTERVAL_MS);
      timer.unref?.();
    },
    stop,
  };
}

export function resolveAccount(config: { source: Source; account?: string }, run: RunGh = runGh): string | null {
  if (config.account) return config.account;
  if (config.source === "seed") return SEED_ACCOUNT;
  try {
    const login = run(["api", "user", "--jq", ".login"]).trim();
    return login === "" ? null : login;
  } catch {
    return null;
  }
}
