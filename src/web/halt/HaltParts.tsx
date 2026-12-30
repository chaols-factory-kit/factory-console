import type { ReactNode } from "react";
import type { Part } from "./text.ts";

// 一段字裡的任務編號畫成連結。手機連手機任務頁。
export function HaltParts({ parts, mobile }: { parts: Part[]; mobile: boolean }): ReactNode {
  return parts.map((part, i) =>
    typeof part === "number" ? (
      <a key={i} href={`${mobile ? "#/m/task/" : "#/task/"}${part}`}>
        #{part}
      </a>
    ) : (
      part
    ),
  );
}
