import { useEffect, useState, type ReactNode } from "react";
import { Details, fmt, ICON, TEXT } from "./Details.tsx";
import { Icon } from "../icons/Icon.tsx";
import { Tip } from "./Tip.tsx";
import { hhmm } from "../quota/api.ts";
import { useFailedQuota } from "../quota/useQuota.ts";
import type { LoadKey } from "../../shared/model.ts";
import { BLOCKING, LOAD_KEYS, type LoadLine, type LoadState } from "./useLoad.ts";

const FAIL_NOTE = "有一項讀失敗，控制台停在這裡。原因在紅色那一行下面。修好之後，重新整理瀏覽器再試一次。";

// 整體百分比：擋住進入的四行。done 算 1，有筆數的算 done／total，其他算 0。
// only 給了就只算那幾類（換頁再讀）。
export function percentOf(state: LoadState, only?: LoadKey[]): number {
  const blocking = only ? state.lines.filter((l) => only.includes(l.key)) : state.lines.filter((l) => BLOCKING.has(l.key));
  const part = blocking.map((l) => (l.state === "done" ? 1 : l.total ? (l.done ?? 0) / l.total : 0));
  if (blocking.length === 0) return 0;
  return Math.floor((part.reduce((a, b) => a + b, 0) / blocking.length) * 100);
}

// 正在讀的那一項：第一個 run（順序照 LOAD_KEYS）；沒有就取 endAt 最大的 done；lines 空的回 undefined。
export function currentLine(lines: LoadLine[]): LoadLine | undefined {
  const running = lines
    .filter((l) => l.state === "run")
    .sort((a, b) => LOAD_KEYS.indexOf(a.key) - LOAD_KEYS.indexOf(b.key))[0];
  if (running) return running;
  let last: LoadLine | undefined;
  for (const l of lines) {
    if (l.state === "done" && l.endAt !== null && (last === undefined || l.endAt > (last.endAt ?? -Infinity))) last = l;
  }
  return last;
}

function countText(l: LoadLine): string {
  if (l.total === null) return "";
  return l.state === "done" ? `${fmt(l.total)} 筆` : `${fmt(l.done ?? 0)}／${fmt(l.total)}`;
}

function Now(props: { line: LoadLine }): ReactNode {
  const { line } = props;
  const text = TEXT[line.key];
  return (
    <div className="now">
      <span className={`ic${line.state === "run" ? " spin" : ""}`}><Icon of={ICON[line.state]} /></span>
      <span className="nm">{text.name}</span>
      <span className="sub">{text.sub}</span>
      <span className="cnt">{countText(line)}</span>
    </div>
  );
}

// 每 100 毫秒重畫，讓秒數在走。失敗之後不用再走，但留著也沒壞處。
function useNow(stop: boolean): number {
  const [now, setNow] = useState(() => performance.now());
  useEffect(() => {
    if (stop) return;
    const id = setInterval(() => setNow(performance.now()), 100);
    return () => clearInterval(id);
  }, [stop]);
  return now;
}

// only：只列那幾類，進度與已完成幾項也只算那幾類。不給就是全部八類。
// compact：不畫品牌字與 repo、不撐滿視窗，詳細不分組。title：讀取中的標題，預設沿用「正在讀取工廠」。
// 失敗與額度用完的標題不受 title 影響。noTip：不畫底下輪播的名詞說明。
export function LoadingScreen(props: { state: LoadState; only?: LoadKey[]; compact?: boolean; title?: string; noTip?: boolean }): ReactNode {
  const { state, compact, title, noTip } = props;
  // compact 沒給 only：列 state 帶的每一項。這幾項多半不在擋住進入的那四類裡，不然百分比永遠是 0。
  const only = props.only ?? (compact ? state.lines.map((l) => l.key) : undefined);
  const now = useNow(state.failed);
  // 失敗時問一次額度。用完就換標題；不是額度，照舊「讀取失敗」與原文。
  const quota = useFailedQuota(state.failed);
  const out = quota?.state === "out" ? quota : null;
  const pct = percentOf(state, only);
  const lines = only ? state.lines.filter((l) => only.includes(l.key)) : state.lines;
  const current = currentLine(lines);
  return (
    <div className={`loading-screen${compact ? " compact" : ""}${state.failed ? " failed-state" : ""}`}>
      <div className="load-box">
        {compact ? null : <div className="brand">factory-console</div>}
        <h1 className={state.failed ? "is-alert" : undefined}>{out ? "GitHub 額度用完" : state.failed ? "讀取失敗" : (title ?? "正在讀取工廠")}</h1>
        {compact ? null : <div className="repo">{state.repo ?? ""}</div>}
        <div className={`progress${state.failed ? " failed" : ""}`}>
          <i style={{ width: `${pct}%` }} />
        </div>
        <div className="pct">
          <strong>{pct}%</strong>
          <span>{((now - state.startedAt) / 1000).toFixed(1)} 秒</span>
        </div>
        {current ? <Now line={current} /> : null}
        <Details lines={lines} failed={state.failed} now={now} flat={compact} />
        {out ? (
          <div className="failnote" role="alert">
            GitHub 額度用完，{hhmm(out.reset_at)} 恢復。恢復之後重新整理再試。
          </div>
        ) : null}
        {state.failed ? <div className="failnote">{FAIL_NOTE}</div> : null}
        {noTip ? null : <Tip />}
      </div>
    </div>
  );
}
