import type { HTMLAttributes, ReactNode, RefObject } from "react";

// 中間欄的閱讀範圍：目錄在這個容器裡找標題。容器本身就是中間欄的 tabpanel。
export function ReadingScope({
  scopeRef,
  children,
  ...rest
}: { scopeRef: RefObject<HTMLDivElement | null>; children: ReactNode } & HTMLAttributes<HTMLDivElement>): ReactNode {
  return (
    <div ref={scopeRef} data-reading-scope="" {...rest}>
      {children}
    </div>
  );
}
