import { Code, UnstyledButton } from "@mantine/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import type { Console } from "../../shared/model.ts";
import { Icon } from "../icons/Icon.tsx";
import { Close, External } from "../icons/index.ts";
import { ProductAvatar } from "../avatar/ProductAvatar.tsx";
import { AVATAR_DOT_LABEL, anyLost, avatarDot, type AvatarDot } from "../avatar/avatarDot.ts";
import dotStyles from "../avatar/avatarDot.module.css";
import { useMachinesContext } from "../machines/MachinesContext.tsx";
import { useBackCloses } from "../overlayHistory.ts";
import { useUsageMenuContext } from "../usage/UsageMenuContext.tsx";
import { hasNewVersion } from "../version/useVersion.ts";
import { useVersionContext } from "../version/VersionContext.tsx";
import { versionLabel } from "../version/versionLabel.ts";
import { MobileUsageSection } from "./MobileUsageSection.tsx";

const reloadPage = (): void => window.location.reload();

const DOT_CLASS: Record<AvatarDot, string> = { credential: "", lost: dotStyles["lost"] ?? "", new: "m-avatar-dot-new" };

// 單行截斷的文字：title 給全文。
function Clip({ className, text }: { className: string; text: string }): ReactNode {
  return (
    <p className={`m-avatar-clip ${className}`} title={text}>
      {text}
    </p>
  );
}

// 蓋滿畫面的選單。只在開著時渲染，所以掛載就是開、卸載就是關。
function AvatarMenu({
  repo,
  hasCredential,
  onClose,
  onReload,
}: {
  repo: string;
  hasCredential: boolean;
  onClose: () => void;
  onReload: () => void;
}): ReactNode {
  const version = useVersionContext();
  const usage = useUsageMenuContext();
  // 回上一頁關閉；叉叉、Escape 關閉時 hook 自己把多記的那一筆退掉。
  useBackCloses(true, onClose, true);
  useEffect(() => {
    const esc = (e: KeyboardEvent): void => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);

  const slash = repo.indexOf("/");
  const account = slash === -1 ? "" : repo.slice(0, slash);
  const name = slash === -1 ? repo : repo.slice(slash + 1);
  const isNew = hasNewVersion(version);
  const cur = version.current;
  const tab = version.loaded;

  return createPortal(
    <div className="m-avatar-menu" role="dialog" aria-modal="true" aria-label="repo 資訊">
      <div className="m-avatar-head">
        <span className="m-avatar-initials" aria-hidden="true">
          <ProductAvatar repo={repo} size={40} ring={2.5} gap={1.5} fontSize={14} />
        </span>
        <div className="m-avatar-id">
          <div className="m-avatar-title">
            <Clip className="m-avatar-repo" text={name} />
            <a
              className="m-avatar-link"
              href={`https://github.com/${repo}`}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`在 GitHub 開 ${repo}`}
            >
              <Icon of={External} />
            </a>
          </div>
          <Clip className="m-avatar-account" text={account} />
        </div>
        <UnstyledButton type="button" className="m-avatar-close" aria-label="關閉" onClick={onClose}>
          <Icon of={Close} />
        </UnstyledButton>
      </div>
      <div className="m-avatar-body">
        {!hasCredential ? (
          <div className="m-avatar-credential" data-top="credential">
            <p>GitHub 未登入</p>
            <p>
              <Code>gh auth login</Code>
            </p>
          </div>
        ) : null}
        {isNew && cur !== null && cur.commit !== null ? (
          <div className="m-avatar-new" data-top="new-version">
            <span>
              新版本 <Code>{versionLabel(cur.merged_at)}</Code>
            </span>
            <UnstyledButton type="button" className="m-avatar-reload" onClick={onReload}>
              重新整理
            </UnstyledButton>
          </div>
        ) : null}
        <MobileUsageSection state={usage.state} />
        <div className="m-avatar-foot">
          {tab !== null && tab.commit !== null ? (
            <a href={tab.url} target="_blank" rel="noopener noreferrer" title={tab.commit.slice(0, 7)}>
              版本 <Code>{versionLabel(tab.merged_at)}</Code>
            </a>
          ) : (
            <span>版本未知</span>
          )}
        </div>
      </div>
    </div>,
    document.body,
  );
}

// 手機頂端的頭像：點了開蓋滿畫面的選單，內容與電腦版 repo 選單一致。
// info 是 null 或 repo 是空字串：停用的灰圓。選單不放會送出事件的按鈕，重新整理只重載分頁。
export function MobileAvatar({
  info,
  onReload = reloadPage,
}: {
  info: Console | null;
  onReload?: (() => void) | undefined;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const version = useVersionContext();
  const machines = useMachinesContext();
  const { onOpenChange } = useUsageMenuContext();
  const report = useRef(onOpenChange);
  report.current = onOpenChange;
  const data = info !== null && info.repo !== "" ? info : null;
  const shown = data !== null && open;

  // 沒資料就把開關收回去，資料回來時不會自己彈開。
  useEffect(() => {
    if (data === null) setOpen(false);
  }, [data === null]);

  // 實際看得到的開關回報給 App：用量只在開著時讀。卸載時回報 false。
  useEffect(() => {
    report.current(shown);
    return () => {
      if (shown) report.current(false);
    };
  }, [shown]);

  if (data === null) {
    return (
      <UnstyledButton type="button" className="m-avatar m-avatar-empty" aria-label="repo 資訊" disabled>
        <ProductAvatar repo="" size={32} ring={2} gap={1} fontSize={13} />
      </UnstyledButton>
    );
  }

  const kind = avatarDot({ hasCredential: data.has_credential, lost: anyLost(machines), newVersion: hasNewVersion(version) });
  const dot: ReactNode = kind === null ? null : <span className={`m-avatar-dot ${DOT_CLASS[kind]}`} role="img" aria-label={AVATAR_DOT_LABEL[kind]} />;

  return (
    <>
      <UnstyledButton
        type="button"
        className="m-avatar"
        aria-label={data.repo}
        aria-haspopup="dialog"
        aria-expanded={shown}
        onClick={() => setOpen(true)}
      >
        <ProductAvatar repo={data.repo} size={32} ring={2} gap={1} fontSize={13} />
        {dot}
      </UnstyledButton>
      {shown ? <AvatarMenu repo={data.repo} hasCredential={data.has_credential} onClose={() => setOpen(false)} onReload={onReload} /> : null}
    </>
  );
}
