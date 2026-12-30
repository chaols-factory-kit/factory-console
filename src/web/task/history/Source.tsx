import { Badge, CopyButton, Group, UnstyledButton } from "@mantine/core";
import type { ReactNode } from "react";
import type { HistoryRef } from "../../../shared/history.ts";
import css from "./history.module.css";

// 只拼 sed。行號清單不是純數字（或是空的）就不拼。路徑有空白等字元才加單引號。
export function sedCommand(lines: readonly unknown[], path: string): string | null {
  if (lines.length === 0) return null;
  if (!lines.every((n) => typeof n === "number" && Number.isSafeInteger(n) && n >= 1)) return null;
  const quoted = /^[\w@%+=:,./-]+$/.test(path) ? path : `'${path.replace(/'/g, `'\\''`)}'`;
  return `sed -n '${lines.map((n) => `${String(n)}p`).join(";")}' ${quoted}`;
}

// 連結的字：看 href 指到哪一種。
export function githubLabel(href: string): string {
  if (/#issuecomment-\d+/.test(href)) return "留言";
  if (/\/actions\/|\/pull\/\d+\/checks/.test(href)) return "CI";
  if (/\/commits?\/[0-9a-f]+/i.test(href)) return "commit";
  if (/\/pull\/\d+/.test(href)) return "PR";
  if (/\/(blob|tree)\//.test(href)) return "測試檔";
  return "任務";
}

// 只放 http(s) 的連結，其他一律不畫成連結。
function safeHref(href: string): boolean {
  return /^https?:\/\//.test(href);
}

// 出處。github 是文字連結，新分頁開；local 黃色「本機紀錄」加行號與複製；none 什麼都不畫。
// runsDir 是 server 回的 .factory/runs/ 絕對路徑；沒有就沒有複製鈕。
// mobile：local 只寫標籤與行號。指令要在筆電的終端機跑，手機上用不到。
export function Source({ source, runsDir, mobile = false }: { source: HistoryRef; runsDir: string | undefined; mobile?: boolean }): ReactNode {
  if (source.kind === "github" && safeHref(source.href)) {
    return (
      <a href={source.href} target="_blank" rel="noopener noreferrer" className={`${css.srcLink} text-link`} data-source-kind="github">
        {githubLabel(source.href)}
      </a>
    );
  }
  if (source.kind !== "local") return null;
  const path = runsDir === undefined ? null : `${runsDir.replace(/\/+$/, "")}/${source.file}`;
  const cmd = path === null || mobile ? null : sedCommand(source.lines, path);
  const lineText = source.lines.every((n) => typeof n === "number") ? `第 ${source.lines.join("、")} 行` : "";
  return (
    <Group gap={6} wrap="nowrap" className={css.src} data-source-kind="local">
      <Badge color="yellow" variant="light" component="span">本機紀錄</Badge>
      {lineText !== "" ? <span className={css.srcNote}>{lineText}</span> : null}
      {cmd !== null ? (
        <CopyButton value={cmd}>
          {({ copied, copy }) => (
            <UnstyledButton className={css.chip} onClick={copy} data-source-copy={cmd}>
              {copied ? "已複製" : "複製"}
            </UnstyledButton>
          )}
        </CopyButton>
      ) : null}
    </Group>
  );
}
