import { List, Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { SpecFeature, Task } from "../../../shared/model.ts";
import type { SpecState } from "../../detail/Now.tsx";
import { Icon } from "../../icons/Icon.tsx";
import { Heading } from "../../heading/Heading.tsx";
import { Done } from "../../icons/index.ts";
import { pickLog } from "../run/liveLog.ts";
import { RunCalls } from "../run/RunCalls.tsx";
import type { RunShare } from "../run/RunRail.tsx";
import { SpecDocs, screenFiles, type DocTab } from "../../docs/SpecDocs.tsx";
import type { RelationView } from "../../relations/useRelations.ts";
import { Skel } from "../../skeleton/Skel.tsx";
import { approvableGate, gateStates, type Gate } from "../../specs/ApprovalBar.tsx";
import { AnnotateEntry } from "../../specs/annotate/AnnotatePage.tsx";
import { Text } from "../../Text.tsx";
import type { PlansResponse } from "../../../shared/annotate.ts";
import { useTaskNav } from "../../taskDrawer/TaskNavContext.ts";
import { stepHref } from "../stepHref.ts";
import type { StepKey } from "../steps.ts";
import { SpecBar } from "./SpecBar.tsx";
import { SpecPlans } from "./SpecPlans.tsx";
import { childOfRow, taskRows } from "./taskRows.ts";

// 進來先開哪個：等你核准的那一道；沒有就開需求。
export function defaultTab(feature: SpecFeature): DocTab {
  return approvableGate(feature) ?? "requirements";
}

// 規格還沒讀到：一塊長方形占位，外層 role="status"。
function SpecSkel({ h }: { h: string }): ReactNode {
  return (
    <div role="status" aria-label="讀取中">
      <Skel w="100%" h={h} />
    </div>
  );
}

function TasksView({ feature, children, tasks }: { feature: SpecFeature; children: number[]; tasks: Task[] }): ReactNode {
  const rows = taskRows(feature.files["tasks.md"]?.content ?? "");
  const kids = children.flatMap((n) => tasks.find((t) => t.number === n) ?? []);
  return (
    <List listStyleType="none" data-block="spec-children" aria-label="子任務與進度">
      {rows.map((r) => {
        const kid = childOfRow(r, kids);
        return (
          <List.Item key={r.n} className="task-row" data-row={r.n}>
            {r.done ? <Icon of={Done} size={14} label="做完了" /> : null}
            <MText span fw={600}>{`${r.n}. ${r.title}`}</MText>
            {kid === undefined ? null : (
              <MText span className="task-row-child" data-child={kid.number}>
                {`　#${kid.number}　${kid.state === "closed" ? "已關掉" : "開著"}${kid.line?.current ? `　${kid.line.current}` : ""}`}
              </MText>
            )}
            {r.lines.length === 0 ? null : (
              <details>
                <summary>內容</summary>
                <Text spec>{r.lines.join("\n")}</Text>
              </details>
            )}
          </List.Item>
        );
      })}
    </List>
  );
}

const STEP_OF_GATE: Record<Gate, StepKey> = { requirements: "spec-requirements", design: "spec-design", tasks: "spec-tasks" };

// 這一份寫好了沒。讀不到規格狀態時當寫好了。
function written(feature: SpecFeature, tab: DocTab): boolean {
  const s = gateStates(feature);
  if (s === null) return true;
  return s[tab === "screen" ? "requirements" : tab].generated;
}

// 正在寫的那一份：中欄放這一輪的執行紀錄，取自右欄已讀的 share.live，不另外請求。
// 框一定畫：還沒讀到寫讀取中，失敗寫原因。
function WritingLog({ share }: { share: RunShare | null }): ReactNode {
  const pick = pickLog(share?.live ?? null);
  const note =
    pick.kind === "loading" ? "讀取中" : pick.kind === "failed" ? `讀取失敗：${pick.reason}` : pick.kind === "empty" ? "這一輪還沒有動作" : null;
  return (
    <section data-block="spec-log" data-log-state={pick.kind} aria-label="執行紀錄">
      <Heading title="執行紀錄" sub="這一份正在寫" help="各站紀錄" order={3} />
      {pick.kind === "full" ? (
        <RunCalls steps={pick.steps} />
      ) : pick.kind === "recent" ? (
        <>
          <p data-part="log-note" role="status">
            {pick.note}
          </p>
          {pick.calls.map((c, i) => (
            <p key={i} className="spec-log-call" data-status={c.status}>
              {c.input === "" ? c.name : `${c.name} ${c.input}`}
            </p>
          ))}
        </>
      ) : (
        <p data-part="log-note" role={pick.kind === "failed" ? "alert" : "status"}>
          {note}
        </p>
      )}
    </section>
  );
}

// 規格站：左欄點哪一份，中欄就只放那一份。底部固定的核准與退回在 SpecBar。
export function Spec({
  task,
  tasks,
  spec,
  relation,
  waiting,
  onSpecDone,
  doc = null,
  fetchPlans,
  writing = false,
  share = null,
}: {
  task: Task;
  tasks: Task[];
  spec: SpecState;
  relation: RelationView | undefined;
  waiting: boolean;
  onSpecDone: () => void;
  // 開哪一份（左欄點的）。沒指定就開等你核准的那一份，沒有就開需求。
  doc?: DocTab | null;
  // 測試用：換掉讀方案清單的請求。
  fetchPlans?: () => Promise<PlansResponse>;
  // 開的這一份正是規格站正在寫的那一份：中欄放執行紀錄，不放規格內容。
  writing?: boolean;
  // 右欄讀到的執行紀錄，中間共用。
  share?: RunShare | null;
}): ReactNode {
  const nav = useTaskNav();
  const feature = spec.phase === "loaded" ? spec.feature : null;
  const tab: DocTab = doc ?? (feature === null ? "requirements" : defaultTab(feature));
  const children = relation !== undefined && relation.status === "ok" ? relation.children : [];
  return (
    <>
      <section data-block="spec-docs" aria-label="規格文件">
        {writing ? (
          <WritingLog share={share} />
        ) : feature === null ? (
          spec.phase === "failed" ? (
            <MText role="alert" className="round-none">{`讀不到規格：${spec.reason}`}</MText>
          ) : spec.phase === "none" ? (
            <MText className="round-none">這筆任務沒有規格。</MText>
          ) : (
            <SpecSkel h="12em" />
          )
        ) : !written(feature, tab) ? (
          <MText className="round-none" data-doc-empty="">還沒寫</MText>
        ) : (
          <SpecDocs
            feature={feature}
            toc={false}
            tabs={false}
            annotate={waiting}
            tab={tab}
            tasksView={<TasksView feature={feature} children={children} tasks={tasks} />}
            screen={
              <div data-block="spec-ui" aria-label="畫面方案">
                {screenFiles(feature).length === 0 ? (
                  <MText className="round-none">還沒有畫面方案</MText>
                ) : (
                  <SpecPlans feature={feature.name} {...(fetchPlans === undefined ? {} : { fetchPlans })} />
                )}
                {waiting ? <AnnotateEntry feature={feature} onDone={onSpecDone} /> : null}
              </div>
            }
          />
        )}
      </section>
      {waiting && feature !== null ? (
        <SpecBar
          feature={feature}
          viewing={tab}
          onView={(g) => {
            nav.go(stepHref(task.number, STEP_OF_GATE[g]), { push: true });
          }}
          onDone={onSpecDone}
        />
      ) : null}
    </>
  );
}
