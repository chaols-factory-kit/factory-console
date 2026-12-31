import { Checkbox, UnstyledButton } from "@mantine/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import classes from "./lists.module.css";

// 一排多選下拉加「清除全部」。勾了什麼由各頁記，這裡只記哪一個下拉開著。

export interface FilterMenu {
  key: string;
  name: string;
  // count 是 null：筆數還不知道，不寫
  options: { key: string; label: string; count: number | null }[];
  selected: string[];
}

interface Props {
  menus: FilterMenu[];
  // 有搜尋字或任何勾選
  active: boolean;
  onToggle: (menu: string, option: string) => void;
  onClear: (menu: string) => void;
  onClearAll: () => void;
}

export function FilterBar({ menus, active, onToggle, onClear, onClearAll }: Props): ReactNode {
  // 一次只開一個。
  const [open, setOpen] = useState<string | null>(null);
  const group = useRef<HTMLDivElement>(null);

  // 按下拉與它的按鈕以外的地方就關。
  useEffect(() => {
    if (open === null) return;
    const onDown = (e: Event): void => {
      if (e.target instanceof Node && group.current?.contains(e.target)) return;
      setOpen(null);
    };
    document.addEventListener("pointerdown", onDown);
    return () => document.removeEventListener("pointerdown", onDown);
  }, [open]);

  return (
    <div className={classes.filters}>
      <div className={classes.group} ref={group}>
        {menus.map((menu) => {
          const labels = menu.options.filter((o) => menu.selected.includes(o.key)).map((o) => o.label);
          const shown = open === menu.key;
          return [
            <UnstyledButton
              key={menu.key}
              type="button"
              className={`${classes.control} ${classes.menu}`}
              aria-haspopup="true"
              aria-expanded={shown}
              onClick={() => setOpen(shown ? null : menu.key)}
            >
              {menu.name}
              {labels.length > 0 ? <em className={classes.picked}>{labels.join("、")}</em> : null}
            </UnstyledButton>,
            shown ? (
              <div key={`${menu.key}-pop`} className={classes.pop} role="group" aria-label={menu.name}>
                {menu.options.map((o) => (
                  <Checkbox
                    key={o.key}
                    classNames={{ root: classes.option, body: classes.body, labelWrapper: classes.labelWrapper, label: classes.label }}
                    label={
                      <>
                        <span>{o.label}</span>
                        {o.count === null ? null : <i className={classes.count}>{o.count}</i>}
                      </>
                    }
                    checked={menu.selected.includes(o.key)}
                    onChange={() => onToggle(menu.key, o.key)}
                  />
                ))}
                <UnstyledButton type="button" className={classes.clear} onClick={() => onClear(menu.key)}>
                  清除
                </UnstyledButton>
              </div>
            ) : null,
          ];
        })}
      </div>
      {active ? (
        <UnstyledButton type="button" className={classes.control} onClick={onClearAll}>
          清除全部
        </UnstyledButton>
      ) : null}
    </div>
  );
}
