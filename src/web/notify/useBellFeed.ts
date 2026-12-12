// 鈴鐺的分頁讀取。瀏覽器側唯一打 /api/notifications 的地方。
// 設計見 specs/bell-notifications/design.md 6.3。不讀瀏覽器時鐘；已讀的儲存走 readStore。
import { useCallback, useEffect, useRef, useState } from "react";
import type { Console } from "../../shared/model.ts";
import type { NotificationItem, NotificationPage, ReadState } from "../../shared/notify.ts";
import { parseSeedPollMs, parseSeedPollScript, POLL_INTERVAL_MS } from "../../shared/poll.ts";
import { usePageVisible } from "../poll/visibility.ts";
import { SHOWCASE } from "../showcase/flag.ts";
import { markAllRead, markRead, readState, writeState } from "./readStore.ts";

export type PageState =
  | { phase: "loading" } // 第一頁還沒回來
  | { phase: "failed"; reason: string } // 第一頁失敗
  | { phase: "ready"; pages: NotificationItem[][]; next: string | null; more: "idle" | "loading" | "failed" };

export type BellTab = "unread" | "all";

export interface BellFeed {
  unread: number | null; // 還沒回來是 null，鈴鐺不亮
  now: string | null; // 最近一次 server 回應的 now，畫「多久以前」用
  read: ReadState;
  tab: BellTab;
  tabs: { unread: PageState; all: PageState };
  open(): void;
  close(): void;
  setTab(tab: BellTab): void;
  loadNext(tab: BellTab): void;
  retry(tab: BellTab, scope: "first" | "next"): void;
  mark(id: string): void;
  markAll(): void;
  // 取 tab=all 的第一頁，給頁內提示用。不寫分頁狀態、不動 unread 與已讀。失敗與中斷都 reject。
  latest(signal?: AbortSignal): Promise<{ items: NotificationItem[]; now: string }>;
}

const LATEST_STEP = 9999;
const LOADING: PageState = { phase: "loading" };
const EMPTY_READ: ReadState = { base: "1970-01-01T00:00:00.000Z", ids: [] };

function describe(e: unknown): string {
  return e instanceof Error && e.message !== "" ? e.message : "讀取失敗";
}

export function useBellFeed(input: { info: Console | null; search?: string }): BellFeed {
  const { info } = input;
  const search = input.search ?? globalThis.location?.search ?? "";
  const seed = info?.source === "seed";
  const intervalMs = seed ? parseSeedPollMs(search) : POLL_INTERVAL_MS;
  const seedNotify = seed ? new URLSearchParams(search).get("seed-notify") : null;
  const infoNow = info?.now ?? null;

  const visible = usePageVisible();
  const [read, setRead] = useState<ReadState>(EMPTY_READ);
  const [inited, setInited] = useState(false);
  const [unread, setUnread] = useState<number | null>(null);
  const [serverNow, setServerNow] = useState<string | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [tab, setTabState] = useState<BellTab>("unread");
  const [tabs, setTabs] = useState<{ unread: PageState; all: PageState }>({ unread: LOADING, all: LOADING });

  const readRef = useRef<ReadState>(EMPTY_READ);
  const nowRef = useRef<string | null>(null);
  const unreadRef = useRef<number | null>(null);
  const tabRef = useRef<BellTab>("unread");
  const tabsRef = useRef<{ unread: PageState; all: PageState }>({ unread: LOADING, all: LOADING });
  const requested = useRef<Set<BellTab>>(new Set());
  const pendingOpen = useRef(false);
  const genRef = useRef(0);
  const ctlRef = useRef<AbortController | null>(null);
  const seedNotifyRef = useRef<string | null>(seedNotify);
  seedNotifyRef.current = seedNotify;
  const seedScript = seed ? parseSeedPollScript(search) : null;
  const seedScriptRef = useRef<string | null>(seedScript);
  seedScriptRef.current = seedScript;

  // 掛上時讀一次儲存。沒有值就用 info.now 當 base：此刻以前的通知都算已讀。
  useEffect(() => {
    if (inited || infoNow === null) return;
    const s = readState(infoNow);
    readRef.current = s;
    nowRef.current = infoNow;
    setServerNow(infoNow);
    setRead(s);
    setInited(true);
  }, [inited, infoNow]);

  const publishTabs = (next: { unread: PageState; all: PageState }): void => {
    tabsRef.current = next;
    setTabs(next);
  };
  const setOne = (t: BellTab, s: PageState): void => publishTabs({ ...tabsRef.current, [t]: s });
  const publishUnread = (n: number): void => {
    unreadRef.current = n;
    setUnread(n);
  };

  const urlFor = (t: BellTab | "count", after: string | null): string => {
    const p = new URLSearchParams();
    p.set("tab", t);
    p.set("base", readRef.current.base);
    if (readRef.current.ids.length > 0) p.set("read", readRef.current.ids.join(","));
    if (after !== null) p.set("after", after);
    if (seedNotifyRef.current !== null) p.set("seed-notify", seedNotifyRef.current);
    return `/api/notifications?${p.toString()}`;
  };

  const fetchPage = useCallback(async (t: BellTab, scope: "first" | "next"): Promise<void> => {
    const gen = genRef.current;
    const ctl = ctlRef.current;
    if (ctl === null) return;
    const cur = tabsRef.current[t];
    let after: string | null = null;
    if (scope === "first") {
      requested.current.add(t);
      setOne(t, LOADING);
    } else {
      if (cur.phase !== "ready") return;
      after = cur.next;
      setOne(t, { ...cur, more: "loading" });
    }
    try {
      const res = await fetch(urlFor(t, after), { signal: ctl.signal });
      if (gen !== genRef.current) return;
      if (!res.ok) throw new Error(`讀取失敗（${res.status}）`);
      const body = (await res.json()) as NotificationPage;
      if (gen !== genRef.current) return;
      nowRef.current = body.now;
      setServerNow(body.now);
      publishUnread(body.unread);
      const now = tabsRef.current[t];
      if (scope === "first" || now.phase !== "ready") {
        setOne(t, { phase: "ready", pages: [body.items], next: body.next, more: "idle" });
      } else {
        setOne(t, { phase: "ready", pages: [...now.pages, body.items], next: body.next, more: "idle" });
      }
    } catch (e) {
      if (gen !== genRef.current) return;
      const now = tabsRef.current[t];
      if (scope === "first" || now.phase !== "ready") setOne(t, { phase: "failed", reason: describe(e) });
      else setOne(t, { ...now, more: "failed" });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 關著時每個間隔問一次筆數。打開就停；分頁看不見也停（同 /api/poll）。
  useEffect(() => {
    if (SHOWCASE || !inited || isOpen || !visible) return;
    let stopped = false;
    let timer: number | undefined;
    let ctl: AbortController | null = null;
    const schedule = (): void => {
      timer = window.setTimeout(() => void run(), intervalMs);
    };
    const run = async (): Promise<void> => {
      const mine = new AbortController();
      ctl = mine;
      try {
        const res = await fetch(urlFor("count", null), { signal: mine.signal });
        if (!res.ok || stopped) return;
        const body = (await res.json()) as Partial<NotificationPage> | null;
        if (stopped || body === null || typeof body.unread !== "number") return;
        if (typeof body.now === "string") {
          nowRef.current = body.now;
          setServerNow(body.now);
        }
        publishUnread(body.unread);
      } catch {
        // 讀取失敗：unread 維持原樣，下一輪再試。
      } finally {
        if (ctl === mine) ctl = null;
        if (!stopped) schedule();
      }
    };
    schedule();
    return () => {
      stopped = true;
      window.clearTimeout(timer);
      ctl?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inited, isOpen, visible, intervalMs]);

  const open = useCallback((): void => {
    if (!inited) {
      pendingOpen.current = true; // info 還沒到：記下來，inited 之後補送第一頁
      return;
    }
    pendingOpen.current = false;
    genRef.current += 1;
    ctlRef.current?.abort();
    ctlRef.current = new AbortController();
    requested.current = new Set();
    publishTabs({ unread: LOADING, all: LOADING });
    setIsOpen(true);
    void fetchPage(tabRef.current, "first");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [inited, fetchPage]);

  useEffect(() => {
    if (inited && pendingOpen.current) open();
  }, [inited, open]);

  const close = useCallback((): void => {
    pendingOpen.current = false;
    genRef.current += 1;
    ctlRef.current?.abort();
    ctlRef.current = null;
    requested.current = new Set();
    publishTabs({ unread: LOADING, all: LOADING });
    setIsOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 卸載時中斷還在飛的頁請求。
  useEffect(
    () => () => {
      genRef.current += 1;
      ctlRef.current?.abort();
    },
    [],
  );

  const setTab = useCallback(
    (t: BellTab): void => {
      tabRef.current = t;
      setTabState(t);
      if (ctlRef.current !== null && !requested.current.has(t)) void fetchPage(t, "first");
    },
    [fetchPage],
  );

  const loadNext = useCallback(
    (t: BellTab): void => {
      const s = tabsRef.current[t];
      if (s.phase !== "ready" || s.more !== "idle" || s.next === null) return;
      void fetchPage(t, "next");
    },
    [fetchPage],
  );

  const retry = useCallback(
    (t: BellTab, scope: "first" | "next"): void => {
      const s = tabsRef.current[t];
      if (scope === "first") {
        if (s.phase === "failed") void fetchPage(t, "first");
      } else if (s.phase === "ready" && s.more === "failed") {
        void fetchPage(t, "next");
      }
    },
    [fetchPage],
  );

  // 頁內提示用：一次取 tab=all 的第一頁。不寫分頁狀態、不動 unread 與已讀。
  const latest = useCallback(async (signal?: AbortSignal): Promise<{ items: NotificationItem[]; now: string }> => {
    // seed 預覽：頁內提示的那一批來自輪詢腳本的變化，所以把腳本帶過去（step 取腳本最後的狀態）。
    const sim = seedScriptRef.current === null ? "" : `&seed-script=${encodeURIComponent(seedScriptRef.current)}&step=${LATEST_STEP}`;
    const res = await fetch(`${urlFor("all", null)}${sim}`, { signal });
    if (!res.ok) throw new Error(`讀取失敗（${res.status}）`);
    const body = (await res.json()) as NotificationPage;
    if (signal?.aborted === true) throw new DOMException("aborted", "AbortError");
    return { items: body.items, now: body.now };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const mark = useCallback((id: string): void => {
    const cur = readRef.current;
    if (cur.ids.includes(id) || nowRef.current === null) return;
    const next = markRead(cur, id, nowRef.current);
    readRef.current = next;
    writeState(next);
    setRead(next);
    if (unreadRef.current !== null) publishUnread(Math.max(0, unreadRef.current - 1));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const markAll = useCallback((): void => {
    if (nowRef.current === null) return;
    const next = markAllRead(readRef.current, nowRef.current);
    readRef.current = next;
    writeState(next);
    setRead(next);
    publishUnread(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return { unread, now: serverNow, read, tab, tabs, open, close, setTab, loadNext, retry, mark, markAll, latest };
}
