// 白名單與過濾規則表。design 第 6.1 節。預設放行；只列被拿掉或改寫的。
// 每一項寫理由（Requirement 2.8）。

export const DEFAULT_BASE = "http://127.0.0.1:4870";
export const LOCAL_HOST = "127.0.0.1";

// 固定要讀的 GET。任務詳情（從 /api/tasks 拆出）與規格另外從清單推出來（snapshot.mjs）。
// /api/tasks 只讀不寫：讀了拿來拆窗口內的任務檔，本身不寫成 api/tasks.json（展示版沒有頁面讀它）。
export const FIXED_PATHS = [
  "/api/console", // 展示版的主體
  "/api/load",
  "/api/poll",
  "/api/tasks",
  "/api/relations", // 公開資訊
  "/api/glossary",
  "/api/specs", // 規格是公開規則的產物
  "/api/update-log", // 更新日誌是已上線的標題與說明，本來就公開；欄位照樣掃機密樣式
  "/api/dispatch", // 派工狀態，廠主要放（Req 2.7）
  "/api/usage", // token 用量，廠主要放（Req 2.7）
  "/api/usage/reports",
  "/api/usage/timeline",
  "/api/usage/weekly",
  "/api/usage/where",
  "/api/quota",
  "/api/standing/runs",
  "/api/machines", // 每一台的工人數。回應沒有機器名稱與位址；snapshot.mjs 再拿掉 CPU、記憶體
  "/api/settings", // 設定選單唯讀版要讀。snapshot.mjs 只留白名單欄位，factory_sha 與路徑類欄位不進
  // 版本與通知不收（廠主 2026-12-13 的決定）：展示版對它們顯示「展示版不提供」。
];

// 不收的路徑。每一項附理由。
export const DENY_RULES = [
  { test: (p) => /^\/api\/pulls\/[^/]+\/evidence(\/|$)/.test(p), reason: "證據檔大且可能帶使用者畫面（Req 2.3）" },
  { test: (p) => /^\/api\/pulls\/[^/]+\/diff$/.test(p), reason: "diff 可能帶未合併的內容（Req 2.3）" },
  { test: (p) => p === "/api/health", reason: "沒有展示價值" },
  { test: (p) => p === "/api/machines/addresses", reason: "機器的位址只給本機的控制台看（specs/machine-address Requirement 4 第 8、9 條）" },
];

const bare = (path) => path.split("?")[0];

export function isDenied(path) {
  return DENY_RULES.some((r) => r.test(bare(path)));
}

export function reasonFor(path) {
  return DENY_RULES.find((r) => r.test(bare(path)))?.reason;
}

// 與 scripts/check-secrets.mjs 的 PATTERN 同一組（那一檔不改，所以在這裡抄一份；
// snapshot.test.mjs 用 scanDir 對照兩邊認得的字串一樣）。整份掃描只用 scanDir，兩者不混（Req 3.1）。
export const SECRET_PATTERN = /(?:ghp_|gho_|ghu_|ghs_|ghr_|github_pat_)[A-Za-z0-9_]+/;

// 欄位級掃描的樣式：上面那一組，再加三個。
export const FIELD_PATTERNS = [
  SECRET_PATTERN,
  /Authorization:/i,
  /Bearer\s+[A-Za-z0-9._~+/=-]{20,}/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];

export function hasSecret(text) {
  return FIELD_PATTERNS.some((re) => re.test(text));
}
