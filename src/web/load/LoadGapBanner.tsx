import { UnstyledButton } from "@mantine/core";
import { useState, type ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import { Collapsed, Warn } from "../icons/index.ts";
import type { LoadGap } from "./gaps.ts";

// 首頁最上面的標示。預設收起，展開只是顯示：不送請求，沒有別的按鈕。
// 展開狀態只在這個元件裡，不進網址、不存任何地方。見 specs/home-load-failed/design.md 6.1。
export function LoadGapBanner({ gaps }: { gaps: LoadGap[] }): ReactNode {
  const [open, setOpen] = useState(false);
  if (gaps.length === 0) return null;
  return (
    <div className="load-gap banner banner-medium" role="region" aria-label="資料沒讀到">
      <UnstyledButton type="button" className="load-gap-toggle" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        <Icon of={Warn} />
        <span className="banner-text">
          <span className="banner-main">{`有 ${gaps.length} 類資料沒讀到`}</span>
          <span className="banner-sub">{gaps.map((g) => g.name).join("、")}</span>
        </span>
        <span className="chev" data-open={open}>
          <Icon of={Collapsed} size={14} />
        </span>
      </UnstyledButton>
      {open ? (
        <div className="load-gap-list">
          {gaps.map((g) => (
            <div className="load-gap-row" key={g.key} data-gap={g.key}>
              <span className="gap-k">{g.name}</span>
              <span className="gap-why">{g.reason}</span>
              <span className="gap-eff">{g.effect}</span>
            </div>
          ))}
        </div>
      ) : null}
    </div>
  );
}
