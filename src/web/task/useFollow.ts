import { useEffect, useRef, useState } from "react";
import type { RunAt } from "../../shared/run-position.ts";
import type { StationKey } from "../../shared/task-stations.ts";
import { useTaskNav } from "../taskDrawer/TaskNavContext.ts";
import { stepHref } from "./stepHref.ts";
import type { StepKey } from "./steps.ts";

// 跟隨與否不另存，由網址推：沒有站也沒有 run 段就是跟隨中。
// 只有兩份要記的，都是 ref：畫面上目前顯示的站（輸入框有字時凍住），與暫停那一刻的正在進行的站。
export type FollowMode = "on" | "paused" | "news" | "none";

export interface FollowInput {
  number: number;
  // 網址帶的站：null 沒帶，"unknown" 帶了但認不得。
  station: StepKey | "unknown" | null;
  run: number | "latest" | undefined;
  // 歷史頁開著：跟 run 一樣不算跟隨中。
  history?: boolean;
  // 網址帶位置（定位畫面）：也不算跟隨中。
  at?: RunAt;
  // 正在進行的站。主任務拆完在等子任務時是「子任務」。
  current: StationKey | "subtasks";
  // 這一頁有輸入框有字。
  filled: boolean;
  settled: boolean;
  // 任務已關掉（place === null）。
  closed: boolean;
  // 網址帶的站存在而且走得到。沒帶站時不看它。
  requestedOk: boolean;
}

export interface Follow {
  following: boolean;
  shown: StationKey | "subtasks";
  mode: FollowMode;
  newsStation: StationKey | "subtasks" | null;
  follow: () => void;
  pause: (key: StepKey) => void;
}

export function useFollow(input: FollowInput): Follow {
  const { number, station, run, current, filled, settled, closed, requestedOk } = input;
  const following = station === null && run === undefined && input.history !== true && input.at === undefined;

  const [, setTick] = useState(0);
  const shownRef = useRef(current);
  const anchorRef = useRef<FollowInput["current"] | null>(null);

  // 跟隨中而且沒字：跟上 current。有字就沿用上一次記下的。
  if (following && !filled) shownRef.current = current;
  // 跟隨中沒有暫停那一刻。暫停而且規格讀完了，第一次記下基準。
  if (following) anchorRef.current = null;
  else if (settled && anchorRef.current === null) anchorRef.current = current;

  const shown = shownRef.current;

  // 網址帶了走不到的站，而且讀完了：補成不帶站。沒讀完不補，哪一站走得到還會變。
  const unreachable = run === undefined && station !== null && !requestedOk;
  const go = useTaskNav().go;
  useEffect(() => {
    if (settled && unreachable) go(stepHref(number));
  }, [settled, unreachable, number, go]);

  let mode: FollowMode;
  if (closed) mode = "none";
  else if (following) mode = shown === current ? "on" : "news";
  else mode = anchorRef.current === null || anchorRef.current === current ? "paused" : "news";

  const follow = (): void => {
    shownRef.current = current;
    anchorRef.current = null;
    go(stepHref(number));
    // 跟隨中而輸入框有字時網址不變，不會有 hashchange；自己要求重畫，shown 才換過去。
    setTick((n) => n + 1);
  };
  const pause = (key: StepKey): void => {
    anchorRef.current = current;
    go(stepHref(number, key));
  };

  return { following, shown, mode, newsStation: mode === "news" ? current : null, follow, pause };
}
