import { useMemo, type CSSProperties } from "react";
import { repoInitials } from "../nav/repoInitials.ts";
import { productStyle } from "./productStyle.ts";

export type ProductAvatarDot = "none" | "credential" | "new";

export type ProductAvatarProps = {
  repo: string;
  size: number;
  ring: number;
  gap: number;
  fontSize: number;
  dot?: ProductAvatarDot;
};

// Console.repo 最後一個 / 之後的名稱。沒有 / 就是整串。
export function productName(repo: string): string {
  return repo.slice(repo.lastIndexOf("/") + 1);
}

// 代表控制台正在看的那座工廠的產品。樣式只由名稱算出，不讀設定、不存。
export function ProductAvatar({ repo, size, ring, gap, fontSize, dot = "none" }: ProductAvatarProps) {
  const name = productName(repo);
  const style = useMemo(() => (name === "" ? null : productStyle(name)), [name]);
  const box: CSSProperties = { width: size, height: size };
  const dotEl =
    dot === "none" ? null : <b className={`product-avatar-dot product-avatar-dot-${dot}`} />;

  if (style === null) {
    return (
      <span className="product-avatar product-avatar-empty" style={box} aria-hidden="true">
        {dotEl}
      </span>
    );
  }

  return (
    <span className="product-avatar" style={box} aria-hidden="true">
      <i className={`product-avatar-ring product-avatar-s${style.shape}`} style={{ background: style.ring }} />
      <i className={`product-avatar-gap product-avatar-s${style.shape}`} style={{ inset: ring }} />
      <i
        className={`product-avatar-body product-avatar-s${style.shape} product-avatar-p${style.pattern}`}
        style={
          {
            inset: ring + gap,
            backgroundColor: style.base,
            color: style.ink,
            fontSize,
            "--p": style.patternColor,
          } as CSSProperties
        }
      >
        {repoInitials(name)}
      </i>
      {dotEl}
    </span>
  );
}
