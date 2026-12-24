// 任務內文「廠主附的設計稿」那一節的路徑解析與驗證。server 與前端共用。
// 規格：specs/task-design-preview/design.md 6.1。

export type DesignKind = "html" | "image" | "md" | "link" | "folder" | "unsupported";

const SECTION_TITLE = "廠主附的設計稿";
const HEADING = /^(#{1,6})\s+(.*?)\s*#*\s*$/;
const FIELD = /^[-*]\s*(?:在哪|路徑)\s*[:：]\s*(.*)$/;
const MAX_LENGTH = 300;

// 找那一節，取每一行的「在哪」或「路徑」欄。段外一律不收，重複只留第一次。
export function parseDesignPaths(body: string): string[] {
  if (typeof body !== "string" || body === "") return [];
  const out: string[] = [];
  let level = 0; // 0＝還沒進那一節
  for (const raw of body.split(/\r?\n/)) {
    const line = raw.trim();
    const h = HEADING.exec(line);
    if (h) {
      const depth = (h[1] as string).length;
      if (level === 0) {
        if ((h[2] as string).trim() === SECTION_TITLE) level = depth;
      } else if (depth <= level) {
        if ((h[2] as string).trim() === SECTION_TITLE) continue;
        break;
      }
      continue;
    }
    if (level === 0) continue;
    const f = FIELD.exec(line);
    if (!f) continue;
    for (const value of extractPaths((f[1] as string).trim())) {
      if (!out.includes(value)) out.push(value);
    }
  }
  return out;
}

// 欄位值取路徑（design 6.1）。有反引號：含 `/` 或 http 開頭的片段都收，都沒有就只收第一個。
// 沒有反引號：從頭取到第一個空白、括號或分隔符號之前。
function extractPaths(value: string): string[] {
  if (value.includes("`")) {
    const frags = [...value.matchAll(/`([^`]*)`/g)].map((m) => (m[1] as string).trim()).filter((s) => s !== "");
    if (frags.length === 0) {
      const stripped = value.replace(/`+/g, "").trim();
      return stripped === "" ? [] : [stripped];
    }
    const paths = frags.filter((s) => s.includes("/") || /^http/i.test(s));
    return paths.length > 0 ? paths : [frags[0] as string];
  }
  const head = value.split(/[\s（(、，,]/)[0]?.trim() ?? "";
  return head === "" ? [] : [head];
}

export function designKind(path: string): DesignKind {
  if (/^https?:\/\//i.test(path)) return "link";
  if (path.endsWith("/")) return "folder";
  const m = /\.([A-Za-z0-9]+)$/.exec(path);
  const ext = m ? (m[1] as string).toLowerCase() : "";
  if (ext === "html" || ext === "htm") return "html";
  if (["png", "jpg", "jpeg", "gif", "webp", "svg"].includes(ext)) return "image";
  if (ext === "md") return "md";
  return "unsupported";
}

// 只認 docs/design/ 底下。擋 `..`、反斜線、百分號、空字元、連續斜線、開頭斜線。
export function isDesignPath(path: string): boolean {
  if (typeof path !== "string" || path.length > MAX_LENGTH) return false;
  if (!path.startsWith("docs/design/") || path.length <= "docs/design/".length) return false;
  if (path.startsWith("/") || path.includes("..") || path.includes("\\") || path.includes("%") || path.includes("\0")) return false;
  if (path.includes("//")) return false;
  return true;
}
