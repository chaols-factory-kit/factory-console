// 篩選的規則：哪幾列、每一顆幾個。純函式，畫面在 FilterBar。
// 規則見 specs/outer-loop-filters/design.md 第 6 節 B2。

export const FILTER_OVER = 8; // 列數超過它才畫

export interface FilterGroup<T> {
  name: string; // 「哪一站」
  options: readonly string[]; // 固定順序
  valuesOf: (row: T) => readonly string[]; // 沒寫回空陣列
}

export interface FilterState {
  picked: Readonly<Record<string, string>>; // 組名 → 值。沒有這個鍵就是「全部」
  text: string;
}

export interface Chip {
  value: string | null;
  label: string;
  count: number;
  pressed: boolean;
  disabled: boolean;
}

export interface ChipRow {
  name: string;
  chips: Chip[];
}

// 打的字去頭尾空白，兩邊轉小寫比。
export function matches(text: string, query: string): boolean {
  return text.toLowerCase().includes(query.trim().toLowerCase());
}

export function filterRows<T>(
  rows: readonly T[],
  groups: readonly FilterGroup<T>[],
  state: FilterState,
  textOf?: (row: T) => string,
): { rows: T[]; chips: ChipRow[]; active: boolean } {
  // 整張表有的選項才畫。選中的值不在裡面的，當成「全部」。
  const sorts = groups.map((group) => {
    const found = new Set(rows.flatMap((row) => group.valuesOf(row)));
    const options = group.options.filter((o) => found.has(o));
    const value = state.picked[group.name];
    return { group, options, picked: value !== undefined && options.includes(value) ? value : null };
  });
  const searched = textOf === undefined ? [...rows] : rows.filter((row) => matches(textOf(row), state.text));
  // skip 那一排不算：一顆的數量照其他排篩完再數。
  const passes = (row: T, skip: number): boolean =>
    sorts.every(({ group, picked }, i) => i === skip || picked === null || group.valuesOf(row).includes(picked));

  const chips = sorts.map(({ group, options, picked }, i): ChipRow => {
    const pool = searched.filter((row) => passes(row, i));
    const chip = (value: string | null): Chip => {
      const count = value === null ? pool.length : pool.filter((row) => group.valuesOf(row).includes(value)).length;
      const pressed = picked === value;
      // 選中的那一顆要能再按一次取消。「全部」沒有東西可以取消。
      return { value, label: value ?? "全部", count, pressed, disabled: count === 0 && !(pressed && value !== null) };
    };
    return { name: group.name, chips: [chip(null), ...options.map(chip)] };
  });

  return {
    rows: searched.filter((row) => passes(row, -1)),
    chips,
    active: sorts.some((s) => s.picked !== null) || state.text.trim() !== "",
  };
}
