// 測試用：把「/api/specs/<名稱>」的假回應包成「/api/specs/<名稱>/load」的串流。
// 原本只回 JSON 的測試不用改回應，只要把 fetch 的假函式包一層。
type Fetch = (url: string, init?: RequestInit) => Promise<Response> | Response;

const LOAD = /^(\/api\/specs\/[^/?]+)\/load(\?.*)?$/;

export async function asSpecLoad(res: Response): Promise<Response> {
  if (!res.ok) return res;
  const body: unknown = await res.json();
  const lines = [{ type: "run", key: "specs" }, { type: "done", key: "specs", total: 3 }, { type: "result", body }];
  return new Response(`${lines.map((l) => JSON.stringify(l)).join("\n")}\n`, { status: 200 });
}

export function withSpecLoad(inner: Fetch): (url: string, init?: RequestInit) => Promise<Response> {
  return async (url, init) => {
    const m = LOAD.exec(String(url));
    if (m === null) return inner(url, init);
    return asSpecLoad(await inner(m[1] as string, init));
  };
}
