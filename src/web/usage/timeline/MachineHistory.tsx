import { UnstyledButton } from "@mantine/core";
import { useState, type ReactNode } from "react";
import type { TimelineHelper, TimelineResponse } from "../../../shared/model.ts";
import { machineText } from "../../../shared/machines.ts";
import { Axis, dispatchMsg, Marks, Msg } from "./ChartParts.tsx";
import { type Domain, type Frame, frameOf, pathOf, xOf } from "./chart.ts";
import { clockLabel, tickLabel } from "./format.ts";
import styles from "./MachineHistory.module.css";
import { OutageList } from "./OutageList.tsx";

// 有登記輔機時的機器卡內容（specs/machine-history design 第 6 節 Boundary 3，版面照原稿）。
// 顏色分機器、線型分項目。圖例開關只放在元件狀態，不記住。

const MAIN_COLOR = "var(--mantine-color-blue-6)";
// 不用紅色：紅色是連不上。用完從頭。
const HELPER_COLORS = ["teal-7", "grape-6", "orange-7", "pink-6", "cyan-7"].map((c) => `var(--mantine-color-${c})`);
const METRICS = [
  { key: "cpu", name: "CPU", dash: undefined, stroke: "solid" },
  { key: "mem", name: "記憶體", dash: "4 3", stroke: "dashed" },
] as const;
type Metric = (typeof METRICS)[number]["key"];

// 短的斷線也要看得到。
const MIN_BAND = 2;

interface Group {
  key: string;
  label: string;
  color: string;
  points: TimelineHelper["points"];
}

function seriesOf(points: TimelineHelper["points"], metric: Metric) {
  return points.map((p) => {
    const v = p === null ? null : p[metric];
    if (p === null || v === null) return null;
    const at = Date.parse(p.at);
    return Number.isNaN(at) ? null : { at, v };
  });
}

// 紅底裁到圖的範圍。整段在範圍外回 null。
function bandOf(f: Frame, d: Domain, from: number, to: number): { x: number; width: number } | null {
  if (Number.isNaN(from) || Number.isNaN(to) || to < d.from || from > d.to) return null;
  const width = Math.max(MIN_BAND, xOf(f, d, to) - xOf(f, d, from));
  return { x: Math.min(xOf(f, d, from), f.w - f.r - width), width };
}

export function MachineHistory({ tl, domain }: { tl: TimelineResponse; domain: Domain }): ReactNode {
  // 記「跟預設不一樣的」：預設是每一台只開 CPU。
  const [flipped, setFlipped] = useState<ReadonlySet<string>>(new Set());
  const helpers = tl.machine.helpers ?? [];
  const isOn = (group: string, metric: Metric): boolean => (metric === "cpu") !== flipped.has(`${group}.${metric}`);
  const toggle = (id: string): void =>
    setFlipped((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  const hostMsg = dispatchMsg(tl.sources, tl.machine.state, "這段時間沒有機器紀錄", "主機：");
  const groups: Group[] = [
    { key: "main", label: "主機", color: MAIN_COLOR, points: hostMsg === null ? tl.machine.points : [] },
    ...helpers.map((h, i) => ({ key: h.key, label: h.label, color: HELPER_COLORS[i % HELPER_COLORS.length]!, points: h.points })),
  ];
  const drawable = groups.some((g) => g.points.some((p) => p !== null)) || helpers.some((h) => h.outages.length > 0);
  const anyOn = groups.some((g) => METRICS.some((m) => isOn(g.key, m.key)));
  const f = frameOf(440, 220);
  const now = Date.parse(tl.now);
  const hourly = tl.range === "24h";

  return (
    <>
      {hostMsg}
      {helpers.some((h) => h.log === "failed") ? <Msg kind="failed">輔機的紀錄讀取失敗，這不是沒有紀錄</Msg> : null}
      {helpers
        .filter((h) => h.log === "empty")
        .map((h) => (
          <Msg key={h.key} kind="empty">
            這段時間沒有{machineText(h.label, "的紀錄")}
          </Msg>
        ))}
      {drawable ? (
        <>
          <div className={styles.plot}>
            <svg className="tl-chart" viewBox={`0 0 ${f.w} ${f.h}`} role="img" aria-label="主機與輔機的 CPU 與記憶體">
              {helpers
                .filter((h) => METRICS.some((m) => isOn(h.key, m.key)))
                .flatMap((h) =>
                  h.outages.map((o) => {
                    const band = bandOf(f, domain, Date.parse(o.from), o.to === null ? now : Date.parse(o.to));
                    return band === null ? null : (
                      <rect key={`${h.key}-${o.from}`} data-outage={h.key} x={band.x} y={f.t} width={band.width} height={f.h - f.t - f.b} className="tl-halt-red" />
                    );
                  }),
                )}
              <Axis f={f} d={domain} max={100} fmt={(n) => `${n}%`} hourly={hourly} xFmt={hourly ? clockLabel : (t) => tickLabel(t, false)} endLast />
              {groups.flatMap((g) =>
                METRICS.filter((m) => isOn(g.key, m.key)).map((m) => (
                  <path
                    key={`${g.key}.${m.key}`}
                    data-line={`${g.key}.${m.key}`}
                    d={pathOf(f, domain, 100, seriesOf(g.points, m.key))}
                    className={styles.line}
                    style={{ stroke: g.color }}
                    strokeDasharray={m.dash}
                    fill="none"
                  />
                )),
              )}
              <Marks f={f} d={domain} marks={tl.changes.marks} />
            </svg>
            {anyOn ? null : <p className={styles.none}>點下面的圖例選要看的</p>}
          </div>
          <div className={styles.pick}>
            {groups.map((g) => (
              <div key={g.key} className={styles.group} role="group" aria-label={g.label}>
                <span>{g.label}</span>
                {METRICS.map((m) => (
                  <UnstyledButton
                    key={m.key}
                    type="button"
                    className={styles.toggle}
                    aria-pressed={isOn(g.key, m.key)}
                    aria-label={`${g.label} ${m.name}`}
                    onClick={() => toggle(`${g.key}.${m.key}`)}
                  >
                    <i className={styles.swatch} style={{ borderTopStyle: m.stroke, borderTopColor: g.color }} aria-hidden="true" />
                    {m.name}
                  </UnstyledButton>
                ))}
              </div>
            ))}
          </div>
          <div className="tl-legend">
            <span>
              <span className="tl-swatch tl-halt-red" aria-hidden="true" />
              輔機連不上
            </span>
          </div>
        </>
      ) : null}
      <OutageList helpers={helpers} now={tl.now} />
    </>
  );
}
