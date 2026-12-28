// 用量頁第二區「怎麼變化」前後端共用的常數。

// 與 .factory/dispatch.py 的 HALT_REASONS 同一組 key、同一組字。
// 控制台讀不到 dispatch.py，所以抄一份；src/shared/timeline.dispatch.test.ts 比對兩邊一致。
export const HALT_REASON_TEXT = {
  "github-quota": "GitHub 額度低於門檻",
  "usage-limit": "撞到用量上限，冷卻中",
  "code-changed": "dispatch.py 換了新版，等手上的工人結束",
  "max-starts": "連續起的工人到上限了",
  "monitor-due": "監控站到期，等手上的工人結束",
  "docker-down": "Docker 連不到，工人起不來",
  "github-app": "設了 GitHub App 卻換不到權杖",
  "off-default-branch": "主 checkout 不在預設分支上",
  "network-down": "連不到模型的 API，等網路恢復",
  "github-down": "問 GitHub 失敗，下一次重排再試",
} as const;

export type KnownHalt = keyof typeof HALT_REASON_TEXT;

// 前後比較：任一邊完成的任務少於這個數就寫「樣本太少，不比」。
export const MIN_COMPLETED = 3;

// 變化欄：兩邊差別小於這個比例寫「差不多」。
export const SIMILAR_RATIO = 0.05;

// 派工紀錄相鄰兩行相隔超過這麼久算斷開（派工一分鐘記一行）。
export const GAP_MS = 10 * 60_000;
