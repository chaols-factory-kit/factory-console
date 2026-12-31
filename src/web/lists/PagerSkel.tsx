import type { ReactNode } from "react";
import { Skel } from "../skeleton/Skel.tsx";
import classes from "./lists.module.css";

// 換頁的占位塊。外框跟 WeekPager 同一個，讀完時清單開始的位置不動。
export function PagerSkel(): ReactNode {
  return (
    <div className={classes.pager}>
      <div className={classes.block}>
        <Skel w="100%" h="100%" />
      </div>
    </div>
  );
}
