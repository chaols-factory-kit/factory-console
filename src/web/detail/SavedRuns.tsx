import { UnstyledButton } from "@mantine/core";
import type { ReactNode } from "react";
import type { RunEntry } from "../../shared/run-log.ts";
import { Icon } from "../icons/Icon.tsx";
import { Done, Failed } from "../icons/index.ts";
import { StationName } from "../icons/StationName.tsx";
import { Skel } from "../skeleton/Skel.tsx";
import { formatTime } from "../time.ts";
import { LogView } from "./LogView.tsx";
import type { RunLogState, RunLogsState } from "./useRunLogs.ts";

// 成敗：圖示加文字，不只靠顏色。
function ResultText({ result }: { result: RunEntry["result"] }): ReactNode {
  if (result === "success") return <><Icon of={Done} size={14} />成功</>;
  if (result === "failure") return <><Icon of={Failed} size={14} />失敗</>;
  return <>– 成敗不明</>;
}

function RunLabel({ run }: { run: RunEntry }): ReactNode {
  return (
    <>
      第 {run.n} 輪　<StationName box={run.station} />　{run.started_at === null ? "時間不明" : formatTime(run.started_at)}　<ResultText result={run.result} />
      {run.log === "none" ? "　沒有存 log" : ""}
    </>
  );
}

function LogBody({ run, log }: { run: RunEntry; log: RunLogState | null }): ReactNode {
  // 四句各自出現、不混：沒有存 log、讀不到（寫原因）、還沒有輸出、請求失敗。
  if (run.log === "none") return <p className="container-meta">這一輪沒有存 log</p>;
  if (run.log === "unreadable" && (log === null || log.phase !== "loaded")) return <p className="container-err">log 讀不到：檔案不是一般檔案</p>;
  if (log === null || log.phase === "loading") {
    return (
      <div role="status" aria-label="讀取中">
        <Skel w="100%" h="8em" />
      </div>
    );
  }
  if (log.phase === "failed") return <p className="container-err">log 讀不到：{log.reason}</p>;
  const r = log.result;
  if (r.status === "none") return <p className="container-meta">這一輪沒有存 log</p>;
  if (r.status === "unreadable") return <p className="container-err">log 讀不到：{r.reason}</p>;
  if (r.status === "empty") return <p className="container-meta">還沒有輸出</p>;
  return <LogView name={`第 ${run.n} 輪`} log={{ status: "ok", lines: r.lines, total: r.total, total_exceeds: r.total_exceeds || r.cut_head }} />;
}

// 沒有容器、或讀不到 Docker 時，改讀存下來的檔案。狀態由外面給。只讀：選單是唯一互動，而且只換顯示。
export function SavedRuns({
  state,
  lastRound,
  onSelect,
}: {
  state: RunLogsState;
  lastRound: string | null;
  onSelect: (n: number) => void;
}): ReactNode {
  // 還沒讀（或不需要讀）：只留最後一輪成敗那一行。
  if (state.phase === "idle") return lastRound === null ? null : <p className="container-meta">{lastRound}</p>;
  let body: ReactNode;
  if (state.phase === "loading") {
    body = (
      <div role="status" aria-label="讀取中">
        <Skel shape="pill" w="60%" h="1.5em" />
        <Skel w="100%" h="8em" />
      </div>
    );
  } else if (state.phase === "failed") {
    body = <p className="container-err">存下來的 log 讀不到：{state.reason}</p>;
  } else if (state.runs.status === "unreadable") {
    body = <p className="container-err">存下來的 log 讀不到：{state.runs.reason}</p>;
  } else if (state.runs.runs.length === 0) {
    body = (
      <>
        {lastRound === null ? null : <p className="container-meta">{lastRound}</p>}
        <p className="container-meta">這一筆任務沒有存下來的 log</p>
      </>
    );
  } else {
    const runs = state.runs.runs;
    const picked = runs.find((r) => r.n === state.selected) ?? runs[0]!;
    body = (
      <>
        {runs.length === 1 ? (
          <p className="container-name saved-run-one">
            <RunLabel run={picked} />
          </p>
        ) : (
          <div className="saved-run-list" role="group" aria-label="輪">
            {runs.map((r) => (
              <UnstyledButton
                key={r.n}
                className="saved-run-item"
                aria-pressed={r.n === picked.n}
                data-run-n={r.n}
                onClick={() => onSelect(r.n)}
              >
                <RunLabel run={r} />
              </UnstyledButton>
            ))}
          </div>
        )}
        {state.runs.more ? <p className="container-meta">只列最新的 {runs.length} 輪</p> : null}
        <LogBody run={picked} log={state.log} />
      </>
    );
  }
  return (
    <div className="saved-runs" id="saved-runs">
      <p className="container-source saved-source">存下來的檔案，不是 Docker</p>
      {body}
    </div>
  );
}
