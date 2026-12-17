import { useEffect, useState, type ReactNode } from "react";
import type { UpdateLogItem } from "../../shared/update-log.ts";
import type { SpecFeature } from "../../shared/model.ts";
import { SpecDocs } from "../docs/SpecDocs.tsx";
import { TasksList } from "../docs/TasksList.tsx";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import { SHOWCASE } from "../showcase/flag.ts";
import { Skel } from "../skeleton/Skel.tsx";
import { Lightbox } from "./Lightbox.tsx";
import { KIND_LABEL, dayLabel, deskListHref, localDay, parseFilter } from "./model.ts";
import { Thumbs } from "./Thumbs.tsx";
import { useUpdateLogFeed } from "./useUpdateLogFeed.ts";

type SpecState = { phase: "loading" } | { phase: "failed"; reason: string } | { phase: "loaded"; feature: SpecFeature };

function useSpec(name: string): SpecState {
  const [state, setState] = useState<SpecState>({ phase: "loading" });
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
  return state;
}

// 當時的規格：四個分頁加右側目錄。只讀，沒有核准列、沒有編輯。
function ThenSpec({ name, mobile }: { name: string; mobile: boolean }): ReactNode {
  const state = useSpec(name);
  if (state.phase === "loading")
    return (
      <div role="status" aria-label="讀取中">
        <Skel h={16} w="60%" />
      </div>
    );
  if (state.phase === "failed") return <p role="alert">讀不到：{state.reason}</p>;
  const tasks = state.feature.files["tasks.md"];
  return <SpecDocs feature={state.feature} narrow={mobile ? true : undefined} tasksView={tasks ? <TasksList markdown={tasks.content} /> : undefined} />;
}

// 已上線的規格頁。唯讀。返回連結帶著網址上的篩選與搜尋，其餘（週、展開、捲動）由記憶體還原。
// 手機：用規格名稱找那一則；目錄在文件上方並收合；返回連到手機更新日誌。
export function UpdateLogDetail({
  number,
  raw,
  spec = null,
  mobile = false,
}: {
  number: number | null;
  raw: string;
  spec?: string | null;
  mobile?: boolean;
}): ReactNode {
  const { items, error } = useUpdateLogFeed();
  useReadyWhen("update-log", items !== null || error !== null);
  const [box, setBox] = useState<{ item: UpdateLogItem; index: number; from: HTMLElement } | null>(null);
  const back = mobile ? (
    <a className="m-back" href="#/m/specs">
      ‹ 更新日誌
    </a>
  ) : (
    <a className="ul-back" href={deskListHref(parseFilter(window.location.hash))}>
      ← 更新日誌
    </a>
  );
  const rootClass = mobile ? "update-log update-log-detail ul-m" : "update-log update-log-detail";
  if (error !== null)
    return (
      <div className={rootClass}>
        {back}
        <p role="alert">{error}</p>
      </div>
    );
  if (items === null)
    return (
      <div className={rootClass}>
        {back}
        <div role="status" aria-label="讀取中">
          <Skel h={16} w="60%" />
        </div>
      </div>
    );
  const item = number !== null ? items.find((i) => i.issue === number) : spec !== null ? items.find((i) => i.spec === spec) : undefined;
  // 手機的網址帶的是規格名稱：不在更新日誌裡（還沒上線）也照樣顯示規格。
  if (item === undefined && mobile && spec !== null)
    return (
      <div className={rootClass}>
        {back}
        <h1>{spec}</h1>
        <ThenSpec name={spec} mobile />
      </div>
    );
  if (item === undefined)
    return (
      <div className={rootClass}>
        {back}
        <p role="alert">找不到 #{raw}</p>
      </div>
    );
  return (
    <article className={rootClass}>
      {back}
      <h1>{item.title}</h1>
      {item.summary === "" ? null : <p className="ul-summary">{item.summary}</p>}
      <p className="ul-meta">
        <span className={`ul-kind ul-kind-${item.kind}`}>{KIND_LABEL[item.kind]}</span>
        <span>　{dayLabel(localDay(item.shipped_at))}上線</span>
        <span>　任務 #{item.issue}</span>
      </p>
      {SHOWCASE ? null : <Thumbs evidence={item.evidence} onOpen={(index, from) => setBox({ item, index, from })} />}
      {item.spec === null ? (
        <p>
          <a href={`#/task/${item.issue}`}>看任務 #{item.issue}</a>
        </p>
      ) : (
        <ThenSpec name={item.spec} mobile={mobile} />
      )}
      {SHOWCASE || box === null ? null : <Lightbox items={box.item.evidence} start={box.index} title={box.item.title} from={box.from} onClose={() => setBox(null)} />}
    </article>
  );
}
