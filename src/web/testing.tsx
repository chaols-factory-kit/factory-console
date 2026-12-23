import type { ReactNode } from "react";
import { WithFeed } from "./feedback/WithFeed.tsx";
import { Providers } from "./Providers.tsx";

// 測試共用外殼：包住任一頁元件，跟 main.tsx 用同一個外殼。
export function TestShell(props: {
  children: ReactNode;
  forceColorScheme?: "light" | "dark";
}): ReactNode {
  return (
    <Providers forceColorScheme={props.forceColorScheme}>
      <WithFeed>{props.children}</WithFeed>
    </Providers>
  );
}
