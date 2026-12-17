import type { ReactNode } from "react";
import { Skel } from "../skeleton/Skel.tsx";

// 手機整頁還沒讀到：標題一條膠囊、內容幾塊長方形。外層只有這一個 role="status"。
export function MobilePageSkel({ blocks = 3 }: { blocks?: number }): ReactNode {
  return (
    <div role="status" aria-label="讀取中">
      <Skel shape="pill" w="40%" h="1.2em" />
      {Array.from({ length: blocks }, (_, i) => (
        <Skel key={i} w="100%" h="4em" />
      ))}
    </div>
  );
}
