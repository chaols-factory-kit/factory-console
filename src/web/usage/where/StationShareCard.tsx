import { Card, Text } from "@mantine/core";
import type { ReactNode } from "react";
import type { WhereStation } from "../../../shared/model.ts";
import { StationName } from "../../icons/StationName.tsx";
import { NO_RECORD, tokensText } from "./format.ts";

export function StationShareCard({ stations, unknown }: { stations: WhereStation[]; unknown: number }): ReactNode {
  const max = Math.max(1, ...stations.map((s) => s.share_pct ?? 0));
  return (
    <Card withBorder padding="md" aria-label="各站占比" className="where-card">
      <Text fz="xs" fw={500} c="dimmed" component="h3" m={0}>
        各站占全部幾成（token），與一輪平常多重（中位數）
      </Text>
      {stations.length === 0 ? (
        <Text fz="sm" mt="xs">
          {NO_RECORD}
        </Text>
      ) : (
        <div className="where-bars">
          {stations.map((s) => (
            <div key={s.station} className="where-bar-row" data-station="">
              <Text span fz="sm">
                <StationName box={s.station}>站</StationName>
              </Text>
              <div className="where-track" aria-hidden="true">
                <div className="where-fill" style={{ width: s.share_pct === null ? 0 : `${(s.share_pct / max) * 100}%` }} />
              </div>
              <Text span fz="sm" className="tabular-nums where-pct">
                {s.share_pct === null ? NO_RECORD : `${s.share_pct}%`}
              </Text>
              <Text span fz={13} c="dimmed" className="where-med">
                一輪平常 <span className="tabular-nums">{s.median_tokens === null ? NO_RECORD : tokensText(s.median_tokens)}</span>
              </Text>
            </div>
          ))}
        </div>
      )}
      {unknown > 0 ? (
        <Text fz={13} c="dimmed" mt={6}>
          另有 {unknown} 輪不屬於八站
        </Text>
      ) : null}
    </Card>
  );
}
