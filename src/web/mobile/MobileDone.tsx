import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { DonePage } from "../done/DonePage.tsx";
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
  settled: boolean;
  now: string;
  // 換了就回到預設
  resetKey?: number;
}

// 手機已完成頁：電腦版同一個 DonePage。只讀，沒有送出類按鈕。
export function MobileDone({ tasks, repo, failure, relations, settled, now, resetKey }: MobileDoneProps): ReactNode {
  return (
    <>
      <div className="m-banners">
        <RelationsBar />
      </div>
      {failure !== null ? (
        <p role="alert">讀取失敗：{failure}</p>
      ) : tasks === null ? (
        <MobilePageSkel />
      ) : (
        <GithubLinks repo={repo}>
          <DonePage tasks={tasks} relations={relations} settled={settled} now={now} repo={repo} {...(resetKey === undefined ? {} : { resetKey })} />
        </GithubLinks>
      )}
    </>
  );
}
