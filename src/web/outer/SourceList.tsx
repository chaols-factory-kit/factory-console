import { Box, UnstyledButton } from "@mantine/core";
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import type { OuterProblem, OuterSourcesResponse, ResolvedSource } from "../../shared/outer-loop.ts";
import { positionHref, positionSegment } from "../../shared/run-position.ts";
import { spanText, tokenText, usualText } from "../task/position/PositionTotal.tsx";
import { useTaskDrawer } from "../taskDrawer/TaskDrawerContext.tsx";
import { formatTime } from "../time.ts";
import { useIsMobile } from "../useIsMobile.ts";
import { NONE, ProductStations } from "./ProductStations.tsx";
import styles from "./SourceList.module.css";

// 一個問題的來源清單。點開才查：掛上來才打來源路由。規則見 specs/outer-loop-page/design.md
// 第 6 節「來源與看紀錄」，樣子照 docs/design/factory-outer-loop。工人寫的字一律當純文字畫。

function isResponse(x: unknown): x is OuterSourcesResponse {
  if (typeof x !== "object" || x === null) return false;
  const r = x as Record<string, unknown>;
  return (r.ok === true && Array.isArray(r.sources)) || (r.ok === false && typeof r.reason === "string");
}

async function readSources(query: string, signal: AbortSignal): Promise<OuterSourcesResponse> {
  try {
    const res = await fetch(`/api/outer-loop/sources?${query}`, { signal });
    if (!res.ok) return { ok: false, reason: `HTTP ${res.status}` };
    const body: unknown = await res.json();
    return isResponse(body) ? body : { ok: false, reason: "回應讀不懂" };
  } catch (e) {
    return { ok: false, reason: e instanceof Error ? e.message : String(e) };
  }
}

// 「跑了 48 分鐘，平常 3 分鐘，約 15 倍」。算法與寫法跟任務抽屜停在整輪的那一塊同一套。
function measured(label: string, missing: string, value: number | null, typical: number | null, format: (n: number) => string): string {
  if (value === null) return missing;
  return `${label} ${format(value)}，${usualText(value, typical, format) ?? "平常不知道"}`;
}

function whatOf(source: ResolvedSource): string {
  const n = source.numbers;
  // 原稿：指令不寫工具名 Bash。
  if (n === null) return source.action?.replace(/^Bash\s+/, "") ?? NONE;
  return [
    measured("跑了", "跑了多久沒有紀錄", n.duration_ms, n.typical_duration_ms, spanText),
    measured("token", "token 沒有紀錄", n.tokens, n.typical_tokens, tokenText),
  ].join("；");
}

function Item({ source }: { source: ResolvedSource }): ReactNode {
  const drawer = useTaskDrawer();
  const mobile = useIsMobile();
  const { task, link, kind } = source;
  const at = drawer?.currentAt ?? null;
  const watching = link !== null && at !== null && drawer?.current === task && at.key === link.key && positionSegment(at.pos) === positionSegment(link.pos);
  return (
    <li className={styles.source} data-source="" data-current={watching || undefined}>
      <div className={styles.text}>
        <b data-part="task">#{task ?? NONE}</b>
        <span className={styles.meta} data-part="meta">
          <ProductStations names={source.station} />
          {source.at === null ? null : <span className={styles.time}>　{formatTime(source.at).slice(5)}</span>}
        </span>
        <p className={styles.what} data-part="what" data-kind={kind ?? undefined}>
          {kind === null ? null : <i className={styles.mark}>{kind === "error" ? "失敗" : "異常"}</i>}
          {whatOf(source)}
        </p>
        {source.quote === null ? null : (
          <p className={styles.quote} data-part="quote">
            「{source.quote}」
          </p>
        )}
      </div>
      {task === null || link === null ? (
        <UnstyledButton className={styles.go} disabled>
          紀錄已經不在
        </UnstyledButton>
      ) : (
        // 一般的位置連結：現有的任務抽屜會攔下來開，底下這一頁不換。
        <a className={styles.go} href={positionHref(task, link, mobile)} aria-current={watching || undefined}>
          {watching ? "正在看" : "看紀錄 ›"}
        </a>
      )}
    </li>
  );
}

interface Props {
  issue: number;
  // 找到的第幾個問題，從 0 算。
  problem: number;
  // 那一個問題有幾筆來源。
  total: number;
  kind: OuterProblem["kind"];
}

export function SourceList({ issue, problem, total, kind }: Props): ReactNode {
  // 太久與太花 token 的以輪計，先列得比較少。
  const rounds = kind === "slow" || kind === "tokens";
  const first = rounds ? 2 : 3;
  const [items, setItems] = useState<ResolvedSource[] | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const reading = useRef<AbortController | null>(null);

  const load = useCallback(
    (from: number, take: number): void => {
      reading.current?.abort();
      const mine = new AbortController();
      reading.current = mine;
      setPending(true);
      void readSources(`issue=${issue}&problem=${problem}&from=${from}&take=${take}`, mine.signal).then((res) => {
        if (mine.signal.aborted) return;
        setPending(false);
        setFailure(res.ok ? null : res.reason);
        if (res.ok) setItems((prev) => [...(prev ?? []).slice(0, from), ...res.sources]);
      });
    },
    [issue, problem],
  );
  useEffect(() => {
    load(0, first);
    return () => reading.current?.abort();
  }, [load, first]);

  const rest = items === null ? 0 : total - items.length;
  return (
    <section className={styles.sources} aria-label="來源">
      {failure === null ? null : (
        <p role="alert" className={styles.note}>
          讀不到來源：{failure}
        </p>
      )}
      {items === null ? (
        failure === null ? <p className={styles.note}>讀取中</p> : null
      ) : (
        <Box component="ul" className={styles.list}>
          {items.map((source, i) => (
            <Item key={i} source={source} />
          ))}
        </Box>
      )}
      {items !== null && rest > 0 ? (
        <UnstyledButton className={styles.more} disabled={pending} onClick={() => load(items.length, rest)}>
          再看 {rest} {rounds ? "輪" : "筆"}
        </UnstyledButton>
      ) : null}
    </section>
  );
}
