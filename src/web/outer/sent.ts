import { useCallback, useEffect, useMemo, useState } from "react";
import type { OuterChoice, OuterDecision, OuterPickChoice, OuterView } from "../../shared/outer-loop.ts";
import { OUTER_PICK_CHOICE } from "../../shared/outer-loop.ts";

// 剛送出、伺服器還沒讀到的，網頁先記著。伺服器的資料有了決定、或版本變了，就丟掉那筆記憶
// （specs/outer-loop-page/design.md 第 6 節「決定與選擇」）。只在這個分頁，不寫進任何地方。

export type Sent =
  // version 是送出時那一版建議的版本。
  | { kind: "decision"; k: number; version: string; decision: OuterDecision }
  // head 是送出時看到的 commit；改的工人停下來沒有分支，是空字串。
  | { kind: "choice"; head: string; choice: OuterChoice | OuterPickChoice };

type Kept = Sent & { issue: number };

const slot = (s: Sent): string => (s.kind === "decision" ? `decision-${s.k}` : `choice-${OUTER_PICK_CHOICE.exec(s.choice)?.[2] ?? "all"}`);

// 這一筆記憶伺服器還沒接上，而且指的還是畫面上這一版。
function pending(view: OuterView, s: Kept): boolean {
  if (view.issue !== s.issue) return false;
  if (s.kind === "decision") {
    const now = view.suggestions[s.k - 1];
    return view.phase === "deciding" && view.rewrite !== s.k && now !== undefined && now.version === s.version && now.decision === null;
  }
  if ((view.phase !== "different" && view.phase !== "blocked") || (view.apply?.head ?? "") !== s.head || view.choice !== null) return false;
  const k = OUTER_PICK_CHOICE.exec(s.choice)?.[2];
  return k === undefined || view.picks[k] === undefined;
}

// 把記著的併進畫面資料，標題、六站與卡片看到的是同一份。
function merge(view: OuterView, kept: readonly Kept[]): OuterView {
  return kept
    .filter((s) => pending(view, s))
    .reduce<OuterView>((v, s) => {
      if (s.kind === "decision") {
        return {
          ...v,
          count: Math.max(0, v.count - 1),
          suggestions: v.suggestions.map((x, i) => (i + 1 === s.k ? { ...x, decision: s.decision } : x)),
        };
      }
      const one = OUTER_PICK_CHOICE.exec(s.choice);
      if (one) return { ...v, picks: { ...v.picks, [one[2]!]: one[1] as "keep" | "drop" } };
      return { ...v, choice: s.choice as OuterChoice };
    }, view);
}

export function useSent(view: OuterView | null): { shown: OuterView | null; remember: (s: Sent) => void } {
  const [kept, setKept] = useState<Kept[]>([]);
  const issue = view?.issue ?? null;
  // 伺服器接上了就丟掉。不丟的話，重寫完一字不差時版本一樣，舊的「已送出」會一直蓋住三顆按鈕。
  useEffect(() => {
    if (view === null) return;
    setKept((all) => (all.every((s) => pending(view, s)) ? all : all.filter((s) => pending(view, s))));
  }, [view]);
  const remember = useCallback(
    (s: Sent) => {
      if (issue !== null) setKept((all) => [...all.filter((x) => slot(x) !== slot(s)), { ...s, issue }]);
    },
    [issue],
  );
  const shown = useMemo(() => (view === null ? null : merge(view, kept)), [view, kept]);
  return { shown, remember };
}
