import type { ReactNode } from "react";

// 手機的動作頁外殼：最上面一行返回「更多」，內容區由呼叫的人放。
export function MobileActionPage({ children }: { children?: ReactNode }): ReactNode {
  return (
    <section className="m-action">
      <a className="m-back" href="#/m/more">
        ‹ 更多
      </a>
      {children}
    </section>
  );
}
