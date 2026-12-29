import { Code, Tooltip, UnstyledButton } from "@mantine/core";
import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { Console } from "../../shared/model.ts";
import { Icon } from "../icons/Icon.tsx";
import { External } from "../icons/index.ts";
import { Removed } from "../showcase/Removed.tsx";
import { SHOWCASE } from "../showcase/flag.ts";
import { hasNewVersion, type VersionState } from "../version/useVersion.ts";
import { versionLabel } from "../version/versionLabel.ts";
import type { UsageState } from "../usage/useUsage.ts";
import { ProductAvatar } from "../avatar/ProductAvatar.tsx";
import { AVATAR_DOT_LABEL, anyLost, avatarDot, type AvatarDot } from "../avatar/avatarDot.ts";
import dotStyles from "../avatar/avatarDot.module.css";
import { useMachinesContext } from "../machines/MachinesContext.tsx";
import { UsageMenuSection } from "./UsageMenuSection.tsx";

export const NO_DATA = "還沒有資料";

const DOT_CLASS: Record<AvatarDot, string> = {
  credential: "",
  lost: dotStyles["lost"] ?? "",
  new: "repo-chip-dot-new product-avatar-dot-new",
};

const NO_USAGE: UsageState = { usage: null, stale: false };

const NO_VERSION: VersionState = { loaded: null, current: null };
const reloadPage = (): void => window.location.reload();

// 單行截斷的文字：title 與 Tooltip 都給全文。
function Clip({ className, text }: { className: string; text: string }): ReactNode {
  return (
    <Tooltip label={text}>
      <p className={`repo-popover-clip ${className}`} title={text}>
        {text}
      </p>
    </Tooltip>
  );
}

// repo 收成一顆圓形縮寫按鈕（與鈴鐺同大）。點了才開 360px 選單：頂端身分、憑證、新版本、版本。
// 選單不放會送出事件的按鈕：重新整理只重載分頁。
// Console.repo 是空字串視同沒資料，和 info === null 同一條路。
export function RepoChip({
  info,
  version = NO_VERSION,
  onReload = reloadPage,
  usage = NO_USAGE,
  onOpenChange,
}: {
  info: Console | null;
  version?: VersionState | undefined;
  onReload?: (() => void) | undefined;
  usage?: UsageState | undefined;
  // 選單開關回報給外層：用量只在開著時讀。
  onOpenChange?: ((open: boolean) => void) | undefined;
}): ReactNode {
  const [open, setOpen] = useState(false);
  const machines = useMachinesContext();
  const root = useRef<HTMLSpanElement>(null);
  const popId = useId();
  const data = info !== null && info.repo !== "" ? info : null;
  const shown = data !== null && open;

  // 沒資料就把開關狀態收回去，資料回來時不會自己彈開。
  useEffect(() => {
    if (data === null) setOpen(false);
  }, [data === null]);

  // 實際看得到的開關（含沒資料強制收起）回報給外層。
  useEffect(() => {
    onOpenChange?.(shown);
  }, [shown]);

  useEffect(() => {
    if (!shown) return;
    const outside = (e: Event): void => {
      if (root.current !== null && e.target instanceof Node && !root.current.contains(e.target)) setOpen(false);
    };
    const esc = (e: KeyboardEvent): void => {
      if (e.key === "Escape") setOpen(false);
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", esc);
    };
  }, [shown]);

  if (data === null) {
    return (
      <span className="repo-chip" data-top="repo-slot" ref={root}>
        <UnstyledButton type="button" className="repo-chip-button repo-chip-empty round-btn" data-top="repo" disabled />
      </span>
    );
  }

  const slash = data.repo.indexOf("/");
  const account = slash === -1 ? "" : data.repo.slice(0, slash);
  const name = slash === -1 ? data.repo : data.repo.slice(slash + 1);
  const isNew = hasNewVersion(version);
  const cur = version.current;

  // 三個點同一個位置，只畫一個。優先順序在 avatarDot。
  const kind = avatarDot({ hasCredential: data.has_credential, lost: anyLost(machines), newVersion: isNew });
  const dot: ReactNode =
    kind === null ? null : <span className={`repo-chip-dot product-avatar-dot ${DOT_CLASS[kind]}`} role="img" aria-label={AVATAR_DOT_LABEL[kind]} />;

  let versionRow: ReactNode;
  const tab = version.loaded;
  if (tab !== null && tab.commit !== null) {
    versionRow = (
      <Tooltip label={tab.commit.slice(0, 7)}>
        <a className="repo-popover-version text-link" href={tab.url} target="_blank" rel="noopener noreferrer" title={tab.commit.slice(0, 7)}>
          版本 <Code>{versionLabel(tab.merged_at)}</Code>
        </a>
      </Tooltip>
    );
  } else if (SHOWCASE) {
    versionRow = (
      <span className="repo-popover-version">
        版本 <Removed />
      </span>
    );
  } else {
    versionRow = <span className="repo-popover-version">版本未知</span>;
  }

  return (
    <span className="repo-chip" data-top="repo-slot" ref={root}>
      <UnstyledButton
        type="button"
        className="repo-chip-button round-btn"
        data-top="repo"
        aria-label={data.repo}
        aria-expanded={open}
        aria-controls={popId}
        onClick={() => setOpen((o) => !o)}
      >
        <ProductAvatar repo={data.repo} size={36} ring={2.5} gap={1.5} fontSize={13} />
        {dot}
      </UnstyledButton>
      {open ? (
        <div className="repo-popover" id={popId} role="group" aria-label="repo 資訊">
          <div className="repo-popover-head">
            <span className="repo-popover-avatar" aria-hidden="true">
              <ProductAvatar repo={data.repo} size={40} ring={2.5} gap={1.5} fontSize={14} />
            </span>
            <div className="repo-popover-id">
              <div className="repo-popover-title">
                <Clip className="repo-popover-repo" text={name} />
                <a
                  className="repo-popover-link"
                  href={`https://github.com/${data.repo}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  aria-label={`在 GitHub 開 ${data.repo}`}
                >
                  <Icon of={External} />
                </a>
              </div>
              <Clip className="repo-popover-account" text={account} />
            </div>
          </div>
          {!data.has_credential ? (
            <div className="repo-popover-credential" data-top="credential">
              <p>GitHub 未登入</p>
              <p>
                <Code>gh auth login</Code>
              </p>
            </div>
          ) : null}
          {isNew && cur !== null && cur.commit !== null ? (
            <div className="repo-popover-new" data-top="new-version">
              <span>
                新版本 <Code>{versionLabel(cur.merged_at)}</Code>
              </span>
              <UnstyledButton type="button" className="repo-popover-reload" onClick={onReload}>
                重新整理
              </UnstyledButton>
            </div>
          ) : null}
          <UsageMenuSection state={usage} />
          <div className="repo-popover-foot">{versionRow}</div>
        </div>
      ) : null}
    </span>
  );
}
