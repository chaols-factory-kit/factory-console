import { Text as MText } from "@mantine/core";
import { useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { SpecFeature, Task } from "../../../shared/model.ts";
import { runRows, type RunRow } from "../../../shared/run-rows.ts";
import type { SpecState } from "../../detail/Now.tsx";
import { Icon } from "../../icons/Icon.tsx";
import { BoxIcon, StateDispatchWait, StateRunning } from "../../icons/index.ts";
import type { RunShare } from "../run/RunRail.tsx";
import { ReqJumpContext } from "../../docs/reqJump.ts";
import { SpecDocs, screenFiles, type DocTab } from "../../docs/SpecDocs.tsx";
import { TasksDoc } from "../../docs/TasksDoc.tsx";
import { useIsMobile } from "../../useIsMobile.ts";
import type { RelationsState, RelationView } from "../../relations/useRelations.ts";
import { Busy } from "../../ready/ColumnBusy.tsx";
import { Skel } from "../../skeleton/Skel.tsx";
import { approvableGate, gateStates, type Gate } from "../../specs/ApprovalBar.tsx";
import { AnnotateEntry } from "../../specs/annotate/AnnotatePage.tsx";
import type { PlansResponse } from "../../../shared/annotate.ts";
import { Stepper, type RoundSpec, type StepSpec } from "../stepper/Stepper.tsx";
import { SpecBar } from "./SpecBar.tsx";
import { SpecPlans } from "./SpecPlans.tsx";
import { DoneDecision, DoneRun, OnOpen, WritingLog } from "./SpecSteps.tsx";
import { WaitBody } from "./WaitBody.tsx";
import { waitLine } from "./waitLine.ts";
import { WaitViewContext } from "./WaitViewContext.ts";
import { HaltWaitStep, useHaltRounds } from "../../halt/HaltWaitStep.tsx";
import { TaskHaltContext } from "../../halt/TaskHaltContext.ts";
import { specDocStep } from "../specStep.ts";
import { specSteps, type SpecDoc, type SpecStep, type SpecSteps, type SpecVersionLike } from "./specSteps.ts";
import { useSpecVersions, type SpecVersionsCache, type SpecVersionsState } from "./useSpecVersions.ts";
import { decisionKey } from "../decisionKey.ts";
import { actionOf } from "../decisionLine.ts";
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

// 歷史讀不到、或還沒跟上時：現在這一版 spec.json 當成最後一版。時間取所有已知時間的最後一刻，才排得進去。
function standIn(feature: SpecFeature, task: Task, rows: RunRow[], known: SpecVersionLike[]): SpecVersionLike {
  const times = [
    ...known.map((v) => ms(v.at)),
    ...rows.map((r) => ms(r.started_at)),
    ...(task.decisions ?? []).map((d) => ms(d.at)),
    ...(task.line?.stations.flatMap((s) => s.label_events.map((e) => ms(e.at))) ?? []),
  ].filter((t): t is number => t !== null);
  const at = times.length === 0 ? "2000-01-01T00:00:00Z" : new Date(Math.max(...times) + 1).toISOString();
  return { at, sha: feature.spec_json.sha, content: feature.spec_json.content };
}

// 現在的 spec.json 說這一份寫好了，排出來的最後一輪卻沒有它的那一步，或那一輪已經退回：歷史還沒跟上。
function lacksDoc(feature: SpecFeature, tab: DocTab, built: SpecSteps): boolean {
  if (gateStates(feature)?.[gateOf(tab)].generated !== true) return false;
  const last = built.rounds.at(-1)?.steps ?? [];
  return !last.some((s) => s.versionIndex !== undefined) || last.some((s) => s.outcome === "returned");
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
  relations,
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
  // 拆單的分批圖要讀子任務之間的關係。沒給就不畫圖。
  relations?: RelationsState;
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
  // 派工暫停中：還沒起工人，不放空的執行紀錄，放「待派工」與原因。
  const paused = useContext(TaskHaltContext) !== null;
  const withHalt = useHaltRounds(task, "spec");
  const reqJump = useContext(ReqJumpContext);
  const feature = spec.phase === "loaded" ? spec.feature : null;
  const tab: DocTab = doc ?? (feature === null ? "requirements" : defaultTab(feature));
  const mobile = useIsMobile();
  const rows = useMemo(() => stationRows(task, share), [task, share]);

  // 切輪靠 spec.json 的歷史：快取，檔案變了才重讀。其他文件的歷史等廠主展開那一輪的文件才讀。
  const history = useSpecVersions(feature?.name ?? "", "spec.json", feature !== null, versionsCache, feature?.spec_json.sha);
  const [wanted, setWanted] = useState<string | null>(null);
  const docFile = tab === "screen" ? null : FILE_OF[tab];
  const docHistory = useSpecVersions(feature?.name ?? "", docFile ?? "requirements.md", feature !== null && docFile !== null && wanted === docFile, versionsCache, feature?.files[docFile ?? "requirements.md"]?.sha);
  const wantDoc = useCallback(() => setWanted(docFile), [docFile]);

  // null：還排不出來，畫讀取中。
  const built = useMemo((): { versions: SpecVersionLike[]; rounds: SpecSteps["rounds"] } | null => {
    if (feature === null || history.phase === "idle") return null;
    const build = (versions: SpecVersionLike[]) => ({ versions, ...specSteps(task, tab as SpecDoc, rows, versions) });
    const known = history.phase === "loaded" ? history.versions : history.previous;
    if (history.phase === "loading") {
      // 重讀中：舊的歷史排得出現在這一份就先留著，不閃讀取中。
      if (known === undefined || known.length === 0) return null;
      const old = build(known);
      return lacksDoc(feature, tab, old) ? null : old;
    }
    if (known === undefined || known.length === 0) return build([standIn(feature, task, rows, [])]);
    const read = build(known);
    return lacksDoc(feature, tab, read) ? build([...known, standIn(feature, task, rows, known)]) : read;
  }, [feature, history, task, tab, rows]);

  // 核准與退回只放在正在等核准的那一道；需求與畫面同一道，兩份都放。
  const bar =
    waiting && feature !== null && gateOf(tab) === approvableGate(feature) ? <SpecBar feature={feature} task={task} onDone={onSpecDone} /> : null;

  // 正在寫、還沒有東西可排：這一輪的執行紀錄。
  const pending = paused ? (
    <HaltWaitStep task={task} />
  ) : (
    <Stepper rounds={[{ n: 1, steps: [{ key: "執行紀錄", title: "執行紀錄", state: "current", icon: <Icon of={StateRunning} size={16} />, children: <WritingLog share={share} /> }] }]} />
  );

  if (feature === null) {
    return (
      <section data-block="spec-docs" aria-label="規格文件">
        {writing ? (
          pending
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

  if (built === null) {
    return (
      <section data-block="spec-docs" aria-label="規格文件">
        <SpecSkel />
      </section>
    );
  }

  const gate = gateOf(tab);
  const stationComments = (task.line?.stations.find((s) => s.station === "規格")?.comments ?? []).filter((c) => !c.impersonated);
  const produceAt = (s: SpecStep): number | null => (s.versionIndex === undefined ? null : ms(built.versions[s.versionIndex]?.at));
  const roundStarts = built.rounds.map((r) => {
    const d = r.steps.find((s) => s.versionIndex !== undefined);
    return d === undefined ? null : produceAt(d);
  });
  const lastN = built.rounds.at(-1)?.n ?? 0;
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
          {waiting && r.n === lastN ? <AnnotateEntry feature={feature} task={task} onDone={onSpecDone} /> : null}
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
          reqJump={reqJump}
          tasksView={<TasksDoc feature={feature} annotate={waiting} mobile={mobile} linked {...(relations === undefined ? {} : { graph: { tasks, relations } })} />}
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
        // 核准那一步找核准的決定，退回那一步找退回的（action 是「決定」）。
        const wanted = s.outcome === "approved" ? "核准" : "決定";
        const d =
          s.auto === true
            ? undefined
            : (task.decisions ?? [])
                .filter((x) => x.station === "spec" && (x.who === "owner" || x.who === "proxy") && actionOf(x) === wanted && inWindow(x.at) && (x.gate === undefined || x.gate === gate))
                .at(-1);
        const proxy = d?.who === "proxy";
        // 右欄點這一筆決定時，靠它找到這一步。
        const withKey = d === undefined ? base : { ...base, decisionKey: decisionKey(task, d) };
        if (s.outcome === "approved") {
          // 原話只在廠主核准或代核准、而且那一筆有原話時才引用；自動核准不引用。
          body = <DoneDecision outcome="approved" auto={s.auto === true} proxy={proxy} quote={d?.quote ?? null} />;
        } else {
          const c = stationComments.filter((x) => inWindow(x.at) && x.body.startsWith(RETURN_HEAD(gate))).at(-1);
          const quote = c === undefined ? null : c.body.slice(RETURN_HEAD(gate).length).trim();
          body = <DoneDecision outcome="returned" proxy={proxy} quote={quote === "" ? null : quote} />;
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

  const rounds: RoundSpec[] = built.rounds.map((r, k) => ({
    n: r.n,
    steps: r.steps.map((s) => stepSpec(r, k, s)),
    ...(r.time === undefined ? {} : { time: r.time }),
  }));
  // 派工暫停中：原因只寫在正在寫的那一份，或跟隨中預設開的那一份。
  const specs = withHalt(rounds, writing || specDocStep(feature, "follow") === `spec-${tab}`);
  const empty = specs.length === 0;
  // 跳到需求、或剛回到拆單：最後一輪那一份文件的那一步要打開。
  const jumping = (tab === "requirements" && reqJump?.active != null) || (tab === "tasks" && reqJump?.restore != null);
  const docStep = jumping ? built.rounds.at(-1)?.steps.find((s) => s.versionIndex !== undefined) : undefined;
  const reveal = docStep === undefined ? null : `${lastN}-${docStep.key}`;

  return (
    <section data-block="spec-docs" aria-label="規格文件">
      {history.phase === "unavailable" && history.previous !== undefined ? (
        <p data-part="log-note" role="status">{`讀不到規格的歷史版本：${history.reason}`}</p>
      ) : null}
      {empty ? (
        writing ? (
          pending
        ) : !written(feature, tab) ? (
          <MText className="round-none" data-doc-empty="">還沒寫</MText>
        ) : null
      ) : (
        <Stepper rounds={specs} reveal={reveal} />
      )}
      {barInStep || feature === null ? null : bar === null ? null : <SpecBar feature={feature} task={task} onDone={onSpecDone} flat />}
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
  // 舊版的拆單一樣是全文。不標註。
  return <SpecDocs feature={old} toc={false} tabs={false} annotate={false} tab={tab} tasksView={<TasksDoc feature={old} annotate={false} mobile={false} />} />;
}
