import type { ReactNode } from "react";
import { useIsMobile } from "../../useIsMobile.ts";
import css from "./WaveGraph.module.css";
import type { Waves } from "./waves.ts";

// 分批圖。只畫圖，不讀資料、不發請求。規格見 specs/task-split-order/design.md 的 B2，
// 版面照 docs/design/task-split-order/。

export type WaveTone = "shipped" | "running" | "waiting" | "blocked" | "plain";

// 名稱裡的反引號與 ** 是 markdown 的記號，框裡不畫 markdown。
const plainName = (name: string): string => name.replace(/`|\*\*/g, "");

export function WaveGraph(props: {
  waves: Extract<Waves, { kind: "waves" }>["waves"];
  extra?: (key: string) => { line: string; tone: WaveTone; href: string };
}): ReactNode {
  const mobile = useIsMobile();
  return (
    <div className={css.graph} data-part="wave-graph" data-mobile={mobile}>
      <h2 className={css.title}>先後順序</h2>
      <div className={css.waves}>
        {props.waves.map((wave) => (
          <div className={css.wave} data-part="wave" key={wave.n}>
            <div className={css.label} data-part="wave-label">
              <span>{`第 ${wave.n} 批`}</span>
              {wave.nodes.length > 1 ? <span className={css.together}>可以同時做</span> : null}
            </div>
            <div className={css.boxes}>
              {wave.nodes.map((node) => {
                const name = node.order === null ? plainName(node.name) : `${node.order}. ${plainName(node.name)}`;
                const more = props.extra?.(node.key);
                const wait = node.wait === "" ? null : <span className={css.line}>{node.wait}</span>;
                return more === undefined ? (
                  <div className={css.box} data-part="wave-box" data-tone="plain" key={node.key}>
                    <span>{name}</span>
                    {wait}
                  </div>
                ) : (
                  <a className={css.box} data-part="wave-box" data-tone={more.tone} href={more.href} key={node.key}>
                    <span>{name}</span>
                    {more.line === "" ? null : <span className={css.line}>{more.line}</span>}
                    {wait}
                  </a>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
