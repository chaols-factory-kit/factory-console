import { UnstyledButton } from "@mantine/core";
import type { ReactNode } from "react";

// 篩選：全部、失敗、工人說、各種動詞，都帶數量。一次選一種。
// 動詞由多到少，同數量照第一次出現的先後。沒有失敗就不畫「失敗」，沒有說的話就不畫「工人說」。
// 「全部」是動作與說的話的合計。

export const FILTER_ALL = "all";
export const FILTER_FAILED = "failed";
export const FILTER_SAID = "said";

export interface FilterItem {
  key: string;
  label: string;
  count: number;
}

export function buildFilterItems(verbs: string[], failedCount: number, saidCount: number): FilterItem[] {
  const counts = new Map<string, number>();
  for (const v of verbs) counts.set(v, (counts.get(v) ?? 0) + 1);
  // Map 保留第一次出現的順序，sort 是穩定的，所以同數量照先後。
  const byVerb = [...counts.entries()].sort((a, b) => b[1] - a[1]);
  const items: FilterItem[] = [{ key: FILTER_ALL, label: "全部", count: verbs.length + saidCount }];
  if (failedCount > 0) items.push({ key: FILTER_FAILED, label: "失敗", count: failedCount });
  if (saidCount > 0) items.push({ key: FILTER_SAID, label: "工人說", count: saidCount });
  for (const [verb, count] of byVerb) items.push({ key: `verb:${verb}`, label: verb, count });
  return items;
}

export function CallFilter({
  items,
  selected,
  onSelect,
}: {
  items: FilterItem[];
  selected: string;
  onSelect: (key: string) => void;
}): ReactNode {
  return (
    <div className="run-filter" role="group" aria-label="篩選動作">
      {items.map((it) => (
        <UnstyledButton
          key={it.key}
          className="run-filter-chip"
          data-kind={it.key === FILTER_FAILED ? "failed" : undefined}
          aria-pressed={it.key === selected}
          onClick={() => onSelect(it.key)}
        >
          {`${it.label} ${it.count}`}
        </UnstyledButton>
      ))}
    </div>
  );
}
