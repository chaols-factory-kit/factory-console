import { Button } from "@mantine/core";
import type { ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import { External } from "../icons/index.ts";

// 驗證站、審查站文章上面那一列：右邊「看 diff」連到 GitHub 的 files 頁。
// 右欄已經有的不重複；兩個以上的 PR 才在左邊寫編號。（specs/pr-row/design.md 第 6 節 B2）

export function PrLine({ pull, repo, showNumber }: { pull: number; repo: string; showNumber: boolean }): ReactNode {
  return (
    <div className="pr-line" data-block="pr-line">
      {showNumber ? <span>PR #{pull}</span> : null}
      <Button
        component="a"
        variant="default"
        size="xs"
        className="pr-line-diff"
        rightSection={<Icon of={External} size={13} />}
        href={`https://github.com/${repo}/pull/${pull}/files`}
        target="_blank"
        rel="noreferrer noopener"
      >
        看 diff
      </Button>
    </div>
  );
}
