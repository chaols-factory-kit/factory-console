import { Anchor, Badge, Button, Card, List, Text as MText, Tooltip } from "@mantine/core";
import { useState, type ReactNode } from "react";
import type { QueueEvent, QueueTrail as Trail } from "../../shared/queue.ts";
import { Heading } from "../heading/Heading.tsx";
import { Busy } from "../ready/ColumnBusy.tsx";
import { Skel } from "../skeleton/Skel.tsx";
import { formatTime } from "../time.ts";
import type { QueueTrailState } from "./useQueueTrail.ts";

// 經過預設列最近幾筆。
export const TRAIL_SHOWN = 6;
// 原因超過這個字數就截斷，全文放 Tooltip。
export const REASON_MAX = 60;

function Reason({ text }: { text: string | null }): ReactNode {
  if (text === null || text === "") return <span>沒有寫原因</span>;
  if (text.length <= REASON_MAX) return <span>{text}</span>;
  return (
    <Tooltip label={text} multiline w={420}>
      <span className="queue-reason-cut">{text.slice(0, REASON_MAX)}…</span>
    </Tooltip>
  );
}

function Row({ e }: { e: QueueEvent }): ReactNode {
  const enq = e.kind === "enqueued";
  return (
    <List.Item className="queue-row" data-kind={e.kind}>
      <span className="queue-at">{formatTime(e.at)}</span>{" "}
      <Badge variant="light" color={enq ? "blue" : "red"} tt="none">
        {enq ? "送進" : "被移出"}
      </Badge>{" "}
      {enq ? null : <Reason text={e.reason} />}
      {e.ci_url === null ? null : (
        <>
          {" "}
          <Anchor href={e.ci_url} target="_blank" rel="noreferrer">
            那一次的 CI
          </Anchor>
        </>
      )}
    </List.Item>
  );
}

// 最近的在前面。
export function QueueTrailView({ trail }: { trail: Trail }): ReactNode {
  const [all, setAll] = useState(false);
  if (trail.status === "unreadable") {
    return <MText role="alert">讀取失敗：{trail.reason}</MText>;
  }
  if (trail.events.length === 0) return <MText>還沒進過合併佇列</MText>;
  const newest = [...trail.events].sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
  const over = newest.length > TRAIL_SHOWN;
  const shown = over && !all ? newest.slice(0, TRAIL_SHOWN) : newest;
  return (
    <>
      <List listStyleType="none" className="queue-trail">
        {shown.map((e, i) => (
          <Row key={`${e.at}-${e.kind}-${i}`} e={e} />
        ))}
      </List>
      {over && !all ? (
        <>
          <MText size="sm">共 {newest.length} 筆，列出最近 {TRAIL_SHOWN} 筆</MText>
          <Button type="button" variant="default" size="xs" onClick={() => setAll(true)}>
            展開全部
          </Button>
        </>
      ) : null}
    </>
  );
}

export function QueueTrail({ state }: { state: QueueTrailState }): ReactNode {
  const sub =
    state.phase === "loaded" && state.trail.status === "ok"
      ? `送進 ${state.trail.enqueued} 次、被踢 ${state.trail.removed} 次`
      : "送進佇列與被移出的紀錄";
  return (
    <section data-block="queue-trail" aria-label="合併佇列的經過">
      <Heading title="合併佇列的經過" sub={sub} help="合併佇列的經過" />
      <Card withBorder>{state.phase === "loading" ? (
            <Busy>
              <div role="status" aria-label="讀取中">
                <Skel w="100%" h="1.5em" />
                <Skel w="100%" h="1.5em" />
              </div>
            </Busy>
          ) : <QueueTrailView trail={state.trail} />}</Card>
    </section>
  );
}
