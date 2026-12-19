import type { ReactNode } from "react";
import { formatTime } from "../time.ts";

// 一行標頭：PR 編號、版本、時間，右邊「看 diff」連到 GitHub 的 files 頁。
// （specs/task-middle-column/design.md 6.1）

export function PrLine({
  pull,
  version,
  at,
  repo,
  showDiff,
}: {
  pull: number;
  version?: string;
  at?: string;
  repo: string;
  showDiff: boolean;
}): ReactNode {
  return (
    <div className="pr-line" data-block="pr-line">
      <span>PR #{pull}</span>
      {version === undefined || version === "" ? null : <span>{version.slice(0, 7)}</span>}
      {at === undefined || at === "" ? null : <span>{formatTime(at)}</span>}
      {showDiff ? (
        <a className="pr-line-diff" href={`https://github.com/${repo}/pull/${pull}/files`} target="_blank" rel="noreferrer noopener">
          看 diff
        </a>
      ) : null}
    </div>
  );
}
