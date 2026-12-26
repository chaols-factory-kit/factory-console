// 分頁圖示的 SVG。形狀、顏色、字由呼叫端給，這裡只管畫。沒有 DOM、不連外部資源。
// 放在 icons/：手寫 SVG 只能在這裡（guard.test.ts）。
import type { ProductStyle } from "../avatar/productStyle.ts";

// 32 × 32 之內，與 styles.css 的 .product-avatar-s0 到 s3 同一個形。
const SHAPES: Record<ProductStyle["shape"], (fill: string) => string> = {
  0: (fill) => `<circle cx="16" cy="16" r="16" fill="${fill}"/>`,
  1: (fill) => `<rect width="32" height="32" rx="9" fill="${fill}"/>`,
  2: (fill) => `<polygon points="16,0 30.72,8 30.72,24 16,32 1.28,24 1.28,8" fill="${fill}"/>`,
  3: (fill) => `<path d="M16 0A16 16 0 0 1 32 16V32H16A16 16 0 0 1 16 0Z" fill="${fill}"/>`,
};

// 字拼進標記之前一定要跳脫，不然名稱會變成標記。
function escapeText(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
}

export function tabIconSvg({ base, shape, ink }: Pick<ProductStyle, "base" | "shape" | "ink">, text: string): string {
  const size = Array.from(text).length > 1 ? 14 : 18;
  return (
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32">' +
    SHAPES[shape](base) +
    `<text x="16" y="16" text-anchor="middle" dominant-baseline="central" font-family="sans-serif" font-weight="bold" font-size="${size}" fill="${ink}">` +
    `${escapeText(text)}</text></svg>`
  );
}
