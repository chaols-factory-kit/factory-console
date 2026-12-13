import type { ReactNode } from "react";
import type { Box } from "../../shared/model.ts";
import { Icon } from "./Icon.tsx";
import { BoxIcon } from "./index.ts";

interface Props {
  box: Box;
  // 站名後面接的字，例如「站」「（現在）」。省略時只印框名。
  children?: ReactNode;
}

// 圖示加站名，同一行。圖示是裝飾，站名的字照舊被讀。
export function StationName({ box, children }: Props) {
  const glyph = BoxIcon[box];
  return (
    <span className="station-name">
      {glyph ? <Icon of={glyph} /> : null}
      <span className="station-name-text">
        {box}
        {children}
      </span>
    </span>
  );
}
