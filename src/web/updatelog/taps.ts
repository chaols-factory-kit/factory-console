// 手機點錄影的判定：點一下播放或暫停，點兩下快轉或倒退。
// 純邏輯，不碰 DOM，寫法同 createLongPress。見 specs/lightbox-phone-landscape/design.md 6.2。

/** 等這麼久沒有第二下，才算點一下 */
export const TAP_WAIT_MS = 260;
/** 上一次跳之後這麼久內同一邊再點，接著跳 */
export const CHAIN_MS = 600;
/** 一次跳幾秒 */
export const SKIP_SECONDS = 3;

export interface VideoTaps {
  /** side：-1 左半邊，1 右半邊 */
  tap: (side: -1 | 1) => void;
  /** 換張、關掉、開始拖、第二指落下：等著的與累積的都丟掉 */
  cancel: () => void;
}

export function createVideoTaps(opts: {
  onSingle: () => void;
  /** total 是這一串累積幾秒 */
  onSkip: (side: -1 | 1, total: number) => void;
}): VideoTaps {
  // total 是 0：第一下，還在等第二下
  let last: { side: -1 | 1; total: number; timer: number } | null = null;
  const cancel = (): void => {
    if (last !== null) window.clearTimeout(last.timer);
    last = null;
  };
  return {
    tap(side) {
      const total = last !== null && last.side === side ? last.total + SKIP_SECONDS : 0;
      cancel();
      const timer = window.setTimeout(
        () => {
          last = null;
          if (total === 0) opts.onSingle();
        },
        total === 0 ? TAP_WAIT_MS : CHAIN_MS,
      );
      last = { side, total, timer };
      if (total > 0) opts.onSkip(side, total);
    },
    cancel,
  };
}
