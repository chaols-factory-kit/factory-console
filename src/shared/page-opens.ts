// 開頁紀錄：頁的清單，與寫進日誌的路徑樣板。見 specs/page-opens/design.md 6.1。

export type Device = "desktop" | "mobile";

// 順序就是 specs/page-opens/requirements.md Requirement 2 那張表的順序。
// desktop、mobile 是那一種裝置有沒有這一頁。
export const PAGES = [
  { kind: "task", label: "任務頁", desktop: true, mobile: true },
  { kind: "line", label: "產線", desktop: true, mobile: true },
  { kind: "waiting", label: "待決定", desktop: false, mobile: true },
  { kind: "decide", label: "做決定的頁", desktop: false, mobile: true },
  { kind: "done", label: "已完成", desktop: true, mobile: true },
  { kind: "more", label: "更多", desktop: false, mobile: true },
  { kind: "update-log", label: "更新日誌", desktop: true, mobile: true },
  { kind: "update-log-item", label: "更新日誌內頁", desktop: true, mobile: false },
  { kind: "spec", label: "規格頁", desktop: false, mobile: true },
  { kind: "usage", label: "用量", desktop: true, mobile: false },
  { kind: "learn", label: "前情知識", desktop: true, mobile: true },
  { kind: "new-task", label: "新任務", desktop: false, mobile: true },
  { kind: "dispatch", label: "跑派工", desktop: false, mobile: true },
  { kind: "factory-log", label: "外迴圈紀錄", desktop: true, mobile: true },
  { kind: "outer-loop", label: "工廠外迴圈", desktop: true, mobile: true },
  { kind: "scaffold-diff", label: "與腳手架差異", desktop: true, mobile: true },
  { kind: "page-opens", label: "每一頁被打開幾次", desktop: false, mobile: true },
] as const;

export type PageKind = (typeof PAGES)[number]["kind"];

// 預覽情境的網址值 ?seed-page-opens=。只有 seed 模式讀，其餘的值當沒帶。
export const SEED_PAGE_OPENS_VALUES = ["all", "none", "partial", "fail"] as const;

// GET /api/usage/page-opens 的回應。見 design.md 6.2。
export type PageOpensResponse =
  | { ok: false }
  | {
      ok: true;
      from: string; // ISO
      to: string; // ISO
      since: string | null; // 開頁紀錄開始還不到 7 天才有
      counts: Partial<Record<PageKind, { desktop: number; mobile: number }>>;
    };

export const PAGE_OPEN_PREFIX = "/api/page-open#";

// 兩個參數都只能是上面的固定字，所以組出來的路徑帶不進網址裡的字。
export function pageOpenPath(device: Device, kind: PageKind): string {
  return `${PAGE_OPEN_PREFIX}${device}/${kind}`;
}

// 認得且那一種裝置有這一頁才回；其他回 undefined。
export function parsePageOpen(device: unknown, page: unknown): { device: Device; kind: PageKind } | undefined {
  if (device !== "desktop" && device !== "mobile") return undefined;
  const found = PAGES.find((p) => p.kind === page);
  return found !== undefined && found[device] ? { device, kind: found.kind } : undefined;
}

export function parsePageOpenPath(path: string): { device: Device; kind: PageKind } | undefined {
  if (!path.startsWith(PAGE_OPEN_PREFIX)) return undefined;
  const [device, page, ...more] = path.slice(PAGE_OPEN_PREFIX.length).split("/");
  return more.length === 0 ? parsePageOpen(device, page) : undefined;
}
