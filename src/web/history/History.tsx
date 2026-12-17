import { List, NativeSelect, TextInput } from "@mantine/core";
import { useMemo, useState, type ReactNode } from "react";
import { HelpButton } from "../help/HelpButton.tsx";
import { RetryBar } from "../retry/RetryBar.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { Skel } from "../skeleton/Skel.tsx";
import { FilterChips } from "./FilterChips.tsx";
import { Context } from "./Context.tsx";
import { filterThreads } from "./filter.ts";
import { dayOf, KIND_TEXT, kindOf, ThreadTable } from "./ThreadTable.tsx";
import { buildThreads, type SourceTask } from "./threads.ts";

const KINDS = ["feature", "bug", "copy", "chore"] as const;

// 已完成頁。搜尋、類型、被選的脈絡、自己收合的，都只活在這一頁的狀態裡：不進網址、不存。
export function History({ tasks, relations }: { tasks: SourceTask[]; relations: RelationsState }): ReactNode {
  const view = useMemo(() => buildThreads(tasks, relations), [tasks, relations]);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("");
  const [selected, setSelected] = useState<number | null>(null);
  // 自己收合或展開過的。沒記的，最新的一條展開，其餘收合。
  const [own, setOwn] = useState<Record<number, boolean>>({});

  const heading = (
    <div className="heading-row">
      <h1>已完成</h1>
      <HelpButton block="時間線" />
    </div>
  );
  // 歷史已讀好、關聯還沒到：標題照畫，關聯的位置畫占位，不留空白。
  if (view.kind === "loading") {
    return (
      <section className="history">
        {heading}
        <div role="status" aria-label="讀取中">
          <Skel shape="pill" w="40%" h="1em" />
          <Skel w="100%" h="4em" />
          <Skel w="100%" h="4em" />
        </div>
      </section>
    );
  }
  if (view.kind === "empty") {
    return (
      <section className="history">
        {heading}
        <p>還沒有任務</p>
      </section>
    );
  }
  if (view.kind === "flat") {
    return (
      <section className="history">
        {heading}
        <RetryBar />
        <p role="status">{view.reason === "no-credential" ? "沒有憑證，讀不到關係" : "關係讀不到"}</p>
        <List className="history-flat" listStyleType="none">
          {view.tasks.map((t) => (
            <List.Item key={t.number}>
              <a href={`#/task/${t.number}`}>#{t.number}</a> {t.title} · {kindOf(t)} · {dayOf(t.closed_at)}
            </List.Item>
          ))}
        </List>
      </section>
    );
  }

  const all = view.threads;
  const total = all.reduce((n, th) => n + th.masters + th.children_count, 0);
  const filtering = query.trim() !== "" || kind !== "";
  const shown = filterThreads(all, query, kind === "" ? null : `fac-kind-${kind}`);
  // 被選的被篩掉了，改畫篩出來的第一條。時間線欄永遠畫完整的那一條。
  const pickedId = shown.some((t) => t.id === selected) ? selected : (shown[0]?.id ?? null);
  const context = pickedId === null ? null : (all.find((t) => t.id === pickedId) ?? null);
  const isOpen = (id: number): boolean => filtering || (own[id] ?? id === all[0]?.id);
  const pick = (id: number): void => {
    setSelected(id);
    // 搜尋時一律展開，點標題只選取，不動自己收合的那一份。
    if (!filtering) setOwn({ ...own, [id]: !isOpen(id) });
  };

  return (
    <section className="history">
      <RetryBar />
      <div className="history-head">
        <div>
          {heading}
          <p>
            {total} 筆，{all.length} 條任務串
          </p>
        </div>
        <TextInput type="search" label="搜尋標題、編號" value={query} onChange={(e) => setQuery(e.currentTarget.value)} />
      </div>
      <div className="history-filters">
        <span>篩選</span>
        <NativeSelect
          aria-label="類型"
          value={kind}
          onChange={(e) => setKind(e.currentTarget.value)}
          data={[{ value: "", label: "全部" }, ...KINDS.map((k) => ({ value: k, label: KIND_TEXT[k] ?? k }))]}
        />
        <FilterChips />
      </div>
      <div className="history-cols">
        <div className="history-list">
          {shown.length === 0 ? (
            <p>沒有符合的任務</p>
          ) : (
            <ThreadTable threads={shown} query={query} isOpen={isOpen} onPick={pick} />
          )}
        </div>
        <aside className="history-aside" aria-label="時間線">
          <h2>時間線</h2>
          <Context thread={context} />
        </aside>
      </div>
    </section>
  );
}
