import type { ReactNode } from "react";
import type { TaskState } from "../../shared/model.ts";
import {
  StateHolding,
  StateQueued,
  StateRunning,
  StateUnlinked,
  StateWaiting,
  type IconComponent,
} from "../icons/index.ts";
import { Icon } from "../icons/Icon.tsx";

// holding：等待中，在等別的任務。它不是 TaskState，只在產線圖的卡片上用。
// unlinked：關聯未知（關係讀不到）。同樣不是 TaskState。
export type StateKind = TaskState | "holding" | "unlinked";

// 圖示來自圖示庫入口，用 currentColor 上色。不靠字型，沒有 emoji 字型的環境也看得到。
const LOOK: Record<StateKind, { icon: IconComponent; text: string }> = {
  running: { icon: StateRunning, text: "進行中" },
  waiting: { icon: StateWaiting, text: "待決定" },
  queued: { icon: StateQueued, text: "待派工" },
  holding: { icon: StateHolding, text: "等待中" },
  unlinked: { icon: StateUnlinked, text: "關聯未知" },
};

// 狀態字。「＋N」的 title、詳細頁都從這裡取，與圖示旁的字同一份。
export function stateText(state: StateKind): string {
  return LOOK[state].text;
}

function Glyph({ state }: { state: StateKind }): ReactNode {
  return (
    <span className="state-glyph" aria-hidden="true">
      <Icon of={LOOK[state].icon} />
    </span>
  );
}

// 圓形圖示加文字。不只靠顏色：圖示形狀不同，旁邊還有字。
// compact：窄框用。不畫字，狀態字放在 aria-label，報讀器照樣讀得到。
// text：換掉狀態字，圖示不變。合併過的任務用（shared/ship.ts）。
export function StateIcon({
  state,
  large = false,
  compact = false,
  text,
  fact,
}: {
  state: StateKind;
  large?: boolean;
  compact?: boolean;
  text?: string | null | undefined;
  // 任務卡的 data-fact（map/cardFacts.ts 的種類）。
  fact?: string | undefined;
}): ReactNode {
  const word = text ?? LOOK[state].text;
  if (compact) {
    return (
      <span className={`state-icon ${state}`} role="img" aria-label={word} title={word} data-fact={fact}>
        <Glyph state={state} />
      </span>
    );
  }
  return (
    <span className={`state-icon ${state}${large ? " large" : ""}`} data-fact={fact}>
      <Glyph state={state} />
      <span className="state-text">{word}</span>
    </span>
  );
}
