import type { ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import type { IconComponent } from "../icons/index.ts";

interface Props {
  icon: IconComponent;
  children: ReactNode;
}

// 帶圖示的標籤：圓角框、底色、圖示在字前面。字大小與行高跟著外面，不撐高行距。
export function Chip({ icon, children }: Props) {
  return (
    <span className="chip">
      <Icon of={icon} size="1em" />
      <span className="chip-text">{children}</span>
    </span>
  );
}
