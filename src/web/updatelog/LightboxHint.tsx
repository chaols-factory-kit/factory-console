// 光箱裡圖上方的一條提示。見 specs/lightbox-rework/design.md 6.4。

import type { ReactNode } from "react";
import css from "./LightboxHint.module.css";

export function LightboxHint({ text }: { text: string }): ReactNode {
  return (
    <div className={css.hint} role="status">
      {text}
    </div>
  );
}
