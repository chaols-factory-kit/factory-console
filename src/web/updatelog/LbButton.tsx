// 光箱裡唯一的圖示按鈕。見 specs/lightbox-rework/design.md 6.1。
// 一句字同時當 aria-label 與提示；手機不掛提示。

import { Tooltip, UnstyledButton } from "@mantine/core";
import { type ReactNode, useContext } from "react";
import { Icon } from "../icons/Icon.tsx";
import type { IconComponent } from "../icons/index.ts";
import { useIsMobile } from "../useIsMobile.ts";
import css from "./LbButton.module.css";
import { PhoneLightbox } from "./phoneLightbox.ts";

// 光箱的 z-index 是 1000，提示要蓋得過它。
const TIP_Z = 1100;

export function LbButton({
  icon,
  label,
  onClick,
  disabled,
  pressed,
  className,
  side,
}: {
  icon: IconComponent;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  pressed?: boolean;
  /** 在版面上的位置 */
  className?: string;
  /** 換張：佔滿圖旁邊那一整欄，提示往圖那一邊出 */
  side?: "left" | "right";
}): ReactNode {
  const mobile = useIsMobile();
  // 手機橫拿時控制台可能是電腦版，光箱照樣是手機版
  const phoneBox = useContext(PhoneLightbox);
  // 停用的按鈕收不到滑鼠事件，提示掛在外面這一層。
  const button = (
    <span className={[css.wrap, side !== undefined ? css.fill : undefined, className].filter(Boolean).join(" ")}>
      <UnstyledButton type="button" className={css.btn} aria-label={label} aria-pressed={pressed} disabled={disabled} onClick={onClick}>
        <Icon of={icon} size={side !== undefined ? 30 : 21} />
      </UnstyledButton>
    </span>
  );
  if (mobile || phoneBox) return button;
  return (
    <Tooltip label={label} zIndex={TIP_Z} color="gray.2" c="dark.8" position={side === "left" ? "right" : side === "right" ? "left" : "top"}>
      {button}
    </Tooltip>
  );
}
