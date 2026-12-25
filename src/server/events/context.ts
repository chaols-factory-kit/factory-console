import type { ReadSource } from "../source/types.ts";

// 只用 request()。真的 Octokit 與測試的假物件都滿足它。
export interface EventRequester {
  request(route: string, params?: Record<string, unknown>): Promise<{ data: unknown }>;
}

// 送事件用的環境。repo 在建立時綁死，之後的呼叫拿不到、也改不了。
export interface EventContext {
  request(route: string, params?: Record<string, unknown>): Promise<{ data: unknown }>;
  // 合併前重讀 PR 用。要跟 octokit 看同一個 repo。
  reader: ReadSource;
  // 設定帳號。證據只認這個帳號寫的。認不出來是 null。
  account: string | null;
}

export interface EventContextOptions {
  octokit: EventRequester;
  owner: string;
  repo: string;
  reader: ReadSource;
  // 字串或 null 是固定值；給函式就每次讀都問它（帳號可能晚一點才問到）。
  account: string | null | (() => string | null);
}

export function createEventContext({ octokit, owner, repo, reader, account }: EventContextOptions): EventContext {
  return {
    // owner 與 repo 放在最後，蓋掉呼叫端帶的任何值。
    request: (route, params = {}) => octokit.request(route, { ...params, owner, repo }),
    reader,
    get account() {
      return typeof account === "function" ? account() : account;
    },
  };
}
