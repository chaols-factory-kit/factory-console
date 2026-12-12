// 展示版的 fetch：只回快照，不連任何 API。design 第 6.3 節。
// 非 GET 一律丟錯，不發出任何請求。非 /api/ 的請求原樣放行（載入靜態資產）。
import { REMOVED_TEXT } from "./Removed.tsx";
import { getSnapshotTime, setSnapshotTime } from "./snapshotTime.ts";

export interface Manifest {
  version: number;
  generated_at: string;
  files: Record<string, { file: string; sha256: string }>;
  removed: string[];
}

// 快照時間（manifest 的 generated_at）。shim 還沒裝好就是 null。
export { getSnapshotTime };

function inputUrl(input: RequestInfo | URL, origin: string): URL {
  if (typeof input === "string") return new URL(input, origin);
  if (input instanceof URL) return input;
  return new URL(input.url, origin);
}

function inputMethod(input: RequestInfo | URL, init: RequestInit | undefined): string {
  const m = init?.method ?? (typeof input === "object" && "method" in input ? input.method : undefined) ?? "GET";
  return m.toUpperCase();
}

const removedResponse = (): Response =>
  new Response(JSON.stringify({ removed: REMOVED_TEXT }), { status: 404, headers: { "Content-Type": "application/json" } });

export interface ShimOptions {
  fetch?: typeof fetch;
  // 快照檔所在的路徑，相對於頁面。預設是建置時的 BASE_URL。
  base?: string;
  // 解相對網址用的頁面位址。預設是目前頁面。
  origin?: string;
}

// 讀 manifest，回傳取代用的 fetch。manifest 讀不到就丟錯。
export async function makeShimFetch(opts: ShimOptions = {}): Promise<{ fetch: typeof fetch; manifest: Manifest }> {
  const real = opts.fetch ?? globalThis.fetch.bind(globalThis);
  const base = opts.base ?? import.meta.env.BASE_URL;
  const origin = opts.origin ?? globalThis.location.href;
  const at = (rest: string): string => new URL(`${base}${rest}`, origin).href;

  const res = await real(at("manifest.json"));
  if (!res.ok) throw new Error(`展示版讀不到 manifest.json（${res.status}）`);
  const manifest = (await res.json()) as Manifest;
  if (typeof manifest?.generated_at !== "string" || typeof manifest.files !== "object" || manifest.files === null) {
    throw new Error("展示版的 manifest.json 讀不懂");
  }

  const shimmed = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const method = inputMethod(input, init);
    if (method !== "GET") throw new Error(`展示版只讀：不送 ${method} 請求`);
    const url = inputUrl(input, origin);
    if (!url.pathname.startsWith("/api/")) return real(input, init);
    let decoded = url.pathname;
    try {
      decoded = decodeURIComponent(url.pathname);
    } catch {
      // 編碼壞掉就只用原樣試。
    }
    const entry =
      manifest.files[url.pathname + url.search] ?? manifest.files[decoded + url.search] ?? manifest.files[url.pathname] ?? manifest.files[decoded];
    if (entry === undefined) return removedResponse();
    return real(at(`api/${entry.file}`));
  };
  return { fetch: shimmed as typeof fetch, manifest };
}

// main.tsx 在渲染前呼叫。target 預設是 window。
export async function installShim(opts: ShimOptions & { target?: { fetch: typeof fetch } } = {}): Promise<void> {
  const target = opts.target ?? globalThis;
  const { fetch: shimmed, manifest } = await makeShimFetch({ ...opts, fetch: opts.fetch ?? target.fetch.bind(target) });
  setSnapshotTime(manifest.generated_at);
  target.fetch = shimmed;
}
