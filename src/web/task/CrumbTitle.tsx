import type { ReactNode } from "react";
import { Icon } from "../icons/Icon.tsx";
import { GitHub } from "../icons/index.ts";
import { useSubtask } from "../relations/SubtaskContext.tsx";

const desktopHref = (n: number): string => `#/task/${n}`;

// 標題列：`[主任務編號] 主任務標題 / [編號] 標題`，GitHub 圖示在右邊。
// 不是子任務、關係讀不到、主任務不在清單時，沒有斜線與主任務段。標題一律當文字節點放。
export function CrumbTitle({
  number,
  title,
  github,
  hrefOf = desktopHref,
}: {
  number: number;
  title: string;
  github?: { href: string };
  hrefOf?: (n: number) => string;
}): ReactNode {
  const view = useSubtask({ number, title });
  const of = view.of;
  return (
    <span className="crumb">
      <span className="crumb-text">
        {of === null ? null : (
          <>
            <a
              className="crumb-parent"
              href={hrefOf(of.number)}
              title={of.title === null ? `#${of.number}` : `#${of.number} ${of.title}`}
            >
              <span className="crumb-num crumb-num-parent">{of.number}</span>
              {of.title === null ? null : <span className="crumb-parent-title">{of.title}</span>}
            </a>
            <span className="crumb-sep" aria-hidden="true">
              /
            </span>
          </>
        )}
        <span className="crumb-self" title={view.full}>
          <span className="crumb-num crumb-num-self">{number}</span>
          <span className="crumb-self-title">{view.shown}</span>
        </span>
      </span>
      {github === undefined ? null : (
        <a
          className="crumb-gh"
          href={github.href}
          target="_blank"
          rel="noreferrer"
          data-part="github"
          title="在 GitHub 開啟"
          aria-label="在 GitHub 開啟"
        >
          <Icon of={GitHub} />
        </a>
      )}
    </span>
  );
}
