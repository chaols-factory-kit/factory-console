import { SEVERITY, SEVERITY_LEVELS, type SeverityLevel } from "../../../shared/severity.ts";
import { kindTag, routeTag, type Tag } from "./tagTable.ts";

// 把分辨站的路線說明拆成列（specs/triage-tags design.md B）。純函式，不改留言原文。
// 只認行首是「類型：」「等級：」「路線：」的行；認不得的值照原文，不消失，不猜。

export type LevelPart = { level: SeverityLevel } | { raw: string };
export type KindPart = { tag: Tag; note: string } | { raw: string };

export type NoteRow =
  // 第一行：等級在前、類型在後（不管留言怎麼排）。extra 是同一行裡認不得的段落，照原文接在後面。
  | { type: "tags"; level: LevelPart | null; kind: KindPart | null; extra: string[] }
  // 第二行：路線。waiting 是「退回待裁決」後面的待裁決標籤。rest 是路線詞後面的字（理由），不動。
  | { type: "route"; tag: Tag; waiting: boolean; rest: string }
  // 其他的字，照原樣，交給現有 Text。
  | { type: "text"; text: string };

const STATION_NOTE = /^\s*<!--\s*fac-station:\s*\S+?\s*-->[ \t]*\r?\n?/;
const CHECK_PREFIX = "簡單任務檢查：";
const CHECK_NAME = "直接實作的檢查：";

function levelOf(raw: string): LevelPart {
  const norm = raw.trim().replace(/\s*[×x]\s*/i, " × ");
  const hit = SEVERITY_LEVELS.find((l) => `${SEVERITY[l].reversibility} × ${SEVERITY[l].scope}` === norm || SEVERITY[l].name === norm);
  return hit === undefined ? { raw } : { level: hit };
}

// 「文字（只改樣式）」→ 標籤加括號補充；「研究」→ 照原文。
function kindOf(raw: string): KindPart {
  const m = /^([^（(]*?)\s*([（(].*)?$/.exec(raw.trim());
  const tag = m === null ? null : kindTag(m[1] ?? "");
  return tag === null ? { raw } : { tag, note: m?.[2] ?? "" };
}

function routeOf(value: string): NoteRow | null {
  const word = ["簡單", "複雜", "退回"].find((w) => value.startsWith(w));
  if (word === undefined) return null;
  const tag = routeTag(word);
  if (tag === null) return null;
  let rest = value.slice(word.length);
  const waiting = word === "退回" && rest.startsWith("待裁決");
  if (waiting) rest = rest.slice("待裁決".length);
  return { type: "route", tag, waiting, rest };
}

export function splitRouteNote(body: string): NoteRow[] {
  const text = body.replace(STATION_NOTE, "");
  const rows: NoteRow[] = [];
  let recognized = false;
  const pending: string[] = [];
  const flush = () => {
    if (pending.length > 0) rows.push({ type: "text", text: pending.join("\n") });
    pending.length = 0;
  };
  for (const line of text.split(/\r?\n/)) {
    if (line.startsWith("類型：") || line.startsWith("等級：")) {
      flush();
      let level: LevelPart | null = null;
      let kind: KindPart | null = null;
      const extra: string[] = [];
      for (const seg of line.split("。")) {
        if (seg.trim() === "") continue;
        if (seg.startsWith("等級：") && level === null) level = levelOf(seg.slice("等級：".length));
        else if (seg.startsWith("類型：") && kind === null) kind = kindOf(seg.slice("類型：".length));
        else extra.push(seg);
      }
      rows.push({ type: "tags", level, kind, extra });
      recognized = true;
    } else if (line.startsWith("路線：")) {
      const row = routeOf(line.slice("路線：".length));
      if (row === null) pending.push(line);
      else {
        flush();
        rows.push(row);
        recognized = true;
      }
    } else if (line.startsWith(CHECK_PREFIX)) {
      pending.push(CHECK_NAME + line.slice(CHECK_PREFIX.length));
      recognized = true;
    } else pending.push(line);
  }
  flush();
  // 沒有任何一行認得：整則照原樣。
  return recognized ? rows : [{ type: "text", text }];
}
