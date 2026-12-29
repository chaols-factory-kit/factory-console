import { useEffect, useState, type ReactNode } from "react";
import { Box, UnstyledButton } from "@mantine/core";
import type { HistoryEntry, HistoryPart, HistorySource } from "../../../shared/history.ts";
import { fetchCiFailure } from "../../api.ts";
import { formatClock, formatClockSeconds } from "../../time.ts";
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

type Failure = { phase: "loading" } | { phase: "ok"; lines: string[] } | { phase: "failed" };

// 展開的失敗 CI 才呼叫失敗 log 路由，每個 job 一次。沒有展開不呼叫。
function useCiFailure(jobId: string | null, open: boolean): Failure | null {
  const [state, setState] = useState<Failure | null>(null);
  useEffect(() => {
    if (!open || jobId === null) return;
    let alive = true;
    setState({ phase: "loading" });
    fetchCiFailure(jobId).then(
      (lines) => alive && setState({ phase: "ok", lines }),
      () => alive && setState({ phase: "failed" }),
    );
    return () => {
      alive = false;
    };
  }, [open, jobId]);
  return open && jobId !== null ? state : null;
}

function PartLine({ source, part, runsDir, isRun, open, mobile }: { source: HistorySource; part: HistoryPart; runsDir: string | undefined; isRun: boolean; open: boolean; mobile: boolean }): ReactNode {
  const failure = useCiFailure(failedJobId(source, part), open);
  return (
    <li className={css.part} data-history-part>
      <span className={css.time}>{formatClockSeconds(part.at)}</span>
      <span className={css.partText}>{part.text}</span>
      <Source source={part.ref} runsDir={runsDir} isRun={isRun} mobile={mobile} />
      {failure?.phase === "loading" ? <span className={css.srcNote} data-history-failure="loading">讀取中</span> : null}
      {failure?.phase === "failed" ? <span className={css.srcNote} data-history-failure="failed">讀不到失敗的 log</span> : null}
      {failure?.phase === "ok" ? (
        <pre className={css.failure} data-history-failure="ok">{failure.lines.join("\n")}</pre>
      ) : null}
    </li>
  );
}

// 三層：第一眼一行（時間、來源、一句白話、出處）；展開列原始紀錄帶秒；每筆各有出處。
// 勾了原始資料多一行等寬字。
// mobile：不畫「看這一輪」（手機沒有執行紀錄頁），出處不放複製。元素順序兩邊一樣，手機的排版靠樣式表。
export function HistoryRow({ number, entry, raw, runsDir, mobile = false }: { number: number; entry: HistoryEntry; raw: boolean; runsDir?: string; mobile?: boolean }): ReactNode {
  const [open, setOpen] = useState(false);
  const rawText = entry.parts.map((p) => p.text).join("　");
  const isRun = entry.source === "run";
  return (
    <li className={css.row} data-history-row data-source={entry.source}>
      <span className={css.time}>{formatClock(entry.at)}</span>
      <span className={css.source}>
        <span className={css.dot} data-source={entry.source} aria-hidden="true" />
        {SOURCE_NAME[entry.source]}
      </span>
      <span className={css.text} title={entry.text}>
        {entry.text}
      </span>
      <span className={css.tail}>
        <Source source={entry.parts[0]?.ref ?? { kind: "none" }} runsDir={runsDir} isRun={isRun} mobile={mobile} />
        {!mobile && entry.run !== undefined ? (
          <a className={`${css.runLink} text-link`}href={runHref(number, entry.run)} data-history-run>
            看這一輪
          </a>
        ) : null}
        <UnstyledButton className={css.chip} aria-expanded={open} onClick={() => setOpen((v) => !v)} data-history-expand>
          {open ? "收合" : "展開"}
        </UnstyledButton>
      </span>
      {open ? (
        <Box component="ul" className={css.parts} data-history-parts>
          {entry.parts.map((p, i) => (
            <PartLine key={`${p.at}-${i}`} source={entry.source} part={p} runsDir={runsDir} isRun={isRun} open={open} mobile={mobile} />
          ))}
        </Box>
      ) : null}
      {raw ? (
        <code className={css.raw} data-history-raw>
          {rawText}
        </code>
      ) : null}
    </li>
  );
}
