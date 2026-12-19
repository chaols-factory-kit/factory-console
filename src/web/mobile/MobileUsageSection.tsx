import { Progress } from "@mantine/core";
import type { ReactNode } from "react";
import { LOADING_ROWS } from "../nav/UsageMenuSection.tsx";
import { usageMenuModel, type MeterRow, type Tone } from "../nav/usageMenuModel.ts";
import { Skel } from "../skeleton/Skel.tsx";
import type { UsageState } from "../usage/useUsage.ts";

const COLOR: Record<Tone, string> = { normal: "blue", warn: "yellow", full: "red", stale: "orange" };

function Row({ row }: { row: MeterRow }): ReactNode {
  const sub = [row.reset ? `重置 ${row.reset}` : null, row.asOf ? `資料截至 ${row.asOf}` : null].filter((s) => s !== null);
  return (
    <div className="m-usage-row" data-usage={row.key} data-tone={row.failed ? "failed" : row.tone}>
      <div className="m-usage-line">
        <span className="m-usage-name">{row.name}</span>
        <span className={`m-usage-val usage-${row.failed ? "failed" : row.tone}`}>
          {row.note ? <span className="usage-note">{row.note} </span> : null}
          {row.text}
        </span>
      </div>
      {sub.length === 0 ? null : <div className={`m-usage-sub ${row.tone === "stale" ? "usage-stale" : ""}`}>{sub.join(" · ")}</div>}
      {row.pct === null ? null : <Progress size={6} value={row.pct} color={COLOR[row.tone]} aria-label={`${row.name} 已使用`} />}
    </div>
  );
}

// 手機「更多」頁的即時用量：六行，已使用量加進度條與重置時間小字；Claude 一行沒有條。
// 不放按鈕、提示、更新時間。
export function MobileUsageSection({ state }: { state: UsageState }): ReactNode {
  const m = usageMenuModel(state.usage, state.stale);
  return (
    <section className="m-usage" aria-label="即時用量">
      <div className="m-usage-title">
        <span>即時用量</span>
        {m.kind === "none" && m.text === "讀取中" ? (
          <span className="usage-status" data-usage="status" role="status" aria-label="讀取中">
            <Skel shape="pill" w="4em" h="1em" />
          </span>
        ) : (
          <span className={`usage-status usage-status-${m.kind === "none" ? "error" : m.status.kind}`} data-usage="status">
            {m.kind === "none" ? m.text : m.status.text}
          </span>
        )}
      </div>
      {m.kind === "none" && m.text === "讀取中"
        ? LOADING_ROWS.map(([key, name, hasBar]) => (
            <div key={key} className="m-usage-row" data-usage={key}>
              <div className="m-usage-line">
                <span className="m-usage-name">{name}</span>
                <Skel shape="pill" w="4em" h="1em" />
              </div>
              {hasBar ? <Skel shape="pill" w="100%" h={6} /> : null}
            </div>
          ))
        : null}
      {m.kind === "ready" ? (
        <>
          {m.rows.map((r) => (
            <Row key={r.key} row={r} />
          ))}
          <div className="m-usage-row" data-usage="claude">
            <div className="m-usage-line">
              <span className="m-usage-name">Claude 今日</span>
              <span className={`m-usage-val ${m.claude.failed ? "usage-failed" : ""}`}>{m.claude.text}</span>
            </div>
            <div className="m-usage-sub">依 API 定價換算，非帳單；token 含重讀</div>
          </div>
        </>
      ) : null}
    </section>
  );
}
