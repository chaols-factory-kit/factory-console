// 預覽 ?seed-tasks= 與 ?seed-outer=：把頁面網址上的值帶到每一個同源的 /api/ 請求。
// 換頁只改 # 後面，查詢參數不會變，所以裝的時候讀一次就好。
// 圖片與影片的網址不經過 fetch，不用帶。specs/preview-task-seed/design.md 第 6 節 B2、
// specs/outer-loop-page/design.md 第 6 節「預覽」。
const CARRIED = ["seed-tasks", "seed-outer"];

export interface SeedTasksOptions {
  // 預設是 window。測試才傳。
  target?: { fetch: typeof fetch };
  // 頁面網址。預設是目前頁面。
  page?: { href: string };
}

// main.tsx 在渲染前呼叫。頁面網址一個都沒帶就不包 fetch。
export function installSeedTasks(opts: SeedTasksOptions = {}): void {
  const target = opts.target ?? globalThis;
  const page = opts.page ?? globalThis.location;
  const own = new URL(page.href).searchParams;
  const values = CARRIED.flatMap((name) => {
    const value = own.get(name);
    return value === null ? [] : [{ name, value }];
  });
  if (values.length === 0) return;
  const real = target.fetch.bind(target);

  // 要接上的回傳改過的網址，其他回 null。
  const withSeed = (input: RequestInfo | URL): URL | null => {
    const url = new URL(input instanceof Request ? input.url : input, page.href);
    if (url.origin !== new URL(page.href).origin || !url.pathname.startsWith("/api/")) return null;
    const missing = values.filter((v) => !url.searchParams.has(v.name));
    if (missing.length === 0) return null;
    // 直接接在後面：用 searchParams.set 會把原有的參數重新編碼。
    for (const { name, value } of missing) url.search += `${url.search === "" ? "?" : "&"}${name}=${encodeURIComponent(value)}`;
    return url;
  };

  target.fetch = (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = withSeed(input);
    if (url === null) return real(input, init);
    return real(input instanceof Request ? new Request(url, input) : url.href, init);
  };
}
