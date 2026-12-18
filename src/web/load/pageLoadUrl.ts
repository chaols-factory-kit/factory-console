// 慢頁的 /load 網址。預覽參數 seed-page-slow（整數）與 seed-page-fail（小寫字母與連字號）照網址帶過去，
// 其他參數一律不帶。server 只在 seed 模式讀它們，再夾範圍與比對項目名稱。
export function pageLoadUrl(base: string, search: string): string {
  const params = new URLSearchParams(search);
  const parts: string[] = [];
  const slow = params.get("seed-page-slow") ?? "";
  if (/^\d{1,5}$/.test(slow)) parts.push(`seed-page-slow=${slow}`);
  const fail = params.get("seed-page-fail") ?? "";
  if (/^[a-z-]{1,20}$/.test(fail)) parts.push(`seed-page-fail=${fail}`);
  return parts.length === 0 ? base : `${base}?${parts.join("&")}`;
}
