import { Text, UnstyledButton } from "@mantine/core";
import { useCallback, useState, type ReactNode } from "react";
import type { Task, WhereMonitor, WhereRange } from "../../../shared/model.ts";
import { Skel } from "../../skeleton/Skel.tsx";
import { useUpdatingReady } from "../useUpdatingReady.ts";
import { LoadingScreen } from "../../load/LoadingScreen.tsx";
import type { fetchWhere } from "./api.ts";
import { absTime, RESULT_TEXT } from "./format.ts";
import { HeavyRoundsTable } from "./HeavyRoundsTable.tsx";
import { StationShareCard } from "./StationShareCard.tsx";
import { TopTasksTable } from "./TopTasksTable.tsx";
import { TotalCard } from "./TotalCard.tsx";
import { useWhere, WHERE_LOAD_KEYS } from "./useWhere.ts";

const RANGES: { value: WhereRange; label: string }[] = [
  { value: "24h", label: "24 小時" },
  { value: "7d", label: "7 天" },
  { value: "all", label: "全部" },
];

function monitorText(monitor: WhereMonitor | null): string {
  if (monitor === null) return "讀不到";
  if (monitor.state === "none") return "還沒有監控紀錄";
  return `${absTime(monitor.at)}（${RESULT_TEXT[monitor.result]}）`;
}

// 用量頁第三區。自己讀、自己失敗，不影響第一區的四張卡。沒有自己的計時器：tick 變了才重讀。
export function WhereSection({
  active,
  tick,
  tasks,
  fetcher,
}: {
  active: boolean;
  tick: unknown;
  tasks: Task[] | null;
  fetcher?: typeof fetchWhere;
}): ReactNode {
  const [range, setRange] = useState<WhereRange>("7d");
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const { where, stale, updating, load, visible, reason } = useWhere(active, tick, range, fetcher);
  useUpdatingReady("where", { hasData: where !== null, stale, updating });
  const toggle = useCallback((key: string) => {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const readable = where !== null && where.ok;
  const monitor = readable ? where.monitor : null;

  let body: ReactNode;
  if (where === null) {
    body = stale ? (
      <>
        <Text fz="sm" c="red.6">
          動作紀錄讀取失敗
        </Text>
        {reason !== null ? (
          <Text fz={13} c="dimmed">
            {reason}
          </Text>
        ) : null}
      </>
    ) : visible && load !== null ? (
      <LoadingScreen state={load} only={[...WHERE_LOAD_KEYS]} compact title="正在讀取動作紀錄" />
    ) : (
      <div role="status" aria-label="讀取中">
        <Skel w="100%" h={120} />
      </div>
    );
  } else if (!where.ok) {
    body = (
      <Text fz="sm" c="red.6">
        動作紀錄讀取失敗
      </Text>
    );
  } else if (where.total.rounds === 0) {
    body = <Text fz="sm">這段時間沒有動作紀錄</Text>;
  } else {
    body = (
      <>
        <TotalCard total={where.total} />
        <StationShareCard stations={where.stations} unknown={where.unknown_rounds} />
        <TopTasksTable rows={where.tasks} tasks={tasks ?? []} open={open} onToggle={toggle} />
        <HeavyRoundsTable rows={where.heavy} ratio={where.ratio} open={open} onToggle={toggle} />
      </>
    );
  }

  return (
    <section id="where-section" aria-label="用在哪裡" className="where-section">
      <div className="where-head">
        <Text component="h2" fz={16} fw={600} m={0}>
          用在哪裡
        </Text>
        <div className="where-seg" role="group" aria-label="看哪一段時間">
          {RANGES.map((r) => (
            <UnstyledButton key={r.value} aria-pressed={range === r.value} onClick={() => setRange(r.value)}>
              {r.label}
            </UnstyledButton>
          ))}
        </div>
        {updating ? (
          <Text span fz={13} c="dimmed">
            更新中
          </Text>
        ) : null}
        <Text span fz={13} c="dimmed" className="where-mon">
          監控上一次跑：
          {where === null && !stale ? (
            <span role="status" aria-label="讀取中">
              <Skel shape="pill" w={120} h={12} />
            </span>
          ) : (
            monitorText(monitor)
          )}
        </Text>
      </div>
      {where !== null && stale ? (
        <Text fz={13} c="dimmed">
          重讀失敗，顯示的是上一次的結果
        </Text>
      ) : null}
      {body}
    </section>
  );
}
