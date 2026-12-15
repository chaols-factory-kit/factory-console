import { Button, Textarea } from "@mantine/core";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Console } from "../../shared/model.ts";
import type { RelationsState } from "../relations/useRelations.ts";
import type { VersionState } from "../version/useVersion.ts";
import { credentialPrompt } from "./credentialPrompt.ts";

const COPY = "複製給 agent";

// github 模式看 has_credential。seed 模式 has_credential 一律是 false，所以只看關係讀取的結果。
export function shouldShowCredentialBanner(info: Console, relations: RelationsState | undefined): boolean {
  if (info.source === "github" && !info.has_credential) return true;
  return relations?.phase === "loaded" && relations.status === "no-credential";
}

// 首頁最上面。不收起，全文一打開就在。狀態只有「已複製」計時與「複製失敗」旗標，不存。
export function CredentialBanner({
  info,
  version,
  relations,
}: {
  info: Console | null | undefined;
  version: VersionState | undefined;
  relations: RelationsState | undefined;
}): ReactNode {
  const [copied, setCopied] = useState(false);
  const [failed, setFailed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(
    () => () => {
      if (timer.current !== null) clearTimeout(timer.current);
    },
    [],
  );
  if (info === null || info === undefined || !shouldShowCredentialBanner(info, relations)) return null;

  const text = credentialPrompt({
    repo: info.repo,
    source: info.source,
    version: version?.current ?? null,
    startedAt: info.started_at,
  });
  const copy = async (): Promise<void> => {
    try {
      if (navigator.clipboard === undefined) throw new Error("no clipboard");
      await navigator.clipboard.writeText(text);
    } catch {
      setCopied(false);
      setFailed(true);
      return;
    }
    setFailed(false);
    setCopied(true);
    if (timer.current !== null) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="cred-banner banner banner-heavy" role="region" aria-label="沒有憑證">
      <div className="banner-main">⚠ 沒有憑證，大部分資料讀不到。先處理這個</div>
      <p className="banner-sub">
        憑證在控制台啟動時跑一次 <code>gh auth token</code> 拿。<b>修好之後要重啟控制台</b>，只重新整理頁面不會好。
      </p>
      <div className="cred-row">
        <Button size="xs" variant="default" onClick={() => void copy()}>
          {copied ? "已複製" : COPY}
        </Button>
        {failed ? <span>複製失敗，自己選取</span> : null}
      </div>
      {failed ? (
        <Textarea className="cred-text" readOnly rows={8} value={text} onFocus={(e) => e.currentTarget.select()} />
      ) : null}
    </div>
  );
}
