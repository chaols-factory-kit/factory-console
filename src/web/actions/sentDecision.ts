import { useEffect, useState, useSyncExternalStore } from "react";
import type { Task } from "../../shared/model.ts";

// 已送出的決定：按下去之後，下一次輪詢把它清掉之前，本機先記下。
// 只在記憶體裡，不存任何狀態；重新整理就沒有，以 GitHub 讀到的為準。
// 做法與 queuedLocal.ts 同一個形狀：模組層級的 Map 加訂閱。
export type Phase = "sent" | "ok";
// 按下那一刻該筆的 place。state 只用在卡片（heldPhase）；按鈕鎖只比框與起始時間。
export interface Signature {
  box: string | null;
  since: string | null;
  state?: string | null;
}
export interface Sent {
  task: number;
  phase: Phase;
  seenAt: Signature;
  okAt?: number;
  barOpen: boolean;
  // 成功之後結果字要寫的字（例如「已核准」）。下一筆那一條用。
  doneLabel?: string;
  // 按下去那一刻的網址（hash）。人還在這一頁，放手之後條才留著。
  page: string;
  // 按的是哪一排（位置名）。條只畫在這一排。中欄與手機是 main，右欄的是 rail: 開頭。
  anchor: string;
  // 最後一次畫條的那一排貼不貼底（true 是不貼底）。還沒有哪一排畫過就沒有。
  flow?: boolean;
  // 剛按的那顆鈕在畫面上的位置。手機那一條靠它讓開。不是按鈕按出來的就沒有。
  pressed?: Pressed;
  // 手機那一條決定好的排法。還沒決定就沒有。
  placed?: Placed;
}

// inline：長在原地（不貼底）。goRight：「決定下一筆」在右邊；那一顆還沒出現過是 null。
export interface Placed {
  inline: boolean;
  goRight: boolean | null;
}

export interface Pressed {
  left: number;
  right: number;
  top: number;
  bottom: number;
}

// 按下的那一刻就量：React 重畫之後那顆鈕已經收掉了，所以掛在 capture。
let lastPressed: Pressed | null = null;
if (typeof window !== "undefined") {
  window.addEventListener(
    "click",
    (e) => {
      const button = e.target instanceof Element ? e.target.closest("button") : null;
      if (button !== null) lastPressed = button.getBoundingClientRect();
    },
    true,
  );
}

// 成功之後超過這麼久還沒放手，就放手。免得成功了但狀態沒變的任務永遠被藏。
export const OK_GIVE_UP_MS = 120_000;

let store: ReadonlyMap<number, Sent> = new Map();
// 記錄放手了、條還要留著的那幾筆（需求 2.4：條不會自己消失）。不影響灰卡與下一筆的算法。
let kept: ReadonlyMap<number, Sent> = new Map();
const listeners = new Set<() => void>();

function commit(next: ReadonlyMap<number, Sent>, nextKept: ReadonlyMap<number, Sent> = kept): void {
  store = next;
  kept = nextKept;
  for (const l of listeners) l();
}

const currentPage = (): string => (typeof window === "undefined" ? "" : window.location.hash);

const without = (map: ReadonlyMap<number, Sent>, task: number): Map<number, Sent> => {
  const next = new Map(map);
  next.delete(task);
  return next;
};

// 離開那一頁，留著的條就丟掉。決定好的排法是照那一頁量的，也一起丟掉。
if (typeof window !== "undefined") {
  window.addEventListener("hashchange", () => {
    const placed = [...store.values()].filter((s) => s.placed !== undefined);
    if (kept.size === 0 && placed.length === 0) return;
    const next = new Map(store);
    for (const { placed: _, ...rest } of placed) next.set(rest.task, rest);
    commit(next, new Map());
  });
}

function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function signatureOf(t: Task | null | undefined): Signature {
  return { box: t?.place?.box ?? null, since: t?.place?.since ?? null, state: t?.place?.state ?? null };
}

// 按下那一刻。同一筆又按就用後者覆蓋。
export function beginDecision(task: number, sig: Signature, doneLabel?: string, anchor = "main"): void {
  const next = new Map(store);
  next.set(task, {
    task,
    phase: "sent",
    seenAt: sig,
    barOpen: true,
    page: currentPage(),
    anchor,
    ...(doneLabel === undefined ? {} : { doneLabel }),
    ...(lastPressed === null ? {} : { pressed: lastPressed }),
  });
  lastPressed = null;
  commit(next, without(kept, task));
}

// 畫條的那一排記下自己貼不貼底：那一排卸掉之後，接手的那一條照它。
export function noteBarFlow(task: number, flow: boolean): void {
  const cur = store.get(task);
  if (cur !== undefined) {
    if (cur.flow !== flow) commit(new Map(store).set(task, { ...cur, flow }));
    return;
  }
  const left = kept.get(task);
  if (left !== undefined && left.flow !== flow) commit(store, new Map(kept).set(task, { ...left, flow }));
}

// 手機那一條的排法：兩格各只記第一次，之後結果回來、重畫、換人接手都照它。
export function noteBarPlaced(task: number, placed: Placed): void {
  const cur = store.get(task) ?? kept.get(task);
  if (cur === undefined) return;
  const next: Placed = { inline: cur.placed?.inline ?? placed.inline, goRight: cur.placed?.goRight ?? placed.goRight };
  if (cur.placed?.inline === next.inline && cur.placed.goRight === next.goRight) return;
  const record = { ...cur, placed: next };
  if (store.has(task)) commit(new Map(store).set(task, record));
  else commit(store, new Map(kept).set(task, record));
}

// 成功改 ok 並記時間；失敗整筆刪掉（卡片恢復，條收掉）。
export function settleDecision(task: number, ok: boolean, now: number = Date.now()): void {
  const cur = store.get(task);
  if (cur === undefined) return;
  const next = new Map(store);
  if (ok) next.set(task, { ...cur, phase: "ok", okAt: now });
  else next.delete(task);
  commit(next);
}

// 「留在這裡」：條收掉，灰卡照舊。
export function closeBar(task: number): void {
  if (kept.has(task)) {
    commit(store, without(kept, task));
    return;
  }
  const cur = store.get(task);
  if (cur === undefined || !cur.barOpen) return;
  const next = new Map(store);
  next.set(task, { ...cur, barOpen: false });
  commit(next);
}

// 每一輪新清單進來時呼叫。queue 是現在待決定的清單（decisionQueue 的結果）。
// 只刪 ok：那一筆不在待決定，或它的 place 跟按下那一刻不同，或 ok 之後超過 120 秒。
// needsOwner：待決定清單裡的那一筆是不是要廠主動手（自動決定的不算）。
// 放手時條還開著、那一筆又不用廠主、人還在按下去那一頁：條移到 kept 留著。
// 不打任何請求。
export function reconcile(
  queue: readonly Task[],
  now: number = Date.now(),
  needsOwner: (t: Task) => boolean = () => true,
): void {
  if (store.size === 0 && kept.size === 0) return;
  const byNumber = new Map<number, Task>();
  for (const t of queue) byNumber.set(t.number, t);
  let next: Map<number, Sent> | null = null;
  let nextKept: Map<number, Sent> | null = null;
  // 留著的條：那一筆又要廠主決定了，收掉，換回它自己的按鈕。
  for (const s of kept.values()) {
    const cur = byNumber.get(s.task);
    if (cur !== undefined && needsOwner(cur)) {
      nextKept ??= new Map(kept);
      nextKept.delete(s.task);
    }
  }
  for (const s of store.values()) {
    if (s.phase !== "ok") continue;
    const cur = byNumber.get(s.task);
    const gone = cur === undefined;
    const moved = cur !== undefined && (cur.place?.box ?? null) !== s.seenAt.box;
    const renewed = cur !== undefined && (cur.place?.since ?? null) !== s.seenAt.since;
    const stale = s.okAt !== undefined && now - s.okAt > OK_GIVE_UP_MS;
    if (gone || moved || renewed || stale) {
      next ??= new Map(store);
      next.delete(s.task);
      if (s.barOpen && (cur === undefined || !needsOwner(cur)) && s.page === currentPage()) {
        nextKept ??= new Map(kept);
        nextKept.set(s.task, s);
      }
    }
  }
  if (next !== null || nextKept !== null) commit(next ?? store, nextKept ?? kept);
}

export function clearSentDecisions(): void {
  lastPressed = null;
  if (store.size === 0 && kept.size === 0 && locks.size === 0) return;
  locks = new Map();
  commit(new Map(), new Map());
}

// 按鈕鎖：決定成功之後，同一個決定的按鈕不回到可以按（specs/stay-after-decision B4）。
// 跟上面的紀錄分開放，reconcile 不清它，免得晚到的舊資料讓按鈕回來。鍵是 actionKey。
interface Lock {
  task: number;
  seenAt: Signature;
  phase: Phase;
  okAt?: number;
}

let locks: ReadonlyMap<string, Lock> = new Map();

function commitLocks(next: ReadonlyMap<string, Lock>): void {
  locks = next;
  for (const l of listeners) l();
}

// 按下那一刻。
export function lockButton(actionKey: string, task: number, seenAt: Signature): void {
  commitLocks(new Map(locks).set(actionKey, { task, seenAt, phase: "sent" }));
}

// 成功改 ok 並記時間；失敗刪掉。
export function settleButton(actionKey: string, ok: boolean, now: number = Date.now()): void {
  const cur = locks.get(actionKey);
  if (cur === undefined) return;
  const next = new Map(locks);
  if (ok) next.set(actionKey, { ...cur, phase: "ok", okAt: now });
  else next.delete(actionKey);
  commitLocks(next);
}

// 這一筆已經成功的按鈕鎖放掉：送進合併佇列之後，被移出才按得下去（specs/merging-line）。還在送的不動。
export function releaseButtons(task: number): void {
  const next = new Map([...locks].filter(([, l]) => l.task !== task || l.phase !== "ok"));
  if (next.size !== locks.size) commitLocks(next);
}

const isMergeKey = (key: string): boolean => /:merge:\d+$/.test(key);

// 還算不算數：框與起始時間跟按下時一樣，而且成功沒超過 120 秒。
const holds = (l: Lock, seenAt: Signature, now: number): boolean =>
  l.seenAt.box === seenAt.box && l.seenAt.since === seenAt.since && (l.okAt === undefined || now - l.okAt <= OK_GIVE_UP_MS);

// 回傳「這一顆現在被鎖成什麼樣子」。null：沒有鎖。
export function useButtonLock(
  task: number | null,
  seenAt: Signature | undefined,
): (actionKey: string) => "sent" | "ok" | "locked" | null {
  const get = (): ReadonlyMap<string, Lock> => locks;
  const all = useSyncExternalStore(subscribe, get, get);
  const [, redraw] = useState(0);
  // 到期的時候沒有別的事會讓畫面重畫，自己排一次。
  useEffect(() => {
    const now = Date.now();
    const waits = [...all.values()].flatMap((l) =>
      l.task === task && l.okAt !== undefined && l.okAt + OK_GIVE_UP_MS >= now ? [l.okAt + OK_GIVE_UP_MS - now + 1] : [],
    );
    if (waits.length === 0) return;
    const timer = setTimeout(() => redraw((n) => n + 1), Math.min(...waits));
    return () => clearTimeout(timer);
  });
  return (actionKey) => {
    if (task === null || seenAt === undefined) return null;
    const now = Date.now();
    const own = all.get(actionKey);
    if (own !== undefined && holds(own, seenAt, now)) return own.phase;
    // 同一筆按了別的決定鈕：淡掉。合併是一個 PR 一個決定，不鎖別的 PR 的合併鈕。
    for (const [key, l] of all) {
      if (l.task !== task || !holds(l, seenAt, now)) continue;
      if (isMergeKey(key) && isMergeKey(actionKey)) continue;
      return "locked";
    }
    return null;
  };
}

// 已送出的卡（specs/sent-card-map/design.md 第 6 節 B1）。列表、產線圖、右側視窗的灰卡都看這一個。
// 看按鈕鎖，不看上面「下一筆」那份紀錄：那一份讀到清單就清掉，晚到的舊資料會讓卡閃回來。
export type HeldCards = ReadonlyMap<number, Phase>;

const NONE_HELD: HeldCards = new Map();

// own 是這一筆任務的鎖。比按鈕鎖嚴：進行中、等廠主、排隊也要跟按下時一樣（合併送進佇列只有這一項變）。
function phaseIn(own: readonly Lock[], t: Task, now: number): Phase | null {
  const at = signatureOf(t);
  let phase: Phase | null = null;
  for (const l of own) {
    if (!holds(l, at, now) || (l.seenAt.state ?? null) !== at.state) continue;
    if (l.phase === "sent") return "sent";
    phase = "ok";
  }
  return phase;
}

function heldIn(all: ReadonlyMap<string, Lock>, tasks: readonly Task[], now: number): HeldCards {
  if (all.size === 0) return NONE_HELD;
  const byTask = new Map<number, Lock[]>();
  for (const l of all.values()) byTask.set(l.task, [...(byTask.get(l.task) ?? []), l]);
  const out = new Map<number, Phase>();
  for (const t of tasks) {
    const own = byTask.get(t.number);
    const phase = own === undefined ? null : phaseIn(own, t, now);
    if (phase !== null) out.set(t.number, phase);
  }
  return out;
}

// 一筆任務現在算不算已送出。null：不算。
export function heldPhase(t: Task, now: number = Date.now()): Phase | null {
  return heldIn(locks, [t], now).get(t.number) ?? null;
}

// tasks 傳畫面手上那一份。
export function useHeld(tasks: readonly Task[]): HeldCards {
  const get = (): ReadonlyMap<string, Lock> => locks;
  const all = useSyncExternalStore(subscribe, get, get);
  const [, redraw] = useState(0);
  const now = Date.now();
  // 到期的時候沒有別的事會讓畫面重畫，自己排一次。
  useEffect(() => {
    const due = [...all.values()].flatMap((l) =>
      l.okAt !== undefined && l.okAt + OK_GIVE_UP_MS >= now ? [l.okAt + OK_GIVE_UP_MS] : [],
    );
    if (due.length === 0) return;
    const timer = setTimeout(() => redraw((n) => n + 1), Math.max(0, Math.min(...due) - Date.now()) + 1);
    return () => clearTimeout(timer);
  });
  return heldIn(all, tasks, now);
}

// 手機頁自己另外記的「成功」。
export interface Succeeded {
  okAt: number;
  seenAt: Signature;
}

// 讓手機頁的「成功」跟按鈕鎖同一個上限：超過了、框與起始時間還是按下時的樣子，就叫 release 收掉。
// 資料已經換了的照舊留著（specs/stay-after-decision/design.md 第 11 節：同一頁不換成新的決定）。
export function useGiveUp<T extends Succeeded>(list: readonly T[], current: Signature, release: (due: T[]) => void): void {
  useEffect(() => {
    const same = list.filter((s) => s.seenAt.box === current.box && s.seenAt.since === current.since);
    if (same.length === 0) return;
    const first = Math.min(...same.map((s) => s.okAt));
    const timer = setTimeout(() => release(same.filter((s) => s.okAt === first)), Math.max(0, first + OK_GIVE_UP_MS - Date.now() + 1));
    return () => clearTimeout(timer);
  });
}

export function useSentDecisions(): ReadonlyMap<number, Sent> {
  return useSyncExternalStore(subscribe, () => store, () => store);
}

// 這一筆那一條要畫的記錄：還沒放手的，或放手之後留著的。
export function useBar(task: number): Sent | null {
  const get = (): Sent | null => store.get(task) ?? kept.get(task) ?? null;
  return useSyncExternalStore(subscribe, get, get);
}
