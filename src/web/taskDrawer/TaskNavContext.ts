import { createContext, useContext } from "react";

// 任務頁要「換站、換回跟隨、換輪」時的出口。
// 預設寫網址（整頁）；抽屜裡由 DrawerTask 提供另一個值，寫抽屜自己的狀態，不動底下那一頁的網址。
export interface TaskNav {
  // push 為真是加一筆歷史（原本寫 location.hash 的地方），否則取代目前這一筆。
  go(hash: string, opts?: { push?: boolean }): void;
  inDrawer: boolean;
}

export const DEFAULT_TASK_NAV: TaskNav = {
  go: (hash, opts) => {
    if (opts?.push === true) window.location.hash = hash.slice(1);
    else window.location.replace(hash);
  },
  inDrawer: false,
};

export const TaskNavContext = createContext<TaskNav>(DEFAULT_TASK_NAV);

export function useTaskNav(): TaskNav {
  return useContext(TaskNavContext);
}
