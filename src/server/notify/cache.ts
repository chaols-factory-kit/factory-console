// 通知用的任務暫存。只在行程記憶體裡，重啟就沒了。
// /api/notifications 讀它；過期時先回舊的，背景重讀一次（stale-while-revalidate）。
// 只有行程剛起、還沒有任何暫存時才等讀取。
// 設計見 specs/bell-notifications/design.md 6.2。
import type { Task } from "../../shared/model.ts";

export const FRESH_MS = 30_000;

export interface NotifySnapshot {
  now: string;
  tasks: readonly Task[];
}

export interface NotifyCache {
  feed(input: NotifySnapshot): void;
  // 超過 30 秒、或沒餵過回 null。
  fresh(now: string): NotifySnapshot | null;
  // 新鮮就回暫存。過期但有舊的：回舊的，背景跑一次 read；失敗舊的留著，下次再試。
  // 沒有任何暫存：跑 read 並等它，同時進來的請求共用同一個進行中的讀取；失敗就丟出去。
  load(now: string, read: () => Promise<NotifySnapshot>): Promise<NotifySnapshot>;
}

// freshMs：新鮮時間，不給就是 FRESH_MS（30 秒）。
export function createNotifyCache(freshMs: number = FRESH_MS): NotifyCache {
  let held: NotifySnapshot | null = null;
  let inflight: Promise<NotifySnapshot> | null = null;

  const fresh = (now: string): NotifySnapshot | null => {
    if (held === null) return null;
    const age = Date.parse(now) - Date.parse(held.now);
    if (Number.isNaN(age) || age > freshMs) return null;
    return held;
  };

  return {
    feed(input) {
      held = input;
    },
    fresh,
    load(now, read) {
      const hit = fresh(now);
      if (hit !== null) return Promise.resolve(hit);
      if (inflight === null) {
        inflight = read()
          .then((snap) => {
            held = snap;
            return snap;
          })
          .finally(() => {
            inflight = null;
          });
        // 有舊的就不等：背景讀，失敗吞掉，舊的留著。
        if (held !== null) {
          inflight.catch(() => {});
          return Promise.resolve(held);
        }
      }
      // 有舊的：回舊的，不等進行中的那一次。沒有舊的：共用進行中的讀取。
      return held !== null ? Promise.resolve(held) : inflight;
    },
  };
}
