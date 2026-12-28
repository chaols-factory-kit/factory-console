import { List, Text as MText } from "@mantine/core";
import { useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { SpecFeature, Task } from "../../../shared/model.ts";
import { runRows, type RunRow } from "../../../shared/run-rows.ts";
import type { SpecState } from "../../detail/Now.tsx";
import { Icon } from "../../icons/Icon.tsx";
import { BoxIcon, StateDispatchWait, StateRunning } from "../../icons/index.ts";
import { Done } from "../../icons/index.ts";
import type { RunShare } from "../run/RunRail.tsx";
import { SpecDocs, screenFiles, type DocTab } from "../../docs/SpecDocs.tsx";
import type { RelationView } from "../../relations/useRelations.ts";
import { Busy } from "../../ready/ColumnBusy.tsx";
import { Skel } from "../../skeleton/Skel.tsx";
import { approvableGate, gateStates, type Gate } from "../../specs/ApprovalBar.tsx";
import { AnnotateEntry } from "../../specs/annotate/AnnotatePage.tsx";
import { Text } from "../../Text.tsx";
import type { PlansResponse } from "../../../shared/annotate.ts";
import { Stepper, type RoundSpec, type StepSpec } from "../stepper/Stepper.tsx";
import { SpecBar } from "./SpecBar.tsx";
import { SpecPlans } from "./SpecPlans.tsx";
import { DoneDecision, DoneRun, OnOpen, WritingLog } from "./SpecSteps.tsx";
import { WaitBody } from "./WaitBody.tsx";
import { waitLine } from "./waitLine.ts";
import { WaitViewContext } from "./WaitViewContext.ts";
import { specSteps, type SpecDoc, type SpecStep, type SpecVersionLike } from "./specSteps.ts";
import { childOfRow, taskRows } from "./taskRows.ts";
import { useSpecVersions, type SpecVersionsCache, type SpecVersionsState } from "./useSpecVersions.ts";
import { decisionKey } from "../decisionKey.ts";
import { StepperSkel } from "../stepper/StepperSkel.tsx";

// 進來先開哪個：等你核准的那一道；沒有就開需求。
export function defaultTab(feature: SpecFeature): DocTab {
  return approvableGate(feature) ?? "requirements";
}

// 規格還沒讀到：照 stepper 排的骨架。
function SpecSkel(): ReactNode {
  return (
    <Busy>
      <StepperSkel />
    </Busy>
  );
}

// 舊的一輪的那一版還沒讀到：只占那一步裡面的位置，外層 role="status"。
function OldVersionSkel(): ReactNode {
  return (
    <Busy>
      <div role="status" aria-label="讀取中">
        <Skel w="100%" h="6em" />
      </div>
    </Busy>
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

const FILE_OF: Record<Exclude<DocTab, "screen">, string> = { requirements: "requirements.md", design: "design.md", tasks: "tasks.md" };
const gateOf = (tab: DocTab): Gate => (tab === "screen" ? "requirements" : tab);

// 這一份寫好了沒。讀不到規格狀態時當寫好了。
function written(feature: SpecFeature, tab: DocTab): boolean {
  const s = gateStates(feature);
  if (s === null) return true;
  return s[gateOf(tab)].generated;
}

function ms(iso: string | undefined | null): number | null {
  if (iso === undefined || iso === null) return null;
  const t = Date.parse(iso);
  return Number.isFinite(t) ? t : null;
}

// 規格站所有輪的那幾列，由舊到新。清單還沒讀到、沒有任何一輪都是空的。
function stationRows(task: Task, share: RunShare | null): RunRow[] {
  const list = share?.list;
  if (list === undefined || list.phase !== "loaded" || list.result.status !== "ok") return [];
  return runRows(list.result.runs, task.line?.stations ?? [])
    .filter((r) => r.station === "規格")
    .sort((a, b) => a.n - b.n);
}

// 歷史讀不到時：只有現在這一版 spec.json，當成一輪。時間取所有已知時間的最後一刻，才排得進去。
function standIn(feature: SpecFeature, task: Task, rows: RunRow[]): SpecVersionLike[] {
  const times = [
    ...rows.map((r) => ms(r.started_at)),
    ...(task.decisions ?? []).map((d) => ms(d.at)),
    ...(task.line?.stations.flatMap((s) => s.label_events.map((e) => ms(e.at))) ?? []),
  ].filter((t): t is number => t !== null);
  const at = times.length === 0 ? "2000-01-01T00:00:00Z" : new Date(Math.max(...times) + 1).toISOString();
  return [{ at, sha: feature.spec_json.sha, content: feature.spec_json.content }];
}

// 這一輪的那一版：不晚於產出那一刻（容許 spec.json 比文件晚幾十秒進 commit）的最後一版。
function versionAt(versions: { at: string; sha: string; content: string }[], at: number | null): { sha: string; content: string } | null {
  if (versions.length === 0) return null;
  if (at === null) return versions[versions.length - 1] as { sha: string; content: string };
  const hit = versions.filter((v) => (ms(v.at) ?? Number.POSITIVE_INFINITY) <= at + 60_000).at(-1);
  return hit ?? (versions[0] as { sha: string; content: string });
}

const RETURN_HEAD = (gate: Gate): string => `## 廠主：退回 ${gate}`;

// 規格站：左欄點哪一份，中欄就是那一份自己的 stepper。核准與退回在「決定」那一步，沒有決定在等的時候放在底部。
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
  versionsCache,
}: {
  // 讀過的歷史由任務頁持有：切站再切回不再讀。沒給就只活在這個元件裡。
  versionsCache?: SpecVersionsCache;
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
  // 開的這一份正是規格站正在寫的那一份：沒有歷史可排時，中欄只放這一輪的執行紀錄。
  writing?: boolean;
  // 右欄讀到的執行紀錄，中間共用。
  share?: RunShare | null;
}): ReactNode {
  const waitView = useContext(WaitViewContext);
  const feature = spec.phase === "loaded" ? spec.feature : null;
  const tab: DocTab = doc ?? (feature === null ? "requirements" : defaultTab(feature));
  const children = relation !== undefined && relation.status === "ok" ? relation.children : [];
  const rows = useMemo(() => stationRows(task, share), [task, share]);

  // 切輪靠 spec.json 的歷史：快取，spec.json 換版才重讀。其他文件的歷史等廠主展開那一輪的文件才讀。
  const rev = feature?.spec_json.sha;
  const history = useSpecVersions(feature?.name ?? "", "spec.json", feature !== null, versionsCache, rev);
  const [wanted, setWanted] = useState<string | null>(null);
  const docFile = tab === "screen" ? null : FILE_OF[tab];
  const docHistory = useSpecVersions(feature?.name ?? "", docFile ?? "requirements.md", feature !== null && docFile !== null && wanted === docFile, versionsCache, rev);
  const wantDoc = useCallback(() => setWanted(docFile), [docFile]);

  const specVersions: SpecVersionLike[] | null = useMemo(() => {
    if (feature === null) return null;
    if (history.phase === "loaded") return history.versions;
    if (history.phase === "unavailable") return standIn(feature, task, rows);
    return null;
  }, [feature, history, task, rows]);

  const rounds = useMemo(
    () => (specVersions === null ? { rounds: [] } : specSteps(task, tab as SpecDoc, rows, specVersions)),
    [specVersions, task, tab, rows],
  );

  // 核准與退回只放在正在等核准的那一道；需求與畫面同一道，兩份都放。
  const bar =
    waiting && feature !== null && gateOf(tab) === approvableGate(feature) ? <SpecBar feature={feature} onDone={onSpecDone} /> : null;

  if (feature === null) {
    return (
      <section data-block="spec-docs" aria-label="規格文件">
        {writing ? (
          <Stepper rounds={[{ n: 1, steps: [{ key: "執行紀錄", title: "執行紀錄", state: "current", icon: <Icon of={StateRunning} size={16} />, children: <WritingLog share={share} /> }] }]} />
        ) : spec.phase === "failed" ? (
          <MText role="alert" className="round-none">{`讀不到規格：${spec.reason}`}</MText>
        ) : spec.phase === "none" ? (
          <MText className="round-none">這筆任務沒有規格。</MText>
        ) : (
          <SpecSkel />
        )}
      </section>
    );
  }

  if (specVersions === null) {
    return (
      <section data-block="spec-docs" aria-label="規格文件">
        <SpecSkel />
      </section>
    );
  }

  const gate = gateOf(tab);
  const stationComments = (task.line?.stations.find((s) => s.station === "規格")?.comments ?? []).filter((c) => !c.impersonated);
  const produceAt = (s: SpecStep): number | null => (s.versionIndex === undefined ? null : ms(specVersions[s.versionIndex]?.at));
  const roundStarts = rounds.rounds.map((r) => {
    const d = r.steps.find((s) => s.versionIndex !== undefined);
    return d === undefined ? null : produceAt(d);
  });
  const lastN = rounds.rounds.at(-1)?.n ?? 0;
  let barInStep = false;

  const docBody = (r: { n: number }, s: SpecStep): ReactNode => {
    if (tab === "screen") {
      return (
        <div data-block="spec-ui" aria-label="畫面方案">
          {screenFiles(feature).length === 0 ? (
            <MText className="round-none">還沒有畫面方案</MText>
          ) : (
            <SpecPlans feature={feature.name} {...(fetchPlans === undefined ? {} : { fetchPlans })} />
          )}
          {waiting && r.n === lastN ? <AnnotateEntry feature={feature} onDone={onSpecDone} /> : null}
        </div>
      );
    }
    if (r.n === lastN) {
      // 最後一輪：就是現在這一版，也是核准與標註對到的那一版。
      return (
        <SpecDocs
          feature={feature}
          toc={false}
          tabs={false}
          annotate={waiting}
          tab={tab}
          tasksView={<TasksView feature={feature} children={children} tasks={tasks} />}
        />
      );
    }
    return (
      <OnOpen onOpen={wantDoc}>
        <OldVersion feature={feature} tab={tab} state={docHistory} at={produceAt(s)} />
      </OnOpen>
    );
  };

  const stepSpec = (r: { n: number; steps: SpecStep[] }, k: number, s: SpecStep): StepSpec => {
    const base = { key: s.key, title: s.title, state: s.state, ...(s.time === undefined ? {} : { time: s.time }) };
    switch (s.title) {
      case "待派工": {
        const line = waitLine(task, waitView);
        return { ...base, title: line.title, icon: <Icon of={StateDispatchWait} size={16} />, children: <WaitBody line={line} /> };
      }
      case "執行紀錄":
        return {
          ...base,
          icon: <Icon of={StateRunning} size={16} />,
          children: s.state === "current" ? <WritingLog share={share} /> : <DoneRun task={task} runN={s.runN ?? null} />,
        };
      case "決定": {
        const from = roundStarts[k] ?? Number.NEGATIVE_INFINITY;
        const to = roundStarts.slice(k + 1).find((t) => t !== null) ?? Number.POSITIVE_INFINITY;
        const inWindow = (at: string): boolean => {
          const t = ms(at);
          return t !== null && t >= from && t < (to ?? Number.POSITIVE_INFINITY);
        };
        let body: ReactNode;
        const d = s.auto === true ? undefined : (task.decisions ?? []).filter((x) => x.station === "spec" && x.who === "owner" && inWindow(x.at) && (x.gate === undefined || x.gate === gate)).at(-1);
        // 右欄點這一筆決定時，靠它找到這一步。
        const withKey = d === undefined ? base : { ...base, decisionKey: decisionKey(task, d) };
        if (s.outcome === "approved") {
          // 原話只在廠主自己核准、而且那一筆有原話時才引用；自動核准不引用。
          body = <DoneDecision outcome="approved" auto={s.auto === true} quote={d?.quote ?? null} />;
        } else {
          const c = stationComments.filter((x) => inWindow(x.at) && x.body.startsWith(RETURN_HEAD(gate))).at(-1);
          const quote = c === undefined ? null : c.body.slice(RETURN_HEAD(gate).length).trim();
          body = <DoneDecision outcome="returned" quote={quote === "" ? null : quote} />;
        }
        return { ...withKey, icon: <Icon of={BoxIcon.規格關卡} size={16} />, children: body };
      }
      default: {
        // 還在等核准時，最後一輪的文件那一步就是最後一步：按鈕放在它的底部。
        const here = bar !== null && r.n === lastN && r.steps[r.steps.length - 1] === s;
        if (here) barInStep = true;
        return {
          ...base,
          icon: <Icon of={BoxIcon.規格} size={16} />,
          children: (
            <>
              {docBody(r, s)}
              {here ? bar : null}
            </>
          ),
        };
      }
    }
  };

  const specs: RoundSpec[] = rounds.rounds.map((r, k) => ({
    n: r.n,
    steps: r.steps.map((s) => stepSpec(r, k, s)),
    ...(r.time === undefined ? {} : { time: r.time }),
  }));
  const empty = specs.length === 0;

  return (
    <section data-block="spec-docs" aria-label="規格文件">
      {empty ? (
        writing ? (
          <Stepper rounds={[{ n: 1, steps: [{ key: "執行紀錄", title: "執行紀錄", state: "current", icon: <Icon of={StateRunning} size={16} />, children: <WritingLog share={share} /> }] }]} />
        ) : !written(feature, tab) ? (
          <MText className="round-none" data-doc-empty="">還沒寫</MText>
        ) : null
      ) : (
        <Stepper rounds={specs} />
      )}
      {barInStep || feature === null ? null : bar === null ? null : <SpecBar feature={feature} onDone={onSpecDone} flat />}
    </section>
  );
}

// 舊的一輪的那一版全文。歷史還沒讀到寫讀取中，讀不到只對這一輪寫原因，不擋其他步驟。
function OldVersion({ feature, tab, state, at }: { feature: SpecFeature; tab: DocTab; state: SpecVersionsState; at: number | null }): ReactNode {
  if (tab === "screen") return null;
  if (state.phase === "idle" || state.phase === "loading") return <OldVersionSkel />;
  if (state.phase === "unavailable") return <p data-part="log-note" role="status">讀不到這一版</p>;
  const v = versionAt(state.versions, at);
  if (v === null) return <p data-part="log-note" role="status">讀不到這一版</p>;
  const file = FILE_OF[tab];
  const old: SpecFeature = { ...feature, files: { ...feature.files, [file]: { content: v.content, sha: v.sha } } };
  return <SpecDocs feature={old} toc={false} tabs={false} annotate={false} tab={tab} />;
}
