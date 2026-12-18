// 網址上的預覽參數 seed-page-slow、seed-page-fail 帶到 /load 請求。
// 前端只放行形狀對的值，server 只在 seed 模式才讀，GitHub 模式連看都不看。
// 見 specs/loading-screen-slow-pages/design.md 6.1。
export function pageSeedParams(search: string): string[] {
  const q = new URLSearchParams(search);
  const out: string[] = [];
  const slow = q.get("seed-page-slow");
  if (slow !== null && /^\d{1,5}$/.test(slow)) out.push(`seed-page-slow=${slow}`);
  const fail = q.get("seed-page-fail");
  if (fail !== null && /^[a-z]{1,20}$/.test(fail)) out.push(`seed-page-fail=${fail}`);
  return out;
}

// 把參數接在 base 後面。base 已經有 ? 就用 &。
export function withParams(base: string, params: readonly string[]): string {
  if (params.length === 0) return base;
  return `${base}${base.includes("?") ? "&" : "?"}${params.join("&")}`;
}
