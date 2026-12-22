import type { ReactNode } from "react";
import { HelpButton } from "../help/HelpButton.tsx";

// 每一個標題都是主標題加副標題。主標題只放名字，數量、說明、狀態放副標題。
// title 與 sub 必填：不給型別檢查就不過。
// help 選填，沒給就不畫問號。給的話是區塊識別名稱（CONTEXT.md「區塊說明」的 #### 標題），必須是字面字串。
export function Heading({
  title,
  sub,
  help,
  order = 2,
}: {
  title: ReactNode;
  sub: ReactNode;
  help?: string;
  order?: 2 | 3 | 4;
}): ReactNode {
  const H = `h${order}` as "h2" | "h3" | "h4";
  return (
    <div className="heading">
      <div className="heading-row">
        <H className="heading-title">{title}</H>
        {help === undefined ? null : <HelpButton block={help} />}
      </div>
      <p className="heading-sub">{sub}</p>
    </div>
  );
}
