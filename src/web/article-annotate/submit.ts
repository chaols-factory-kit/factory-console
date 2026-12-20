// 送出鈕字樣與擋住的規則。見 specs/article-annotate/design.md 6.7。
// 只在前端擋：標註草稿只在瀏覽器，server 看不到。

import { tooLong } from "./format.ts";

export interface SubmitState {
  /** 有標註時「送出回答與 N 個標註」；沒有就 null，呼叫端用原本的字樣。 */
  label: string | null;
  disabled: boolean;
  /** 「標註還沒寫完」或「標註太長，請刪掉幾則」 */
  hint: string | null;
}

export const DRAFTING_HINT = "標註還沒寫完";
export const TOO_LONG_HINT = "標註太長，請刪掉幾則";

/**
 * count 是會送出的標註數，含標舊版的。drafting 是卡片開著、有字、還沒按「加上」。
 * text 是要送出的整段字（已接上標註）。
 */
export function submitState(opts: { count: number; drafting: boolean; text: string }): SubmitState {
  const label = opts.count > 0 ? `送出回答與 ${opts.count} 個標註` : null;
  if (opts.drafting) return { label, disabled: true, hint: DRAFTING_HINT };
  if (tooLong(opts.text)) return { label, disabled: true, hint: TOO_LONG_HINT };
  return { label, disabled: false, hint: null };
}

/** 核准、看過了、合併：有標註就擋，回要寫在旁邊的字；沒有就 null，回原本條件。 */
export function approveBlock(count: number, _what: "核准" | "看過了" | "合併"): string | null {
  return count > 0 ? `有 ${count} 個標註，要先退回或刪掉` : null;
}
