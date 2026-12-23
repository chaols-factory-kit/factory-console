import { useEffect, type ReactNode } from "react";
import type { RunRecord } from "../../../shared/run-record.ts";
import { STATION_META, keyOfStation } from "../../../shared/task-stations.ts";
import { formatCost, formatSpan, formatTokens, tokenTotal } from "../../../shared/run-text.ts";
import { HelpButton } from "../../help/HelpButton.tsx";
import { Icon } from "../../icons/Icon.tsx";
import { Done, Failed } from "../../icons/index.ts";
import { Busy } from "../../ready/ColumnBusy.tsx";
import { formatTime } from "../../time.ts";
import { useTaskNav } from "../../taskDrawer/TaskNavContext.ts";
import { runHref } from "../stepHref.ts";
import type { LiveRun, RunShare } from "./RunRail.tsx";
import { RunCalls } from "./RunCalls.tsx";
import { useRunList, type RunListState } from "./useRunList.ts";
import { useRunRecord } from "./useRunRecord.ts";

// 中間：一輪的執行紀錄。唯讀，沒有任何會啟動、停止、重起或刪除東西的按鈕。

function outcomeText(r: RunRecord): ReactNode {
  if (r.outcome === "success")
    return (
      <>
        <Icon of={Done} size={14} /> 成功
      </>
    );
  if (r.outcome === "failure")
    return (
      <>
        <Icon of={Failed} size={14} /> 失敗
      </>
    );
  if (r.outcome === "other") return "其他";
  return r.alive === "running" ? "正在跑" : r.alive === "unknown" ? "不知道還在不在跑" : "沒有結果";
}

function Overview({ r }: { r: RunRecord }): ReactNode {
  const total = r.total;
  return (
    <>
      <dl className="run-overview">
        <div>
          <dt>結果</dt>
          <dd data-outcome={r.outcome ?? "none"}>{outcomeText(r)}</dd>
        </div>
        <div>
          <dt>開始</dt>
          <dd className="run-started run-num">{r.started_at === null ? "沒有" : formatTime(r.started_at)}</dd>
        </div>
        <div>
          <dt>跑多久</dt>
          <dd className="run-span run-num">{formatSpan(total === null ? null : total.duration_ms)}</dd>
        </div>
        <div>
          <dt>token</dt>
          <dd className="run-num">{formatTokens(total === null || total.tokens === null ? null : tokenTotal(total.tokens))}</dd>
        </div>
        <div>
          <dt>費用</dt>
          <dd className="run-num">{formatCost(total === null ? null : total.cost_usd)}</dd>
        </div>
        <div>
          <dt>模型</dt>
          <dd>{r.model ?? "沒有"}</dd>
        </div>
      </dl>
      <section className="run-summary" aria-label="總結">
        {r.summary === null ? <p className="run-empty">這一輪沒有總結</p> : <p className="run-summary-text">{r.summary}</p>}
      </section>
    </>
  );
}

function Body({ r }: { r: RunRecord }): ReactNode {
  return (
    <>
      <Overview r={r} />
      {r.source === "docker" ? (
        <section className="run-docker" aria-label="Docker 紀錄">
          <p className="run-empty">
            來自 Docker，不是存下來的檔案
            <HelpButton block="container" />
          </p>
          <pre className="run-docker-lines">{(r.docker_lines ?? []).map((l) => l.text).join("\n")}</pre>
        </section>
      ) : (
        <RunCalls steps={r.steps} />
      )}
    </>
  );
}

// 右欄點一輪與中欄「這一站跑過的輪」展開，都用這一個。
export function RunRecordBody({ number, n, live }: { number: number; n: number; live: LiveRun | null }): ReactNode {
  const state = useRunRecord(number, n);
  // 開的是右欄正在輪詢的那一輪，而且右欄已經讀到：用它的，動作會一行一行接上來。
  const shared = live !== null && live.n === n && live.state.phase === "loaded" ? live.state.record : null;
  if (shared !== null) return <Body r={shared} />;
  if (state === null || state.phase === "loading") return <Busy><p role="status">讀取中</p></Busy>;
  if (state.phase === "failed") return <p role="alert">{`讀取失敗：${state.reason}`}</p>;
  const res = state.result;
  if (res.status === "no-record") return <p className="run-empty" data-run="no-record">{`這一輪沒有存執行紀錄：${res.reason}`}</p>;
  if (res.status === "unreadable") return <p role="alert" data-run="unreadable">{`讀不到：${res.reason}`}</p>;
  return <Body r={res.record} />;
}

// share：任務頁裡右欄已經讀了清單，共用那一份（GET runs 只打一次）；null 是右欄還沒讀到。
// 沒帶 share（單獨掛載）就自己讀。
export function RunView({ number, run, share }: { number: number; run: number | "latest"; share?: RunShare | null }): ReactNode {
  const own = useRunList(number, 0, share === undefined);
  const list: RunListState = share === undefined ? own : share === null ? { phase: "loading" } : share.list;
  const live = share === undefined || share === null ? null : share.live;
  const runs = list.phase === "loaded" && list.result.status === "ok" ? list.result.runs : null;
  const latest = runs === null || runs.length === 0 ? null : Math.max(...runs.map((e) => e.n));
  // 網址沒帶 k：清單讀到之後換成最新一輪，不新增歷史。
  const nav = useTaskNav();
  const go = nav.go;
  useEffect(() => {
    if (run === "latest" && latest !== null) go(runHref(number, latest));
  }, [run, latest, number, go]);

  const header = (n: number | null): ReactNode => {
    const entry = n === null || runs === null ? undefined : runs.find((e) => e.n === n);
    const key = entry === undefined ? null : keyOfStation(entry.station);
    return (
      <h2 className="run-title">
        {n === null ? "執行紀錄" : `第 ${n} 輪`}
        {key === null ? "" : `・${STATION_META[key].label}`}
      </h2>
    );
  };

  let body: ReactNode;
  let n: number | null = null;
  if (list.phase === "loading") body = <Busy><p role="status">讀取中</p></Busy>;
  else if (list.phase === "failed") body = <p role="alert">{`讀取失敗：${list.reason}`}</p>;
  else if (list.result.status === "unreadable") body = <p role="alert" data-run="unreadable">{`讀不到：${list.result.reason}`}</p>;
  else if (run === "latest") body = latest === null ? <p className="run-empty">還沒有執行紀錄</p> : <Busy><p role="status">讀取中</p></Busy>;
  else if (runs !== null && !runs.some((e) => e.n === run)) body = <p className="run-empty">{`沒有第 ${run} 輪`}</p>;
  else {
    n = run;
    body = <RunRecordBody number={number} n={run} live={live} />;
  }
  return (
    <div className="run-view" data-block="run">
      {header(n)}
      {body}
    </div>
  );
}
