import { useEffect, useState, type ReactNode } from "react";
import type { Task, WaitingItem } from "../../shared/model.ts";
import { StationName } from "../icons/StationName.tsx";
import { compareWaiting, type HandlingCtx, isQueueChecking, NO_HANDLING_CTX } from "../../shared/handling.ts";
import { useHeld } from "../actions/sentDecision.ts";
import { isWontDo } from "../actions/WontDo.tsx";
import { groupWaiting, HandlingNote, isClearedCard, isSentCard, TaskHandlingNote } from "../state/AutoMark.tsx";
import { outerWords } from "../outer/cardWords.ts";
import { outerHref } from "../map/taskHref.ts";
import { firstFilled, HandlingTabs } from "../state/HandlingTabs.tsx";
import { CHECKING_CARD, QueueCheckChip } from "../state/QueueCheckChip.tsx";
import { UiTag } from "../state/UiTag.tsx";
import { useHandlingCtx, useReviewGate } from "../state/useHandlingCtx.ts";
import { decisionQueue } from "../decide/queue.ts";
import { gateKindOf } from "./MobileGatePage.tsx";
import { ageOf } from "../state/AgeBadge.tsx";
import { OfParent, useSubtask } from "../relations/SubtaskContext.tsx";
import { stoppedFromText } from "../stoppedFrom.ts";
import { formatTime } from "../time.ts";
import type { RelationsState } from "../relations/useRelations.ts";
import { MobilePageSkel } from "./MobilePageSkel.tsx";
import { MobileBanners, type MobileBannersProps } from "./MobileBanners.tsx";
import { ScaffoldWaitingCard } from "../scaffold/ScaffoldWaitingCard.tsx";
import { useScaffoldWatch } from "../scaffold/useScaffoldDiff.ts";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";

const EMPTY_TASKS: Task[] = [];

export interface SpecRef {
  name: string;
  issue: number | null;
}

// 手機首頁：電腦版首頁同一份 tasks、同一個過濾（line.waiting.length > 0）、同一個 sortInBox。
// 標題與說明是別人寫的，一律當文字節點放。
export function waitingCards(tasks: Task[], ctx: HandlingCtx = NO_HANDLING_CTX): Task[] {
  return tasks.filter((t) => t.line.waiting.length > 0).sort(compareWaiting(ctx));
}

export type Resolved =
  | { kind: "spec-gate"; item: WaitingItem; href: string }
  | { kind: "triage-question"; item: WaitingItem; href: string; decide?: true }
  | { kind: "review-gate"; item: WaitingItem; href: string }
  | { kind: "verify-gate"; item: WaitingItem; href: string }
  | { kind: "wont-do"; item: WaitingItem; href: string }
  // 外迴圈任務：沒有手機任務頁，連到外迴圈頁。item.text 是卡片的動作句。
  | { kind: "outer"; item: WaitingItem; href: string }
  // merged：PR 已經合併、上線沒成功。卡片第一行寫「上線」，點進手機任務頁。
  | { kind: "other"; item: WaitingItem; merged?: true };

const REVIEW_TEXT = "看程式檢查結果，決定要不要往下走";
const VERIFY_TEXT = "看證據，然後合併或退回";

// 一筆任務可能同時有幾條在等。卡片挑第一條連得出去的；都連不出去就用第一條，當 other。
// spec-gate 找不到對應的 SpecFeature 就當 other。
// 審查與驗證關卡看狀態標籤，連到手機的決定畫面。審查那一格的任務沒有等待項目，說明字用既有那一句。
export function resolve(task: Task, specs: SpecRef[]): Resolved {
  if (task.outer !== undefined) {
    return { kind: "outer", item: { kind: "other", text: outerWords(task.outer).action }, href: outerHref(true) };
  }
  const gate = gateKindOf(task);
  if (gate !== null) {
    const first = task.line.waiting_items[0];
    const fallback: WaitingItem = { kind: "other", text: gate === "review" ? REVIEW_TEXT : VERIFY_TEXT };
    const item = first ?? fallback;
    return gate === "review"
      ? { kind: "review-gate", item, href: `#/m/review/${task.number}` }
      : { kind: "verify-gate", item, href: `#/m/verify/${task.number}` };
  }
  if (task.status_labels.length === 1 && task.status_labels[0] === "fac-needs-decision") {
    const item = task.line.waiting_items[0] ?? { kind: "triage-question" as const, text: task.line.waiting[0] ?? "待裁決" };
    return { kind: "triage-question", item: { ...item, kind: "triage-question" }, href: `#/m/answer/${task.number}`, decide: true };
  }
  if (isWontDo(task)) {
    const item = task.line.waiting_items[0] ?? { kind: "other" as const, text: task.line.waiting[0] ?? "" };
    return { kind: "wont-do", item, href: `#/m/wont-do/${task.number}` };
  }
  for (const item of task.line.waiting_items) {
    if (item.kind === "triage-question") return { kind: "triage-question", item, href: `#/m/answer/${task.number}` };
    if (item.kind === "spec-gate") {
      const hit = specs.find((s) => s.issue === task.number);
      if (hit) return { kind: "spec-gate", item, href: `#/m/spec/${encodeURIComponent(hit.name)}` };
    }
  }
  const first = task.line.waiting_items[0] ?? { kind: "other" as const, text: task.line.waiting[0] ?? "" };
  const other: Resolved = { kind: "other", item: { ...first, kind: "other" } };
  return task.place?.ship === undefined ? other : { ...other, merged: true };
}

export function kindText(r: Resolved): ReactNode {
  if (r.kind === "spec-gate") return `規格關卡：${r.item.gate ?? ""}`;
  if (r.kind === "triage-question" && r.decide === true) return "待裁決";
  if (r.kind === "triage-question") return <StationName box="分辨">站的提問</StationName>;
  if (r.kind === "review-gate") return "審查關卡";
  if (r.kind === "verify-gate") return "驗證關卡";
  if (r.kind === "wont-do") return "不處理";
  if (r.kind === "outer") return "工廠外迴圈";
  return r.merged === true ? "上線" : r.item.text;
}

interface MobileHomeProps {
  tasks: Task[] | null;
  now: string;
  // tasks 那一類讀取失敗的原因。有值就寫失敗，不畫成空清單。
  failure: string | null;
  specs: SpecRef[];
  banners?: MobileBannersProps;
  relations?: RelationsState;
}

export function MobileHome({ banners, relations, ...props }: MobileHomeProps): ReactNode {
  return (
    <>
      <MobileBanners {...banners} {...(relations === undefined ? {} : { relations })} />
      <MobileHomeBody {...props} />
    </>
  );
}

// 子任務：編號後接不能點的 of #M 一行，去掉英文代號的標題另一行。其他照一行。關係靠 context，不新增請求。
// sent：已送出的灰卡不畫畫面標記。
function CardTitle({ task, sent = false }: { task: Task; sent?: boolean }): ReactNode {
  const v = useSubtask(task);
  // 外迴圈任務的主句取代標題，不掛畫面標記。
  const main = task.outer === undefined ? null : outerWords(task.outer).main;
  return (
    <div className="title-row">
      <p className="m-card-title">
        {v.of === null ? (
          <>
            #{task.number}
            {"　"}
            {main ?? v.shown}
          </>
        ) : (
          <>
            <span className="m-card-no">
              #{task.number} <OfParent of={v.of} link={false} />
            </span>
            <span className="m-card-name">{v.shown}</span>
          </>
        )}
      </p>
      {sent || main !== null ? null : <UiTag task={task} />}
    </div>
  );
}

function MobileHomeBody({ tasks, now, failure, specs }: MobileHomeProps): ReactNode {
  const ctx = useHandlingCtx(tasks ?? EMPTY_TASKS);
  const gate = useReviewGate();
  // 這一頁實際列出的那一份：已送出的判定看它。
  const queue = tasks === null ? EMPTY_TASKS : decisionQueue(tasks, gate);
  const held = useHeld(queue);
  // 升級停下來的卡片不是任務：放在分段之上，不算進筆數。
  const scaffold = useScaffoldWatch();
  useReadyWhen("scaffold-card", scaffold.settled);
  const upgrade = scaffold.view?.card ?? null;
  const upgradeCard = upgrade === null ? null : <ScaffoldWaitingCard card={upgrade} mobile />;
  if (failure !== null) {
    return (
      <section aria-label="待決定">
        <p role="alert">讀取失敗：{failure}</p>
      </section>
    );
  }
  if (tasks === null) return <MobilePageSkel />;
  // 灰卡的判法與電腦版的 WaitingList 同一個：已送出的灰掉、不算筆數，成功的整張拿掉。
  const list = queue.filter((t) => !isClearedCard(t, held));
  if (list.length === 0) return upgradeCard === null ? <p>沒有任務待決定</p> : <section aria-label="待決定">{upgradeCard}</section>;
  const groups = groupWaiting(list, ctx, held);
  // 畫得出來但不算進筆數：已送出的灰卡，與合併佇列還沒定的。
  const uncounted = (t: Task): boolean => isSentCard(t, held) || isQueueChecking(t);
  return (
    <section aria-label="待決定">
      {upgradeCard}
      <HandlingTabs
        groups={groups}
        label="待決定"
        initial={firstFilled(groups)}
        muted={uncounted}
        render={(t, handling) => {
          if (isSentCard(t, held)) {
            return (
              <div key={t.number} className="m-card m-card-sent" aria-disabled="true" data-sent="">
                <p className="m-card-kind">
                  {kindText(resolve(t, specs))}
                  <span className="waiting-sent-tag">已送出</span>
                </p>
                <CardTitle task={t} sent />
              </div>
            );
          }
          const r = resolve(t, specs);
          const href = r.kind !== "other" ? r.href : r.merged === true ? `#/m/task/${t.number}` : null;
          const since = t.place?.since ?? null;
          // 合併佇列還沒定：標記取代「要廠主做什麼」的兩行。
          const checking = isQueueChecking(t);
          const cardClass = checking ? `m-card ${CHECKING_CARD}` : "m-card";
          const body = (
            <>
              <p className="m-card-kind">{kindText(r)}</p>
              <p className="m-card-wait">
                {ageOf(now, since).text}
                {since === null ? "" : `（${formatTime(since)} 起）`}
              </p>
              <CardTitle task={t} />
              {checking ? <QueueCheckChip /> : r.kind === "outer" ? null : <TaskHandlingNote task={t} handling={handling} />}
              {t.place?.box === "待裁決" ? <p className="m-card-source">{stoppedFromText(t)}</p> : null}
              {checking ? null : (
                // 外迴圈的動作句照電腦版是紫色那一行。
                <p className="m-card-what">{r.kind === "outer" ? <HandlingNote handling={handling} what={r.item.text} /> : r.item.text}</p>
              )}
              {href === null ? <p className="m-card-desktop">回電腦做</p> : null}
            </>
          );
          return href === null ? (
            <article key={t.number} className={cardClass} data-kind={r.kind}>
              {body}
            </article>
          ) : (
            <a key={t.number} className={cardClass} data-kind={r.kind} href={href}>
              {body}
            </a>
          );
        }}
      />
    </section>
  );
}

// 規格清單的讀取結果。讀取中、讀失敗與「清單裡沒有這一筆」要分得出來。
export type SpecList = { phase: "loading" } | { phase: "loaded"; specs: SpecRef[] } | { phase: "failed"; reason: string };

export function useSpecList(): SpecList {
  const [list, setList] = useState<SpecList>({ phase: "loading" });
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await fetch("/api/specs");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const body = (await res.json()) as { specs?: SpecRef[] };
        if (!Array.isArray(body.specs)) throw new Error("回應格式不對");
        if (alive) setList({ phase: "loaded", specs: body.specs });
      } catch (e) {
        if (alive) setList({ phase: "failed", reason: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => {
      alive = false;
    };
  }, []);
  return list;
}

const NO_REFS: SpecRef[] = [];

// 規格關卡要連到功能名稱：讀 /api/specs 的列表。還沒讀到與讀不到都是空的，卡片當 other，寫「回電腦做」。
export function useSpecRefs(): SpecRef[] {
  const list = useSpecList();
  return list.phase === "loaded" ? list.specs : NO_REFS;
}
