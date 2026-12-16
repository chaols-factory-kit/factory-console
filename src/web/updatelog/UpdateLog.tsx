import { Button, List, TextInput } from "@mantine/core";
import { useId, type ReactNode } from "react";
import type { UpdateLogItem } from "../../shared/update-log.ts";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import { DAY_LIMIT, KIND_FILTERS, KIND_LABEL, dayLabel, itemHref, type DayGroup, type Query } from "./model.ts";
import { useUpdateLog, type UpdateLogState } from "./useUpdateLog.ts";

export function KindTag({ kind }: { kind: UpdateLogItem["kind"] }): ReactNode {
  return <span className={`ul-kind ul-kind-${kind}`}>{KIND_LABEL[kind]}</span>;
}

// 一般的則：標題、說明、類型、編號。連到內頁，網址帶著目前的篩選與搜尋。
function Entry({ item, query }: { item: UpdateLogItem; query: Query }): ReactNode {
  return (
    <li className="ul-entry" data-issue={item.issue} data-missing={item.missing ? "true" : undefined}>
      <a className="ul-title" href={itemHref(item.issue, query)}>
        {item.title}
      </a>
      {item.missing ? <span className="ul-missing">　還沒寫說明</span> : null}
      {item.summary === "" ? null : <p className="ul-summary">{item.summary}</p>}
      <span className="ul-meta">
        <KindTag kind={item.kind} />
        <span className="ul-issue">　#{item.issue}</span>
      </span>
    </li>
  );
}

function MinorRow({ item, query }: { item: UpdateLogItem; query: Query }): ReactNode {
  return (
    <li className="ul-minor-row" data-issue={item.issue}>
      <KindTag kind={item.kind} />
      <a href={itemHref(item.issue, query)}>{item.title}</a>
      <span className="ul-issue">　#{item.issue}</span>
    </li>
  );
}

function Day({ group, state }: { group: DayGroup; state: UpdateLogState }): ReactNode {
  const { day, regular, minor } = group;
  const open = state.isMinorOpen(day);
  const all = state.isAllOpen(day);
  const shown = all ? regular : regular.slice(0, DAY_LIMIT);
  const rest = regular.length - shown.length;
  const onlyMinor = regular.length === 0;
  const minorId = useId();
  return (
    <section className="ul-day" aria-label={dayLabel(day)} data-day={day}>
      <h2>{dayLabel(day)}</h2>
      {shown.length === 0 ? null : (
        <List className="ul-list" listStyleType="none">
          {shown.map((i) => (
            <Entry key={i.issue} item={i} query={state.query} />
          ))}
        </List>
      )}
      {rest > 0 ? (
        <Button type="button" variant="subtle" className="ul-more" onClick={() => state.openAll(day)}>
          再看 {rest} 則
        </Button>
      ) : null}
      {minor.length === 0 ? null : (
        <div className="ul-minor">
          <Button
            type="button"
            variant="subtle"
            className="ul-minor-toggle"
            aria-expanded={open}
            aria-controls={minorId}
            onClick={() => state.toggleMinor(day)}
          >
            {onlyMinor ? `修了 ${minor.length} 件小事` : `另外修了 ${minor.length} 件小事`}
          </Button>
          <List id={minorId} className="ul-minor-list" listStyleType="none" hidden={!open}>
            {minor.map((i) => (
              <MinorRow key={i.issue} item={i} query={state.query} />
            ))}
          </List>
        </div>
      )}
    </section>
  );
}

export function Controls({ state }: { state: UpdateLogState }): ReactNode {
  return (
    <div className="ul-controls">
      <div role="group" aria-label="類型">
        {KIND_FILTERS.map((f) => (
          <Button
            key={f.key}
            type="button"
            variant={f.key === state.query.kind ? "filled" : "default"}
            className={f.key === state.query.kind ? "ul-filter current" : "ul-filter"}
            aria-pressed={f.key === state.query.kind}
            onClick={() => state.setKind(f.key)}
          >
            {f.label}
          </Button>
        ))}
      </div>
      <TextInput
        type="search"
        aria-label="搜尋更新或編號"
        placeholder="搜尋更新或編號"
        value={state.query.q}
        onChange={(e) => state.setText(e.target.value)}
      />
    </div>
  );
}

// 更新日誌：已上線的任務，依上線日（廠主本機時區）由新到舊。唯讀。
export function UpdateLog(): ReactNode {
  const state = useUpdateLog();
  useReadyWhen("update-log", state.items !== null || state.error !== null);
  return (
    <div className="update-log">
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
