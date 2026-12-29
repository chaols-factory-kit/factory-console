import { useRef, type ReactNode, type RefObject } from "react";
import { positionSegment, type Position, type RoundAtResult, type RunAt } from "../../../shared/run-position.ts";
import { StationName } from "../../icons/StationName.tsx";
import { useReadyWhen } from "../../ready/ReadyRegistry.tsx";
import { formatTime } from "../../time.ts";
import { RunLogSkeleton } from "../run/RunLogSkeleton.tsx";
import { AllCalls, callsOf, CountLine } from "./PositionCalls.tsx";
import { PositionSaid } from "./PositionSaid.tsx";
import { PositionTotal } from "./PositionTotal.tsx";
import css from "./position.module.css";
import { useLandOnce } from "./useLandOnce.ts";
import { useRoundAt } from "./useRoundAt.ts";

// 定位畫面：打開帶位置的網址看到的那一輪執行紀錄。只能看，沒有任何會送出動作的按鈕。
// 一行「哪一站、哪一輪」加一張卡。任務抽屜、電腦版整頁、手機版整頁共用。

function Card({ result, pos, frameRef }: { result: Extract<RoundAtResult, { status: "ok" }>; pos: Position; frameRef: RefObject<HTMLElement | null> }): ReactNode {
  const { record } = result;
  if (pos.kind === "said") return <PositionSaid record={record} id={pos.id} frameRef={frameRef} />;
  if (pos.kind === "total") return <PositionTotal record={record} durationMs={result.duration_ms} typical={result.typical} frameRef={frameRef} />;
  // 超過讀取上限只讀了尾端：序號對不上，不框。
  const found = !result.cut && pos.index <= callsOf(record).length;
  return (
    <>
      {found ? null : <p className={css.note}>紀錄已經不在</p>}
      <CountLine record={record} />
      <AllCalls record={record} framed={found ? pos.index : null} frameRef={frameRef} />
    </>
  );
}

function Head({ result }: { result: RoundAtResult }): ReactNode {
  return (
    <p className={css.head} data-part="head">
      <StationName box={result.station}>站</StationName>
      <span>{`${result.started_at === null ? "" : `${formatTime(result.started_at).slice(5)} `}那一輪的執行紀錄`}</span>
    </p>
  );
}

export function PositionView({ number, at }: { number: number; at: RunAt }): ReactNode {
  const state = useRoundAt(number, at.key);
  useReadyWhen("position", state.phase !== "loading");
  const frameRef = useRef<HTMLElement | null>(null);
  const segment = positionSegment(at.pos);
  useLandOnce(frameRef, state.phase === "loaded" && state.result.status === "ok", `${number}/${at.key}/${segment}`);

  let content: ReactNode;
  if (state.phase === "loading") content = <RunLogSkeleton />;
  else if (state.phase === "failed") content = <p role="alert">{`讀取失敗：${state.reason}`}</p>;
  else {
    const { result } = state;
    content = (
      <>
        <Head result={result} />
        {result.status === "unreadable" ? (
          <p role="alert">{`讀不到：${result.reason}`}</p>
        ) : (
          <section className={css.card} key={`${at.key}/${segment}`}>
            {result.status === "gone" ? <p className={css.note}>紀錄已經不在</p> : <Card result={result} pos={at.pos} frameRef={frameRef} />}
          </section>
        )}
      </>
    );
  }
  return (
    <div className={css.view} data-block="position">
      {content}
    </div>
  );
}
