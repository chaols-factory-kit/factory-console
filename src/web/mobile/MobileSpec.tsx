import { Button, Textarea } from "@mantine/core";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import type { Relations, SpecFeature, Task } from "../../shared/model.ts";
import { sendAction } from "../api.ts";
import { HelpButton } from "../help/HelpButton.tsx";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import { SHOWCASE } from "../showcase/flag.ts";
import { RetryBar } from "../retry/RetryBar.tsx";
import { RelationsRetryContext, useRelationsRetry } from "../relations/RelationsRetryContext.ts";
import { relationOf, useClosedRelations, type RelationsState } from "../relations/useRelations.ts";
import { GATES, GATE_LABEL, approvableGate, gateRequest, gateStates, isDocStale, type Gate } from "../specs/ApprovalBar.tsx";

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
  if (rel.status === "loading") inner = <p>關聯讀取中</p>;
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
export function MobileSpec({ name, tasks, relations }: { name: string; tasks: Task[] | null; relations: RelationsState }): ReactNode {
  const [feature, setFeature] = useState<SpecFeature | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [reason, setReason] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const [done, setDone] = useState(false);

  // 規格對到的那一筆已關，打開時讀它的關係一次。輪詢不觸發。
  const issue = feature?.issue ?? null;
  const issueClosed = issue !== null && tasks?.some((t) => t.number === issue && t.state === "closed") === true;
  const closedRel = useClosedRelations(relations, issueClosed && issue !== null ? [issue] : [], issueClosed ? `spec:${name}:${issue}` : null);
  const outerRetry = useRelationsRetry();

  const load = useCallback(async () => {
    try {
      const res = await fetch(`/api/specs/${encodeURIComponent(name)}`);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setFeature((await res.json()) as SpecFeature);
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
    }
  }, [name]);

  useEffect(() => {
    void load();
  }, [load]);

  // 登記：規格讀到或失敗；來源任務已關的話，它的關係也讀完。
  useReadyWhen("spec", feature !== null || loadError !== null);
  useReadyWhen("closed", closedRel.settled);

  if (loadError !== null) {
    return (
      <section>
        {BACK}
        <p role="alert">讀不到：{loadError}</p>
      </section>
    );
  }
  if (feature === null) {
    return (
      <section>
        {BACK}
        <p>讀取中</p>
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
        {BACK}
        {head}
      </section>
    );
  }

  if (gate === null) {
    return (
      <section>
        {BACK}
        {head}
        <p>這一筆現在沒有要核准的</p>
      </section>
    );
  }

  if (!doc) {
    return (
      <section>
        {BACK}
        {head}
        <p role="alert">{gate}.md 讀不到，所以不顯示核准與退回</p>
      </section>
    );
  }

  const send = async (action: "approve" | "return"): Promise<void> => {
    setError(null);
    setStale(false);
    const r = await sendAction(`/api/specs/${encodeURIComponent(feature.name)}/${action}`, gateRequest(feature, gate, action, reason), { onPending: setPending });
    if (r.ok) {
      setDone(true);
      return;
    }
    setError(r.error);
    // 文件在畫面打開之後被改過：重新載入那一道，請廠主重讀。
    if (isDocStale(r)) {
      setStale(true);
      await load();
    }
  };

  const canReturn = feature.issue !== null;
  const reasonEmpty = reason.trim() === "";

  return (
    <section>
      {BACK}
      {head}
      <article className="m-doc" aria-label={`${gate}.md 全文`}>
        <p className="m-doc-meta">
          {gate}.md · {doc.content.length} 字
        </p>
        <pre data-testid="doc" className="m-doc-text">
          {doc.content}
        </pre>
      </article>
      <section aria-label="你的決定" className="m-decide" hidden={SHOWCASE}>
        {SHOWCASE ? null : done ? (
          <p role="status">成功：已送出</p>
        ) : (
          <>
            {canReturn && (
              <>
                <Textarea label="退回原因（退回時必填）" rows={2} value={reason} onChange={(e) => setReason(e.currentTarget.value)} />
                {reasonEmpty && <p className="m-hint">退回要填原因</p>}
              </>
            )}
            <div className="m-actions">
              {canReturn && (
                <Button type="button" disabled={pending || reasonEmpty} onClick={() => void send("return")}>
                  退回
                </Button>
              )}
              <Button type="button" disabled={pending} onClick={() => void send("approve")}>
                核准
              </Button>
            </div>
            {pending && <p role="status">送出中</p>}
            {stale && <p role="alert">文件在你打開之後被改過，已重新載入，請重讀</p>}
            {error !== null && <p role="alert">{error}</p>}
            <p className="m-hint">只作用在 {gate}.md。</p>
          </>
        )}
      </section>
    </section>
  );
}
