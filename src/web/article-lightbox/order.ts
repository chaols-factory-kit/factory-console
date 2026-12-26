import type { EvidenceRef } from "../../shared/update-log.ts";
import type { LightboxItem } from "../updatelog/model.ts";

// 文章登記簿的一項。只活在畫面上。
export type Media =
  | { kind: "image" | "video"; ref: EvidenceRef }
  | { kind: "diagram"; source: string }
  // 不是證據的一般圖片（例如設計稿）。網址直接給光箱。
  | { kind: "picture"; src: string; name: string };

export interface Entry {
  id: string;
  /** 外框，排序用 */
  el: HTMLElement;
  media: Media;
}

const EVIDENCE = /^\/api\/pulls\/(\d+)\/evidence\/(.+)$/;

// 文章裡的圖已經被改寫成 /api/pulls/N/evidence/...。拆回 pull 與 path。拆不開回 null。
export function evidenceRefOf(url: string, kind: "image" | "video"): EvidenceRef | null {
  const m = EVIDENCE.exec(url);
  if (m === null) return null;
  const rest = (m[2] ?? "").replace(/[?#].*$/, "");
  let path: string;
  try {
    path = decodeURIComponent(rest);
  } catch {
    return null;
  }
  const name = path.split("/").pop() ?? "";
  if (path === "" || name === "") return null;
  return { pull: Number(m[1]), path, kind, name };
}

// 照文章的 DOM 順序排。已經不在頁面上的丟掉。
export function orderEntries(entries: Iterable<Entry>): Entry[] {
  return [...entries]
    .filter((e) => e.el.isConnected)
    .sort((a, b) => {
      if (a.el === b.el) return 0;
      return a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1;
    });
}

export interface Built {
  items: LightboxItem[];
  /** 被點的那一個在 items 的第幾項 */
  start: number;
  /** 淺色版流程圖的網址，用完要 revoke */
  urls: string[];
}

// 排好的登記項目變成光箱的項目。流程圖換成淺色版；畫不出來的丟掉。
// 被點的那一個自己畫不出來，回 null（不開）。
export async function buildItems(
  ordered: Entry[],
  clickedId: string,
  lightSvg: (source: string) => Promise<string | null>,
): Promise<Built | null> {
  const resolved = await Promise.all(ordered.map((e) => (e.media.kind === "diagram" ? lightSvg(e.media.source) : Promise.resolve(null))));
  const items: LightboxItem[] = [];
  const urls: string[] = [];
  let start = -1;
  let n = 0;
  ordered.forEach((e, i) => {
    const m = e.media;
    if (m.kind === "picture") {
      if (e.id === clickedId) start = items.length;
      items.push({ kind: "diagram", name: m.name, src: m.src });
      return;
    }
    if (m.kind === "diagram") {
      const url = resolved[i] ?? null;
      if (url === null) return;
      urls.push(url);
      n += 1;
      if (e.id === clickedId) start = items.length;
      items.push({ kind: "diagram", name: `流程圖 ${n}`, src: url });
      return;
    }
    if (e.id === clickedId) start = items.length;
    items.push(m.ref);
  });
  if (start < 0) {
    for (const u of urls) URL.revokeObjectURL(u);
    return null;
  }
  return { items, start, urls };
}
