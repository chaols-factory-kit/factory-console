import { useState, type ReactNode } from "react";
import type { OuterStation, OuterView } from "../../shared/outer-loop.ts";
import { Breadcrumb } from "../nav/NavBar.tsx";
import type { Crumb } from "../nav/navModel.ts";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import { useTaskDrawer } from "../taskDrawer/TaskDrawerContext.tsx";
import { formatClock, formatTime } from "../time.ts";
import { BlockedPanel, DifferentPanel } from "./ChoiceCard.tsx";
import { OuterHistory } from "./OuterHistory.tsx";
import styles from "./OuterLoopPage.module.css";
import { useSent, type Sent } from "./sent.ts";
import {
  ApplyPanel,
  CausePanel,
  ClosedPanel,
  DonePanel,
  FailedPanel,
  FindPanel,
  LevelPanel,
  NothingPanel,
  RunningPanel,
  TaskPanel,
  WaitingPanel,
} from "./StationPanels.tsx";
import { Stations } from "./Stations.tsx";
import { DecidePanel } from "./SuggestionCard.tsx";
import { useOuterLoop } from "./useOuterLoop.ts";

// 「外迴圈」。由上到下：路徑、標題、六站、那一站的內容、以前改過的。
// 畫面照 docs/design/factory-outer-loop，規則見 specs/outer-loop-page/design.md 第 6 節。

// 手機外殼沒有麵包屑，頁面自己畫。電腦版的在 navModel。
const MOBILE_CRUMBS: Crumb[] = [
  { label: "產線", href: "#/m/line" },
  { label: "外迴圈紀錄", href: "#/m/outer-loop-log" },
  { label: "最近一次", href: null },
];

function titleOf(view: OuterView): string {
  switch (view.phase) {
    case "never":
      return "還沒跑過";
    case "waiting":
      return "已經送出，等派工";
    case "finding":
      return "正在找問題、查原因、分層級";
    case "deciding":
      return view.count > 0 ? `還有 ${view.count} 個建議等你決定` : "都決定完了，工人正在改";
    case "applying":
    case "merging":
      return "都決定完了，工人正在改";
    case "different":
      return "工人改的跟建議不一樣，等你看";
    case "blocked":
      return "工人停下來了，等你看";
    case "done":
      return "這次改好了";
    case "nothing":
      return "這次沒有要改的";
    case "failed":
      return `停在「${view.stopped_at ?? "—"}」`;
    case "closed":
      return "這一次收掉了";
  }
}

// 標題寫的是失敗或異常的那幾種，照舊粗。
const ALERT_PHASES: readonly OuterView["phase"][] = ["different", "blocked", "failed"];

// 過了多久。讀不出來是 null。
function since(from: string | null, now: string): string | null {
  const ms = Date.parse(now) - Date.parse(from ?? "");
  if (Number.isNaN(ms)) return null;
  const min = Math.max(0, Math.floor(ms / 60_000));
  if (min < 60) return `${min} 分鐘`;
  if (min < 24 * 60) return `${Math.floor(min / 60)} 小時 ${min % 60} 分鐘`;
  return `${Math.floor(min / (24 * 60))} 天`;
}

// 六站下面那一行。只在停在現在這一站時寫。
function noteOf(view: OuterView, now: string): string | null {
  switch (view.phase) {
    case "finding": {
      const spent = since(view.started, now);
      return view.started === null || spent === null ? null : `${formatClock(view.started)} 開始，已經 ${spent}`;
    }
    case "done":
      return view.ended === null ? null : `${formatTime(view.ended).slice(5)} 關任務`;
    case "nothing":
      return "找完了，沒有建議，所以不開任務";
    default:
      return null;
  }
}

const EARLY: readonly OuterStation[] = ["找問題", "查原因", "分層級", "開任務"];

interface ContentProps {
  view: OuterView;
  repo: string;
  now: string;
  mobile: boolean;
  remember: (s: Sent) => void;
}

function Content({ view, repo, now, mobile, remember }: ContentProps): ReactNode {
  const [picked, setPicked] = useState<OuterStation | null>(null);
  const selected = picked !== null && view.reached.includes(picked) ? picked : view.station;
  // 停在現在這一站（done 是還沒點任何一站）。
  const here = selected === view.station;
  // 再點一次同一站、或點現在這一站，回到跟著現在走。
  const pick = (name: OuterStation): void => setPicked(name === view.station || name === picked ? null : name);
  const note = here ? noteOf(view, now) : null;

  const panel = (): ReactNode => {
    if (view.phase === "waiting") return <WaitingPanel view={view} repo={repo} waited={since(view.opened_at, now)} />;
    if (view.phase === "finding") return <RunningPanel />;
    if (here) {
      if (view.phase === "done") return <DonePanel view={view} repo={repo} />;
      if (view.phase === "nothing") return <NothingPanel view={view} />;
      if (view.phase === "failed") return <FailedPanel view={view} />;
      if (view.phase === "blocked") return <BlockedPanel view={view} remember={remember} />;
      // 原稿：改的不一樣時只有選擇的卡，不畫進行的表。
      if (view.phase === "different") return <DifferentPanel view={view} repo={repo} remember={remember} />;
      if (view.phase === "closed") return <ClosedPanel view={view} />;
    }
    switch (selected) {
      case "找問題":
        return <FindPanel view={view} />;
      case "查原因":
        return <CausePanel view={view} />;
      case "分層級":
        return <LevelPanel view={view} />;
      case "開任務":
        return <TaskPanel view={view} repo={repo} />;
      case "進行":
        return <ApplyPanel view={view} repo={repo} />;
      case "決定":
        return <DecidePanel view={view} remember={remember} />;
      default:
        return null;
    }
  };

  return (
    <>
      <Stations view={view} selected={selected} onPick={pick} />
      {note === null ? null : <p className={styles.sub}>{note}</p>}
      {panel()}
      <OuterHistory mobile={mobile} hidden={view.phase !== "finding" && !here && selected !== null && EARLY.includes(selected)} />
    </>
  );
}

export function OuterLoopPage({ repo, now, mobile = false }: { repo: string; now: string; mobile?: boolean }): ReactNode {
  const { view: read, failure } = useOuterLoop();
  // 剛送出的併進來：標題、六站與卡片看同一份。
  const { shown: view, remember } = useSent(read);
  useReadyWhen("outer-loop", view !== null || failure !== null);
  // 抽屜開著：這一頁讓出它的寬度（寬畫面才讓，見樣式）。
  const drawer = useTaskDrawer();
  return (
    <div className={styles.page} data-yield={(drawer?.current ?? null) === null ? undefined : true}>
      {mobile ? <Breadcrumb crumbs={MOBILE_CRUMBS} /> : null}
      <h1 className={view !== null && ALERT_PHASES.includes(view.phase) ? `${styles.title} ${styles.alertTitle}` : styles.title}>{view === null ? "外迴圈" : titleOf(view)}</h1>
      {failure === null ? null : <p role="alert">讀不到外迴圈：{failure}</p>}
      {view !== null ? (
        // 換了一次外迴圈，點過的那一站就不算了。
        <Content key={view.issue ?? 0} view={view} repo={repo} now={now} mobile={mobile} remember={remember} />
      ) : failure === null ? (
        <p className={styles.sub}>讀取中</p>
      ) : null}
    </div>
  );
}
