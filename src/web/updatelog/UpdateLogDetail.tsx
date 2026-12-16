import { Button } from "@mantine/core";
import { useEffect, useState, type ReactNode } from "react";
import type { SpecFeature } from "../../shared/model.ts";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import { Text as MarkdownText } from "../Text.tsx";
import { KIND_LABEL, dayLabel, listHref, localDay, parseQuery } from "./model.ts";
import { useUpdateLogItems } from "./useUpdateLog.ts";

const TABS = [
  { file: "requirements.md", label: "需求" },
  { file: "design.md", label: "設計" },
  { file: "tasks.md", label: "拆單" },
] as const;

type SpecState = { phase: "loading" } | { phase: "failed"; reason: string } | { phase: "loaded"; feature: SpecFeature };

// 當時的規格：三份文件各一個分頁，預設需求。只讀，只放排版後的文字，沒有核准與編輯。
function ThenSpec({ name }: { name: string }): ReactNode {
  const [state, setState] = useState<SpecState>({ phase: "loading" });
  const [tab, setTab] = useState<(typeof TABS)[number]["file"]>("requirements.md");
  useEffect(() => {
    let alive = true;
    void (async () => {
      try {
        const res = await fetch(`/api/specs/${encodeURIComponent(name)}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const feature = (await res.json()) as SpecFeature;
        if (alive) setState({ phase: "loaded", feature });
      } catch (e) {
        if (alive) setState({ phase: "failed", reason: e instanceof Error ? e.message : String(e) });
      }
    })();
    return () => {
      alive = false;
    };
  }, [name]);

  let body: ReactNode;
  if (state.phase === "loading") body = <p>讀取中</p>;
  else if (state.phase === "failed") body = <p role="alert">讀不到：{state.reason}</p>;
  else {
    const doc = state.feature.files[tab];
    body = doc ? (
      <div data-doc={tab}>
        <MarkdownText>{doc.content}</MarkdownText>
      </div>
    ) : (
      <p role="alert">讀不到：這份文件不存在</p>
    );
  }
  return (
    <section className="ul-spec" aria-label="當時的規格">
      <h2>當時的規格</h2>
      <div role="tablist" aria-label="文件">
        {TABS.map((t) => (
          <Button
            key={t.file}
            type="button"
            role="tab"
            variant={t.file === tab ? "filled" : "default"}
            aria-selected={t.file === tab}
            className={t.file === tab ? "ul-tab current" : "ul-tab"}
            onClick={() => setTab(t.file)}
          >
            {t.label}
          </Button>
        ))}
      </div>
      <div role="tabpanel">{body}</div>
    </section>
  );
}

// 更新日誌內頁。唯讀。返回鈕回到同一個網址（篩選與搜尋還在）。
export function UpdateLogDetail({ number, raw }: { number: number | null; raw: string }): ReactNode {
  const { items, error } = useUpdateLogItems();
  useReadyWhen("update-log", items !== null || error !== null);
  const back = (
    <a className="ul-back" href={listHref(parseQuery(window.location.hash))}>
      ← 更新日誌
    </a>
  );
  if (error !== null)
    return (
      <div className="update-log-detail">
        {back}
        <p role="alert">{error}</p>
      </div>
    );
  if (items === null)
    return (
      <div className="update-log-detail">
        {back}
        <p>讀取中</p>
      </div>
    );
  const item = number === null ? undefined : items.find((i) => i.issue === number);
  if (item === undefined)
    return (
      <div className="update-log-detail">
        {back}
        <p role="alert">找不到 #{raw}</p>
      </div>
    );
  return (
    <article className="update-log-detail">
      {back}
      <h1>{item.title}</h1>
      {item.summary === "" ? null : <p className="ul-summary">{item.summary}</p>}
      <p className="ul-meta">
        <span className={`ul-kind ul-kind-${item.kind}`}>{KIND_LABEL[item.kind]}</span>
        <span>　{dayLabel(localDay(item.shipped_at))}上線</span>
        <span>　任務 #{item.issue}</span>
      </p>
      {item.spec === null ? (
        <p>
          <a href={`#/task/${item.issue}`}>看任務 #{item.issue}</a>
        </p>
      ) : (
        <ThenSpec name={item.spec} />
      )}
    </article>
  );
}
