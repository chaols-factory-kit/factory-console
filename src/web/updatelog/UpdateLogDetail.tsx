import { useState, type ReactNode } from "react";
import type { UpdateLogItem } from "../../shared/update-log.ts";
import type { LoadKey, SpecFeature } from "../../shared/model.ts";
import { LoadingScreen } from "../load/LoadingScreen.tsx";
import { pageLoadUrl } from "../load/pageLoadUrl.ts";
import { usePageLoad } from "../load/usePageLoad.ts";
import { SpecDocs } from "../docs/SpecDocs.tsx";
import { TasksList } from "../docs/TasksList.tsx";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";
import { SHOWCASE } from "../showcase/flag.ts";
import { Skel } from "../skeleton/Skel.tsx";
import { useDrawerLinks } from "../taskDrawer/drawerLink.ts";
import { Lightbox } from "./Lightbox.tsx";
import { KIND_LABEL, dayLabel, deskListHref, localDay, parseFilter } from "./model.ts";
import { Thumbs } from "./Thumbs.tsx";
import { useUpdateLogFeed } from "./useUpdateLogFeed.ts";

const SPEC_KEYS: LoadKey[] = ["specs"];

const specLoadUrl = (name: string): string => pageLoadUrl(`/api/specs/${encodeURIComponent(name)}/load`, window.location.search);

// 當時的規格：四個分頁加右側目錄。只讀，沒有核准列、沒有編輯。
function ThenSpec({ name, mobile }: { name: string; mobile: boolean }): ReactNode {
  const state = usePageLoad<SpecFeature>(specLoadUrl(name), SPEC_KEYS);
  if (state.status === "failed") return <p role="alert">讀不到：{state.reason}</p>;
  if (state.status === "not-found") return <p role="alert">讀不到：找不到</p>;
  if (state.status !== "ready" || state.body === undefined) {
    if (state.visible && state.load !== null) return <LoadingScreen state={state.load} only={SPEC_KEYS} compact title="正在讀取規格" />;
    return (
      <div role="status" aria-label="讀取中">
        <Skel h={16} w="60%" />
      </div>
    );
  }
  const tasks = state.body.files["tasks.md"];
  return <SpecDocs feature={state.body} narrow={mobile ? true : undefined} tasksView={tasks ? <TasksList markdown={tasks.content} /> : undefined} />;
}

// 已上線的規格頁。唯讀。返回連結帶著網址上的篩選與搜尋，其餘（週、展開、捲動）由記憶體還原。
// 手機：用規格名稱找那一則；目錄在文件上方並收合；返回連到手機更新日誌。
// inDrawer：放在右側抽屜裡。沒有返回連結，電腦版與手機都用窄版，「看任務」在同一個抽屜換過去。
export function UpdateLogDetail({
  number,
  raw,
  spec = null,
  mobile = false,
  inDrawer = false,
}: {
  number: number | null;
  raw: string;
  spec?: string | null;
  mobile?: boolean;
  inDrawer?: boolean;
}): ReactNode {
  const { items, error } = useUpdateLogFeed();
  const drawerLinks = useDrawerLinks();
  useReadyWhen("update-log", items !== null || error !== null);
  const [box, setBox] = useState<{ item: UpdateLogItem; index: number; from: HTMLElement } | null>(null);
  const back = inDrawer ? null : mobile ? (
    <a className="m-back" href="#/m/specs">
      ‹ 更新日誌
    </a>
  ) : (
    <a className="ul-back text-link"href={deskListHref(parseFilter(window.location.hash))}>
      ← 更新日誌
    </a>
  );
  const narrow = mobile || inDrawer;
  const rootClass = `update-log update-log-detail${narrow ? " ul-m" : ""}${inDrawer ? " ul-drawer" : ""}`;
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
          {inDrawer ? (
            <a href={mobile ? `#/m/task/${item.issue}` : `#/task/${item.issue}`} onClick={drawerLinks.task(item.issue)}>
              看任務 #{item.issue}
            </a>
          ) : (
            <a href={`#/task/${item.issue}`}>看任務 #{item.issue}</a>
          )}
        </p>
      ) : (
        <ThenSpec name={item.spec} mobile={narrow} />
      )}
      {SHOWCASE || box === null ? null : <Lightbox items={box.item.evidence} start={box.index} title={box.item.title} from={box.from} onClose={() => setBox(null)} />}
    </article>
  );
}
