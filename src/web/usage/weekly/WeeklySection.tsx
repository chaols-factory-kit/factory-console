import { Text } from "@mantine/core";
import { useCallback, useState, type ReactNode } from "react";
import { LoadingScreen } from "../../load/LoadingScreen.tsx";
import { PageOpensSection } from "../../page-opens/PageOpensSection.tsx";
import { useReadyWhen } from "../../ready/ReadyRegistry.tsx";
import { Skel } from "../../skeleton/Skel.tsx";
import type { fetchWeekly } from "./api.ts";
import { fullTime } from "./format.ts";
import { Legend } from "./Legend.tsx";
import { QuestionColumn } from "./QuestionColumn.tsx";
import { useWeekly, WEEKLY_LOAD_KEYS } from "./useWeekly.ts";

// 用量頁最上面的「每週結論」。自己讀、自己失敗。沒有自己的計時器：tick 變了才重讀。
// 展開狀態由這裡持有，重讀不收起。三題下面那一區「每一頁被打開幾次」自己讀、自己失敗。
export function WeeklySection({
  active,
  tick,
  repo,
  fetcher,
}: {
  active: boolean;
  tick: unknown;
  repo: string;
  fetcher?: typeof fetchWeekly;
}): ReactNode {
  const { weekly, stale, load, visible, reason } = useWeekly(active, tick, fetcher);
  // 第一次讀超過 1 秒才畫讀取畫面，只換三欄的位置。失敗照舊寫那一行，加上原文。
  const screen = weekly === null && !stale && visible && load !== null;
  useReadyWhen("weekly", weekly !== null || stale);
  const [open, setOpen] = useState<ReadonlySet<string>>(new Set());
  const toggle = useCallback((key: string) => {
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  return (
    <section aria-labelledby="wk-title" className="wk-section">
      <Text component="h2" id="wk-title" fz={16} fw={400} m={0}>
        每週結論
      </Text>
      {weekly === null ? (
        stale ? (
          <>
            <Text fz="sm" c="red.6">
              每週結論讀取失敗
            </Text>
            {reason !== null ? (
              <Text fz={13} c="dimmed">
                {reason}
              </Text>
            ) : null}
          </>
        ) : screen ? null : (
          <div role="status" aria-label="讀取中">
            <Skel shape="pill" w={280} h={14} />
          </div>
        )
      ) : (
        <Text fz={12} c="dimmed" className="wk-range">
          {fullTime(weekly.week.from)} 至 {fullTime(weekly.week.to)}（過去 7 天）。上週：{fullTime(weekly.prev.from)} 至{" "}
          {fullTime(weekly.prev.to)}
        </Text>
      )}
      {weekly !== null && stale ? (
        <Text fz={13} c="dimmed">
          重讀失敗，顯示的是上一次的結果
        </Text>
      ) : null}
      {screen ? (
        <LoadingScreen state={load} only={[...WEEKLY_LOAD_KEYS]} compact title="正在讀取每週結論" />
      ) : (
        <div className="wk-cols">
          <QuestionColumn qkey="upgrade" label="該升級什麼" question={weekly?.upgrade ?? null} loading={!stale} open={open} onToggle={toggle} repo={repo} />
          <QuestionColumn qkey="better" label="有沒有變好" question={weekly?.better ?? null} loading={!stale} open={open} onToggle={toggle} repo={repo} />
          <QuestionColumn qkey="focus" label="下週先看哪一站" question={weekly?.focus ?? null} loading={!stale} open={open} onToggle={toggle} repo={repo} />
        </div>
      )}
      <PageOpensSection active={active} tick={tick} />
      <Legend />
      <div className="wk-note">只給建議，不改任何東西。要不要升級、要不要跑外迴圈，由你決定。</div>
    </section>
  );
}
