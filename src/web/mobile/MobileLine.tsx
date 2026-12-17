import { useState, type ReactNode } from "react";
import type { Box, Task } from "../../shared/model.ts";
import { classifyQueued } from "../map/classify.ts";
import { PipelineMap, tasksInBox } from "../map/PipelineMap.tsx";
import { StationList } from "../map/StationList.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { GithubLinks } from "./GithubLinks.tsx";
import { MobileBanners, type MobileBannersProps } from "./MobileBanners.tsx";
import { MobilePageSkel } from "./MobilePageSkel.tsx";
import { MobileStatusCards } from "./MobileStatusCards.tsx";

interface MobileLineProps {
  banners?: MobileBannersProps;
  tasks: Task[] | null;
  now: string;
  repo: string;
  // tasks 那一類讀取失敗的原因。有值就寫失敗，不畫成空圖。
  failure: string | null;
  relations?: RelationsState;
}

// 手機產線頁：電腦版首頁同一個 PipelineMap、同一份 tasks。只讀，沒有派工與送出類按鈕。
export function MobileLine({ tasks, now, repo, failure, relations, banners }: MobileLineProps): ReactNode {
  const [shown, setShown] = useState<Box | null>(null);
  const bar = <MobileBanners {...banners} {...(relations === undefined ? {} : { relations })} />;
  if (failure !== null) return <p role="alert">讀取失敗：{failure}</p>;
  if (tasks === null) return <MobilePageSkel />;
  if (tasks.length === 0) return <p>沒有任務</p>;
  const toggle = (what: Box): void => setShown((cur) => (cur === what ? null : what));
  const kinds = classifyQueued(tasks, relations ?? { phase: "loading" });
  return (
    <GithubLinks repo={repo}>
      {bar}
      <MobileStatusCards tasks={tasks} now={now} pollAt={banners?.readAt ?? null} {...(relations === undefined ? {} : { relations })} />
      <PipelineMap tasks={tasks} now={now} onPick={toggle} {...(relations === undefined ? {} : { relations })} />
      {shown === null ? null : <StationList name={shown} tasks={tasksInBox(tasks, shown)} now={now} kinds={kinds} />}
    </GithubLinks>
  );
}
