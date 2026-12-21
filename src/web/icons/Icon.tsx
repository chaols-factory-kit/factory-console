import type { IconComponent } from "./index.ts";

interface Props {
  of: IconComponent;
  size?: number | string;
  // 有值：圖示單獨傳達意思，帶文字替代。沒有：裝飾用。
  label?: string;
}

export function Icon({ of: Glyph, size = 16, label }: Props) {
  const a11y = label ? { role: "img", "aria-label": label } : { "aria-hidden": true };
  return <Glyph width={size} height={size} stroke={2} {...a11y} />;
}
