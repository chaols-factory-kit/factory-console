import type {
  DiskSnapshot,
  DiskStore,
  GetTaskResult,
  IssueRef,
  OnProgress,
  PullInfo,
  PullMemo,
  RawRelations,
  ReadOpts,
  ReadSource,
  SpecFile,
  TimelineEvent,
} from "./types.ts";

// 規格目錄樹與預設分支的快取時間。requirements 沒給數字，這一份設計定 5 分鐘。
export const TREE_TTL_MS = 5 * 60 * 1000;
// 規格工人在跑時，規格目錄樹的快取時間。
export const SPEC_RUNNING_TTL_MS = 10_000;
// 寫完規格之後這麼久，快取時間跟規格工人在跑時一樣短：GitHub 剛寫完可能還回舊的。
export const AFTER_WRITE_MS = 60_000;
// 合併佇列檢查用時的快取時間。讀失敗也記這麼久，不會每一輪重試。
export const CHECK_DURATIONS_TTL_MS = 10 * 60 * 1000;

// 分類快取層。只在記憶體，沒有 fs。
// 不快取：任務清單、PR 清單、開著的任務與 PR、getDiff、listEvidence、getPull、readEvidence。
// 快取：關掉的任務的時間線與關係（編號）、關掉的 PR 的細節（編號與 updated_at）、規格檔內容（sha）、規格目錄樹（TTL）。
// 磁碟存放給了才碰磁碟：啟動讀回、每次成功讀取排一次延遲寫。這個檔案自己不匯入 fs，由存放做。
export const FLUSH_MS = 2000;
// 任務清單：超過這麼久讀一次完整的；since 往前多留的重疊。
export const FULL_LIST_MS = 30 * 60 * 1000;
const SINCE_OVERLAP_MS = 5000;

export function createCachedSource(
  inner: ReadSource,
  now: () => number,
  disk?: DiskStore,
  opts?: { specRunning?: () => boolean },
): ReadSource & { ready: Promise<void> } {
  const states = new Map<number, "open" | "closed">();
  const timelines = new Map<number, { at: number; value: TimelineEvent[] }>();
  const relations = new Map<number, { at: number; value: RawRelations }>();
  const pullDetails = new Map<number, { updated_at: string; at: number; value: PullInfo }>();
  const blobs = new Map<string, string>(); // sha → 內容
  let tree: { at: number; value: SpecFile[] } | undefined;

  // 寫磁碟：dirty 標記加一個延遲計時器，已經排著就不重排。寫失敗吞掉、標回 dirty。
  let dirty = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let writing: Promise<void> = Promise.resolve();

  function snapshot(store: DiskStore): DiskSnapshot {
    const tasks: DiskSnapshot["tasks"] = {};
    for (const [n, t] of timelines) {
      const r = relations.get(n);
      if (r) tasks[String(n)] = { at: t.at, timeline: t.value, relations: r.value };
    }
    const pulls: DiskSnapshot["pulls"] = {};
    for (const [n, p] of pullDetails) pulls[String(n)] = { updated_at: p.updated_at, at: p.at, value: p.value };
    return { version: 1, repo: store.repo, tasks, pulls, blobs: Object.fromEntries(blobs) };
  }

  function markDirty(): void {
    if (!disk) return;
    dirty = true;
    if (timer) return;
    timer = setTimeout(() => {
      timer = undefined;
      if (!dirty) return;
      dirty = false;
      const snap = snapshot(disk);
      writing = writing.then(() => disk.save(snap)).catch(() => {
        dirty = true;
      });
    }, FLUSH_MS);
    timer.unref?.();
  }

  const ready: Promise<void> = disk
    ? disk.load().then(
        (snap) => {
          if (!snap) return;
          for (const [n, t] of Object.entries(snap.tasks)) {
            timelines.set(Number(n), { at: t.at, value: t.timeline });
            relations.set(Number(n), { at: t.at, value: t.relations });
          }
          for (const [n, p] of Object.entries(snap.pulls)) {
            pullDetails.set(Number(n), { updated_at: p.updated_at, at: p.at, value: p.value });
          }
          for (const [sha, content] of Object.entries(snap.blobs)) blobs.set(sha, content);
        },
        () => undefined,
      )
    : Promise.resolve();

  // 規格工人剛跑完時標記：規格目錄樹下一次讀線上。
  let forcedTree = false;
  // 控制台寫完規格就加一。讀的途中變了，那一次讀到的是寫之前的，不存進快取。
  let treeGeneration = 0;
  let writtenAt: number | undefined;

  // 手上的任務清單（只在記憶體）。fullAt：上一次完整讀的時間；sinceMark：下一次 since= 要用的時間。
  let taskList = new Map<number, IssueRef>();
  let fullAt = 0;
  let sinceMark = "";

  const isClosed = (n: number): boolean => states.get(n) === "closed";

  // 每一筆任務的 updated_at（來自 listTasks、getTask、listOpenTasks）。只在記憶體。
  const updatedAt = new Map<number, string>();
  const noteUpdated = (t: IssueRef): void => {
    if (t.updated_at === undefined) updatedAt.delete(t.number);
    else updatedAt.set(t.number, t.updated_at);
  };
  // 變了＝沒有 updated_at、讀不懂、或晚於這一筆快取讀 GitHub 的時間。
  const changedSince = (n: number, at: number): boolean => {
    const u = updatedAt.get(n);
    if (u === undefined) return true;
    const t = Date.parse(u);
    return Number.isNaN(t) || t > at;
  };

  // 同一筆、同一種有 fresh 讀取在飛時，後來的共用那一次。
  const inflightTimeline = new Map<number, Promise<TimelineEvent[]>>();
  const inflightRelations = new Map<number, Promise<RawRelations>>();

  async function readPerTask<T>(
    n: number,
    store: Map<number, { at: number; value: T }>,
    inflight: Map<number, Promise<T>>,
    read: () => Promise<T>,
    o?: ReadOpts,
  ): Promise<T> {
    const load = async (): Promise<T> => {
      const at = now();
      const value = await read();
      if (isClosed(n)) {
        store.set(n, { at, value });
        markDirty();
      }
      return value;
    };
    if (o?.fresh) {
      let p = inflight.get(n);
      if (!p) {
        p = load();
        inflight.set(n, p);
        const clear = (): void => {
          inflight.delete(n);
        };
        p.then(clear, clear);
      }
      try {
        return await p;
      } catch (e) {
        const stale = store.get(n);
        if (!stale) throw e;
        o.onStale?.(new Date(stale.at).toISOString());
        return stale.value;
      }
    }
    const hit = store.get(n);
    if (hit && isClosed(n) && !changedSince(n, hit.at)) return hit.value;
    return load();
  }

  function pullMemo(next?: PullMemo): PullMemo {
    return {
      async pull(number, updatedAt, state, read) {
        const cacheable = state !== "open" && updatedAt !== undefined;
        const hit = pullDetails.get(number);
        if (cacheable && hit && hit.updated_at === updatedAt) return hit.value;
        const value = await (next ? next.pull(number, updatedAt, state, read) : read());
        if (cacheable) {
          pullDetails.set(number, { updated_at: updatedAt, at: now(), value });
          markDirty();
        } else if (pullDetails.delete(number)) {
          markDirty();
        }
        return value;
      },
    };
  }

  // 手上的 PR 清單，只在記憶體。重啟就沒有，第一次一定從頭讀。
  const pullList = new Map<number, PullInfo>();
  let pullMark: string | undefined;
  function advancePullMark(list: PullInfo[]): void {
    for (const p of list) {
      if (p.updated_at && (pullMark === undefined || Date.parse(p.updated_at) > Date.parse(pullMark))) {
        pullMark = p.updated_at;
      }
    }
  }
  function replacePulls(list: PullInfo[]): void {
    pullList.clear();
    pullMark = undefined;
    for (const p of list) pullList.set(p.number, p);
    advancePullMark(list);
  }
  const sortedPulls = (): PullInfo[] => [...pullList.values()].sort((a, b) => b.number - a.number);

  // 規格工人在不在跑。沒給、丟錯都當成沒在跑。
  let lastSpecRunning = false;
  function readSpecRunning(): boolean {
    try {
      return opts?.specRunning?.() === true;
    } catch {
      return false;
    }
  }

  async function specTree(read: () => Promise<SpecFile[]>): Promise<SpecFile[]> {
    const running = readSpecRunning();
    const justFinished = lastSpecRunning && !running;
    lastSpecRunning = running;
    if (justFinished) forcedTree = true;
    const justWritten = writtenAt !== undefined && now() - writtenAt < AFTER_WRITE_MS;
    const ttl = running || justWritten ? SPEC_RUNNING_TTL_MS : TREE_TTL_MS;
    if (tree && !forcedTree && now() - tree.at < ttl) return tree.value;
    const at = now();
    const generation = treeGeneration;
    const value = await read();
    let added = false;
    for (const f of value) {
      if (blobs.get(f.sha) !== f.content) added = true;
      blobs.set(f.sha, f.content);
    }
    if (added) markDirty();
    if (generation !== treeGeneration) return value;
    tree = { at, value };
    forcedTree = false;
    return value;
  }

  // 存 promise：同時來的共用一次，失敗的那一次也照樣記著。
  let checkDurations: { at: number; value: Promise<number[]> } | undefined;
  function mergeCheckDurations(read: () => Promise<number[]>): Promise<number[]> {
    if (!checkDurations || now() - checkDurations.at >= CHECK_DURATIONS_TTL_MS) {
      checkDurations = { at: now(), value: read() };
    }
    return checkDurations.value;
  }

  const source: ReadSource & { ready: Promise<void> } = {
    ready,

    async listTasks(): Promise<IssueRef[]> {
      await ready;
      const startedAt = now();
      let list: IssueRef[];
      if (!inner.listTasksSince || taskList.size === 0 || startedAt - fullAt > FULL_LIST_MS) {
        list = await inner.listTasks();
        // 兩份都回來才動手上的清單；上面丟例外就什麼都沒動。
        if (inner.listTasksSince) {
          taskList = new Map(list.map((t) => [t.number, t]));
          fullAt = startedAt;
          sinceMark = new Date(startedAt - SINCE_OVERLAP_MS).toISOString();
        }
      } else {
        const [open, closed] = await Promise.all([inner.listOpenTasks(), inner.listTasksSince(sinceMark)]);
        // 手上開著的，這一輪兩份都沒有就是被刪或轉走，不留。已關的留著。
        const next = new Map<number, IssueRef>();
        for (const [n, t] of taskList) if (t.state === "closed") next.set(n, t);
        for (const t of closed) next.set(t.number, t);
        for (const t of open) {
          const have = next.get(t.number);
          // 兩份都有同一筆：updated_at 較新的為準，相同以開著那份為準。
          if (have && have.updated_at !== undefined && t.updated_at !== undefined && have.updated_at > t.updated_at) continue;
          next.set(t.number, t);
        }
        taskList = next;
        sinceMark = new Date(startedAt - SINCE_OVERLAP_MS).toISOString();
        list = [...next.values()].sort((a, b) =>
          a.created_at === b.created_at ? b.number - a.number : a.created_at < b.created_at ? 1 : -1,
        );
      }
      states.clear();
      for (const t of list) {
        states.set(t.number, t.state);
        noteUpdated(t);
        if (t.state === "open") {
          const a = timelines.delete(t.number);
          const b = relations.delete(t.number);
          if (a || b) markDirty();
        }
      }
      return list;
    },

    // 只有開著的。已關的 states 不動（它們來自 listTasks 或 getTask）；之前算開著、這一輪不在清單裡的，狀態未知，先拿掉。
    async listOpenTasks(): Promise<IssueRef[]> {
      await ready;
      const list = await inner.listOpenTasks();
      const open = new Set(list.map((t) => t.number));
      for (const [n, s] of states) if (s === "open" && !open.has(n)) states.delete(n);
      for (const t of list) {
        states.set(t.number, "open");
        noteUpdated(t);
        const a = timelines.delete(t.number);
        const b = relations.delete(t.number);
        if (a || b) markDirty();
      }
      return list;
    },

    // 重讀要「這個時間之後關掉的」。記下狀態與 updated_at，那幾筆的時間線與關係才暫存得住。
    listTasksSince: inner.listTasksSince
      ? async (since: string) => {
          await ready;
          const list = await inner.listTasksSince!(since);
          for (const t of list) {
            states.set(t.number, t.state);
            noteUpdated(t);
          }
          return list;
        }
      : undefined,

    async getTask(number: number): Promise<GetTaskResult> {
      await ready;
      const r = await inner.getTask(number);
      if (r.kind === "found") {
        states.set(number, r.issue.state);
        noteUpdated(r.issue);
        if (r.issue.state === "open" && (timelines.delete(number) || relations.delete(number))) markDirty();
      } else {
        states.delete(number);
        taskList.delete(number);
      }
      return r;
    },

    async getRelations(number: number, o?: ReadOpts): Promise<RawRelations> {
      await ready;
      return readPerTask(number, relations, inflightRelations, () => inner.getRelations(number), o);
    },

    async getTimeline(number: number, o?: ReadOpts): Promise<TimelineEvent[]> {
      await ready;
      return readPerTask(number, timelines, inflightTimeline, () => inner.getTimeline(number), o);
    },

    async listPulls(onProgress?: OnProgress): Promise<PullInfo[]> {
      await ready;
      if (!inner.listPullsLight) return inner.listPulls(onProgress);
      let out: PullInfo[];
      if (!inner.listPullsUpdated) {
        out = await inner.listPullsLight(pullMemo());
      } else if (pullList.size === 0 || !inner.listOpenPullsLight) {
        out = await inner.listPullsUpdated(pullMemo());
        replacePulls(out);
        out = sortedPulls();
      } else {
        // 開著的每次重讀（CI 變了不會動 updated_at），加上最近更新往回讀到比上次舊的就停。
        const [open, changed] = await Promise.all([
          inner.listOpenPullsLight(pullMemo()),
          inner.listPullsUpdated(pullMemo(), pullMark),
        ]);
        for (const p of [...changed, ...open]) pullList.set(p.number, p);
        advancePullMark([...changed, ...open]);
        out = sortedPulls();
      }
      onProgress?.(out.length, out.length);
      return out;
    },

    listPullsLight: inner.listPullsLight
      ? async (memo: PullMemo) => {
          await ready;
          return inner.listPullsLight!(pullMemo(memo));
        }
      : undefined,

    // 設定的兩個檔不在這一層存：檔有沒有變由請求層的條件式請求判，沒變時不耗額度。
    listOpenPullsLight: inner.listOpenPullsLight
      ? async (memo: PullMemo) => {
          await ready;
          return inner.listOpenPullsLight!(pullMemo(memo));
        }
      : undefined,

    readDefaultBranchFile: inner.readDefaultBranchFile ? (path, variant) => inner.readDefaultBranchFile!(path, variant) : undefined,

    // 設計稿：展開才讀，不進快取。
    readDesignFile: inner.readDesignFile ? (path) => inner.readDesignFile!(path) : undefined,

    // 設計稿資料夾：展開才讀，不進快取。
    listDesignDir: inner.listDesignDir ? (path) => inner.listDesignDir!(path) : undefined,

    // 規格的歷史版本：展開才讀，不進快取。
    readSpecVersions: inner.readSpecVersions ? (path, ref) => inner.readSpecVersions!(path, ref) : undefined,

    // 升級與略過的請求：這一層不存，讀取路由自己記 10 秒。
    listUpgradeRequests: () => inner.listUpgradeRequests(),
    getPull: (number) => inner.getPull(number),
    // 單筆讀取，只轉接，不暫存。
    listPullsForTask: (number) => inner.listPullsForTask(number),
    getBlocking: (number) => inner.getBlocking(number),
    getDiff: (number) => inner.getDiff(number),
    // 佇列變得快，不進快取，直接透傳。
    getMergeQueue: () => inner.getMergeQueue(),
    getQueueTrail: (pull, runs) => (runs ? inner.getQueueTrail(pull, runs) : inner.getQueueTrail(pull)),
    ...(inner.getMergeGroupRuns ? { getMergeGroupRuns: () => inner.getMergeGroupRuns!() } : {}),
    ...(inner.getMergeCheckDurations
      ? { getMergeCheckDurations: () => mergeCheckDurations(() => inner.getMergeCheckDurations!()) }
      : {}),
    // CI 與 commit 不進這一層快取（跑完的 CI 由 history/cache.ts 記），直接透傳。
    ...(inner.listCiRuns ? { listCiRuns: (branch: string) => inner.listCiRuns!(branch) } : {}),
    ...(inner.listCiJobs ? { listCiJobs: (runId: number) => inner.listCiJobs!(runId) } : {}),
    ...(inner.listPullCommits ? { listPullCommits: (pull: number) => inner.listPullCommits!(pull) } : {}),
    ...(inner.getJobLog ? { getJobLog: (jobId: number) => inner.getJobLog!(jobId) } : {}),
    // 說明與檔案清單不進快取，直接透傳。
    getPullDetail: (pull) => inner.getPullDetail(pull),
    listEvidence: (number, commit) => inner.listEvidence(number, commit),
    readEvidence: (number, path) => inner.readEvidence(number, path),

    async listSpecFiles(onProgress?: OnProgress): Promise<SpecFile[]> {
      await ready;
      return specTree(() =>
        inner.listSpecFilesLight ? inner.listSpecFilesLight(blobs) : inner.listSpecFiles(onProgress),
      );
    },

    listSpecFilesLight: inner.listSpecFilesLight
      ? async (known: ReadonlyMap<string, string>) => {
          await ready;
          return specTree(() => inner.listSpecFilesLight!(new Map([...known, ...blobs])));
        }
      : undefined,

    forgetSpecFiles() {
      treeGeneration++;
      tree = undefined;
      writtenAt = now();
    },

  };
  // 沒有 Light 的來源，不要多露出一個 undefined 的方法。
  if (inner.rateLimit) source.rateLimit = () => inner.rateLimit!();
  if (!source.listTasksSince) delete source.listTasksSince;
  if (!source.readDefaultBranchFile) delete source.readDefaultBranchFile;
  if (!source.readDesignFile) delete source.readDesignFile;
  if (!source.listDesignDir) delete source.listDesignDir;
  if (!source.readSpecVersions) delete source.readSpecVersions;
  if (!source.listPullsLight) delete source.listPullsLight;
  if (!source.listOpenPullsLight) delete source.listOpenPullsLight;
  if (!source.listSpecFilesLight) delete source.listSpecFilesLight;
  return source;
}
