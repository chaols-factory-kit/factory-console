import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { POLL_INTERVAL_MS } from "../../shared/poll.ts";
import { StaleBanner } from "../poll/StaleBanner.tsx";
import type { PollStamp } from "../poll/stamps.ts";
import type { Stale } from "../poll/usePoll.ts";
import { MobileBanners, type MobileBannersProps } from "./MobileBanners.tsx";
import { MobilePageSkel } from "./MobilePageSkel.tsx";
import { Skel } from "../skeleton/Skel.tsx";
import type { Relations, SpecFeature, Task } from "../../shared/model.ts";
import { SpecDocs, type DocTab } from "../docs/SpecDocs.tsx";
import { TasksList } from "../docs/TasksList.tsx";
import { HelpButton } from "../help/HelpButton.tsx";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import { SpecBar } from "../task/stations/SpecBar.tsx";
import { RetryBar } from "../retry/RetryBar.tsx";
import { RelationsRetryContext, useRelationsRetry } from "../relations/RelationsRetryContext.ts";
import { relationOf, useClosedRelations, type RelationsState } from "../relations/useRelations.ts";
import { GATES, GATE_LABEL, approvableGate, gateStates, type Gate } from "../specs/ApprovalBar.tsx";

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
  const lastOkAt = useRef("");
  const [picked, setPicked] = useState<DocTab | null>(null);
  const [stale, setStale] = useState(false);
  const [done, setDone] = useState(false);

  // 規格對到的那一筆已關，打開時讀它的關係一次。輪詢不觸發。
  const issue = feature?.issue ?? null;
  const issueClosed = issue !== null && tasks?.some((t) => t.number === issue && t.state === "closed") === true;
  const closedRel = useClosedRelations(relations, issueClosed && issue !== null ? [issue] : [], issueClosed ? `spec:${name}:${issue}` : null, {
    paused: banners?.quota?.state === "out",
    baseMs: banners?.intervalMs ?? POLL_INTERVAL_MS,
  });
  const outerRetry = useRelationsRetry();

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

  useEffect(() => {
    void readAt; // 重讀成功時間一變就再讀一次；已有規格時不回到讀取中
    void load();
  }, [load, readAt]);

  useEffect(
    () => () => {
      seq.current += 1;
    },
    [],
  );

  const top = (
    <>
      {banners === undefined ? null : <MobileBanners {...banners} relations={relations} />}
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
        <MobilePageSkel />
      </section>
    );
  }

  const task = feature.issue === null ? undefined : tasks?.find((t) => t.number === feature.issue);
  const states = gateStates(feature);
  const gate: Gate | null = approvableGate(feature);
  const doc = gate === null ? undefined : feature.files[`${gate}.md`];

  const head = (
    <header className="m-spec-head">
      <RelationsRetryContext.Provider
        value={
          outerRetry === null
            ? closedRel.retry
            : {
                failed: outerRetry.failed || closedRel.retry.failed,
                retrying: outerRetry.retrying || closedRel.retry.retrying,
                retry: () => {
                  if (outerRetry.failed || !closedRel.retry.failed) outerRetry.retry();
                  if (closedRel.retry.failed) closedRel.retry.retry();
                },
              }
        }
      >
        <RetryBar />
      </RelationsRetryContext.Provider>
      <div className="heading-row">
        <h2>{feature.issue === null ? feature.name : `#${feature.issue}　${task?.title ?? "找不到來源任務"}`}</h2>
        <HelpButton block="手機規格" />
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
      </section>
    );
  }

  // 送出之後重讀規格：那一道換了（核准了）就是成功；沒換就是文件被改過，請廠主重讀。
  const onDone = async (): Promise<void> => {
    const next = await load();
    if (next !== null && approvableGate(next) !== gate) {
      setStale(false);
      setDone(true);
    } else {
      setStale(true);
    }
  };

  const tab: DocTab = picked ?? gate;
  const tasksDoc = feature.files["tasks.md"];

  return (
    <section>
      {top}
      {BACK}
      {head}
      {done ? <p role="status">成功：已送出</p> : null}
      {stale ? <p role="alert">文件在你打開之後被改過，已重新載入，請重讀</p> : null}
      <article className="m-doc" aria-label={`${tab}.md 全文`}>
        <SpecDocs feature={feature} narrow tab={tab} onTab={setPicked} tasksView={tasksDoc ? <TasksList markdown={tasksDoc.content} /> : undefined} />
      </article>
      {done ? null : <SpecBar feature={feature} viewing={tab} onView={setPicked} onDone={() => void onDone()} />}
    </section>
  );
}
