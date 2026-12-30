import { useCallback, useEffect, useRef, useState } from "react";
import type { ScaffoldView } from "../../shared/scaffold-diff.ts";
import { usePageVisible } from "../poll/visibility.ts";
import { readScaffoldDiff, type ScaffoldRead } from "./api.ts";

export const SCAFFOLD_INTERVAL_MS = 10_000;

export type OpenView = Extract<ScaffoldView, { changes: unknown }>;

// 剛送出而路由還沒跟上的那一次。as：先畫成哪一種。from 與 target：按的時候畫面上的狀態與版本。
interface Sent {
  as: "upgrading" | "skipped";
  from: OpenView["state"];
  target: string;
}

interface Held {
  read: ScaffoldView | null;
  sent: Sent | null;
  // 只有正在升級才重讀。查不到的那幾次沿用上一次的判斷，不然升級中讀失敗一次就停了。
  upgrading: boolean;
}

const isOpen = (view: ScaffoldView | null): view is OpenView => view !== null && view.ok && view.state !== "latest";

// 路由還回按之前的那個狀態與版本，就先照送出的結果畫。
function shown(view: ScaffoldView | null, sent: Sent | null): ScaffoldView | null {
  if (!sent || !isOpen(view)) return view;
  return { ...view, state: sent.as, why: null };
}

// 路由回了別的狀態或別的版本就蓋掉。查不到不算別的狀態。
function stillHeld(view: ScaffoldView, sent: Sent): boolean {
  if (!view.ok) return true;
  return view.state !== "latest" && view.state === sent.from && view.latest.commit === sent.target;
}

function next(prev: Held, res: ScaffoldRead): Held {
  // 重讀連不上：留著上一次讀到的。一次都沒讀到才寫查不到。
  if (!res.ok && prev.read !== null) return prev;
  const read: ScaffoldView = res.ok ? res.view : { ok: false, reason: res.reason, checkedAt: null, card: null };
  const sent = prev.sent && stillHeld(read, prev.sent) ? prev.sent : null;
  const view = shown(read, sent);
  return { read, sent, upgrading: view?.ok ? view.state === "upgrading" : prev.upgrading };
}

export interface ScaffoldDiffState {
  // 要畫的資料。還沒讀到是 null。
  view: ScaffoldView | null;
  markSent: (as: Sent["as"], on: OpenView) => void;
  reload: () => void;
}

// 打開讀一次。只有正在升級時每 10 秒重讀，分頁藏起來就停，回來立刻讀。
export function useScaffoldDiff(search: string): ScaffoldDiffState {
  const [held, setHeld] = useState<Held>({ read: null, sent: null, upgrading: false });
  const current = useRef<AbortController | null>(null);
  const reload = useCallback((): void => {
    current.current?.abort();
    const mine = new AbortController();
    current.current = mine;
    void readScaffoldDiff(search, mine.signal).then((res) => {
      if (!mine.signal.aborted) setHeld((prev) => next(prev, res));
    });
  }, [search]);
  useEffect(() => {
    reload();
    return () => current.current?.abort();
  }, [reload]);

  const visible = usePageVisible();
  const wasHidden = useRef(false);
  useEffect(() => {
    if (!visible) {
      wasHidden.current = true;
      return;
    }
    const back = wasHidden.current;
    wasHidden.current = false;
    if (!held.upgrading) return;
    if (back) reload();
    const timer = setInterval(reload, SCAFFOLD_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [visible, held.upgrading, reload]);

  const markSent = useCallback(
    (as: Sent["as"], on: OpenView): void => {
      setHeld((prev) => ({ ...prev, sent: { as, from: on.state, target: on.latest.commit }, upgrading: as === "upgrading" }));
      reload();
    },
    [reload],
  );

  return { view: shown(held.read, held.sent), markSent, reload };
}
