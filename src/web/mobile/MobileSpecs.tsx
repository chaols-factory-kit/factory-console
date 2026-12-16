import { Button, List } from "@mantine/core";
import { useEffect, useId, useState, type ReactNode } from "react";
import type { SpecFeature } from "../../shared/model.ts";
import type { UpdateLogItem } from "../../shared/update-log.ts";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import { GATES, GATE_LABEL, gateStates } from "../specs/ApprovalBar.tsx";
import { Text } from "../Text.tsx";
import { DAY_LIMIT, dayLabel, type DayGroup } from "../updatelog/model.ts";
import { Controls, KindTag } from "../updatelog/UpdateLog.tsx";
import { useUpdateLog, type UpdateLogState } from "../updatelog/useUpdateLog.ts";

const DOCS = ["requirements.md", "design.md", "tasks.md"] as const;

// 有規格的一則連到手機內頁；沒規格的沒有手機內頁，只放文字。標題與說明是別人寫的，當文字節點放。
function Entry({ item, small }: { item: UpdateLogItem; small?: boolean }): ReactNode {
  const title =
    item.spec === null ? <span>{item.title}</span> : <a href={`#/m/specs/${encodeURIComponent(item.spec)}`}>{item.title}</a>;
  return (
    <List.Item className="m-ul-entry" data-issue={item.issue}>
      {title}
      {item.missing ? <span>　還沒寫說明</span> : null}
      {small === true || item.summary === "" ? null : <p>{item.summary}</p>}
      <span>
        <KindTag kind={item.kind} />
        <span>　#{item.issue}</span>
      </span>
    </List.Item>
  );
}

function Day({ group, state }: { group: DayGroup; state: UpdateLogState }): ReactNode {
  const { day, regular, minor } = group;
  const open = state.isMinorOpen(day);
  const shown = state.isAllOpen(day) ? regular : regular.slice(0, DAY_LIMIT);
  const rest = regular.length - shown.length;
  const minorId = useId();
  return (
    <section className="m-ul-day" aria-label={dayLabel(day)} data-day={day}>
      <h2>{dayLabel(day)}</h2>
      {shown.length === 0 ? null : (
        <List className="m-spec-list" listStyleType="none">
          {shown.map((i) => (
            <Entry key={i.issue} item={i} />
          ))}
        </List>
      )}
      {rest > 0 ? (
        <Button type="button" variant="subtle" onClick={() => state.openAll(day)}>
          再看 {rest} 則
        </Button>
      ) : null}
      {minor.length === 0 ? null : (
        <div>
          <Button type="button" variant="subtle" aria-expanded={open} aria-controls={minorId} onClick={() => state.toggleMinor(day)}>
            {regular.length === 0 ? `修了 ${minor.length} 件小事` : `另外修了 ${minor.length} 件小事`}
          </Button>
          <List id={minorId} listStyleType="none" hidden={!open}>
            {minor.map((i) => (
              <Entry key={i.issue} item={i} small />
            ))}
          </List>
        </div>
      )}
    </section>
  );
}

// 更新日誌清單（手機）。同一個 useUpdateLog 與同一份篩選邏輯，只讀。
export function MobileSpecs(): ReactNode {
  const state = useUpdateLog();
  useReadyWhen("update-log", state.items !== null || state.error !== null);
  return (
    <div className="m-update-log">
      <h1>更新日誌</h1>
      {state.error !== null ? (
        <p role="alert">{state.error}</p>
      ) : state.items === null ? (
        <p>讀取中</p>
      ) : (
        <>
          <Controls state={state} />
          {state.items.length === 0 ? (
            <p>還沒有更新</p>
          ) : state.days.length === 0 ? (
            <p>沒有符合的更新</p>
          ) : (
            state.days.map((g) => <Day key={g.day} group={g} state={state} />)
          )}
        </>
      )}
    </div>
  );
}

const BACK = (
  <a className="m-back" href="#/m/specs">
    ‹ 更新日誌
  </a>
);

// 更新日誌內頁（手機）。三道狀態與三份文件，只讀：沒有核准、沒有編輯、不畫 spec.json。
export function MobileSpecView({ name }: { name: string }): ReactNode {
  const [feature, setFeature] = useState<SpecFeature | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    void (async () => {
      try {
        const res = await fetch(`/api/specs/${encodeURIComponent(name)}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        setFeature((await res.json()) as SpecFeature);
      } catch (e) {
        setError(e instanceof Error ? e.message : String(e));
      }
    })();
  }, [name]);

  useReadyWhen("spec", feature !== null || error !== null);
  if (error !== null) {
    return (
      <section>
        {BACK}
        <p role="alert">讀不到：{error}</p>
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
  const states = gateStates(feature);
  return (
    <section>
      {BACK}
      <h2>{feature.name}</h2>
      {states === null ? (
        <p role="alert">讀不到三道的狀態</p>
      ) : (
        <div className="m-steps">
          {GATES.map((g) => (
            <p key={g} data-gate={g}>
              {GATE_LABEL[g]}：{states[g].approved ? "已核准" : states[g].generated ? "待核准" : "還沒寫"}
            </p>
          ))}
        </div>
      )}
      {DOCS.map((f) => {
        const doc = feature.files[f];
        return (
          <article key={f} className="m-doc" aria-label={f} data-doc={f}>
            <h3>{f}</h3>
            {doc ? <Text>{doc.content}</Text> : <p>讀不到這份文件</p>}
          </article>
        );
      })}
    </section>
  );
}
