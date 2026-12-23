import { createContext, useContext } from "react";

// 動作成功之後只重抓這一筆。App 提供；沒有提供者（單獨渲染的元件）就什麼都不做。
export type RefreshTask = (number: number) => Promise<void>;

const none: RefreshTask = () => Promise.resolve();

export const RefreshTaskContext = createContext<RefreshTask>(none);

export function useRefreshTask(): RefreshTask {
  return useContext(RefreshTaskContext);
}
