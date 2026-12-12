import { Card } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { Heading } from "../heading/Heading.tsx";
import { REMOVED_TEXT } from "../showcase/Removed.tsx";
import { ContainerCard } from "./ContainerCard.tsx";
import { useContainers, type ContainersState } from "./useContainers.ts";

// 現在所在那一站最後一輪的結果。沒有現在的站、沒有動作紀錄、結果是 other，都回 null。
function lastRound(task: Task): string | null {
  const st = task.line.stations.find((s) => s.current);
  const round = st?.trace?.rounds.at(-1);
  if (!st || !round || round.result === "other") return null;
  return `最後一輪：${st.skill}，${round.result === "success" ? "成功" : "失敗"}（取自動作紀錄，不另外存）`;
}

function Notice({ glyph, tone, children }: { glyph: string; tone: "none" | "bad"; children: ReactNode }): ReactNode {
  return (
    <Card withBorder className="container-card">
      <div className="container-row">
        <span className={`container-icon ${tone}`}>
          <span className="container-glyph" aria-hidden="true">
            {glyph}
          </span>
        </span>
        <div>{children}</div>
      </div>
    </Card>
  );
}

// 畫面本身。狀態由外面給，所以每一種都測得到。不放任何按鈕。
export function ContainerSlotView({ task, state }: { task: Task; state: ContainersState }): ReactNode {
  let sub = "正在讀容器";
  let body: ReactNode = (
    <Notice glyph="…" tone="none">
      <div className="container-name">正在讀容器</div>
    </Notice>
  );
  if (state.phase === "removed") {
    sub = REMOVED_TEXT;
    body = (
      <Notice glyph="–" tone="none">
        <div className="container-name">{REMOVED_TEXT}</div>
      </Notice>
    );
  } else if (state.phase === "loaded") {
    const r = state.result;
    if (r.status === "unreadable") {
      sub = "讀不到 Docker";
      body = (
        <Notice glyph="!" tone="bad">
          <div className="container-name">讀不到 Docker</div>
          <div className="container-err">{r.reason}</div>
          <div className="container-meta">這不等於沒有容器在跑。詳細頁其他的塊照常顯示。</div>
        </Notice>
      );
    } else {
      const running = r.containers.filter((c) => c.state === "running").length;
      sub = state.stale !== null ? "讀不到 Docker" : running === 0 ? "沒有容器在跑" : `${running} 個容器在跑`;
      const last = r.containers.length === 0 ? lastRound(task) : null;
      body = (
        <>
          {state.stale === null ? null : (
            <Notice glyph="!" tone="bad">
              <div className="container-name">讀不到 Docker</div>
              <div className="container-err">{state.stale}</div>
              <div className="container-meta">下面是上一次讀到的畫面。這不等於沒有容器在跑。</div>
            </Notice>
          )}
          {r.containers.length === 0 ? (
            <Notice glyph="–" tone="none">
              <div className="container-name">沒有容器在跑</div>
              {last === null ? null : <div className="container-meta">{last}</div>}
              <div className="container-meta">跑完的容器不留 log。這一輪做了什麼看「各站紀錄」的動作紀錄。</div>
            </Notice>
          ) : (
            r.containers.map((c) => <ContainerCard key={c.name} container={c} />)
          )}
        </>
      );
    }
  }
  return (
    <section data-block="container" aria-label="container">
      <Heading title="container" sub={sub} help="container" />
      <p className="container-source">來自 Docker，不是 GitHub。只能看，不能啟動或停止。</p>
      {body}
    </section>
  );
}

export function ContainerSlot({ task }: { task: Task }): ReactNode {
  const state = useContainers(task.number);
  return <ContainerSlotView task={task} state={state} />;
}
