// task 的 number 是 null：編號不是正整數。raw 是網址裡原本的字，畫面寫「找不到 #<raw>」。
export type Route =
  | { page: "home" }
  | { page: "update-log" }
  | { page: "update-log-item"; number: number | null; raw: string }
  | { page: "spec"; name: string }
  | { page: "task"; number: number | null; raw: string }
  | { page: "decide"; number: number | null; raw: string }
  | { page: "done" }
  | { page: "usage" }
  | { page: "learn"; lesson: string | null }
  | { page: "m-learn"; lesson: string | null }
  | { page: "m-home" }
  | { page: "m-line" }
  | { page: "m-done" }
  | { page: "m-specs" }
  | { page: "m-spec-view"; name: string }
  | { page: "m-more" }
  | { page: "m-spec"; name: string }
  | { page: "m-answer"; number: number | null; raw: string };

function decoded(s: string): string | null {
  try {
    return decodeURIComponent(s);
  } catch {
    return null;
  }
}

function taskNumber(raw: string): number | null {
  return /^[1-9]\d{0,8}$/.test(raw) ? Number(raw) : null;
}

// 前情知識頁。課名壞的百分比編碼回 null，頁面照開。
function learnLesson(part: string | undefined): string | null {
  return part === undefined ? null : decoded(part);
}

// 手機的路由。壞的百分比編碼回手機首頁；壞的編號帶 null 與原字，同 task。
function parseMobile(hash: string): Route | null {
  if (/^#\/m\/?$/.test(hash)) return { page: "m-home" };
  const l = /^#\/m\/learn(?:\/([^/]+))?\/?$/.exec(hash);
  if (l) return { page: "m-learn", lesson: learnLesson(l[1]) };
  if (/^#\/m\/line\/?$/.test(hash)) return { page: "m-line" };
  if (/^#\/m\/done\/?$/.test(hash)) return { page: "m-done" };
  if (/^#\/m\/more\/?$/.test(hash)) return { page: "m-more" };
  if (/^#\/m\/specs\/?$/.test(hash)) return { page: "m-specs" };
  // 整段比對：spec（決定頁）與 specs（唯讀內頁）只差一個 s，不能互相誤判。
  const v = /^#\/m\/specs\/([^/]+)\/?$/.exec(hash);
  if (v) {
    const name = decoded(v[1] as string);
    return name === null ? { page: "m-home" } : { page: "m-spec-view", name };
  }
  const s = /^#\/m\/spec\/([^/]+)\/?$/.exec(hash);
  if (s) {
    const name = decoded(s[1] as string);
    return name === null ? { page: "m-home" } : { page: "m-spec", name };
  }
  const a = /^#\/m\/answer\/([^/]*)\/?$/.exec(hash);
  if (a) {
    const raw = decoded(a[1] as string) ?? (a[1] as string);
    return { page: "m-answer", number: /^[1-9]\d{0,8}$/.test(raw) ? Number(raw) : null, raw };
  }
  if (/^#\/m\//.test(hash)) return { page: "m-home" };
  return null;
}

// 路由放在 hash 裡。伺服器只有一個頁面，不需要新增伺服器路由。
export function parseRoute(hash: string): Route {
  const mobile = parseMobile(hash);
  if (mobile) return mobile;
  if (/^#\/done\/?$/.test(hash)) return { page: "done" };
  if (/^#\/usage\/?$/.test(hash)) return { page: "usage" };
  const learn = /^#\/learn(?:\/([^/]+))?\/?$/.exec(hash);
  if (learn) return { page: "learn", lesson: learnLesson(learn[1]) };
  const t = /^#\/task\/([^/]*)\/?$/.exec(hash);
  if (t) {
    const raw = decoded(t[1] as string) ?? (t[1] as string);
    return { page: "task", number: taskNumber(raw), raw };
  }
  // #/decide 沒有編號走同一條，raw 是空字串。
  const d = /^#\/decide(?:\/([^/]*))?\/?$/.exec(hash);
  if (d) {
    const rawPart = d[1] ?? "";
    const raw = decoded(rawPart) ?? rawPart;
    return { page: "decide", number: taskNumber(raw), raw };
  }
  // 更新日誌。篩選與搜尋放在 ? 後面的查詢參數，路由只看前半。#/specs 是舊網址，導向更新日誌。
  const path = hash.split("?")[0] as string;
  if (/^#\/(?:update-log|specs)\/?$/.test(path)) return { page: "update-log" };
  const u = /^#\/update-log\/([^/]*)\/?$/.exec(path);
  if (u) {
    const raw = decoded(u[1] as string) ?? (u[1] as string);
    return { page: "update-log-item", number: taskNumber(raw), raw };
  }
  const m = /^#\/specs(?:\/([^/]+))?\/?$/.exec(hash);
  if (!m || m[1] === undefined) return { page: "home" };
  try {
    return { page: "spec", name: decodeURIComponent(m[1]) };
  } catch {
    return { page: "home" };
  }
}
