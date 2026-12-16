// 更新日誌的結果快取（specs/update-log-redesign design 6.1）。
// server 記憶體裡留上一次的結果：進來馬上回，背景再重算一次，算完不同就整份換掉。
// 也寫進磁碟快取，重啟後還在；讀不到或損毀當作沒有，丟了只是慢。
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { dirname } from "node:path";
import type { UpdateLogItem, UpdateLogResponse } from "../../shared/update-log.ts";

// 兩次背景更新起算之間至少隔多久。
export const MIN_REFRESH_INTERVAL_MS = 30_000;

export interface StoredUpdateLog {
  version: 1;
  built_at: string;
  items: UpdateLogItem[];
}

export interface UpdateLogStore {
  // 不存在、讀不了、格式不對一律回 undefined，不丟例外。
  load(): Promise<StoredUpdateLog | undefined>;
  // 寫失敗丟例外，由呼叫端吞掉。
  save(value: StoredUpdateLog): Promise<void>;
}

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function validStored(raw: unknown): raw is StoredUpdateLog {
  return (
    isObject(raw) &&
    raw.version === 1 &&
    typeof raw.built_at === "string" &&
    !Number.isNaN(Date.parse(raw.built_at)) &&
    Array.isArray(raw.items) &&
    raw.items.every(
      (i) => isObject(i) && typeof i.issue === "number" && typeof i.title === "string" && Array.isArray(i.evidence),
    )
  );
}

export function createUpdateLogStore(opts: { file: string }): UpdateLogStore {
  const { file } = opts;
  return {
    async load() {
      try {
        const raw: unknown = JSON.parse(await readFile(file, "utf8"));
        return validStored(raw) ? raw : undefined;
      } catch {
        return undefined;
      }
    },
    async save(value) {
      await mkdir(dirname(file), { recursive: true, mode: 0o700 });
      const tmp = `${file}.${process.pid}.${Date.now()}.tmp`;
      await writeFile(tmp, JSON.stringify(value), { mode: 0o600 });
      await rename(tmp, file);
    },
  };
}

export interface UpdateLogSnapshot {
  // 有 snapshot 馬上回，不讀檔、不打 GitHub；沒有就同步算一份，算不出來丟例外。
  get(): Promise<UpdateLogResponse>;
}

export function createUpdateLogSnapshot(opts: {
  build: () => Promise<UpdateLogItem[]>;
  now?: () => number;
  store?: UpdateLogStore;
  minIntervalMs?: number;
}): UpdateLogSnapshot {
  const now = opts.now ?? Date.now;
  const minInterval = opts.minIntervalMs ?? MIN_REFRESH_INTERVAL_MS;
  const iso = (): string => new Date(now()).toISOString();

  let snap: { items: UpdateLogItem[]; built_at: string } | undefined;
  let refreshing = false;
  let refreshError: { at: string; message: string } | null = null;
  // 最近一次起算（同步算或背景算）的時間。還沒有就是 undefined。
  let lastStart: number | undefined;
  let loaded: Promise<void> | undefined;
  let syncBuild: Promise<void> | undefined;

  function persist(): void {
    if (!opts.store || !snap) return;
    const value: StoredUpdateLog = { version: 1, built_at: snap.built_at, items: snap.items };
    void opts.store.save(value).catch(() => undefined);
  }

  function loadOnce(): Promise<void> {
    loaded ??= opts.store
      ? opts.store.load().then(
          (s) => {
            if (s && !snap) snap = { items: s.items, built_at: s.built_at };
          },
          () => undefined,
        )
      : Promise.resolve();
    return loaded;
  }

  function respond(): UpdateLogResponse {
    const s = snap as { items: UpdateLogItem[]; built_at: string };
    return {
      items: structuredClone(s.items),
      built_at: s.built_at,
      refreshing,
      refresh_error: refreshError ? { ...refreshError } : null,
    };
  }

  async function refresh(): Promise<void> {
    try {
      const items = await opts.build();
      const same = snap !== undefined && JSON.stringify(snap.items) === JSON.stringify(items);
      // 內容相同只更新 built_at；不同就整份換掉，包含被刪掉或改掉的舊則。
      snap = { items: same ? (snap as { items: UpdateLogItem[] }).items : items, built_at: iso() };
      persist();
    } catch (e) {
      refreshError = { at: iso(), message: e instanceof Error ? e.message : String(e) };
    } finally {
      refreshing = false;
    }
  }

  function maybeRefresh(): void {
    if (refreshing) return;
    if (lastStart !== undefined && now() - lastStart < minInterval) return;
    lastStart = now();
    // 下一次進來清掉上一次的失敗再試。
    refreshError = null;
    refreshing = true;
    void refresh();
  }

  return {
    async get() {
      await loadOnce();
      if (!snap) {
        syncBuild ??= (async () => {
          lastStart = now();
          const items = await opts.build();
          snap = { items, built_at: iso() };
          refreshError = null;
          persist();
        })().finally(() => {
          syncBuild = undefined;
        });
        await syncBuild;
        return respond();
      }
      maybeRefresh();
      return respond();
    },
  };
}
