import { useEffect, useState, type MouseEvent, type ReactNode } from "react";
import { UnstyledButton } from "@mantine/core";
import type { HistoryEntry, HistoryPart, HistorySource } from "../../../shared/history.ts";
import { fetchCiFailure } from "../../api.ts";
import { Text } from "../../Text.tsx";
import { formatClock } from "../../time.ts";
import { runHref } from "../stepHref.ts";
import css from "./history.module.css";
import { Source } from "./Source.tsx";

export const SOURCE_NAME: Record<HistorySource, string> = {
  status: "狀態",
  run: "執行",
  pr: "PR",
  decision: "決定",
  ci: "CI",
  spec: "規格",
  ship: "上線",
};

// 失敗的 CI job：來源是 ci、出處指到 job、白話寫「失敗」。回 job 編號；不是就 null。
export function failedJobId(source: HistorySource, part: HistoryPart): string | null {
  if (source !== "ci" || part.ref.kind !== "github" || !part.text.includes("：失敗")) return null;
  const m = /\/job\/(\d+)(?:[/?#]|$)/.exec(part.ref.href);
  return m === null ? null : m[1]!;
}

// 有沒有比第一眼那一句更多的內容：留言全文、兩筆以上不同的紀錄、或失敗的 CI job。
export function isExpandable(entry: HistoryEntry): boolean {
  return (
    entry.parts.some((p) => p.body !== undefined || failedJobId(entry.source, p) !== null) ||
    new Set(entry.parts.map((p) => p.text)).size >= 2
  );
}

type Failure = { phase: "loading" } | { phase: "ok"; lines: string[] } | { phase: "failed" };

// 展開的失敗 CI 才呼叫失敗 log 路由，每個 job 一次。沒有展開不會掛上，所以不呼叫。
function useCiFailure(jobId: string | null): Failure | null {
  const [state, setState] = useState<Failure | null>(null);
  useEffect(() => {
    if (jobId === null) return;
    let alive = true;
    setState({ phase: "loading" });
    fetchCiFailure(jobId).then(
      (lines) => alive && setState({ phase: "ok", lines }),
      () => alive && setState({ phase: "failed" }),
    );
    return () => {
      alive = false;
    };
  }, [jobId]);
  return jobId === null ? null : state;
}

function PartLine({ source, part }: { source: HistorySource; part: HistoryPart }): ReactNode {
  const failure = useCiFailure(failedJobId(source, part));
  return (
    <>
      <div data-history-part>{part.text}</div>
      {failure?.phase === "loading" ? <div className={css.srcNote} data-history-failure="loading">讀取中</div> : null}
      {failure?.phase === "failed" ? <div className={css.srcNote} data-history-failure="failed">讀不到失敗的 log</div> : null}
      {failure?.phase === "ok" ? (
        <pre className={css.failure} data-history-failure="ok">{failure.lines.join("\n")}</pre>
      ) : null}
    </>
  );
}

// 展開的內容：有留言就畫全文，沒有就畫併掉的那幾筆。第一眼那一句不再寫一次。
// 全文是別人寫的字：用任務頁畫留言的同一個元件，它不開原始 HTML、擋外部圖片。
function Parts({ entry }: { entry: HistoryEntry }): ReactNode {
  const bodies = entry.parts.filter((p) => p.body !== undefined);
  return (
    <div className={css.body} data-history-parts>
      {bodies.length > 0
        ? bodies.map((p, i) => (
            <div key={`${p.at}-${i}`} className={css.full} data-history-body>
              <Text taskLinks>{p.body!}</Text>
            </div>
          ))
        : entry.parts
            .filter((p) => p.text !== entry.text || failedJobId(entry.source, p) !== null)
            .map((p, i) => <PartLine key={`${p.at}-${i}`} source={entry.source} part={p} />)}
    </div>
  );
}

// 一列：時間、來源、一句話、出處、箭頭。有更多內容的列整行可點。
// 時間、來源、一句話包在一顆按鈕裡給鍵盤用；出處在按鈕外面，點它只開連結。
// mobile：不畫「看這一輪」（手機沒有執行紀錄頁），出處不放複製。元素順序兩邊一樣，手機的排版靠樣式表。
export function HistoryRow({
  number,
  entry,
  rowKey,
  open,
  onToggle,
  runsDir,
  mobile = false,
}: {
  number: number;
  entry: HistoryEntry;
  rowKey: string;
  open: boolean;
  onToggle: (key: string) => void;
  runsDir?: string;
  mobile?: boolean;
}): ReactNode {
  const expandable = isExpandable(entry);
  const shown = expandable && open;
  // 按鈕的點擊（含 Enter 與空白鍵）也冒到這裡，只在這裡接一次。
  const onClick = (e: MouseEvent): void => {
    if ((e.target as Element).closest("a, [data-source-kind]") === null) onToggle(rowKey);
  };
  const main = (
    <>
      <span className={css.time} data-history-time>{formatClock(entry.at)}</span>
      <span className={css.source} data-history-source>{SOURCE_NAME[entry.source]}</span>
      <span className={css.text} data-history-text>{entry.text}</span>
    </>
  );
  return (
    <li
      className={css.row}
      data-history-row
      data-history-key={rowKey}
      data-source={entry.source}
      data-expandable={expandable ? "true" : undefined}
      data-extra={entry.extra ? "true" : undefined}
    >
      {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions */}
      <div className={css.line} data-history-head onClick={expandable ? onClick : undefined}>
        {expandable ? (
          <UnstyledButton className={css.main} aria-expanded={shown} data-history-toggle>
            {main}
          </UnstyledButton>
        ) : (
          <div className={css.main}>{main}</div>
        )}
        <span className={css.tail}>
          <Source source={entry.parts[0]?.ref ?? { kind: "none" }} runsDir={runsDir} mobile={mobile} />
          {!mobile && entry.run !== undefined ? (
            <a className={`${css.runLink} text-link`} href={runHref(number, entry.run)} data-history-run>
              看這一輪
            </a>
          ) : null}
        </span>
        {expandable ? <span className={css.caret} data-history-caret data-open={shown ? "true" : undefined} aria-hidden="true" /> : <span />}
      </div>
      {shown ? <Parts entry={entry} /> : null}
    </li>
  );
}
