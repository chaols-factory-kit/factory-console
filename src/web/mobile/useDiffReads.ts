import { useCallback, useEffect, useRef, useState } from "react";
import type { Task } from "../../shared/model.ts";
import { parseDiff, type DiffFile } from "./diffFiles.ts";

// 一個畫面一次：每個開著的 PR 各讀一次 diff，並管「讀過」的記號。
// 記號只放這個分頁的 sessionStorage，不送出，不碰憑證，也不呼叫任何送出動作。

export type DiffState =
  | { state: "idle" }
  | { state: "loading" }
  | { state: "ok"; files: DiffFile[] }
  | { state: "fail"; reason: string };

export interface PullReads {
  state: DiffState;
  read: (path: string) => boolean;
  // 只有一個檔案的開關。沒有收陣列的版本（SPEC.md 不變量 5）。
  toggle: (path: string) => void;
  // ok 時是檔案數減已讀數；沒有檔案是 0；其餘狀態是 null。
  unread: number | null;
  headChanged: boolean;
}

export interface DiffReads {
  pulls: Record<number, PullReads>;
  unreadTotal: number | null;
  ready: boolean;
}

interface Entry {
  state: DiffState;
  sha: string; // 載入時的 head sha
  read: Set<string>;
}

const keyOf = (pr: number, sha: string, path: string): string => `mdg:${pr}:${sha}:${path}`;

function storeGet(key: string): boolean {
  try {
    return window.sessionStorage.getItem(key) === "1";
  } catch {
    return false;
  }
}

function storeSet(key: string, on: boolean): void {
  try {
    if (on) window.sessionStorage.setItem(key, "1");
    else window.sessionStorage.removeItem(key);
  } catch {
    // 不能用就只記在記憶體。不報錯，也不因此放行。
  }
}

export function useDiffReads(task: Task, enabled: boolean): DiffReads {
  const open = task.pulls.filter((p) => p.state === "open");
  const [entries, setEntries] = useState<Record<number, Entry>>({});
  const requested = useRef(new Set<number>());
  const alive = useRef(true);
  const latest = useRef(open);
  latest.current = open;
  // effect 只依賴 PR 編號，不依賴任務物件，所以任務重讀不會重打 diff。
  const numbers = open.map((p) => p.number).join(",");

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (!enabled) return;
    for (const pull of latest.current) {
      if (requested.current.has(pull.number)) continue;
      requested.current.add(pull.number);
      const n = pull.number;
      const sha = pull.head_sha;
      const put = (state: DiffState, read = new Set<string>()): void => {
        if (alive.current) setEntries((e) => ({ ...e, [n]: { state, sha, read } }));
      };
      put({ state: "loading" });
      fetch(`/api/pulls/${n}/diff`)
        .then(async (r): Promise<DiffState> => (r.ok ? { state: "ok", files: parseDiff(await r.text()) } : { state: "fail", reason: `${r.status} ${await r.text()}` }))
        .catch((e: unknown): DiffState => ({ state: "fail", reason: e instanceof Error ? e.message : String(e) }))
        .then((state) => {
          const read = new Set<string>();
          if (state.state === "ok") for (const f of state.files) if (storeGet(keyOf(n, sha, f.path))) read.add(f.path);
          put(state, read);
        });
    }
  }, [enabled, numbers]);

  const toggle = useCallback((n: number, path: string): void => {
    setEntries((all) => {
      const cur = all[n];
      if (cur === undefined) return all;
      const read = new Set(cur.read);
      const on = !read.has(path);
      if (on) read.add(path);
      else read.delete(path);
      storeSet(keyOf(n, cur.sha, path), on);
      return { ...all, [n]: { ...cur, read } };
    });
  }, []);

  const pulls: Record<number, PullReads> = {};
  let total: number | null = 0;
  let allOk = open.length > 0 && enabled;
  let anyChanged = false;
  for (const p of open) {
    const e = entries[p.number];
    const state: DiffState = e?.state ?? { state: "idle" };
    const headChanged = e !== undefined && e.sha !== p.head_sha;
    let unread: number | null = null;
    if (state.state === "ok") {
      // 新 commit：全部當未讀。
      unread = headChanged ? state.files.length : state.files.filter((f) => !e!.read.has(f.path)).length;
    }
    pulls[p.number] = {
      state,
      read: (path) => !headChanged && (e?.read.has(path) ?? false),
      toggle: (path) => {
        if (!headChanged) toggle(p.number, path);
      },
      unread,
      headChanged,
    };
    if (unread === null) {
      total = null;
      allOk = false;
    } else if (total !== null) total += unread;
    if (headChanged) anyChanged = true;
  }
  if (!enabled) total = null;
  const ready = allOk && total === 0 && !anyChanged;
  return { pulls, unreadTotal: total, ready };
}
