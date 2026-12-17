import { Button, Text as MText } from "@mantine/core";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { taskHandling } from "../../shared/handling.ts";
import type { Task } from "../../shared/model.ts";
import { STATION_META, stationStates, stationOfKey, type StationKey } from "../../shared/task-stations.ts";
import { reloadPage } from "../actions/common.tsx";
import { decisionQueue } from "../decide/queue.ts";
import { CacheNote } from "../detail/CacheNote.tsx";
import { Now, type SpecState } from "../detail/Now.tsx";
import { StationTabs } from "../detail/StationTabs.tsx";
import type { GlossaryState } from "../detail/useGlossary.ts";
import type { Held } from "../detail/useQueueTrail.ts";
import type { HeldDetail, PullDetailCache } from "./stations/usePullDetail.ts";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import type { RelationsState, RelationView } from "../relations/useRelations.ts";
import { useGateSettingsContext } from "../settings/GateSettingsContext.tsx";
import { Removed } from "../showcase/Removed.tsx";
import { Skel } from "../skeleton/Skel.tsx";
import { ActionDock } from "./ActionDock.tsx";
import { Ask } from "./Ask.tsx";
import { Review } from "./stations/Review.tsx";
import { Spec } from "./stations/Spec.tsx";
import { Verify } from "./stations/Verify.tsx";
import { DraftProvider } from "./DraftStore.tsx";
import { clickable, LineTabs } from "./LineTabs.tsx";
import { Moved } from "./Moved.tsx";
import { taskStationHref } from "./stationHref.ts";
import { TaskHead } from "./TaskHead.tsx";
import { Implement } from "./stations/Implement.tsx";
import { Ship } from "./stations/Ship.tsx";
import { Triage } from "./stations/Triage.tsx";
import { StationFoot } from "./StationFoot.tsx";

// ── 外框 ─────────────────────────────────────────────────────────────────

// 整頁還沒讀到：標題一條膠囊、內容兩塊長方形。外層只有這一個 role="status"。
function TaskPageSkel(): ReactNode {
  return (
    <div role="status" aria-label="讀取中">
      <Skel shape="pill" w="40%" h="1.2em" />
      <Skel w="100%" h="4em" />
      <Skel w="100%" h="8em" />
    </div>
  );
}

export interface TaskPageProps {
  number: number | null;
  raw: string;
  tasks: Task[];
  now: string;
  repo?: string;
  relation?: RelationView;
  relations?: RelationsState;
  spec?: SpecState;
  onSpecDone?: () => void;
  glossary?: GlossaryState;
  // 重讀還沒回來。只在編號不在清單裡時有意義：寫讀取中，不寫找不到。
  loading?: boolean;
  // 這一筆是精簡版時，讀完整版的進度（useFullTask）。讀取中與失敗都不畫分頁。
  full?: { state: "ready" | "loading" | "failed"; reason: string | null; retry: () => void };
  // 網址帶的站：null 沒帶，"unknown" 帶了但認不得。選中的站由它決定，不是元件 state。
  station?: StationKey | "unknown" | null;
}

// 任務頁：#/task/<編號>[/<站>]。上方固定區、一排七站分頁、下面一站一頁。
// 只讀 tasks、relations、spec、full，自己不 fetch；沒開的站不掛載。
export function TaskPage({
  number,
  raw,
  tasks,
  now,
  repo = "",
  relation,
  relations,
  spec = { phase: "idle" },
  onSpecDone = reloadPage,
  glossary = { phase: "idle" },
  loading = false,
  full = { state: "ready", reason: null, retry: () => {} },
  station = null,
}: TaskPageProps): ReactNode {
  const settings = useGateSettingsContext();
  const relationMap = relations?.phase === "loaded" && relations.status === "ok" ? relations.relations : undefined;
  const parentNumberOf = (n: number): number | null => relationMap?.[n]?.parent ?? null;
  const gate = settings === null ? undefined : { settings, parentOf: parentNumberOf };
  const queue = decisionQueue(tasks, gate);
  // 審查停的任務被加進待決定時 place 已經改成 waiting，所以從 queue 找。
  const task = number === null ? undefined : (queue.find((t) => t.number === number) ?? tasks.find((t) => t.number === number));
  useReadyWhen("found", task !== undefined || !loading);
  if (task === undefined) {
    if (loading) {
      return (
        <article className="decide" data-decide="loading">
          <TaskPageSkel />
        </article>
      );
    }
    return (
      <article className="decide" data-decide="not-found">
        <MText role="alert">{`找不到 #${number ?? raw}`}</MText>
      </article>
    );
  }
  if (full.state !== "ready") {
    return (
      <article className="decide" data-decide={full.state}>
        {full.state === "loading" ? (
          <TaskPageSkel />
        ) : (
          <>
            <MText role="alert">{full.reason}</MText>
            <Button type="button" variant="default" onClick={full.retry}>重試</Button>
          </>
        )}
      </article>
    );
  }
  // 編號當 key：換任務整頁重掛，草稿清空、「已經到…」的基準重算。
  return (
    <TaskPageBody
      key={task.number}
      task={task}
      tasks={tasks}
      queue={queue}
      now={now}
      repo={repo}
      relation={relation}
      relations={relations}
      relationMap={relationMap}
      parentNumberOf={parentNumberOf}
      spec={spec}
      onSpecDone={onSpecDone}
      glossary={glossary}
      station={station}
    />
  );
}

const PANEL_ID = "line-tabpanel";

function TaskPageBody({
  task: listed,
  tasks,
  queue,
  now,
  repo,
  relation,
  relations,
  relationMap,
  parentNumberOf,
  spec,
  onSpecDone,
  glossary,
  station,
}: {
  task: Task;
  tasks: Task[];
  queue: Task[];
  now: string;
  repo: string;
  relation: RelationView | undefined;
  relations: RelationsState | undefined;
  relationMap: Record<number, RelationView> | undefined;
  parentNumberOf: (n: number) => number | null;
  spec: SpecState;
  onSpecDone: () => void;
  glossary: GlossaryState;
  station: StationKey | "unknown" | null;
}): ReactNode {
  const settings = useGateSettingsContext();
  // 重新讀取換回來的那一筆（CacheNote 的「更新」）。
  const [fresh, setFresh] = useState<Task | undefined>(undefined);
  // queue 的讀取結果：切走再切回「上線」不重讀。換任務整頁重掛，ref 跟著清掉。
  const queueCache = useRef<Held | null>(null);
  // PR 細節的讀取結果：切走再切回「實作」不重讀。
  const detailCache = useRef<HeldDetail | null>(null);
  const task = fresh !== undefined && fresh.number === listed.number ? fresh : listed;
  const parentNumber = parentNumberOf(task.number);
  const parent = parentNumber === null ? null : (tasks.find((t) => t.number === parentNumber) ?? null);
  const childNumbers = relation !== undefined && relation.status === "ok" ? relation.children : null;
  const kids = useMemo(
    () => (childNumbers ?? []).flatMap((n) => tasks.find((t) => t.number === n) ?? []),
    [childNumbers, tasks],
  );
  const states = useMemo(() => stationStates(task, parent, kids), [task, parent, kids]);
  const { stations } = states;
  // 開哪一站：等你決定的那一站（待決定併進它停下來的站），沒有就是現在所在的站。
  const statusWaiting = stations.find((s) => s.status === "waiting")?.key ?? null;
  const current: StationKey = statusWaiting ?? states.current;

  // 選中的站由網址決定。沒帶、認不得、指到不能點的站，都開現在的站。
  const requested = station !== null && station !== "unknown" ? stations.find((s) => s.key === station) : undefined;
  const requestedOk = requested !== undefined && clickable(requested);
  const selected: StationKey = requestedOk ? (station as StationKey) : current;

  // 指到還沒走到或不用走的站：開現在的站，上方寫「還沒走到…」。網址補成現在的站之後這一行還在。
  const [notice, setNotice] = useState<string | null>(null);
  useEffect(() => {
    if (requested !== undefined && !requestedOk) {
      setNotice(`${requested.reason ?? "還沒走到"}：${STATION_META[requested.key].label}。先開${STATION_META[current].label}`);
    }
  }, [requested, requestedOk, current]);

  // 網址要補成選中的站。用 replace，不新增歷史，上一頁回到產線頁。
  useEffect(() => {
    if (station !== selected) window.location.replace(taskStationHref(task.number, selected));
  }, [station, selected, task.number]);

  // 輪詢帶來新的「現在的站」，而廠主在看別的站：不跳，只出提示。
  const [seen, setSeen] = useState<StationKey>(current);
  useEffect(() => {
    if (selected === current && seen !== current) setSeen(current);
  }, [selected, current, seen]);
  const moved = seen !== current && selected !== current ? current : null;

  const select = (key: StationKey): void => {
    if (key !== selected) window.location.replace(taskStationHref(task.number, key));
  };

  // 等你決定掛在哪一站由 stationStates 判。判不出來（待補充或待裁決沒有來源）而任務在待決定清單裡，
  // 就掛在現在的站，免得決定的按鈕沒有地方放。
  const inQueue = queue.some((t) => t.number === task.number);
  const waitingStation = statusWaiting ?? (inQueue ? current : null);

  return (
    <DraftProvider>
      <article className="decide" data-decide={task.number} data-station={selected}>
        <TaskHead
          task={task}
          tasks={tasks}
          relations={relations}
          parent={parent}
          parentNumber={parentNumber}
          now={now}
          handling={taskHandling(task, { settings, parent: () => parent })}
          notice={notice}
        />
        <CacheNote task={task} now={now} onReloaded={setFresh} />
        {moved === null ? null : <Moved number={task.number} to={moved} />}
        <div className="handling-tabs line-tabs" data-task-station={selected}>
          <LineTabs stations={stations} selected={selected} onSelect={select} panelId={PANEL_ID} />
          <div role="tabpanel" id={PANEL_ID} aria-labelledby={`line-tab-${selected}`} className="handling-tabpanel">
            <Panel
              station={selected}
              waitingStation={waitingStation}
              task={task}
              tasks={tasks}
              relation={relation}
              relations={relations}
              repo={repo}
              parent={parent}
              spec={spec}
              onSpecDone={onSpecDone}
              glossary={glossary}
              queueCache={queueCache}
              detailCache={detailCache}
              lineCurrent={states.current}
            />
          </div>
        </div>
      </article>
    </DraftProvider>
  );
}

// 每一站先放沿用現有元件的最小面板（第 4、5 塊替換）。只畫選中的那一站，沒開的不掛載。
function Panel({
  station,
  waitingStation,
  task,
  tasks,
  relation,
  relations,
  repo,
  parent,
  spec,
  onSpecDone,
  glossary,
  queueCache,
  detailCache,
  lineCurrent,
}: {
  station: StationKey;
  waitingStation: StationKey | null;
  lineCurrent: StationKey;
  task: Task;
  tasks: Task[];
  relation: RelationView | undefined;
  relations: RelationsState | undefined;
  repo: string;
  parent: Task | null;
  spec: SpecState;
  onSpecDone: () => void;
  glossary: GlossaryState;
  queueCache: React.MutableRefObject<Held | null>;
  detailCache: PullDetailCache;
}): ReactNode {
  if ((task as { line?: Task["line"] }).line == null) return <Removed />;
  if (station === "triage" || station === "implement" || station === "ship") {
    const body =
      station === "triage" ? (
        <Triage task={task} tasks={tasks} relation={relation} relations={relations} />
      ) : station === "implement" ? (
        <Implement task={task} repo={repo} detailCache={detailCache} />
      ) : (
        <Ship task={task} queueCache={queueCache} />
      );
    return (
      <>
        {body}
        {/* 這一站停下來等你：決定的按鈕還在 Now 裡。第 5 塊換成底部動作列。 */}
        {station === waitingStation ? (
          <div className="station-decide" data-part="decide">
            <Now task={task} spec={spec} onSpecDone={onSpecDone} />
          </div>
        ) : null}
        <StationFoot
          task={task}
          station={task.line.stations.find((s) => s.station === stationOfKey(station))}
          isCurrent={station === lineCurrent}
        />
      </>
    );
  }
  const waiting = station === waitingStation;
  // 頭像的帳號：repo 的擁有者。對不上 server 放行的那一個帳號就抓不到，畫面落回只寫名稱。
  const login = repo.split("/")[0] ?? "";
  const dock = waiting ? <ActionDock task={task} spec={spec} onSpecDone={onSpecDone} /> : null;
  if (station === "spec") {
    return (
      <>
        <Spec task={task} tasks={tasks} spec={spec} relation={relation} waiting={waiting} login={login} onSpecDone={onSpecDone} />
        {dock}
      </>
    );
  }
  if (station === "review") {
    return (
      <>
        <Review task={task} waiting={waiting} login={login} repo={repo} />
        {dock}
      </>
    );
  }
  if (station === "verify") {
    return (
      <>
        <Verify task={task} waiting={waiting} login={login} />
        {dock}
      </>
    );
  }
  return (
    <>
      {waiting ? <Ask task={task} /> : null}
      <StationTabs task={task} initial={stationOfKey(station)} />
      {dock}
    </>
  );
}
