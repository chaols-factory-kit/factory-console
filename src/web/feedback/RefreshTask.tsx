import { createContext, useContext } from "react";

// 動作成功之後只重抓這一筆。App 提供；沒有提供者（單獨渲染的元件）就什麼都不做。
// now：讀回來立刻蓋上。手機決定頁平常會先扣住不蓋，被擋下的那一次要馬上換掉畫面。
export type RefreshTask = (number: number, opts?: { now?: boolean }) => Promise<void>;

const none: RefreshTask = () => Promise.resolve();

export const RefreshTaskContext = createContext<RefreshTask>(none);

export function useRefreshTask(): RefreshTask {
  return useContext(RefreshTaskContext);
}
