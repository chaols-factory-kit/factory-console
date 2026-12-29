import { Group, Text } from "@mantine/core";
import type { ReactNode } from "react";
import type { TimelineResponse } from "../../../shared/model.ts";
import { Axis, dispatchMsg, Marks } from "./ChartParts.tsx";
import { type Domain, frameOf, pathOf } from "./chart.ts";
import { percentText } from "./format.ts";
import { MachineHistory } from "./MachineHistory.tsx";

// 機器有沒有比較擠：CPU（實線）與記憶體（虛線），線型加圖例區分，不只靠顏色。缺一邊只缺那一條。
export function MachineLine({ tl, domain }: { tl: TimelineResponse; domain: Domain }): ReactNode {
  const { machine, sources } = tl;
  const msg = dispatchMsg(sources, machine.state, "這段時間沒有機器紀錄");
  let body: ReactNode;
  if (machine.helpers !== undefined && machine.helpers.length > 0) {
    body = <MachineHistory tl={tl} domain={domain} />;
  } else if (msg !== null) {
    body = msg;
  } else {
    const f = frameOf(440, 170);
    const series = (key: "cpu" | "mem") =>
      machine.points.map((p) => {
        if (p === null || p[key] === null) return null;
        const at = Date.parse(p.at);
        return Number.isNaN(at) ? null : { at, v: p[key] as number };
      });
    body = (
      <>
        <svg className="tl-chart" viewBox={`0 0 ${f.w} ${f.h}`} role="img" aria-label="CPU 與記憶體折線，CPU 實線、記憶體虛線">
          <Axis f={f} d={domain} max={100} fmt={percentText} hourly={tl.range === "24h"} />
          <path d={pathOf(f, domain, 100, series("cpu"))} className="tl-line tl-line-blue" fill="none" />
          <path d={pathOf(f, domain, 100, series("mem"))} className="tl-line tl-line-yellow tl-dashed" fill="none" />
          <Marks f={f} d={domain} marks={tl.changes.marks} />
        </svg>
        <Group className="tl-legend" role="list" aria-label="圖例" gap="xs" wrap="wrap">
          <div role="listitem">
            <span className="tl-swatch tl-swatch-line" aria-hidden="true" />
            CPU（實線）
          </div>
          <div role="listitem">
            <span className="tl-swatch tl-swatch-dash" aria-hidden="true" />
            記憶體（虛線）
          </div>
        </Group>
      </>
    );
  }
  return (
    <section aria-label="機器有沒有比較擠" className="tl-card" id="timeline-machine">
      <Text component="h3" fz={16} fw={600} m={0}>
        機器有沒有比較擠
      </Text>
      <Text fz={13} c="dimmed">
        CPU 忙幾成與記憶體已用幾成，每一格取最高的，看得到尖峰。
      </Text>
      {body}
    </section>
  );
}
