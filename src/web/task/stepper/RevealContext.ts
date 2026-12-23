import { createContext, useContext } from "react";

// 任務頁要中欄展開並標示的那一步（右欄點一筆決定）。Stepper 沒收到 reveal 屬性時讀它，
// 這樣七站各自的 Stepper 不用一路傳屬性。沒有人提供就是 null。
export const RevealContext = createContext<string | null>(null);

export function useReveal(): string | null {
  return useContext(RevealContext);
}
