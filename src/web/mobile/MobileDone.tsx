import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { listable } from "../../shared/outer-loop.ts";
import { History } from "../history/History.tsx";
import { RelationsBar } from "../relations/RelationsBar.tsx";
import type { RelationsState } from "../relations/useRelations.ts";
import { GithubLinks } from "./GithubLinks.tsx";
import { MobilePageSkel } from "./MobilePageSkel.tsx";

interface MobileDoneProps {
  tasks: Task[] | null;
  repo: string;
  // tasks 那一類讀取失敗的原因。有值就寫失敗，不畫成空清單。
  failure: string | null;
  relations: RelationsState;
}

// 手機已完成頁：電腦版同一個 History。只讀，沒有送出類按鈕。
export function MobileDone({ tasks, repo, failure, relations }: MobileDoneProps): ReactNode {
  return (
    <>
      <div className="m-banners">
        <RelationsBar />
      </div>
      <DoneBody tasks={tasks} repo={repo} failure={failure} relations={relations} />
    </>
  );
}

function DoneBody({ tasks, repo, failure, relations }: MobileDoneProps): ReactNode {
  if (failure !== null) return <p role="alert">讀取失敗：{failure}</p>;
  if (tasks === null) return <MobilePageSkel />;
  if (!tasks.some((t) => t.state === "closed" && listable(t))) return <p>還沒有任務</p>;
  return (
    <GithubLinks repo={repo}>
      <History tasks={tasks} relations={relations} />
    </GithubLinks>
  );
}
