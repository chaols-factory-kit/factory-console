import { List } from "@mantine/core";
import type { ReactNode } from "react";
import { STATIONS, type Line, type PathEdge, type PathNode, type Station } from "../../shared/model.ts";
import { Heading } from "../heading/Heading.tsx";
import { GoTo } from "../icons/index.ts";
import { Icon } from "../icons/Icon.tsx";
import { StationName } from "../icons/StationName.tsx";

const isStation = (n: PathNode): n is Station => (STATIONS as readonly string[]).includes(n);

// `line.edges` 是加總過的：只有「從哪到哪、走過幾次」，沒有順序。
// 順序是從分辨出發、把每一條走過的路用掉一次的歐拉路徑還原的。
// 同一個站出去有兩條以上時，照 edges 的順序（一定畫的路在前）先走。
function trail(edges: PathEdge[]): PathNode[] {
  const out = new Map<PathNode, PathNode[]>();
  for (const e of edges) {
    for (let i = 0; i < e.count; i++) out.set(e.from, [...(out.get(e.from) ?? []), e.to]);
  }
  const stack: PathNode[] = ["分辨"];
  const done: PathNode[] = [];
  while (stack.length > 0) {
    const v = stack[stack.length - 1] as PathNode;
    const next = out.get(v)?.shift();
    if (next !== undefined) stack.push(next);
    else done.push(stack.pop() as PathNode);
  }
  return done.reverse();
}

export interface WalkedStep {
  station: Station;
  // 第二次以後出現：退回後再走。
  again: boolean;
}

// 走過的站，照走過的順序。停靠點（fac-needs-info 等）不畫方塊，連續重複的站只留一個。
export function walkOf(line: Line): WalkedStep[] {
  const seen = new Set<Station>();
  const steps: WalkedStep[] = [];
  let last: Station | null = null;
  for (const n of trail(line.edges)) {
    if (!isStation(n) || n === last) continue;
    steps.push({ station: n, again: seen.has(n) });
    seen.add(n);
    last = n;
  }
  return steps;
}

export function Walked({ line }: { line: Line }): ReactNode {
  const steps = walkOf(line);
  const returns = steps.filter((s) => s.again).length;
  // 走過幾站：每一站只算一次，退回後再走的不再算。
  const distinct = new Set(steps.map((s) => s.station)).size;
  const current = line.current;
  // 最後一個畫成現在的站：同一個站出現兩次時，現在的是後面那一個。
  const currentAt = steps.findLastIndex((s) => s.station === current);
  return (
    <section data-block="walked" aria-label="經過">
      <Heading title="經過" sub={`${distinct} 站 · 退回 ${returns} 次`} help="經過" />
      <List type="ordered" listStyleType="none" className="walked" aria-label="走過的站">
        {steps.map((s, i) => (
          <List.Item key={`${s.station}-${i}`} className="walked-item">
            {i > 0 ? (
              <span className="walked-arrow" aria-hidden="true">
                <Icon of={GoTo} size={14} />{" "}
              </span>
            ) : null}
            <span className={`walked-box${s.again ? " again" : ""}${i === currentAt ? " current" : ""}`}>
              <StationName box={s.station}>
                {s.again ? "（退回後）" : ""}
                {i === currentAt ? "（現在）" : ""}
              </StationName>
            </span>
          </List.Item>
        ))}
      </List>
    </section>
  );
}
