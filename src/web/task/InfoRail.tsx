import { Button, Text as MText } from "@mantine/core";
import { useCallback, useState, type MutableRefObject, type ReactNode } from "react";
import { taskHandling } from "../../shared/handling.ts";
import { kindName } from "../../shared/kind-name.ts";
import type { PullRequest, Task } from "../../shared/model.ts";
import { SEVERITY } from "../../shared/severity.ts";
import { stoppedKind } from "../../shared/stoppedKind.ts";
import { stoppedKindName } from "../../shared/stoppedText.ts";
import { QueueTrail } from "../detail/QueueTrail.tsx";
import { useQueueTrail, type Held } from "../detail/useQueueTrail.ts";
import { openBlockers } from "../relations/graph.ts";
import type { RelationsState, RelationView } from "../relations/useRelations.ts";
import { HANDLING_NAME, shownHandling } from "../state/AutoMark.tsx";
import { useHandlingCtx } from "../state/useHandlingCtx.ts";
import { HistoryLink } from "./history/HistoryLink.tsx";
import type { HistoryState } from "./history/useTaskHistory.ts";
import rail from "./infoRail.module.css";
import { KindTag } from "./tags/KindTag.tsx";
import { SeverityTag } from "./tags/SeverityTag.tsx";
import { kindTag } from "./tags/tagTable.ts";
import { DecisionRow } from "./DecisionRow.tsx";
import { decisionKey } from "./decisionKey.ts";
import { useGateMode } from "./gate-mode/useGateMode.tsx";
import { CI_NAME, PR_STATE_NAME, shownPull } from "./pullFacts.ts";
import { TagHelp } from "./TagHelp.tsx";
import type { TagHelpKey } from "./tagHelp.ts";

const noJump = (): void => {};

// PR 卡住：CI 紅了，或派工停手而且還沒合併。只看任務身上已有的欄位，不發請求。
export function prStuck(task: Task, pull: PullRequest): boolean {
  if (pull.state !== "open") return false;
  if (pull.ci === "failure") return true;
  return task.dispatch_stopped !== undefined && !task.dispatch_stopped.merged_at;
}

// 卡住的那一句。手機任務頁也用它。
export function stuckText(pull: PullRequest): string {
  return pull.ci === "failure" ? "CI 失敗，PR 卡住了" : "派工停手，PR 還沒合併";
}

// 展開才掛載：useQueueTrail 在這個元件裡，沒展開就不存在，也不發請求。
function TrailBody({ number, cache }: { number: number; cache: MutableRefObject<Held | null> }): ReactNode {
  return <QueueTrail state={useQueueTrail(number, cache)} />;
}

// 卡住的提示：紅色左框，粗體寫原因，下面「看合併佇列的經過」，點了才掛載 TrailBody。
function StuckRow({ task, pull, cache }: { task: Task; pull: PullRequest; cache: MutableRefObject<Held | null> }): ReactNode {
  const [open, setOpen] = useState(false);
  if (!prStuck(task, pull)) return null;
  return (
    <div className="info-note" data-note="stuck" data-info-row="pr">
      <div className="info-bold">{stuckText(pull)}</div>
      <Button type="button" variant="subtle" size="compact-xs" data-info-toggle="queue" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? "收起合併佇列的經過" : "看合併佇列的經過"}
      </Button>
      {open ? <TrailBody number={task.number} cache={cache} /> : null}
    </div>
  );
}

// 被擋住的提示：橘色左框，一筆一列，編號加標題；找不到標題的只寫編號。
function BlockedNote({ blockedBy, tasks }: { blockedBy: number[]; tasks: Task[] }): ReactNode {
  const open = openBlockers(blockedBy, tasks);
  if (open.length === 0) return null;
  return (
    <div className="info-note" data-note="blocked">
      <div className="info-bold">被 {open.length} 筆擋住</div>
      {open.map((n) => {
        const title = tasks.find((t) => t.number === n)?.title ?? "";
        return (
          <div key={n} className="info-one" {...(title ? { title } : {})}>
            <span className="info-nowrap">#{n}</span>
            {title ? ` ${title}` : ""}
          </div>
        );
      })}
    </div>
  );
}

function Tag({ children, tone }: { children: ReactNode; tone?: string }): ReactNode {
  return (
    <span className="chip" {...(tone ? { "data-tone": tone } : {})}>
      {children}
    </span>
  );
}

// 一列：欄位名、值。要說明的標籤由呼叫的人用 TagHelp 包起來。
function FactRow({ rowKey, label, children }: { rowKey: string; label: string; children: ReactNode }): ReactNode {
  return (
    <div className="info-row" data-row={rowKey}>
      <dt className="info-muted">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}

// 「決定模式」那一列：值與來源字在同一格，視窗浮在這一列下面。
function GateModeRow(props: Omit<Parameters<typeof useGateMode>[0], "layout">): ReactNode {
  const { value, panel } = useGateMode({ ...props, layout: "popover" });
  return (
    <div className="info-row" data-row="gate-mode">
      <dt className="info-muted">決定模式</dt>
      <dd data-gate-mode>
        {value}
      </dd>
      {panel}
    </div>
  );
}

// 右欄：上半部、決定、最近的歷史。不依賴選中的步驟。
// 每一區各自處理失敗；右欄自己只在展開合併佇列時發請求。
export function InfoRail({
  task,
  tasks,
  relation,
  relations,
  queueCache,
  onJump,
  repo,
  history,
  historyShown = false,
  onPickHistory,
  touch = false,
}: {
  repo?: string | undefined;
  // 歷史的讀取結果由任務頁讀一次，右欄與中欄共用。沒傳就當讀取中。
  history?: HistoryState | undefined;
  // 中欄是歷史頁：不畫最近的歷史。
  historyShown?: boolean;
  // 點了最近的一件（entryKey），歷史頁照它展開。
  onPickHistory?: ((id: string | null) => void) | undefined;
  // 手機寬度的任務抽屜：最近的歷史能點的地方高 44px。
  touch?: boolean;
  task: Task;
  tasks: Task[];
  relation: RelationView | undefined;
  relations?: RelationsState;
  queueCache: MutableRefObject<Held | null>;
  onJump?: ((key: string) => void) | undefined;
}): ReactNode {
  const ctx = useHandlingCtx(tasks, relations);
  const handling = shownHandling(task, taskHandling(task, ctx));
  const stopped = stoppedKind(task);
  const pull = shownPull(task);
  const level = task.severity.level;
  const [helpOpen, setHelpOpen] = useState<TagHelpKey | null>(null);
  const toggleHelp = (key: TagHelpKey): void => setHelpOpen((cur) => (cur === key ? null : key));
  const closeHelp = useCallback((): void => setHelpOpen(null), []);
  const help = (key: TagHelpKey, current: readonly string[], children: ReactNode): ReactNode => (
    <TagHelp helpKey={key} open={helpOpen === key} onToggle={toggleHelp} onClose={closeHelp} current={current}>
      {children}
    </TagHelp>
  );
  const sevText = level === null ? (task.severity.conflict ? "標籤互相矛盾" : "還沒分級") : SEVERITY[level].name;
  const kindText = kindName(task.kind_labels) ?? "還沒分類";
  const kinds = task.kind_labels.flatMap((l) => kindTag(l) ?? []);
  const blockedBy = relation !== undefined && relation.status === "ok" ? relation.blocked_by : [];
  const decisions = task.decisions ?? [];
  return (
    <div className="info-rail">
      <section data-info="task" aria-label="這筆任務">
        <dl className="info-facts">
          <FactRow rowKey="sev" label="等級">
            {help("sev", level === null ? [] : [sevText], <SeverityTag severity={task.severity} bare />)}
          </FactRow>
          <FactRow rowKey="kind" label="類型">
            {help("kind", kinds.length === 0 ? [] : [kindText], kinds.length === 0 ? <Tag>還沒分類</Tag> : kinds.map((k) => <KindTag key={k.key} tag={k} />))}
          </FactRow>
          <FactRow rowKey="who" label="誰處理">
            {help("who", [HANDLING_NAME[handling]], <Tag>{HANDLING_NAME[handling]}</Tag>)}
            {stopped === null ? null : <Tag>{stoppedKindName(stopped)}</Tag>}
          </FactRow>
          <GateModeRow task={task} tasks={tasks} relation={relation} relations={relations} />
          <FactRow rowKey="pr" label="PR">
            {pull === undefined ? (
              <span className="info-none">還沒有</span>
            ) : (
              <>
                {repo ? (
                  <a className={`${rail.link} text-link`} href={`https://github.com/${repo}/pull/${pull.number}`} target="_blank" rel="noreferrer noopener">
                    #{pull.number}
                  </a>
                ) : (
                  <span>#{pull.number}</span>
                )}
                {help("pr", [PR_STATE_NAME[pull.state]], <Tag>{PR_STATE_NAME[pull.state]}</Tag>)}
              </>
            )}
          </FactRow>
          {pull === undefined ? null : (
            <>
              <FactRow rowKey="ci" label="CI">
                {help("ci", [CI_NAME[pull.ci]], <Tag>{CI_NAME[pull.ci]}</Tag>)}
              </FactRow>
              <FactRow rowKey="sha" label="commit">
                {repo ? (
                  <a className={`${rail.link} ${rail.sha} text-link`} href={`https://github.com/${repo}/commit/${pull.head_sha}`} target="_blank" rel="noreferrer noopener">
                    {pull.head_sha.slice(0, 7)}
                  </a>
                ) : (
                  <span className="info-sha">{pull.head_sha.slice(0, 7)}</span>
                )}
              </FactRow>
            </>
          )}
        </dl>
        {pull === undefined ? null : <StuckRow task={task} pull={pull} cache={queueCache} />}
        <BlockedNote blockedBy={blockedBy} tasks={tasks} />
      </section>
      <section data-info="decisions" aria-label="決定">
        <h3 className="info-title">決定</h3>
        {decisions.length === 0 ? (
          <MText className="info-muted">沒有決定</MText>
        ) : (
          <div className={`decision-rows ${rail.rows}`}>
            {decisions.map((d) => (
              <DecisionRow key={decisionKey(task, d)} task={task} decision={d} onJump={onJump ?? noJump} />
            ))}
          </div>
        )}
      </section>
      {historyShown ? null : (
        <section data-info="history" aria-label="最近的歷史">
          <HistoryLink number={task.number} history={history} touch={touch} onPick={onPickHistory} />
        </section>
      )}
    </div>
  );
}
