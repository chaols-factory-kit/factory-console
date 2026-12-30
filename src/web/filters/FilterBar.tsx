// 篩選的按鈕、搜尋框與結果那一行。只畫；哪幾列、每一顆幾個在 filterRows。
// 畫面照 docs/design/outer-filters。
import { TextInput, UnstyledButton } from "@mantine/core";
import { useState, type ReactNode } from "react";
import styles from "./FilterBar.module.css";
import type { ChipRow } from "./filterRows.ts";

interface Search {
  label: string; // aria-label
  placeholder: string;
  value: string;
  onChange: (text: string) => void;
}

export function FilterBar({
  chips,
  pick,
  picked,
  search,
}: {
  chips: ChipRow[];
  pick: (group: string, value: string | null) => void;
  picked: number; // 有幾排選了「全部」以外的。搜尋不算
  search?: Search;
}): ReactNode {
  // 手機才用得到：各排收著或展開。電腦版一直看得到。
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.filters}>
      {search === undefined ? null : (
        <div className={styles.group}>
          <span className={styles.name} aria-hidden="true">
            搜尋
          </span>
          <TextInput
            type="search"
            className={styles.search}
            classNames={{ input: styles.input }}
            aria-label={search.label}
            placeholder={search.placeholder}
            value={search.value}
            onChange={(e) => search.onChange(e.currentTarget.value)}
          />
        </div>
      )}
      <UnstyledButton
        type="button"
        className={styles.toggle}
        aria-expanded={open}
        data-on={picked > 0 || undefined}
        onClick={() => setOpen(!open)}
      >
        {picked > 0 ? `篩選 ${picked}` : "篩選"}
      </UnstyledButton>
      <div className={styles.groups} data-open={open || undefined}>
        {chips.map((row) => (
          <div key={row.name} role="group" aria-label={row.name} className={styles.group}>
            <span className={styles.name} aria-hidden="true">
              {row.name}
            </span>
            <div className={styles.chips}>
              {row.chips.map((chip) => (
                <UnstyledButton
                  key={chip.label}
                  type="button"
                  className={styles.chip}
                  aria-pressed={chip.pressed}
                  disabled={chip.disabled}
                  onClick={() => pick(row.name, chip.value)}
                >
                  {`${chip.label} ${chip.count}`}
                </UnstyledButton>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function FilterResult({
  active,
  matched,
  total,
  clear,
}: {
  active: boolean;
  matched: number;
  total: number;
  clear: () => void;
}): ReactNode {
  if (matched > 0 && !active) return null;
  const button = (
    <UnstyledButton type="button" className={styles.clear} onClick={clear}>
      清除篩選
    </UnstyledButton>
  );
  return matched === 0 ? (
    <div className={styles.none} role="status">
      沒有符合的{button}
    </div>
  ) : (
    <div className={styles.sum} role="status">
      <span>
        符合 {matched} 個，共 {total} 個
      </span>
      {button}
    </div>
  );
}
