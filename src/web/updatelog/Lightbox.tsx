import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type MouseEvent as ReactMouseEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type SyntheticEvent, type WheelEvent as ReactWheelEvent } from "react";
import { createPortal, flushSync } from "react-dom";
import type { EvidenceRef } from "../../shared/update-log.ts";
import type { MediaAnnotation } from "../article-annotate/types.ts";
import { DOUBLE_TAP_MS, DOUBLE_TAP_ZOOM, TAP_MAX_PX, decideSwipe, isDoubleTap, type TapPoint } from "./lightbox-gesture.ts";
import { minSide, type Rect, type Size, toNatural } from "../media-annotate/geometry.ts";
import { createLongPress, LONG_PRESS_MS, MOVE_TOLERANCE } from "../media-annotate/gesture.ts";
import { MarkCard, type SpanActions } from "../media-annotate/MarkCard.tsx";
import { MarkLayer } from "../media-annotate/MarkLayer.tsx";
import { MarkList } from "../media-annotate/MarkList.tsx";
import { useMarkCounts } from "../media-annotate/useMarkCounts.ts";
import { useMediaMarks } from "../media-annotate/useMediaMarks.ts";
import { useRangeRecording } from "../media-annotate/useRangeRecording.ts";
import { useVideoMarks } from "../media-annotate/useVideoMarks.ts";
import { AddMark, Close, MarkListToggle, MediaPause, MediaPlay, Next, Previous, StripCollapse, StripExpand, TurnPhone, ZoomIn, ZoomOut, ZoomReset } from "../icons/index.ts";
import { useBackCloses } from "../overlayHistory.ts";
import { holdLayout } from "../useIsMobile.ts";
import { Filmstrip, mmss, type Lengths } from "./Filmstrip.tsx";
import { LbButton } from "./LbButton.tsx";
import { LightboxHint } from "./LightboxHint.tsx";
import css from "./Lightbox.module.css";
import { lightboxSrc, type LightboxItem } from "./model.ts";
import { PhoneLightbox } from "./phoneLightbox.ts";
import { SeekBar } from "./SeekBar.tsx";
import { TapFlash, type Flash } from "./TapFlash.tsx";
import { SKIP_SECONDS, createVideoTaps } from "./taps.ts";
import { localBox, localPoint } from "./turn.ts";
import { useAtStart } from "./useAtStart.ts";
import { useIdleFade } from "./useIdleFade.ts";
import { useLightboxView } from "./useLightboxView.ts";
import { togglePlay, useLightboxKeys } from "./useLightboxKeys.ts";

export const ZOOM_MIN = 1;
export const ZOOM_MAX = 8;
export const clampZoom = (z: number): number => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));

/** 紅框在畫面上最小的邊長（畫面像素，不是原圖像素） */
const MIN_BOX_PHONE = 44;
const MIN_BOX_DESK = 24;
/** 剛出來的虛線框占原圖寬高的幾分之幾。照 docs/design/lightbox-rework/mock.html */
const DRAFT_SHARE = 0.25;

const between = (n: number, hi: number): number => Math.max(0, Math.min(n, hi));

export type Point = { x: number; y: number };
export const distance = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y);
// 雙指縮放：兩指的距離從 d0 變 d1，倍率照比例；起始距離是 0 就不動。
export const pinchZoom = (startZoom: number, d0: number, d1: number): number => (d0 <= 0 ? startZoom : clampZoom(startZoom * (d1 / d0)));

const NO_MARKS: MediaAnnotation[] = [];

// 影片的播放列放在會縮放的容器外面，在畫面下方那一列，不跟著縮放。
function VideoBar({ video, phone, turned, marks, nums, openId, onOpen }: { video: HTMLVideoElement | null; phone: boolean } & Pick<Parameters<typeof SeekBar>[0], "turned" | "marks" | "nums" | "openId" | "onOpen">): ReactNode {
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
    const evs = ["timeupdate", "loadedmetadata", "durationchange", "play", "pause", "ended"] as const;
    for (const e of evs) video.addEventListener(e, upd);
    upd();
    return () => {
      for (const e of evs) video.removeEventListener(e, upd);
    };
  }, [video]);
  return (
    <div className={css.transport} role="group" aria-label="播放列">
      {/* 手機版點影片就播放或暫停，不畫按鈕 */}
      {phone ? null : (
        <LbButton
          icon={playing ? MediaPause : MediaPlay}
          label={playing ? "暫停（空白鍵）" : "播放（空白鍵）"}
          onClick={() => {
            if (video !== null) togglePlay(video);
          }}
        />
      )}
      <SeekBar
        turned={turned}
        time={t}
        duration={d}
        marks={marks}
        nums={nums}
        openId={openId}
        onOpen={onOpen}
        onSeek={(v) => {
          if (video !== null) video.currentTime = v;
        }}
      />
      <span className={css.time} data-lb="time">
        {mmss(t)} / {mmss(d)}
      </span>
    </div>
  );
}

// 燈箱：從點的那一張開始，前後切換，圖與影片都能縮放拖曳。
// 電腦版有按鈕與最下面的縮圖列；手機版用手勢（specs/lightbox-phone-landscape/design.md 6.2），
// 橫拿時畫面撐滿高度（6.3）。直拿時按轉橫按鈕或點影片播放，光箱自己轉 90 度（6.4）。
// 關閉（Esc、電腦版點外面、關閉鈕）之後焦點回到點開它的那個縮圖，列表不動。
export function Lightbox({
  items,
  start,
  title,
  from,
  onClose,
  annotate,
  hideSingle,
}: {
  items: LightboxItem[];
  start: number;
  title: string;
  from: HTMLElement | null;
  onClose: () => void;
  /** 選填：傳了才開證據標註（驗證關卡等廠主決定時）。沒傳，輸出與行為都不變。 */
  annotate?: { task: number };
  /** 選填：為真而且只有一項時，不畫上一張、下一張、頁碼。預設假。只有一項時一律沒有縮圖列。 */
  hideSingle?: boolean;
}): ReactNode {
  const [index, setIndex] = useState(Math.min(Math.max(0, start), Math.max(0, items.length - 1)));
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [failed, setFailed] = useState<Set<number>>(new Set());
  const [video, setVideo] = useState<HTMLVideoElement | null>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number } | null>(null);
  const touches = useRef<Map<number, Point>>(new Map());
  const pinch = useRef<{ d: number; zoom: number } | null>(null);
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  // 手機版光箱的每一件事都看 phone。手機橫拿時控制台是電腦版，光箱照樣是手機版。
  const view = useLightboxView();
  const phone = view !== "desk";
  // 廠主要橫向；這次打開已經自己按過轉回直向；打開的那一則點進了文字（收起或換一則就清掉）。
  // 三個都只記在這一次打開的光箱，換張不動。
  const [turnWant, setTurnWant] = useState(false);
  const [noAuto, setNoAuto] = useState(false);
  const [editing, setEditing] = useState(false);
  // 手機真的轉橫了就不用自己轉；轉回直拿是直向版面
  useEffect(() => {
    if (view === "landscape") setTurnWant(false);
  }, [view]);
  useBackCloses(true, onClose, phone);
  // 開著的時候控制台不換版面，轉向才不會把光箱拆掉
  useEffect(() => holdLayout(), []);

  // 證據標註（只有傳了 annotate 才用得到）。
  const cur = items[index];
  const isDiagram = cur?.kind === "diagram";
  const single = hideSingle === true && items.length === 1;
  const [diagW, setDiagW] = useState<{ i: number; w: number } | null>(null);
  const marks = useMediaMarks(annotate?.task ?? 0, cur !== undefined && cur.kind !== "diagram" ? cur.pull : 0, cur?.name ?? "");
  const [natural, setNatural] = useState<{ i: number; size: Size } | null>(null);
  const xfRef = useRef<HTMLDivElement>(null);
  const markHot = useRef(false);
  const an = annotate !== undefined && !failed.has(index) && !isDiagram;
  const isVideo = cur?.kind === "video";
  const imgSize = an && natural !== null && natural.i === index ? natural.size : null;
  const rec = useRangeRecording(an && isVideo ? video : null);
  const mode = an ? (marks.card?.mode ?? null) : null;
  const drafting = mode === "draft";
  const hit = phone ? MIN_BOX_PHONE : MIN_BOX_DESK;
  // 打字時鍵盤是直的：先轉回直向，寫完再轉回來
  const typing = mode === "new" || editing;
  // 自己轉橫
  const turned = view === "upright" && turnWant && !typing;
  // 橫向版面
  const wide = view === "landscape" || turned;
  // 這一下按下去的事：從哪裡開始、拖過沒有、長按做了什麼
  const onDraft = useRef(false);
  const redraw = useRef<Point | null>(null);
  const dragged = useRef(false);
  const held = useRef<"begin" | "write" | null>(null);
  // 這一指長按開了輸入框：放手時版面可能換回直向，瀏覽器補的 mousedown 會落在別的東西上、把焦點搶走
  const keepFocus = useRef(false);
  // 第一指有沒有算長按：沒算的話，第二指也不算，不然會被當成單指長按而擋住兩指縮放
  const pressable = useRef(false);
  // 按在虛線框圓點疊進框裡那一塊的那一指：停多久都要拖得動，所以放手時才看是不是長按
  const dot = useRef<(Point & { id: number; at: number }) | null>(null);
  // 長按的回呼只建立一次，要用的東西從這裡拿最新的
  const autoTurn = view === "upright" && !noAuto;
  const ctx = useRef({ an, size: imgSize, marks, video: null as HTMLVideoElement | null, isVideo, rec, hit, turned, autoTurn });
  ctx.current = { an, size: imgSize, marks, video, isVideo, rec, hit, turned, autoTurn };
  // 錄影：這一支的標註照開頭時間排；編號照這個順序
  const vmarks = useMemo(
    () => (isVideo ? [...marks.marks].filter((m) => m.t !== null).sort((a, b) => (a.t?.start ?? 0) - (b.t?.start ?? 0)) : []),
    [isVideo, marks.marks],
  );
  const vm = useVideoMarks(an && isVideo ? video : null, vmarks);
  const nums = useMemo(() => Object.fromEntries(vmarks.map((m, i) => [m.id, i + 1])), [vmarks]);
  const cardId = marks.card?.mode === "view" ? marks.card.id : null;
  const shown = useMemo(() => (isVideo ? vmarks.filter((m) => vm.active.includes(m.id) || m.id === cardId) : marks.marks), [isVideo, vmarks, vm.active, cardId, marks.marks]);
  const stopAt = (t: number): void => {
    if (video === null) return;
    video.pause();
    video.currentTime = t;
  };
  // 連續標註：正在標的那一則，列表與紅線用記憶體裡的結尾
  const liveId = rec.live?.id ?? null;
  const tmarks = useMemo(
    () => (rec.live === null ? vmarks : vmarks.map((m) => (m.id === rec.live?.id && m.t !== null ? { ...m, t: { start: m.t.start, end: rec.live.end } } : m))),
    [vmarks, rec.live],
  );
  const lit = useMemo(() => (liveId === null ? vm.active : [...vm.active, liveId]), [vm.active, liveId]);
  // 點列表、紅線、紅框：先停正在標的那一則再跳時間，不然結尾會變成別則的開頭
  const jump = (id: string): void => {
    // 輸入框開著：不打開別則，影片也不跳
    if (composingRef.current) return;
    rec.finish();
    const m = vmarks.find((x) => x.id === id);
    if (m?.t) stopAt(m.t.start);
    marks.open(id);
  };
  const resume = (id: string): void => {
    const m = vmarks.find((x) => x.id === id);
    if (m?.t) rec.start(id, m.t.start, (end) => marks.setSpan(id, end));
  };
  const unspan = (id: string): void => {
    const m = vmarks.find((x) => x.id === id);
    if (!m?.t) return;
    marks.setSpan(id, m.t.start);
    stopAt(m.t.start);
  };
  const done = (): void => {
    rec.finish();
    marks.cancel();
  };
  const drop = (id: string): void => {
    rec.finish();
    marks.remove(id);
  };
  // 傳給列表的函式固定不變，列表才不會跟著光箱重畫
  const acts = useRef({ jump, resume, unspan, done, drop });
  acts.current = { jump, resume, unspan, done, drop };
  const fixed = useMemo(
    () => ({
      jump: (id: string): void => acts.current.jump(id),
      resume: (id: string): void => acts.current.resume(id),
      unspan: (id: string): void => acts.current.unspan(id),
      done: (): void => acts.current.done(),
      drop: (id: string): void => acts.current.drop(id),
    }),
    [],
  );
  const span = useMemo<SpanActions>(() => ({ liveId, onResume: fixed.resume, onStop: rec.finish, onUnspan: fixed.unspan }), [liveId, fixed, rec.finish]);
  const natPt = (pt: Point): Point | null => {
    const el = xfRef.current;
    const size = ctx.current.size;
    if (el === null || size === null) return null;
    const b = localBox(el.getBoundingClientRect(), ctx.current.turned, window.innerWidth);
    return toNatural(pt, { pan: { x: 0, y: 0 }, zoom: 1, box: { left: b.left, top: b.top, width: b.width, height: b.height }, size });
  };
  // 最小尺寸照畫面上看到的大小：圖在畫面上的寬含縮放
  const minBox = (size: Size): Size => {
    const el = xfRef.current;
    return minSide(ctx.current.hit, size, el === null ? 0 : localBox(el.getBoundingClientRect(), ctx.current.turned, window.innerWidth).width);
  };
  // 出虛線框，中心在 c（原圖像素）。「加標註」與長按都走這裡
  const openDraft = (c: Point): void => {
    const { an: on, size, marks: mk, video: v, isVideo: vid, rec: r } = ctx.current;
    if (!on || size === null || (vid && v === null)) return;
    // 開框前先停正在標的那一則
    r.finish();
    // 錄影：先停住再取時間
    let t: { start: number; end: number } | null = null;
    if (vid && v !== null) {
      v.pause();
      t = { start: v.currentTime, end: v.currentTime };
    }
    const w = size.w * DRAFT_SHARE;
    const h = size.h * DRAFT_SHARE;
    mk.begin({ x: c.x - w / 2, y: c.y - h / 2, w, h }, size, t, minBox(size));
  };
  // 從一點拖到另一點畫虛線框；超出圖的部分夾回來
  const drawDraft = (from0: Point, to: Point): void => {
    const { size, marks: mk } = ctx.current;
    const a = natPt(from0);
    const b = natPt(to);
    if (size === null || a === null || b === null) return;
    const xs = [between(a.x, size.w), between(b.x, size.w)];
    const ys = [between(a.y, size.h), between(b.y, size.h)];
    const r: Rect = { x: Math.min(...xs), y: Math.min(...ys), w: Math.abs(xs[0]! - xs[1]!), h: Math.abs(ys[0]! - ys[1]!) };
    mk.reshape(r, minBox(size));
  };
  const lp = useRef(
    createLongPress({
      onPress: (pt) => {
        // 虛線框還在：長按框裡面開輸入框
        if (ctx.current.marks.card?.mode === "draft") {
          if (onDraft.current) {
            held.current = "write";
            ctx.current.marks.write();
          }
          return;
        }
        const c = natPt(pt);
        if (c === null) return;
        held.current = "begin";
        openDraft(c);
      },
      onDrag: (from0, to) => {
        // 長按出框之後不放直接拖：照拖的範圍畫
        if (held.current !== "begin") return;
        setBoxDrag(true);
        drawDraft(from0, to);
      },
      onEnd: () => {},
    }),
  ).current;
  const composingRef = useRef(false);
  composingRef.current = an && marks.composing;
  // 虛線框還沒寫字：播放就丟掉；拖播放列，時刻跟著改
  const { dropDraft, retime } = marks;
  useEffect(() => {
    if (video === null || !drafting) return;
    const follow = (): void => retime(video.currentTime);
    video.addEventListener("play", dropDraft);
    video.addEventListener("seeked", follow);
    video.addEventListener("timeupdate", follow);
    return () => {
      video.removeEventListener("play", dropDraft);
      video.removeEventListener("seeked", follow);
      video.removeEventListener("timeupdate", follow);
    };
  }, [video, drafting, dropDraft, retime]);
  useEffect(() => () => lp.cancel(), [lp]);
  // 手機版光箱：單指滑動換張；圖片與流程圖連點兩下縮放；錄影點一下播放或暫停、點兩下快轉。
  const start0 = useRef<{ x: number; y: number; multi: boolean } | null>(null);
  const lastTap = useRef<TapPoint | null>(null);
  // 這一下是按在紅框上：打開那一則，不算點影片
  const onMark = useRef(false);
  const foldTimer = useRef<number | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);
  const clearFlash = useCallback(() => setFlash(null), []);
  const atStart = useAtStart(isVideo ? video : null);
  // 橫向版面的標註列表：打開光箱時收著，換張與轉向不重置
  const [listOpen, setListOpen] = useState(false);
  // 打開的那一則收起或換一則：不算點進了文字
  useEffect(() => setEditing(false), [cardId]);
  const startEdit = useCallback(() => setEditing(true), []);
  // 拖紅框、畫框中：橫向的標題與底部那一列立刻讓開
  const [boxDrag, setBoxDrag] = useState(false);
  useEffect(() => {
    if (!boxDrag) return;
    // 拖到一半那個框不見了（影片播過它的時間）的話，放手事件不會到它身上
    const end = (): void => setBoxDrag(false);
    document.addEventListener("pointerup", end, true);
    document.addEventListener("pointercancel", end, true);
    return () => {
      document.removeEventListener("pointerup", end, true);
      document.removeEventListener("pointercancel", end, true);
    };
  }, [boxDrag]);
  const idle = useIdleFade(wide, mode === "draft" || mode === "new");
  const taps = useRef(
    createVideoTaps({
      onSingle: () => {
        const { video: v, rec: r, marks: mk } = ctx.current;
        // 等的這一下裡出了虛線框：不做事
        if (v === null || (mk.card !== null && mk.card.mode !== "view")) return;
        if (r.live !== null) r.finish();
        else {
          const starting = v.paused;
          togglePlay(v);
          // 直向點影片開始播：自動轉橫。直的錄影、讀不到寬高、按過轉回直向都不轉
          if (starting && ctx.current.autoTurn && v.videoHeight > 0 && v.videoWidth >= v.videoHeight) setTurnWant(true);
        }
        setFlash({ kind: v.paused ? "pause" : "play" });
      },
      onSkip: (side, total) => {
        const v = ctx.current.video;
        if (v === null) return;
        v.currentTime = between(v.currentTime + side * SKIP_SECONDS, Number.isFinite(v.duration) ? v.duration : Infinity);
        setFlash({ kind: "skip", side, total });
      },
    }),
  ).current;
  // 縮圖列：收起只記在這一次打開的光箱；錄影長度讀一次就記著。
  const [stripOpen, setStripOpen] = useState(true);
  const [lengths, setLengths] = useState<Lengths>({});
  const onLength = useCallback((i: number, seconds: number | null): void => setLengths((l) => ({ ...l, [i]: seconds })), []);
  const counts = useMarkCounts(annotate?.task ?? null, items);

  useEffect(
    () => () => {
      if (foldTimer.current !== null) window.clearTimeout(foldTimer.current);
      taps.cancel();
    },
    [taps],
  );

  const go = (i: number): void => {
    setIndex(Math.min(Math.max(0, i), items.length - 1));
    setZoom(1);
    setPan({ x: 0, y: 0 });
    touches.current.clear();
    pinch.current = null;
    drag.current = null;
    lp.cancel();
    taps.cancel();
    setFlash(null);
    markHot.current = false;
    redraw.current = null;
    onDraft.current = false;
    dot.current = null;
    setBoxDrag(false);
  };
  useLightboxKeys({
    onEscape: () => closeRef.current(),
    onStep: (d) => {
      if (!single) go(index + d);
    },
    video: isVideo && !failed.has(index) ? video : null,
    stopRecording: rec.live !== null ? rec.finish : null,
    writing: mode === "new",
    dropDraft: drafting ? marks.dropDraft : null,
  });

  useEffect(
    () => () => {
      from?.focus();
    },
    [from],
  );

  const e = items[index];
  if (e === undefined) return null;
  const bad = failed.has(index);
  const setZ = (z: number): void => {
    const c = clampZoom(z);
    setZoom(c);
    if (c === 1) setPan({ x: 0, y: 0 });
  };
  const onWheel = (ev: ReactWheelEvent): void => {
    if (!composingRef.current) setZ(zoom * (ev.deltaY < 0 ? 1.2 : 1 / 1.2));
  };
  // 手指座標在這裡換一次，之後記下來與傳出去的都是光箱自己的座標（自己轉橫時跟螢幕不同）
  const local = (ev: ReactPointerEvent): Point => localPoint({ x: ev.clientX, y: ev.clientY }, turned, window.innerWidth);
  // 手指：兩指縮放、單指拖曳（放大之後才拖得動）。滑鼠一樣走這一組。
  const startDrag = (p: Point): void => {
    drag.current = { ...p, px: pan.x, py: pan.y };
  };
  // 一次按下只走一種，照 design 6.5 的手勢表。框的角自己處理，不會走到這裡；虛線框的角疊進框裡那一塊例外。
  const onDown = (ev: ReactPointerEvent): void => {
    // 寫字中：拖、長按都不做事
    if (composingRef.current) return;
    const first = touches.current.size === 0 || (touches.current.size === 1 && touches.current.has(ev.pointerId));
    const target = ev.target instanceof Element ? ev.target : null;
    const pt = local(ev);
    touches.current.set(ev.pointerId, pt);
    if (first) {
      start0.current = { ...pt, multi: false };
      dragged.current = false;
      held.current = null;
      onMark.current = target?.closest(".ul-mk") != null;
      onDraft.current = drafting && target?.closest(".ul-mk.draft") != null;
      const onDot = onDraft.current && target?.closest("[data-corner]") != null;
      dot.current = onDot ? { id: ev.pointerId, ...pt, at: Date.now() } : null;
      // 虛線框還在的時候，框外長按什麼都不做
      pressable.current = an && !onDot && (!drafting || onDraft.current);
    } else {
      dot.current = null;
      taps.cancel();
      if (start0.current !== null) start0.current.multi = true;
    }
    redraw.current = null;
    if (touches.current.size === 2) {
      const [a, b] = [...touches.current.values()] as [Point, Point];
      pinch.current = { d: distance(a, b), zoom };
      drag.current = null;
    } else if (zoom > 1 && !markHot.current) {
      startDrag(pt);
    } else if (drafting && !phone && zoom === 1 && ev.pointerType !== "touch" && ev.pointerType !== "pen" && target?.closest(".ul-mk") == null) {
      // 虛線框還在，電腦沒放大時在框外用滑鼠拖：畫一個新的換掉
      redraw.current = pt;
    }
    if (pressable.current) lp.down(ev.pointerId, pt);
  };
  const onMove = (ev: ReactPointerEvent): void => {
    const pt = local(ev);
    if (touches.current.has(ev.pointerId)) {
      touches.current.set(ev.pointerId, pt);
      const s = start0.current;
      if (s !== null && distance(s, pt) > TAP_MAX_PX) {
        dragged.current = true;
        taps.cancel();
      }
    }
    // 跟紅框開始改大小同一個門檻：拖過就不是長按，拖回原處也一樣
    const h = dot.current;
    if (h !== null && h.id === ev.pointerId && distance(h, pt) > MOVE_TOLERANCE) dot.current = null;
    if (an) {
      lp.move(ev.pointerId, pt);
      // 長按到了再拖是在畫框，不是拖曳畫面
      if (lp.fired()) return;
    }
    if (redraw.current !== null && dragged.current) {
      // 拖出圖外面也收得到
      ev.currentTarget.setPointerCapture?.(ev.pointerId);
      drawDraft(redraw.current, pt);
      return;
    }
    const p = pinch.current;
    if (p !== null && touches.current.size >= 2) {
      const [a, b] = [...touches.current.values()] as [Point, Point];
      setZ(pinchZoom(p.zoom, p.d, distance(a, b)));
      return;
    }
    const d = drag.current;
    if (d !== null) setPan({ x: d.px + pt.x - d.x, y: d.py + pt.y - d.y });
  };
  // 單指放手：位移小算點擊（錄影交給 taps，其他連點兩下縮放），橫向夠大交給 decideSwipe。兩指全程不算。
  const onGesture = (ev: ReactPointerEvent): void => {
    const s = start0.current;
    if (s === null || s.multi || touches.current.size > 0) return;
    start0.current = null;
    const pt = local(ev);
    const dx = pt.x - s.x;
    const dy = pt.y - s.y;
    if (Math.hypot(dx, dy) <= TAP_MAX_PX) {
      if (isVideo) {
        lastTap.current = null;
        // 紅框上、虛線框或輸入框開著：點一下與點兩下都不做事
        if (onMark.current || drafting || mode === "new") taps.cancel();
        else {
          // 左右照圖那一格分
          const cell = localBox(ev.currentTarget.getBoundingClientRect(), turned, window.innerWidth);
          taps.tap(pt.x < cell.left + cell.width / 2 ? -1 : 1);
        }
        return;
      }
      const now: TapPoint = { ...pt, t: Date.now() };
      if (isDoubleTap(lastTap.current, now)) {
        lastTap.current = null;
        setZ(zoom === 1 ? DOUBLE_TAP_ZOOM : 1);
      } else {
        lastTap.current = now;
      }
      return;
    }
    lastTap.current = null;
    const r = decideSwipe({ dx, dy, zoom, index, count: items.length });
    if (r !== 0) go(index + r);
  };
  const onUp = (ev: ReactPointerEvent): void => {
    let pressed = an && lp.fired();
    const h = dot.current;
    if (h !== null && h.id === ev.pointerId) {
      dot.current = null;
      if (ev.type === "pointerup" && Date.now() - h.at >= LONG_PRESS_MS) {
        // 輸入框要在這個手指事件裡就畫出來，下面才對得到焦
        flushSync(marks.write);
        held.current = "write";
        pressed = true;
      }
    }
    if (an) lp.up(ev.pointerId);
    markHot.current = false;
    touches.current.delete(ev.pointerId);
    pinch.current = null;
    drag.current = null;
    redraw.current = null;
    // 兩指放掉一指之後，剩下的那一指接著拖。
    const left = [...touches.current.entries()][0];
    if (left !== undefined && zoom > 1) drag.current = { x: left[1].x, y: left[1].y, px: pan.x, py: pan.y };
    if (pressed || onDraft.current) {
      // 長按放手、在虛線框上的那一下：不算點擊也不算滑動
      start0.current = null;
      lastTap.current = null;
      // 手機瀏覽器只在手指的事件裡才叫得出鍵盤：放手時再對焦一次
      if (pressed && held.current === "write" && ev.type === "pointerup") {
        keepFocus.current = ev.pointerType === "touch";
        const field = ev.currentTarget.closest('[role="dialog"]')?.querySelector<HTMLTextAreaElement>("[data-mcard] textarea");
        field?.blur();
        field?.focus({ preventScroll: true });
      }
    } else if (phone && ev.type === "pointerup") onGesture(ev);
    else if (touches.current.size === 0) start0.current = null;
  };
  // 手機版等一個連點的間隔，第二次點擊到了就取消。
  const afterTap = (act: () => void): void => {
    if (!phone) return act();
    if (foldTimer.current !== null) {
      window.clearTimeout(foldTimer.current);
      foldTimer.current = null;
      return;
    }
    foldTimer.current = window.setTimeout(() => {
      foldTimer.current = null;
      act();
    }, DOUBLE_TAP_MS);
  };
  // 點圖外面的空白或圖上沒有框的地方。有打開的那一則只收起它；沒有的話電腦版點空白關光箱，手機版不關
  const onViewClick = (ev: ReactMouseEvent): void => {
    // 拖過的那一次、長按放手，瀏覽器補的 click 不算
    if (dragged.current || held.current !== null) return;
    if (ev.target instanceof Element && ev.target.closest(".ul-mk") !== null) return;
    if (mode === "new" || mode === "draft") return;
    if (mode === "view") {
      // 手機版點錄影只管播放，打開的那一則留著。正在標：不收起（原稿）
      if (!(phone && isVideo) && rec.live === null) afterTap(marks.cancel);
      return;
    }
    if (!phone && ev.target === ev.currentTarget) closeRef.current();
  };
  const stop = (ev: SyntheticEvent): void => ev.stopPropagation();
  // 播放列的拖曳聽在 document 上（Mantine）。光箱掛在 body，React 也聽在 body，
  // 在這裡擋掉的話手指拖不動、放手也不算結束。
  const stopTouch = (ev: SyntheticEvent): void => {
    if (ev.target instanceof Element && ev.target.closest('[data-lb="seek"]') !== null) return;
    ev.stopPropagation();
  };
  const markBad = (): void => setFailed((s) => new Set(s).add(index));
  const vidOn = an && isVideo && !bad;
  const videoShown = isVideo && !bad;
  const addOn = an && imgSize !== null;
  // 只有一張時縮圖列與開關都沒有。手機版也沒有。
  const hasStrip = !phone && items.length > 1;
  const hasList = vidOn && vmarks.length > 0;
  // 橫向版面的圖與影片照寬高比放到最大，元素的外框等於看到的圖（updatelog.css）
  const ratio = phone && natural !== null && natural.i === index ? natural.size.w / natural.size.h : null;
  const measure = (w: number, h: number): void => {
    if (w > 0 && h > 0) setNatural({ i: index, size: { w, h } });
  };
  const list = (
    <MarkList
      marks={tmarks}
      active={lit}
      card={marks.card}
      onJump={fixed.jump}
      onCancel={fixed.done}
      onEditNote={marks.editNote}
      onRemove={fixed.drop}
      span={span}
      corner={wide && editing}
      onEdit={startEdit}
    />
  );

  // 換版面只換樣式（data-view），不搬元素：影片、紅框、列表、輸入框轉向前後是同一個。
  const box = (
    <div
      className={`ul-lb ${css.layout}${annotate !== undefined ? " an" : ""}${single ? " one" : ""}`}
      data-view={wide ? "wide" : view}
      data-turned={turned ? "" : undefined}
      data-list={wide && listOpen && hasList ? "open" : undefined}
      data-idle={idle || (wide && boxDrag) ? "" : undefined}
      role="dialog"
      aria-modal="true"
      aria-label={`證據：${title}`}
      onPointerDown={stop}
      onPointerMove={stop}
      onPointerUp={stop}
      onPointerCancel={stop}
      onTouchStart={stop}
      onTouchMove={stopTouch}
      onTouchEnd={stopTouch}
    >
      <header className="ul-lh">
        <b>{title}</b>
        {single ? <span /> : (
          <span>
            {index + 1} / {items.length}
          </span>
        )}
        {view === "upright" ? (
          <LbButton
            icon={TurnPhone}
            label={turned ? "轉回直向" : "轉成橫向"}
            pressed={turned}
            className={css.turn}
            onClick={() => {
              if (typing) return;
              // 自己按了轉回直向：這次打開不再自動轉
              if (turned) setNoAuto(true);
              setTurnWant(!turned);
            }}
          />
        ) : null}
        <LbButton
          icon={Close}
          label="關閉"
          className={css.close}
          onClick={() => {
            if (!composingRef.current) onClose();
          }}
        />
      </header>
      <div className={single ? "ul-st one" : "ul-st"}>
        {phone || single ? null : <LbButton icon={Previous} label="上一張" side="left" disabled={index === 0} onClick={() => go(index - 1)} />}
        <div
          className={zoom > 1 ? "ul-view z" : "ul-view"}
          data-lb="view"
          data-zoom={zoom.toFixed(2)}
          onWheel={onWheel}
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
          onPointerCancel={onUp}
          onTouchEnd={(ev) => {
            if (!keepFocus.current) return;
            keepFocus.current = false;
            ev.preventDefault();
          }}
          onClick={onViewClick}
        >
          {bad ? (
            <p role="alert" className="ul-bad">
              讀不到：{e.name}
            </p>
          ) : (
            <div
              className={`ul-xf${an ? " an" : ""}${e.kind === "diagram" ? " diagram" : ""}`}
              ref={xfRef}
              style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})`, ...(ratio === null ? {} : { "--lb-r": ratio }) } as CSSProperties}
            >
              {e.kind === "diagram" ? (
                <img
                  key={index}
                  src={e.src}
                  alt={e.name}
                  // 橫向版面放到最大，不用固定的像素寬
                  style={!wide && diagW !== null && diagW.i === index ? { width: diagW.w } : undefined}
                  onError={markBad}
                  onLoad={(ev) => {
                    const { naturalWidth: w, naturalHeight: h } = ev.currentTarget;
                    if (w > 0) setDiagW({ i: index, w });
                    measure(w, h);
                  }}
                />
              ) : e.kind === "video" ? (
                <video
                  key={index}
                  ref={setVideo}
                  src={lightboxSrc(e)}
                  preload="metadata"
                  playsInline
                  aria-label={e.name}
                  onError={markBad}
                  onLoadedMetadata={(ev) => measure(ev.currentTarget.videoWidth, ev.currentTarget.videoHeight)}
                  onContextMenu={an ? (ev) => ev.preventDefault() : undefined}
                />
              ) : (
                <img
                  key={index}
                  src={lightboxSrc(e)}
                  alt={e.name}
                  onError={markBad}
                  onLoad={(ev) => measure(ev.currentTarget.naturalWidth, ev.currentTarget.naturalHeight)}
                  onContextMenu={an ? (ev) => ev.preventDefault() : undefined}
                />
              )}
              {imgSize !== null ? (
                <MarkLayer
                  marks={shown}
                  nums={isVideo ? nums : undefined}
                  card={marks.card}
                  size={imgSize}
                  isPressed={lp.fired}
                  hot={markHot}
                  onOpen={isVideo ? fixed.jump : marks.open}
                  onSetRect={marks.setRect}
                  onSetDraft={marks.reshape}
                  onWrite={marks.write}
                  hit={hit}
                  zoom={zoom}
                  mobile={phone}
                  turned={turned}
                  onDragging={setBoxDrag}
                />
              ) : null}
            </div>
          )}
          {phone ? <TapFlash flash={videoShown ? flash : null} big={videoShown && atStart && !drafting && mode !== "new"} onDone={clearFlash} /> : null}
        </div>
        {phone || single ? null : <LbButton icon={Next} label="下一張" side="right" disabled={index === items.length - 1} onClick={() => go(index + 1)} />}
        {/* 手機版沒有按鈕：錄影只剩播放列與時間，圖片與流程圖整列不畫 */}
        {!phone || videoShown ? (
          <div className={css.bar} data-lb="bar" role="group" aria-label="操作列">
            {videoShown ? <VideoBar video={video} phone={phone} turned={turned} marks={an ? tmarks : NO_MARKS} nums={nums} openId={cardId} onOpen={fixed.jump} /> : null}
            {wide && hasList ? (
              <LbButton
                icon={MarkListToggle}
                label={listOpen ? "收起標註列表" : "標註列表"}
                pressed={listOpen}
                onClick={() => {
                  if (listOpen) setEditing(false);
                  setListOpen(!listOpen);
                }}
              />
            ) : null}
            {phone ? null : (
              <div className={css.tools}>
                {videoShown ? <span className={css.sep} data-lb="sep" aria-hidden="true" /> : null}
                <LbButton icon={ZoomOut} label="縮小" disabled={zoom <= ZOOM_MIN} onClick={() => setZ(zoom / 1.5)} />
                <span className={css.pct} data-lb="zoom">
                  {Math.round(zoom * 100)}%
                </span>
                <LbButton icon={ZoomIn} label="放大" onClick={() => setZ(zoom * 1.5)} />
                {zoom > ZOOM_MIN ? <LbButton icon={ZoomReset} label="還原大小" onClick={() => setZ(1)} /> : null}
                {addOn || hasStrip ? <span className={css.sep} data-lb="sep" aria-hidden="true" /> : null}
                {addOn ? (
                  <LbButton
                    icon={AddMark}
                    label="加標註"
                    pressed={mode === "draft" || mode === "new"}
                    onClick={() => {
                      // 虛線框還在：再按一次丟掉。寫字中不做事
                      if (mode === "draft") marks.dropDraft();
                      else if (mode !== "new") openDraft({ x: imgSize.w / 2, y: imgSize.h / 2 });
                    }}
                  />
                ) : null}
                {hasStrip ? <LbButton icon={stripOpen ? StripCollapse : StripExpand} label={stripOpen ? "收起縮圖列" : "展開縮圖列"} onClick={() => setStripOpen((o) => !o)} /> : null}
              </div>
            )}
          </div>
        ) : null}
        {/* 直向排在播放列下面；橫向是右邊那一欄，收著時只是不顯示 */}
        {phone && hasList ? (
          <div className="ul-foot">
            <div className="ul-vm">{list}</div>
          </div>
        ) : null}
      </div>
      {liveId !== null ? <LightboxHint text={phone ? "標註中，點影片就停在這裡" : "標註中，按空白鍵就停在這裡"} /> : null}
      {drafting ? <LightboxHint text={phone ? "拖動紅框，長按框內寫標註" : "拖動紅框，雙擊框內寫標註"} /> : null}
      {hasStrip && stripOpen ? <Filmstrip items={items} index={index} lengths={lengths} counts={counts} onLength={onLength} onPick={go} /> : null}
      {!phone && hasList ? (
        <aside className={`ul-mside ${css.marks}`} aria-label="標註列表">
          {list}
        </aside>
      ) : null}
      {/* 浮出的卡片：新增的輸入框（圖片與錄影），或圖片打開的那一則 */}
      {an && marks.card !== null && (marks.card.mode === "new" || (!isVideo && marks.card.mode === "view")) ? (
        <MarkCard
          card={marks.card}
          marks={marks.marks}
          onNote={marks.setNote}
          onCommit={marks.commit}
          onCancel={marks.cancel}
          onEditNote={marks.editNote}
          onRemove={marks.remove}
          sheet={phone}
          corner={wide}
          onEdit={startEdit}
          box={() => xfRef.current?.querySelector(`[data-mark="${cardId ?? "new"}"]`) ?? null}
        />
      ) : null}
    </div>
  );
  // 掛到 body：手機版分頁在會位移的橫帶裡，fixed 會跟著橫帶偏出畫面。
  return createPortal(<PhoneLightbox.Provider value={phone}>{box}</PhoneLightbox.Provider>, document.body);
}
