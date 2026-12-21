import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { ReadyRegistry } from "../ready/ReadyRegistry.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { TaskRoute } from "../task/TaskRoute.tsx";

// 抽屜裡的任務頁：跟整頁同一個 TaskRoute，少了路由。
// 自己的登記處：任務頁裡的 useReadyWhen 登記在這裡，不影響底下那一頁的就緒判斷。
// 呼叫的人用編號當 key，換筆整個重掛，草稿與規格分頁都從頭。
export function DrawerTask({
  number,
  tasks,
  relations,
  now,
  repo,
  pollAt,
  seedQuery,
  settled,
}: {
  number: number;
  tasks: Task[];
  relations: RelationsState;
  now: string;
  repo: string;
  pollAt: string | null;
  seedQuery: string;
  settled: boolean;
}): ReactNode {
  return (
    <ReadyRegistry routeKey={`drawer:${number}`}>
      <TaskRoute
        number={number}
        raw={String(number)}
        station={null}
        tasks={tasks}
        now={now}
        relations={relations}
        repo={repo}
        loading={false}
        pollAt={pollAt}
        seedQuery={seedQuery}
        settled={settled}
      />
    </ReadyRegistry>
  );
}
