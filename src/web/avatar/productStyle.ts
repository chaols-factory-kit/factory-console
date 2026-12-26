// 產品頭像的樣式：名稱進、樣式出。算法逐字照 docs/design/product-avatar/mock.html。
// 沒有 React、沒有 DOM、沒有時間，同名永遠同結果。改它所有產品的樣式都會變，
// productStyle.test.ts 用六個固定名稱守著。

export type ProductStyle = {
  base: string;
  shape: 0 | 1 | 2 | 3;
  ring: string;
  pattern: 0 | 1 | 2 | 3;
  ink: "#000" | "#fff";
  patternColor: string;
};

// FNV-1a 32 位元，吃 UTF-8 位元組，最後混一次。
export function hashName(s: string): number {
  let h = 2166136261;
  for (const c of new TextEncoder().encode(s)) h = Math.imul(h ^ c, 16777619);
  h ^= h >>> 16;
  h = Math.imul(h, 2246822507);
  h ^= h >>> 13;
  return h >>> 0;
}

function hsl(h: number, s: number, l: number): string {
  const f = (n: number): string => {
    const k = (n + h / 30) % 12;
    const v = Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1))));
    return v.toString(16).padStart(2, "0");
  };
  return "#" + f(0) + f(8) + f(4);
}

function lum(x: string): number {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(x.slice(i, i + 2), 16) / 255)
    .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return (r as number) * 0.2126 + (g as number) * 0.7152 + (b as number) * 0.0722;
}

function ink(x: string): "#000" | "#fff" {
  const l = lum(x);
  return 1.05 / (l + 0.05) >= (l + 0.05) / 0.05 ? "#fff" : "#000";
}

export function productStyle(name: string): ProductStyle {
  const h = hashName(name);
  const hue = h % 360;
  const base = hsl(hue, 0.65, 0.45);
  const text = ink(base);
  return {
    base,
    shape: ((h >>> 9) % 4) as ProductStyle["shape"],
    ring: hsl((hue + 90 + ((h >>> 12) % 181)) % 360, 0.7, 0.5),
    pattern: ((h >>> 21) % 4) as ProductStyle["pattern"],
    ink: text,
    patternColor: text === "#fff" ? "#0004" : "#fff7",
  };
}
