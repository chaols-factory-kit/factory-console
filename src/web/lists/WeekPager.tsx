import { UnstyledButton } from "@mantine/core";
import type { ReactNode } from "react";
import classes from "./lists.module.css";
import { dateText } from "./time.ts";
import type { Pager } from "./weeks.ts";

// 換頁：較新一週、這一週的起訖與筆數、較舊一週。中間是字，不能按。
export function WeekPager({ pager, unit, onPick }: { pager: Pager; unit: "筆" | "筆子任務" | "則"; onPick: (week: number) => void }): ReactNode {
  const button = (text: string, week: number | null): ReactNode => (
    <UnstyledButton type="button" className={classes.control} disabled={week === null} onClick={() => week !== null && onPick(week)}>
      {text}
    </UnstyledButton>
  );
  return (
    <nav className={classes.pager} aria-label="翻週">
      {button("‹ 較新一週", pager.newer)}
      <span className={classes.week}>
        {dateText(pager.from)} – {dateText(pager.to)}　{pager.count} {unit}
      </span>
      {button("較舊一週 ›", pager.older)}
    </nav>
  );
}
