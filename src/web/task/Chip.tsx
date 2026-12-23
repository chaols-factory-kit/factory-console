import type { ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import type { IconComponent } from "../icons/index.ts";
import type { ChipKind } from "./chipKind.ts";

interface Props {
  icon: IconComponent;
  kind: ChipKind;
  children: ReactNode;
}

// 帶圖示的標籤：圓角框、底色、圖示在字前面。字大小與行高跟著外面，不撐高行距。
// 顏色照種類（data-kind），圖示用 currentColor 跟字同色。
export function Chip({ icon, kind, children }: Props) {
  return (
    <span className="chip" data-kind={kind}>
      <Icon of={icon} size="1em" />
      <span className="chip-text">{children}</span>
    </span>
  );
}
