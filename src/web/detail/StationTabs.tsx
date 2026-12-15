import { Tabs } from "@mantine/core";
import { useState, type ReactNode } from "react";
import { STATIONS, type Station, type Task } from "../../shared/model.ts";
import { Heading } from "../heading/Heading.tsx";
import { StationName } from "../icons/StationName.tsx";
import { StationPanel } from "../line/StationPanel.tsx";

// 一站一個分頁。內容是 StationPanel，傳 actions={false}：按鈕只在「現在」。
// keepMounted 關掉：只畫選中的那一站，不然每一站的面板都在 DOM 裡。
export function StationTabs({ task, initial }: { task: Task; initial?: Station }): ReactNode {
  const stations = task.line.stations;
  const first = stations.find((s) => s.current)?.station ?? "入口";
  const [selected, setSelected] = useState<Station>(initial ?? first);
  const visited = stations.filter((s) => s.visited).length;
  return (
    <section data-block="stations" aria-label="各站紀錄">
      <Heading title="各站紀錄" sub={`走過 ${visited} 站，共 ${STATIONS.length} 站，點分頁看那一站`} help="各站紀錄" />
      <Tabs value={selected} onChange={(v) => setSelected((v ?? selected) as Station)} keepMounted={false}>
        <Tabs.List aria-label="站">
          {stations.map((s) => (
            <Tabs.Tab key={s.station} value={s.station} className={s.visited ? "station-tab" : "station-tab not-visited"}>
              <StationName box={s.station}>{s.visited ? "" : "（沒走過）"}</StationName>
            </Tabs.Tab>
          ))}
        </Tabs.List>
        {stations.map((s) => (
          <Tabs.Panel key={s.station} value={s.station}>
            <StationPanel station={s} pulls={task.pulls} task={task} actions={false} traceOnly />
          </Tabs.Panel>
        ))}
      </Tabs>
    </section>
  );
}
