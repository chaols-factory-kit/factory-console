import { List, UnstyledButton } from "@mantine/core";
import { useRef, useState, type MutableRefObject, type ReactNode } from "react";
import type { PullRequest, Task } from "../../shared/model.ts";
import type { QueueEvent } from "../../shared/queue.ts";
import { TRAIL_SHOWN } from "../detail/QueueTrail.tsx";
import { useQueueTrail, type Held } from "../detail/useQueueTrail.ts";
import { prStuck, stuckText } from "../task/InfoRail.tsx";
import { formatTime } from "../time.ts";

// 手機任務頁頂端的 PR 卡住提示（specs/mobile-task-info/design.md 第 6 節 B2）。
// 判法與那一句字跟電腦右欄同一段 code。原因是別人寫的字，一律當文字節點放。

function Row({ e }: { e: QueueEvent }): ReactNode {
  const removed = e.kind === "removed";
  return (
    <List.Item>
      {formatTime(e.at).slice(5)} <span className="chip">{removed ? "被移出" : "送進"}</span>
      {removed ? <> {e.reason || "沒有寫原因"}</> : null}
      {e.ci_url === null ? null : (
        <>
          {" "}
          <a href={e.ci_url} target="_blank" rel="noreferrer noopener">
            那一次的 CI
          </a>
        </>
      )}
    </List.Item>
  );
}

// 展開才掛載：useQueueTrail 在這裡面，沒按過就不發請求。不用 QueueTrail 元件：它有標題、次數與外框卡片。
function Trail({ number, cache }: { number: number; cache: MutableRefObject<Held | null> }): ReactNode {
  const state = useQueueTrail(number, cache);
  const [all, setAll] = useState(false);
  if (state.phase === "loading") return <div role="status">讀取中</div>;
  const { trail } = state;
  if (trail.status === "unreadable") return <div role="alert">讀取失敗：{trail.reason}</div>;
  if (trail.events.length === 0) return <div>還沒進過合併佇列</div>;
  const newest = [...trail.events].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const over = !all && newest.length > TRAIL_SHOWN;
  return (
    <>
      <List listStyleType="none" className="m-task-trail">
        {(over ? newest.slice(0, TRAIL_SHOWN) : newest).map((e, i) => (
          <Row key={`${e.at}-${e.kind}-${i}`} e={e} />
        ))}
      </List>
      {over ? (
        <>
          <div>
            共 {newest.length} 筆，列出最近 {TRAIL_SHOWN} 筆
          </div>
          <UnstyledButton type="button" data-part="queue-all" onClick={() => setAll(true)}>
            展開全部
          </UnstyledButton>
        </>
      ) : null}
    </>
  );
}

export function MobileStuckNote({ task, pull }: { task: Task; pull: PullRequest }): ReactNode {
  const [open, setOpen] = useState(false);
  // 收著的時候這個元件還掛著，所以再展開不重讀。
  const cache = useRef<Held | null>(null);
  if (!prStuck(task, pull)) return null;
  return (
    <div className="m-task-stuck" data-part="stuck">
      <strong>{stuckText(pull)}</strong>
      <UnstyledButton type="button" data-part="queue-toggle" aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        {open ? "收起合併佇列的經過" : "看合併佇列的經過"}
      </UnstyledButton>
      {open ? <Trail number={task.number} cache={cache} /> : null}
    </div>
  );
}
