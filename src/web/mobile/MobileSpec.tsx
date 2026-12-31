import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { POLL_INTERVAL_MS } from "../../shared/poll.ts";
import { StaleBanner } from "../poll/StaleBanner.tsx";
import type { PollStamp } from "../poll/stamps.ts";
import type { Stale } from "../poll/usePoll.ts";
import { MobileBanners, type MobileBannersProps } from "./MobileBanners.tsx";
import { MobilePageSkel } from "./MobilePageSkel.tsx";
import { MobileTocScope } from "./MobileTocScope.tsx";
import { Skel } from "../skeleton/Skel.tsx";
import type { LoadKey, Relations, SpecFeature, Task } from "../../shared/model.ts";
import { LoadingScreen } from "../load/LoadingScreen.tsx";
import { pageLoadUrl } from "../load/pageLoadUrl.ts";
import { usePageLoad } from "../load/usePageLoad.ts";
import { ReqJumpContext, useReqJumpState } from "../docs/reqJump.ts";
import { SpecDocs, type DocTab } from "../docs/SpecDocs.tsx";
import { TasksDoc } from "../docs/TasksDoc.tsx";
import { useIsMobile } from "../useIsMobile.ts";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import { SpecBar } from "../task/stations/SpecBar.tsx";
import { NextBarOrphan } from "../task/NextBar.tsx";
import { RelationsNoticeContext, useRelationsNotice, type RelationsNotice } from "../relations/RelationsNoticeContext.ts";
import { relationOf, useClosedRelations, type RelationsState } from "../relations/useRelations.ts";
import { GATES, GATE_LABEL, approvableGate, gateStates, type Gate } from "../specs/ApprovalBar.tsx";

const SPEC_KEYS: LoadKey[] = ["specs"];

// 每個畫面最上面一行的返回連結。
const BACK = (
  <a className="m-back" href="#/m">
    ‹ 待決定
  </a>
);

function RelationList({ r }: { r: Relations }): ReactNode {
  const rows: [string, number[]][] = [
    ["父任務", r.parent === null ? [] : [r.parent]],
    ["子任務", r.children],
    ["被擋住（等這幾筆）", r.blocked_by],
    ["擋住", r.blocks],
  ];
  return (
    <div data-testid="relation-list">
      {rows.map(([label, nos]) => (
        <p key={label}>
          {label}：{nos.length === 0 ? "沒有" : nos.map((n) => `#${n}`).join("、")}
        </p>
      ))}
    </div>
  );
}

function RelationBlock({ rel }: { rel: ReturnType<typeof relationOf> }): ReactNode {
  let inner: ReactNode;
  if (rel.status === "loading") inner = (
      <div role="status" aria-label="讀取中">
        <Skel shape="pill" w="60%" h="1em" />
      </div>
    );
  else if (rel.status === "no-credential") inner = <p>沒有憑證，讀不到關聯</p>;
  else if (rel.status === "unreadable") inner = <p>讀不到關聯{rel.reason ? `：${rel.reason}` : ""}</p>;
  else inner = <RelationList r={rel} />;
  return (
    <details className="m-relations">
      <summary>關聯</summary>
      {inner}
    </details>
  );
}

// 手機規格關卡：一道文件全文加核准與退回。送出走電腦版同一組函式與同一條路由。
// 標題與全文是別人寫的，一律當文字節點放。
// banners 與 readAt 選填：重讀成功時間一變就再讀一次規格（2.1、2.2）。
export function MobileSpec({
  name,
  tasks,
  relations,
  banners,
  readAt = null,
}: {
  name: string;
  tasks: Task[] | null;
  relations: RelationsState;
  banners?: MobileBannersProps;
  readAt?: PollStamp | null;
}): ReactNode {
  const [feature, setFeature] = useState<SpecFeature | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  // 已有規格之後重讀失敗：保留舊的，改出橫幅。
  const [rereadStale, setRereadStale] = useState<Stale | null>(null);
  const seq = useRef(0);
  const hasFeature = useRef(false);
  const rereadWanted = useRef(false);
  const lastOkAt = useRef("");
  // 點過的分頁只在點的那一道有效：核准之後換到下一道，全文要跟著是下一道的。
  const [picked, setPicked] = useState<{ at: Gate; tab: DocTab } | null>(null);
  const [stale, setStale] = useState(false);
  const [done, setDone] = useState(false);
  const mobile = useIsMobile();
  // 從拆單的「對應需求」跳到需求，再回來。
  const reqJump = useReqJumpState();

  // 規格對到的那一筆已關，打開時讀它的關係一次。輪詢不觸發。
  const issue = feature?.issue ?? null;
  const issueClosed = issue !== null && tasks?.some((t) => t.number === issue && t.state === "closed") === true;
  const closedRel = useClosedRelations(relations, issueClosed && issue !== null ? [issue] : [], issueClosed ? `spec:${name}:${issue}` : null, {
    paused: banners?.quota?.state === "out",
    baseMs: banners?.intervalMs ?? POLL_INTERVAL_MS,
  });
  const outerNotice = useRelationsNotice();

  const load = useCallback(async (): Promise<SpecFeature | null> => {
    // 每次請求一個遞增序號；不是最新的回應丟掉，卸載後也不處理。
    const mine = ++seq.current;
    try {
      const res = await fetch(`/api/specs/${encodeURIComponent(name)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const f = (await res.json()) as SpecFeature;
      if (mine !== seq.current) return f;
      hasFeature.current = true;
      lastOkAt.current = new Date().toISOString();
      setFeature(f);
      setLoadError(null);
      setRereadStale(null);
      return f;
    } catch (e) {
      if (mine !== seq.current) return null;
      const reason = e instanceof Error ? e.message : String(e);
      if (hasFeature.current) setRereadStale({ at: lastOkAt.current, reason });
      else setLoadError(reason);
      return null;
    }
  }, [name]);

  // 第一次讀走串流（讀取畫面）。之後 readAt 變了的重讀與送出之後的重讀照舊走原路由。
  const first = usePageLoad<SpecFeature>(pageLoadUrl(`/api/specs/${encodeURIComponent(name)}/load`, window.location.search), SPEC_KEYS);
  useEffect(() => {
    if (first.status === "ready" && first.body !== undefined) {
      seq.current += 1; // 還在飛的重讀不再蓋掉這一份
      hasFeature.current = true;
      lastOkAt.current = new Date().toISOString();
      setFeature(first.body);
      setLoadError(null);
      setRereadStale(null);
      // 第一次讀的途中重讀成功時間變過：讀完補一次，照舊走原路由
      if (rereadWanted.current) {
        rereadWanted.current = false;
        void load();
      }
    } else if (first.status === "failed") setLoadError(first.reason ?? "讀取失敗");
    else if (first.status === "not-found") setLoadError("找不到");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [first.status, first.body, first.reason]);

  const firstRun = useRef(true);
  useEffect(() => {
    void readAt; // 重讀成功時間一變就再讀一次；已有規格時不回到讀取中
    if (hasFeature.current) void load();
    else if (firstRun.current) firstRun.current = false; // 掛載那一次不算：第一次讀走串流
    else rereadWanted.current = true;
  }, [load, readAt]);

  useEffect(
    () => () => {
      seq.current += 1;
    },
    [],
  );

  // 規格頁自己讀的那一筆已關任務讀不到，也由同一條提示列說明。
  const specNotice: RelationsNotice = outerNotice ?? (closedRel.failed ? "failed" : null);
  const top = (
    <>
      {banners === undefined ? null : (
        <RelationsNoticeContext.Provider value={specNotice}>
          <MobileBanners {...banners} relations={relations} />
        </RelationsNoticeContext.Provider>
      )}
      {rereadStale === null ? null : (
        <div className="m-banners m-spec-banners">
          <StaleBanner stale={rereadStale} intervalMs={banners?.intervalMs ?? POLL_INTERVAL_MS} />
        </div>
      )}
    </>
  );

  // 登記：規格讀到或失敗；來源任務已關的話，它的關係也讀完。
  useReadyWhen("spec", feature !== null || loadError !== null);
  useReadyWhen("closed", closedRel.settled);

  if (loadError !== null) {
    return (
      <section>
        {top}
        {BACK}
        <p role="alert">讀不到：{loadError}</p>
      </section>
    );
  }
  if (feature === null) {
    return (
      <section>
        {top}
        {BACK}
        {first.visible && first.load !== null ? (
          <LoadingScreen state={first.load} only={SPEC_KEYS} compact title="正在讀取規格" />
        ) : (
          <MobilePageSkel />
        )}
      </section>
    );
  }

  const task = feature.issue === null ? undefined : tasks?.find((t) => t.number === feature.issue);
  const states = gateStates(feature);
  const gate: Gate | null = approvableGate(feature);
  const doc = gate === null ? undefined : feature.files[`${gate}.md`];

  // 送出之後重讀，核准列可能整個不畫了：下一筆那一條照樣要在，貼底。
  const orphan = feature.issue === null ? null : <NextBarOrphan task={{ number: feature.issue }} flow={false} />;

  const head = (
    <header className="m-spec-head">
      <div className="heading-row">
        <h2>{feature.issue === null ? feature.name : `#${feature.issue}　${task?.title ?? "找不到來源任務"}`}</h2>
      </div>
      {states === null ? (
        <p role="alert">讀不到三道的狀態</p>
      ) : (
        <div data-testid="steps" className="m-steps">
          {GATES.map((g) => (
            <p key={g} data-gate={g} aria-current={g === gate ? "step" : undefined}>
              {GATE_LABEL[g]}：{states[g].approved ? "已核准" : states[g].generated ? "待核准" : "還沒寫"}
              {g === gate ? "（這一道）" : ""}
            </p>
          ))}
        </div>
      )}
      <RelationBlock rel={feature.issue === null ? { status: "loading" } : relationOf(closedRel.state, feature.issue)} />
    </header>
  );

  if (states === null) {
    return (
      <section>
        {top}
        {BACK}
        {head}
        {orphan}
      </section>
    );
  }

  if (gate === null) {
    return (
      <section>
        {top}
        {BACK}
        {head}
        {done ? <p role="status">成功：已送出</p> : null}
        <p>這一筆現在沒有要核准的</p>
        {orphan}
      </section>
    );
  }

  if (!doc) {
    return (
      <section>
        {top}
        {BACK}
        {head}
        <p role="alert">{gate}.md 讀不到，所以不顯示核准與退回</p>
        {orphan}
      </section>
    );
  }

  // 成功與「文件被改過」分開：成功之後新資料可能還沒讀到，不能拿那一道換了沒來猜。
  const onDone = async (): Promise<void> => {
    setStale(false);
    setDone(true);
    await load();
  };
  const onStale = async (): Promise<void> => {
    setStale(true);
    await load();
  };

  const under: DocTab = picked?.at === gate ? picked.tab : gate;
  const tab: DocTab = reqJump.active === null ? under : "requirements";
  // 點分頁、看這一道的全文：換走了，標亮拿掉。
  const pick = (t: DocTab): void => {
    reqJump.drop();
    setPicked({ at: gate, tab: t });
  };

  return (
    <section>
      {top}
      {BACK}
      {head}
      {done ? <p role="status">成功：已送出</p> : null}
      {stale ? <p role="alert">文件在你打開之後被改過，已重新載入，請重讀</p> : null}
      <article className="m-doc" aria-label={`${tab}.md 全文`}>
        <ReqJumpContext.Provider value={reqJump}>
          <MobileTocScope tocKey={tab}>
            <SpecDocs
              feature={feature}
              narrow
              annotate
              toc={false}
              tab={tab}
              onTab={pick}
              reqJump={reqJump}
              tasksView={<TasksDoc feature={feature} annotate mobile={mobile} linked {...(tasks === null ? {} : { graph: { tasks, relations: closedRel.state } })} />}
            />
          </MobileTocScope>
        </ReqJumpContext.Provider>
      </article>
      {/* 走到這裡就是有一道要核准：同一筆馬上又有下一道時，核准列換成它自己的按鈕。 */}
      <SpecBar feature={feature} {...(task === undefined ? {} : { task })} viewing={tab} onView={pick} onDone={() => void onDone()} onStale={() => void onStale()} />
    </section>
  );
}
