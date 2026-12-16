import { UnstyledButton } from "@mantine/core";
import { useEffect, useMemo, useReducer, useRef, type ReactNode } from "react";
import type { GlossaryEntry } from "../../shared/model.ts";
import { Pause, Resume } from "../icons/index.ts";
import { Icon } from "../icons/Icon.tsx";
import { InlineText } from "../detail/inline-text.tsx";
import { useGlossary } from "../detail/useGlossary.ts";

export const TIP_MS = 6000;
export const TIP_GRACE_MS = 1000;

// 計時走這個介面，測試可以換成手動走的假時鐘。預設每次現查 window，所以也吃得到 vi 的假計時器。
export interface TipClock {
  setTimeout(fn: () => void, ms: number): unknown;
  clearTimeout(handle: unknown): void;
}

const realClock: TipClock = {
  setTimeout: (fn, ms) => window.setTimeout(fn, ms),
  clearTimeout: (h) => window.clearTimeout(h as number),
};

// CONTEXT.md 的 `### 中文 (english)` 解析成兩筆、同一條定義，前後相鄰。提示裡合成一筆。
export function mergePairs(entries: GlossaryEntry[]): { term: string; definition: string }[] {
  const out: { terms: string[]; definition: string }[] = [];
  for (const e of entries) {
    const last = out[out.length - 1];
    if (last && last.definition === e.definition) last.terms.push(e.term);
    else out.push({ terms: [e.term], definition: e.definition });
  }
  return out.map(({ terms, definition }) => ({
    term: terms.length > 1 ? `${terms[0]}（${terms.slice(1).join("、")}）` : terms[0]!,
    definition,
  }));
}

// run：倒數中。hold：任一來源成立。grace：三個來源都放開，等一秒再換。
type Phase = "run" | "hold" | "grace";
interface TipState {
  hover: boolean;
  focus: boolean;
  pinned: boolean;
  phase: Phase;
  i: number;
}
type Action = { type: "src"; src: "hover" | "focus" | "pinned"; on: boolean } | { type: "togglePin" } | { type: "tick" };

const initial: TipState = { hover: false, focus: false, pinned: false, phase: "run", i: 0 };

function reduce(s: TipState, a: Action): TipState {
  if (a.type === "tick") return { ...s, i: s.i + 1, phase: "run" };
  const next =
    a.type === "togglePin" ? { ...s, pinned: !s.pinned } : { ...s, [a.src]: a.on };
  const held = next.hover || next.focus || next.pinned;
  if (held) return { ...next, phase: "hold" };
  return { ...next, phase: s.phase === "hold" ? "grace" : s.phase };
}

// Fisher–Yates。回傳新陣列，不改輸入。
export function shuffled<T>(items: readonly T[], rng: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [out[i], out[j]] = [out[j]!, out[i]!];
  }
  return out;
}

export function Tip(props: { clock?: TipClock; rng?: () => number }): ReactNode {
  const clock = props.clock ?? realClock;
  const glossary = useGlossary();
  const [s, dispatch] = useReducer(reduce, initial);
  const merged =
    glossary.phase === "ok" ? mergePairs(glossary.entries.filter((e) => e.source === "CONTEXT.md")) : [];
  const fixed = glossary.phase === "ok" && glossary.tipOrder === "fixed";
  // 順序只在內容變了才重抽：鍵是所有詞與說明串起來。換詞與重繪不碰它。
  const rngRef = useRef(props.rng);
  rngRef.current = props.rng;
  const key = merged.map((m) => `${m.term}\u0000${m.definition}`).join("\u0001");
  const entries = useMemo(
    () => (fixed || merged.length < 2 ? merged : shuffled(merged, rngRef.current)),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 鍵就是內容；merged 每次重繪都是新陣列
    [key, fixed],
  );
  const count = entries.length;
  const { phase, i } = s;

  useEffect(() => {
    if (count < 2 || phase === "hold") return;
    const h = clock.setTimeout(() => dispatch({ type: "tick" }), phase === "grace" ? TIP_GRACE_MS : TIP_MS);
    return () => clock.clearTimeout(h);
  }, [count, phase, i, clock]);

  if (count === 0) return null;
  const idx = i % count;
  const e = entries[idx]!;
  const held = phase === "hold";
  const cls = `tip${held ? " held" : ""}${phase === "grace" ? " grace" : ""}`;
  return (
    <div
      className={cls}
      tabIndex={0}
      onMouseEnter={() => dispatch({ type: "src", src: "hover", on: true })}
      onMouseLeave={() => dispatch({ type: "src", src: "hover", on: false })}
      onFocus={() => dispatch({ type: "src", src: "focus", on: true })}
      onBlur={(ev) => {
        if (!ev.currentTarget.contains(ev.relatedTarget as Node | null)) dispatch({ type: "src", src: "focus", on: false });
      }}
    >
      <UnstyledButton
        type="button"
        className="pz"
        aria-pressed={s.pinned}
        aria-label="暫停名詞提示"
        onClick={() => dispatch({ type: "togglePin" })}
      >
        <Icon of={held ? Resume : Pause} size={14} />
      </UnstyledButton>
      <div className="w">
        <b>{e.term}</b>
      </div>
      <div className="d">
        <InlineText text={e.definition} />
      </div>
      <div className="dots" aria-hidden="true">
        {entries.map((_, n) => (
          <i key={n} className={n === idx ? "on" : ""} />
        ))}
      </div>
      <div className="count" aria-hidden="true">
        <i key={i} style={{ animationDuration: `${TIP_MS}ms` }} />
      </div>
    </div>
  );
}
