import { Card } from "@mantine/core";
import type { ReactNode } from "react";
import { CONTAINER_STATE_TEXT } from "../../shared/container-rules.ts";
import type { ContainerView } from "../../shared/model.ts";
import { Failed, Running } from "../icons/index.ts";
import { Icon } from "../icons/Icon.tsx";
import { StationName } from "../icons/StationName.tsx";
import { LogView } from "./LogView.tsx";

// 整數秒轉成「12 分 40 秒」。零的單位不寫。
export function formatElapsed(s: number): string {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const parts = [h > 0 ? `${h} 時` : "", m > 0 ? `${m} 分` : "", sec > 0 || s === 0 ? `${sec} 秒` : ""];
  return parts.filter(Boolean).join(" ");
}

const GLYPH = { running: Running, failed: Failed } as const;

// 一個容器一張卡：一行狀態，下面是佔最大面積的 log。沒有任何按鈕。
export function ContainerCard({ container: c }: { container: ContainerView }): ReactNode {
  return (
    <Card withBorder className="container-card" data-container-state={c.state}>
      <div className="container-row">
        <span className={`container-icon ${c.state}`}>
          <span className="container-glyph" aria-hidden="true">
            <Icon of={GLYPH[c.state]} size={14} />
          </span>
          <span className="container-state-text">{CONTAINER_STATE_TEXT[c.state]}</span>
        </span>
        <div>
          <div className="container-name">{c.name}</div>
          <div className="container-meta">
            站：{c.station === null ? (c.skill ?? "不明") : <StationName box={c.station} />}　跑了：{c.elapsed_s === null ? "沒有" : formatElapsed(c.elapsed_s)}
          </div>
        </div>
      </div>
      <LogView name={c.name} log={c.log} />
    </Card>
  );
}
