import { UnstyledButton } from "@mantine/core";
import { useRef, type ReactNode } from "react";
import type { Comment, Task } from "../../shared/model.ts";
import { keyOfStation, stationStates, type StationKey } from "../../shared/task-stations.ts";
import type { Held } from "../detail/useQueueTrail.ts";
import { Icon } from "../icons/Icon.tsx";
import type { RelationsState, RelationView } from "../relations/useRelations.ts";
import { Implement } from "../task/stations/Implement.tsx";
import { Review } from "../task/stations/Review.tsx";
import { Ship } from "../task/stations/Ship.tsx";
import { Triage } from "../task/stations/Triage.tsx";
import type { HeldDetail } from "../task/stations/usePullDetail.ts";
import { Verify } from "../task/stations/Verify.tsx";
import { MARK, STATUS_NAME, stepLabel } from "../task/StepRail.tsx";
import { stationOfStep } from "../task/stepHref.ts";
import type { Step, StepKey } from "../task/steps.ts";
import { formatTime } from "../time.ts";
import { kindText, resolve, useSpecRefs, type SpecRef } from "./MobileHome.tsx";

// 手機任務頁的直步驟列（specs/mobile-task-page-subtract 第 2 塊）。
// 分兩塊：stepper 一塊，被選著那一站的內容一塊（specs/mobile-task-step-tabs 第 1 塊）。只讀：沒有任何會送出的東西。
// 內文與留言是別人寫的字，一律當文字節點放，不當 Markdown 或 HTML。

type States = ReturnType<typeof stationStates>;

// 一進頁面選著哪一站：已關閉是上線；否則等你決定的站，沒有就現在的站。
// 已關閉的任務清單裡是精簡版，上線站還沒走到，所以不看它能不能展開（完整版讀到就能）。
// 其他情況挑到的步驟不能展開就退到內文。
export function initialStep(task: Task, steps: Step[], states: States): StepKey {
  if (task.state === "closed") return "ship";
  const key: StepKey = states.stations.find((s) => s.status === "waiting")?.key ?? states.current;
  return steps.find((s) => s.key === key)?.selectable === true ? key : "body";
}

// 一站自己的留言，由舊到新；同一時間的保持原順序。
// 標題像那一站、但不是設定的帳號寫的留言（impersonated）不算，跟電腦版一樣不畫。
export function stationComments(task: Task, key: StationKey): Comment[] {
  const view = task.line?.stations.find((s) => keyOfStation(s.station) === key);
  return (view?.comments ?? [])
    .filter((c) => !c.impersonated)
    .map((c, i) => ({ c, i, t: Date.parse(c.at) }))
    .sort((a, b) => (Number.isNaN(a.t) || Number.isNaN(b.t) ? a.i - b.i : a.t - b.t || a.i - b.i))
    .map((x) => x.c);
}

// 規格清單：呼叫端給了就用；沒給（App 手機分支進頁不讀）就在這一格掛上時才讀一次。
function Fetched({ children }: { children: (s: SpecRef[]) => ReactNode }): ReactNode {
  return children(useSpecRefs());
}

function WithSpecs({ given, children }: { given: SpecRef[]; children: (s: SpecRef[]) => ReactNode }): ReactNode {
  return given.length > 0 ? children(given) : <Fetched>{children}</Fetched>;
}

function SpecLink({ task, specs }: { task: Task; specs: SpecRef[] }): ReactNode {
  const hit = specs.find((s) => s.issue === task.number);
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

function StepComments({ comments }: { comments: Comment[] }): ReactNode {
  if (comments.length === 0) return null;
  return (
    <div className="m-task-comments" role="list" aria-label="這一站的留言">
      {comments.map((c, i) => (
        <div role="listitem" key={`${c.at}-${i}`}>
          <div className="m-task-comment-head">{formatTime(c.at)}</div>
          <p className="m-task-text">{c.body}</p>
        </div>
      ))}
    </div>
  );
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
}

// 被選著那一站的內容。在 stepper 之下，不在 stepper 裡。
export function StepContent({ task, tasks, states, relation, relations, repo, specs, selected }: StepContentProps): ReactNode {
  // 讀取結果存在 ref：換站再換回來不重讀。
  const queueCache = useRef<Held | null>(null);
  const detailCache = useRef<HeldDetail | null>(null);
  const waitingKey = states.stations.find((s) => s.status === "waiting")?.key ?? null;
  const login = repo.split("/")[0] ?? "";

  const content = (key: StepKey): ReactNode => {
    if (key === "body") return task.body.trim() === "" ? <p>沒有內文</p> : <p className="m-task-text">{task.body}</p>;
    const station = stationOfStep(key);
    if (station === null) return null;
    // 規格底下四步只放規格連結，不是關卡，也不放留言。
    const sub = key.startsWith("spec-");
    const gate = !sub && station === waitingKey;
    let body: ReactNode = null;
    if (station === "triage") body = <Triage task={task} tasks={tasks} relation={relation} relations={relations} />;
    else if (station === "implement") body = <Implement task={task} repo={repo} detailCache={detailCache} />;
    else if (station === "review") body = <Review task={task} waiting={false} login={login} repo={repo} />;
    else if (station === "verify") body = <Verify task={task} waiting={false} login={login} />;
    else if (station === "ship") body = <Ship task={task} queueCache={queueCache} />;
    else if (station === "spec") body = <WithSpecs given={specs}>{(s) => <SpecLink task={task} specs={s} />}</WithSpecs>;
    // Triage 與 Ship 面板自己已經畫了這一站的留言，不重畫。
    const own = sub || station === "triage" || station === "ship" ? [] : stationComments(task, station);
    // 規格關卡要靠規格清單才連得到；其他關卡不用，不多讀。
    const needSpecs = task.line.waiting_items.some((i) => i.kind === "spec-gate");
    return (
      <>
        {body}
        <StepComments comments={own} />
        {gate ? needSpecs ? <WithSpecs given={specs}>{(s) => <GateLink task={task} specs={s} />}</WithSpecs> : <GateLink task={task} specs={specs} /> : null}
      </>
    );
  };

  return (
    <div id="m-step-content" className="m-step-content" role="region" aria-labelledby={`m-step-${selected}`}>
      {content(selected)}
    </div>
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
