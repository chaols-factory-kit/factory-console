import { Code, UnstyledButton } from "@mantine/core";
import type { ReactNode } from "react";
import { ThemeMenu } from "../nav/ThemeMenu.tsx";
import { preferDesktop } from "../useIsMobile.ts";
import { useUsageMenuContext } from "../usage/UsageMenuContext.tsx";
import { MobileUsageSection } from "./MobileUsageSection.tsx";
import { hasNewVersion } from "../version/useVersion.ts";
import { useVersionContext } from "../version/VersionContext.tsx";
import { versionLabel } from "../version/versionLabel.ts";

const reloadPage = (): void => window.location.reload();

// 更多頁：前情知識、亮暗切換（只寫本機偏好，不送請求）、電腦版、即時用量、版本，有新版本時多一列。
// 版本與用量由 App.tsx 持有，經各自的 Provider 傳下來。重新整理只重載分頁。
export function MobileMore({ onReload = reloadPage }: { onReload?: (() => void) | undefined }): ReactNode {
  const version = useVersionContext();
  const usage = useUsageMenuContext();
  const cur = version.current;
  const tab = version.loaded;
  const isNew = hasNewVersion(version);
  return (
    <section aria-label="更多" className="m-more" role="list">
      <div className="m-more-item" role="listitem">
        <a href="#/m/new-task">新任務</a>
      </div>
      <div className="m-more-item" role="listitem">
        <a href="#/m/dispatch">跑派工</a>
      </div>
      <div className="m-more-item" role="listitem">
        <a href="#/m/learn">前情知識</a>
      </div>
      <div className="m-more-item" role="listitem">
        <span>亮暗切換</span>
        <ThemeMenu />
      </div>
      <div className="m-more-item" role="listitem">
        <a href="#/" onClick={() => preferDesktop()}>
          電腦版
        </a>
      </div>
      <MobileUsageSection state={usage.state} />
      <div className="m-more-item" role="listitem">
        {tab !== null && tab.commit !== null ? (
          <a href={tab.url} target="_blank" rel="noopener noreferrer" title={tab.commit.slice(0, 7)}>
            版本 <Code>{versionLabel(tab.merged_at)}</Code>
          </a>
        ) : (
          <span>版本未知</span>
        )}
      </div>
      {isNew && cur !== null && cur.commit !== null ? (
        <div className="m-more-item" role="listitem">
          <span>
            新版本 <Code>{versionLabel(cur.merged_at)}</Code>
          </span>
          <UnstyledButton type="button" className="m-more-reload" onClick={onReload}>
            重新整理
          </UnstyledButton>
        </div>
      ) : null}
    </section>
  );
}
