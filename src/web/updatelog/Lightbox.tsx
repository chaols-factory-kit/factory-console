import { Slider, UnstyledButton } from "@mantine/core";
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent, type ReactNode, type WheelEvent as ReactWheelEvent } from "react";
import type { EvidenceRef } from "../../shared/update-log.ts";
import { evidenceSrc } from "./model.ts";
import { Thumb } from "./Thumbs.tsx";

export const ZOOM_MIN = 1;
export const ZOOM_MAX = 8;
export const clampZoom = (z: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));

const mmss = (s: number): string => {
  const t = Number.isFinite(s) ? Math.max(0, Math.floor(s)) : 0;
  return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
};

// 影片的播放列放在會縮放的容器外面，固定在畫面下方，不跟著縮放。
function VideoBar({ video }: { video: HTMLVideoElement | null }): ReactNode {
  const [t, setT] = useState(0);
  const [d, setD] = useState(0);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    if (video === null) return;
    const upd = (): void => {
      setT(video.currentTime);
      setD(Number.isFinite(video.duration) ? video.duration : 0);
      setPlaying(!video.paused);
    };
    const evs = ["timeupdate", "loadedmetadata", "play", "pause", "ended"] as const;
    for (const e of evs) video.addEventListener(e, upd);
    upd();
    return () => {
      for (const e of evs) video.removeEventListener(e, upd);
    };
  }, [video]);
  return (
    <div className="ul-vc" role="group" aria-label="播放列">
      <UnstyledButton
        type="button"
        onClick={() => {
          if (video === null) return;
          if (video.paused) void video.play()?.catch(() => {});
          else video.pause();
        }}
      >
        {playing ? "暫停" : "播放"}
      </UnstyledButton>
      <Slider
        className="ul-seek"
        aria-label="播放位置"
        min={0}
        max={d || 1}
        step={0.1}
        label={null}
        value={Math.min(t, d || 1)}
        onChange={(v) => {
          if (video !== null) video.currentTime = v;
        }}
      />
      <span>
        {mmss(t)} / {mmss(d)}
      </span>
    </div>
  );
}

// 燈箱：從點的那一張開始，前後切換，側欄跳轉，圖與影片都能縮放拖曳。
// 關閉（Esc、點外面、關閉鈕）之後焦點回到點開它的那個縮圖，列表不動。
export function Lightbox({
  items,
  start,
  title,
  from,
  onClose,
}: {
  items: EvidenceRef[];
  start: number;
  title: string;
  from: HTMLElement | null;
  onClose: () => void;
}): ReactNode {
  const [index, setIndex] = useState(Math.min(Math.max(0, start), Math.max(0, items.length - 1)));
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [failed, setFailed] = useState<Set<number>>(new Set());
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;

  const go = (i: number): void => {
    setIndex(Math.min(Math.max(0, i), items.length - 1));
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };
  const goRef = useRef(go);
  goRef.current = go;
  const indexRef = useRef(index);
  indexRef.current = index;

  useEffect(() => {
    const onKey = (e: KeyboardEvent): void => {
      if (e.key === "Escape") closeRef.current();
      else if (e.key === "ArrowLeft") goRef.current(indexRef.current - 1);
      else if (e.key === "ArrowRight") goRef.current(indexRef.current + 1);
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("keydown", onKey);
      from?.focus();
    };
  }, [from]);

  const e = items[index];
  if (e === undefined) return null;
  const bad = failed.has(index);
  const setZ = (z: number): void => {
    const c = clampZoom(z);
    setZoom(c);
    if (c === 1) setPan({ x: 0, y: 0 });
  };
  const onWheel = (ev: ReactWheelEvent): void => setZ(zoom * (ev.deltaY < 0 ? 1.2 : 1 / 1.2));
  const onDown = (ev: ReactPointerEvent): void => {
    if (zoom <= 1) return;
    drag.current = { x: ev.clientX, y: ev.clientY, px: pan.x, py: pan.y };
  };
  const onMove = (ev: ReactPointerEvent): void => {
    const d = drag.current;
    if (d !== null) setPan({ x: d.px + ev.clientX - d.x, y: d.py + ev.clientY - d.y });
  };
  const onUp = (): void => {
    drag.current = null;
  };
  const markBad = (): void => setFailed((s) => new Set(s).add(index));

  return (
    <div className="ul-lb" role="dialog" aria-modal="true" aria-label={`證據：${title}`}>
      <header className="ul-lh">
        <b>{title}</b>
        <span>
          {index + 1} / {items.length}
        </span>
        <UnstyledButton type="button" onClick={onClose}>
          關閉
        </UnstyledButton>
      </header>
      <div className="ul-st">
        <UnstyledButton type="button" aria-label="上一張" disabled={index === 0} onClick={() => go(index - 1)}>
          ‹
        </UnstyledButton>
        <div
          className={zoom > 1 ? "ul-view z" : "ul-view"}
          data-zoom={zoom.toFixed(2)}
          onWheel={onWheel}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onClick={(ev) => {
            if (ev.target === ev.currentTarget) onClose();
          }}
        >
          {bad ? (
            <p role="alert" className="ul-bad">
              讀不到：{e.name}
            </p>
          ) : (
            <div className="ul-xf" style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}>
              {e.kind === "video" ? (
                <video key={index} ref={setVideo} src={evidenceSrc(e)} preload="metadata" playsInline aria-label={e.name} onError={markBad} />
              ) : (
                <img key={index} src={evidenceSrc(e)} alt={e.name} onError={markBad} />
              )}
            </div>
          )}
        </div>
        <UnstyledButton type="button" aria-label="下一張" disabled={index === items.length - 1} onClick={() => go(index + 1)}>
          ›
        </UnstyledButton>
        <div className="ul-foot">
          <p className="ul-cap">{e.name}</p>
          <div className="ul-tools">
            <UnstyledButton type="button" aria-label="縮小" onClick={() => setZ(zoom / 1.5)}>
              −
            </UnstyledButton>
            <span className="ul-zv">{Math.round(zoom * 100)}%</span>
            <UnstyledButton type="button" aria-label="放大" onClick={() => setZ(zoom * 1.5)}>
              ＋
            </UnstyledButton>
            <UnstyledButton type="button" onClick={() => setZ(1)}>
              重置
            </UnstyledButton>
          </div>
          {e.kind === "video" && !bad ? <VideoBar video={video} /> : null}
        </div>
      </div>
      <aside className="ul-side" aria-label="全部證據">
        {items.map((it, i) => (
          <UnstyledButton key={i} type="button" className="ul-sb" aria-current={i === index} data-index={i} onClick={() => go(i)}>
            <span className="ul-thumb">
              <Thumb e={it} label={it.name} />
            </span>
            <span>{it.name}</span>
          </UnstyledButton>
        ))}
      </aside>
    </div>
  );
}
