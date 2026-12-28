import { createContext, useContext, useState } from "react";

// 廠主收起來的、本來會自動打開的路徑。任務頁那一層提供，離開這一筆就丟掉。
// （specs/design-preview-open/design.md 6.2）
export const DesignClosedContext = createContext<Set<string> | null>(null);

// 沒有 context 時回元件自己的一份。
export function useDesignClosed(): Set<string> {
  const provided = useContext(DesignClosedContext);
  const [own] = useState(() => new Set<string>());
  return provided ?? own;
}
