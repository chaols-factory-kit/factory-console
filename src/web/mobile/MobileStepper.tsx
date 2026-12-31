import { UnstyledButton } from "@mantine/core";
import { useContext, useMemo, useRef, type ComponentProps, type MutableRefObject, type ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { stoppedKind } from "../../shared/stoppedKind.ts";
import { waitingOn } from "../../shared/waiting-on.ts";
import { WaitViewContext } from "../task/stations/WaitViewContext.ts";
import { stationStates } from "../../shared/task-stations.ts";
import type { Held } from "../detail/useQueueTrail.ts";
import { HaltWaitStep } from "../halt/HaltWaitStep.tsx";
import { TaskHaltContext } from "../halt/TaskHaltContext.ts";
import { Icon } from "../icons/Icon.tsx";
import type { RelationsState, RelationView } from "../relations/useRelations.ts";
import { RunPlaceContext } from "../task/run/RunPlaceTag.tsx";
import { useRunShare } from "../task/run/useRunShare.ts";
import { Implement } from "../task/stations/Implement.tsx";
import { Review } from "../task/stations/Review.tsx";
import { Ship } from "../task/stations/Ship.tsx";
import { TriageScene as Triage } from "../task/stations/TriageScene.tsx";
import type { HeldDetail } from "../task/stations/usePullDetail.ts";
import { Verify } from "../task/stations/Verify.tsx";
import { parentGateOf } from "../task/parentGate.ts";
import { MARK, STATUS_NAME, stepLabel } from "../task/StepRail.tsx";
import { ReadingScope } from "../task/ReadingScope.tsx";
import { ReadingToc, TOC_STEPS } from "../task/ReadingToc.tsx";
import { Body } from "../task/stations/Body.tsx";
import { stationOfStep } from "../task/stepHref.ts";
import { useReadingToc } from "../task/useReadingToc.ts";
import { awaitingSubtasks, stepOfStation, type Step, type StepKey } from "../task/steps.ts";
import { SubtaskList } from "../task/SubtaskList.tsx";
import type { TaskKind } from "../task/taskKind.ts";
import { kindText, resolve, useSpecList, type SpecList, type SpecRef } from "./MobileHome.tsx";
import { MobileStopped } from "./MobileStopped.tsx";

// 手機任務頁的直步驟列（specs/mobile-task-page-subtract 第 2 塊）。
// 分兩塊：stepper 一塊，被選著那一站的內容一塊（specs/mobile-task-step-tabs 第 1 塊）。
// 會送出的只有停下來那一塊的「重新派工」（specs/mobile-stopped-detail），其餘只讀。
// 內文與留言是別人寫的字，一律當文字節點放，不當 Markdown 或 HTML。

type States = ReturnType<typeof stationStates>;

// 一進頁面選著哪一站：已關閉是上線；否則等你決定的站，沒有就現在的站。主任務拆完在等子任務是子任務。
// 已關閉的任務清單裡是精簡版，上線站還沒走到，所以不看它能不能展開（完整版讀到就能）。
// 其他情況挑到的步驟不能展開就退到內文。
export function initialStep(task: Task, steps: Step[], states: States, kind: TaskKind = "unknown"): StepKey {
  if (task.state === "closed") return "ship";
  const key: StepKey = awaitingSubtasks(task, kind)
    ? "subtasks"
    : stepOfStation(kind, states.stations.find((s) => s.status === "waiting")?.key ?? states.current);
  return steps.find((s) => s.key === key)?.selectable === true ? key : "body";
}

// 規格清單：呼叫端給了就用；沒給（App 手機分支進頁不讀）就在這一格掛上時才讀一次。
function Fetched({ children }: { children: (l: SpecList) => ReactNode }): ReactNode {
  return children(useSpecList());
}

function WithSpecs({ given, children }: { given: SpecRef[]; children: (l: SpecList) => ReactNode }): ReactNode {
  return given.length > 0 ? children({ phase: "loaded", specs: given }) : <Fetched>{children}</Fetched>;
}

// 讀到清單而且沒有這一筆，才能寫沒有規格。
function SpecLink({ task, list }: { task: Task; list: SpecList }): ReactNode {
  if (list.phase === "loading") return <p role="status">讀取中</p>;
  if (list.phase === "failed") return <p role="alert">讀不到規格：{list.reason}</p>;
  const hit = list.specs.find((s) => s.issue === task.number);
  if (hit === undefined) return <p>這筆任務沒有規格</p>;
  return (
    <a className="m-step-go" href={`#/m/spec/${encodeURIComponent(hit.name)}`}>
      看規格
    </a>
  );
}

// 等你決定的那一站：連到關卡頁；對不到就寫等什麼。
function GateLink({ task, specs }: { task: Task; specs: SpecRef[] }): ReactNode {
  const r = resolve(task, specs);
  if (r.kind === "other") {
    const text = task.line.waiting.length > 0 ? task.line.waiting.join("、") : r.item.text;
    return <p className="m-step-waiting">{text}</p>;
  }
  return (
    <a className="m-step-go" href={r.href}>
      {kindText(r)}
    </a>
  );
}

// 實作站要輪清單才排得出「執行紀錄」那一列與「等了 N」。電腦版由任務頁讀，手機在這一格掛上時才讀。
function ImplementWithRuns({ task, repo, detailCache }: { task: Task; repo: string; detailCache: MutableRefObject<HeldDetail | null> }): ReactNode {
  const share = useRunShare(task);
  return <Implement task={task} repo={repo} detailCache={detailCache} share={share} />;
}

// 驗證站一樣：輪清單在這一格掛上時才讀。
function VerifyWithRuns(props: Omit<ComponentProps<typeof Verify>, "share">): ReactNode {
  const share = useRunShare(props.task);
  return <Verify {...props} share={share} />;
}

export interface StepContentProps {
  task: Task;
  tasks: Task[];
  states: States;
  relation: RelationView | undefined;
  relations: RelationsState;
  repo: string;
  specs: SpecRef[];
  selected: StepKey;
  // 子任務清單用。
  now: string;
  // 步驟列裡沒有目前那一步（子任務停在分辨或規格站）：一進頁面停在內文。
  unlisted?: boolean;
}

// 被選著那一站的內容。在 stepper 之下，不在 stepper 裡。
export function StepContent({ task, tasks, states, relation, relations, repo, specs, selected, now, unlisted = false }: StepContentProps): ReactNode {
  const scopeRef = useRef<HTMLDivElement | null>(null);
  // 驗證站的目錄只列文章的標題：停下來的說明是介面的字。
  const toc = useReadingToc(scopeRef, selected, { articlesOnly: selected === "verify" });
  const paused = useContext(TaskHaltContext) !== null;
  // 讀取結果存在 ref：換站再換回來不重讀。
  const queueCache = useRef<Held | null>(null);
  const detailCache = useRef<HeldDetail | null>(null);
  const waitingKey = states.stations.find((s) => s.status === "waiting")?.key ?? null;
  // 停下來的說明只在停下來的那一站（等你決定的站，沒有就是現在的站）。分辨站照原本畫；
  // 由子任務代表的站不畫（specs/mobile-stopped-detail/design.md 6 的四個條件）。
  const stopped = stoppedKind(task);
  const stoppedAt = states.stations.find((s) => s.key === (waitingKey ?? states.current) && s.key !== "triage" && !s.byChildren)?.key ?? null;
  // 排隊中的任務在等誰：算一次，各站「待派工」那一步讀（specs/task-queued-step/design.md 6 的 B4）。
  const waitView = useMemo(
    () => (task.state === "open" && task.place?.state === "queued" ? waitingOn(task, relations, tasks) : null),
    [task, relations, tasks],
  );

  const content = (key: StepKey): ReactNode => {
    if (key === "body") {
      return (
        <>
          {/* 子任務停在分辨或規格站：步驟列沒有那一步，原因寫在一進頁面看到的內文上面。 */}
          {paused && unlisted ? <HaltWaitStep task={task} /> : null}
          <Body task={task} relation={relation} />
        </>
      );
    }
    if (key === "subtasks") {
      const childNumbers = relation !== undefined && relation.status === "ok" ? relation.children : [];
      // 現在等你決定的站是實作、審查、驗證時，接決定連結。
      const gate = waitingKey !== null && stepOfStation("parent", waitingKey) === "subtasks";
      return (
        <>
          <SubtaskList children={childNumbers} tasks={tasks} relations={relations} now={now} />
          {gate ? <GateLink task={task} specs={specs} /> : null}
        </>
      );
    }
    const station = stationOfStep(key);
    if (station === null) return null;
    // 規格底下四步只放規格連結，不是關卡，也不放留言。
    const sub = key.startsWith("spec-");
    const gate = !sub && station === waitingKey;
    let body: ReactNode = null;
    if (station === "triage") body = <Triage task={task} />;
    else if (station === "implement") body = <ImplementWithRuns task={task} repo={repo} detailCache={detailCache} />;
    else if (station === "review" || station === "verify") {
      // 主任務讀到了沒：不是已知就不算關卡設定（specs/gate-parent-loading/design.md 6 的 B4）。
      const pg = parentGateOf(task.number, relations, relation, tasks);
      const parent = pg.state === "known" ? pg.parent : null;
      body =
        station === "review" ? (
          <Review task={task} repo={repo} parent={parent} parentGate={pg.state} advice={false} />
        ) : (
          <VerifyWithRuns task={task} repo={repo} parent={parent} parentGate={pg.state} />
        );
    }
    else if (station === "ship") body = <Ship task={task} queueCache={queueCache} />;
    else if (station === "spec") {
      body = (
        <>
          {/* 手機的規格站沒有「待派工」那一步：派工暫停時補上。 */}
          {paused && !sub && states.current === "spec" ? <HaltWaitStep task={task} /> : null}
          <WithSpecs given={specs}>{(l) => <SpecLink task={task} list={l} />}</WithSpecs>
        </>
      );
    }
    // 各站元件自己放全文，這裡不再放留言區。
    // 規格關卡要靠規格清單才連得到；其他關卡不用，不多讀。
    const needSpecs = task.line.waiting_items.some((i) => i.kind === "spec-gate");
    return (
      <>
        {stopped !== null && key === stoppedAt ? <MobileStopped task={task} kind={stopped} stationKey={stoppedAt} now={now} /> : null}
        {body}
        {gate ? needSpecs ? <WithSpecs given={specs}>{(l) => <GateLink task={task} specs={l.phase === "loaded" ? l.specs : []} />}</WithSpecs> : <GateLink task={task} specs={specs} /> : null}
      </>
    );
  };

  return (
    <ReadingScope scopeRef={scopeRef} id="m-step-content" className="m-step-content" role="region" aria-labelledby={`m-step-${selected}`}>
      {TOC_STEPS.has(selected) ? <ReadingToc toc={toc} /> : null}
      <WaitViewContext.Provider value={waitView}>
        {/* 只有現在正在跑的那一站寫在哪一台跑。 */}
        <RunPlaceContext.Provider value={task.place?.state === "running" && stationOfStep(selected) === states.current ? task.number : null}>
          {content(selected)}
        </RunPlaceContext.Provider>
      </WaitViewContext.Provider>
    </ReadingScope>
  );
}

export interface MobileStepperProps {
  steps: Step[];
  selected: StepKey;
  onSelect: (key: StepKey) => void;
  // 按鈕 id 的前綴：主 stepper 是 "m-"，之後面板裡同一個元件用別的，id 不重複。
  idPrefix: string;
}

// 只畫步驟列，不畫內容。11 列都放。
export function MobileStepper({ steps, selected, onSelect, idPrefix }: MobileStepperProps): ReactNode {
  return (
    <div className="step-rail m-stepper" role="list" aria-label="任務的站">
      {steps.map((s, idx) => {
        const isLast = idx === steps.length - 1;
        const on = selected === s.key;
        const why = s.note !== "" ? s.note : STATUS_NAME[s.status];
        return (
          <div key={s.key} role="listitem" className="step-tab m-step" data-step={s.key} data-status={s.status} data-last={isLast ? "true" : undefined}>
            <UnstyledButton
              type="button"
              id={`${idPrefix}step-${s.key}`}
              className="m-step-btn"
              data-part="step"
              aria-current={on ? "true" : undefined}
              aria-controls={on ? "m-step-content" : undefined}
              aria-disabled={s.selectable ? undefined : true}
              onClick={s.selectable && !on ? () => onSelect(s.key) : undefined}
            >
              <span className="step-dot" aria-hidden="true">
                <span className="line-tab-mark">
                  <Icon of={MARK[s.status]} size={14} />
                </span>
              </span>
              <span className="step-text">
                <span className="line-tab-label">{stepLabel(s.key)}</span>
                {s.key === "body" ? null : <span className="line-tab-why">{why}</span>}
              </span>
            </UnstyledButton>
          </div>
        );
      })}
    </div>
  );
}
