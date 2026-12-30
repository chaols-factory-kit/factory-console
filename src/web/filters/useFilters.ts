// 選了什麼、打了什麼。狀態存在呼叫它的元件裡，元件卸掉就沒了。
import { useState } from "react";
import { FILTER_OVER, filterRows, type ChipRow, type FilterGroup, type FilterState } from "./filterRows.ts";

const EMPTY: FilterState = { picked: {}, text: "" };

// 畫面上還選得到的那幾排。表裡已經沒有的值不在裡面。
const stillPicked = (chips: ChipRow[]): Record<string, string> =>
  Object.fromEntries(
    chips.flatMap((row) => row.chips.flatMap((c) => (c.pressed && c.value !== null ? [[row.name, c.value]] : []))),
  );

export function useFilters<T>(
  rows: readonly T[],
  groups: readonly FilterGroup<T>[],
  opts: { textOf?: (row: T) => string; onChange?: () => void } = {},
): {
  show: boolean;
  rows: T[];
  total: number;
  chips: ChipRow[];
  active: boolean;
  state: FilterState;
  pick(group: string, value: string | null): void;
  setText(text: string): void;
  clear(): void;
} {
  const [stored, setStored] = useState(EMPTY);
  const show = rows.length > FILTER_OVER;
  const out = filterRows(rows, groups, show ? stored : EMPTY, opts.textOf);

  // 剩 8 列以下，存著的選擇與字清掉；表裡已經沒有的值也拿掉。畫的時候就改，不等下一輪。
  let state = EMPTY;
  if (show) {
    const picked = stillPicked(out.chips);
    state = Object.keys(picked).length === Object.keys(stored.picked).length ? stored : { picked, text: stored.text };
  }
  if (state !== stored) setStored(state);

  const change = (next: (current: FilterState) => FilterState): void => {
    setStored(next);
    opts.onChange?.();
  };

  return {
    show,
    rows: out.rows,
    total: rows.length,
    chips: out.chips,
    active: out.active,
    state,
    pick: (group, value) =>
      change((current) => {
        const picked = { ...current.picked };
        // 再按一次選中的那一顆，那一排回「全部」。
        if (value === null || picked[group] === value) delete picked[group];
        else picked[group] = value;
        return { ...current, picked };
      }),
    setText: (text) => change((current) => ({ ...current, text })),
    clear: () => change(() => EMPTY),
  };
}
