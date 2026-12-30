import type { ReactNode } from "react";

// ∞。路徑照 docs/design/outer-loop-entry/mock.html。
const PATH = "M12 12c-2-2.700-3.800-4.500-6-4.500a4.500 4.500 0 0 0 0 9c2.200 0 4-1.800 6-4.500s3.800-4.500 6-4.500a4.500 4.500 0 0 1 0 9c-2.200 0-4-1.800-6-4.500z";

// running：淡色的底線加一段沿路徑跑的線。怎麼跑寫在用它的樣式檔。
export function InfinityMark({ running }: { running: boolean }): ReactNode {
  return (
    <svg
      viewBox="0 0 24 24"
      width={22}
      height={22}
      fill="none"
      stroke="currentColor"
      strokeWidth={2.2}
      strokeLinecap="round"
      aria-hidden="true"
      {...(running ? { "data-running": "true" } : {})}
    >
      {running ? <path data-part="base" d={PATH} /> : null}
      <path data-part="move" pathLength={60} d={PATH} />
    </svg>
  );
}
