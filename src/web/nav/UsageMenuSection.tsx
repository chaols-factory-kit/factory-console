import { Progress, Tooltip } from "@mantine/core";
import type { ReactNode } from "react";
import { useMachinesContext } from "../machines/MachinesContext.tsx";
import { Skel } from "../skeleton/Skel.tsx";
import type { UsageState } from "../usage/useUsage.ts";
import { MachinesTable, TONE_COLOR } from "./MachinesTable.tsx";
import { machinesModel, usageMenuModel, type MachinesModel, type MeterRow, type UsageMenuModel } from "./usageMenuModel.ts";

// 讀取時已知的：六行的名稱與哪幾行有條。只有數值與條是未知的。
export const LOADING_ROWS: readonly (readonly [string, string, boolean])[] = [
  ["workers", "工人", true],
  ["rest", "REST", true],
  ["graphql", "GraphQL", true],
  ["cpu", "CPU", true],
  ["memory", "記憶體", true],
  ["claude", "Claude 今日", false],
];

// 有輔機時「共用」那一區的幾行。
export const SHARED_KEYS: readonly string[] = ["rest", "graphql", "claude"];

function Meter({ row }: { row: MeterRow }): ReactNode {
  const val = (
    <span className={`usage-val usage-${row.failed ? "failed" : row.tone}`} tabIndex={0} title={row.tip === "" ? undefined : row.tip}>
      {row.note ? <span className="usage-note">{row.note} </span> : null}
      {row.text}
    </span>
  );
  return (
    <div className="usage-row" data-usage={row.key} data-tone={row.tone}>
      <div className="usage-line">
        <span className="usage-name">{row.name}</span>
        {row.tip === "" ? val : <Tooltip label={<span style={{ whiteSpace: "pre-line" }}>{row.tip}</span>}>{val}</Tooltip>}
      </div>
      {row.pct === null ? null : <Progress size={6} value={row.pct} color={TONE_COLOR[row.tone]} aria-label={`${row.name} 已使用`} />}
    </div>
  );
}

function LoadingRows({ rows }: { rows: typeof LOADING_ROWS }): ReactNode {
  return (
    <div role="status" aria-label="讀取中" data-usage="loading">
      {rows.map(([key, name, hasBar]) => (
        <div key={key} className="usage-row" data-usage={key}>
          <div className="usage-line">
            <span className="usage-name">{name}</span>
            <Skel shape="pill" w={64} h={12} />
          </div>
          {hasBar ? <Skel shape="pill" w="100%" h={6} /> : null}
        </div>
      ))}
    </div>
  );
}

function ClaudeRow({ claude }: { claude: { text: string; tip: string; failed: boolean } }): ReactNode {
  return (
    <div className="usage-row usage-claude" data-usage="claude">
      <span className="usage-name">Claude 今日</span>
      <Tooltip label={<span style={{ whiteSpace: "pre-line" }}>{claude.tip}</span>}>
        <span className={`usage-val ${claude.failed ? "usage-failed" : ""}`} tabIndex={0} title={claude.tip}>
          {claude.text}
        </span>
      </Tooltip>
    </div>
  );
}

// 有輔機：上面「機器」一台一列，下面「共用」是 REST、GraphQL、Claude 今日。
function Machines({ machines, m }: { machines: MachinesModel; m: UsageMenuModel }): ReactNode {
  return (
    <>
      <section className="usage-menu" data-top="usage" aria-label="機器">
        <div className="usage-title">
          <span>機器</span>
          {machines.status === null ? null : (
            <span className="usage-status usage-status-error" data-usage="status">
              {machines.status}
            </span>
          )}
        </div>
        <MachinesTable lines={machines.lines} />
      </section>
      {m.kind === "none" && m.text !== "讀取中" ? null : (
        <section className="usage-menu" aria-label="共用">
          <div className="usage-title">
            <span>共用</span>
          </div>
          {m.kind === "none" ? (
            <LoadingRows rows={LOADING_ROWS.filter(([key]) => SHARED_KEYS.includes(key))} />
          ) : (
            <>
              {m.rows
                .filter((r) => SHARED_KEYS.includes(r.key))
                .map((r) => (
                  <Meter key={r.key} row={r} />
                ))}
              <ClaudeRow claude={m.claude} />
            </>
          )}
        </section>
      )}
    </>
  );
}

// 選單的即時用量：六行，已使用量加進度條；Claude 一行沒有條。不顯示更新時間。
// 登記了輔機就換成「機器」與「共用」兩區。
export function UsageMenuSection({ state }: { state: UsageState }): ReactNode {
  const m = usageMenuModel(state.usage, state.stale);
  const machines = machinesModel(useMachinesContext(), state.usage, state.stale);
  if (machines !== null) return <Machines machines={machines} m={m} />;
  if (m.kind === "none" && m.text === "讀取中") {
    // 還在讀：外層一個 role="status"，裡面照讀好之後的六行放占位塊。
    return (
      <section className="usage-menu" data-top="usage" aria-label="即時用量">
        <div className="usage-title">
          <span>即時用量</span>
          <span className="usage-status" data-usage="status">
            <Skel shape="pill" w={48} h={12} />
          </span>
        </div>
        <LoadingRows rows={LOADING_ROWS} />
      </section>
    );
  }
  return (
    <section className="usage-menu" data-top="usage" aria-label="即時用量">
      <div className="usage-title">
        <span>即時用量</span>
        <span className={`usage-status usage-status-${m.kind === "none" ? "error" : m.status.kind}`} data-usage="status">
          {m.kind === "none" ? m.text : m.status.text}
        </span>
      </div>
      {m.kind === "ready" ? (
        <>
          {m.rows.map((r) => (
            <Meter key={r.key} row={r} />
          ))}
          <ClaudeRow claude={m.claude} />
        </>
      ) : null}
    </section>
  );
}
