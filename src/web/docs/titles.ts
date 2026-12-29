// 規格範本固定的英文標題，顯示成中文。只改顯示，不改檔案內容。
export const TITLE_MAP: Record<string, string> = {
  Overview: "概述",
  "Goals / Non-Goals": "做與不做",
  "Boundary Commitments": "分成哪幾部分",
  Architecture: "架構",
  "File Structure Plan": "檔案結構規劃",
  "Components & Interfaces": "元件與介面",
  "Data Models": "資料模型",
  "System Flows": "系統流程",
  "Testing Strategy": "測試策略",
  "Integration & Migration Notes": "整合與遷移備註",
  "Open Questions / Risks": "待決問題與風險",
  "Requirements Traceability": "需求對照",
  "Acceptance Criteria": "驗收條件",
  "User Story": "使用者故事",
};

// 任務每一項底下的標記。後面的值不動。
export const LABEL_MAP: Record<string, string> = {
  Requirements: "對應需求",
  Boundary: "屬於哪一部分",
};

// `_Requirements: 1.1_` 顯示成 `對應需求：1.1`。不是這兩種標記的原樣回傳。
export function displayNote(text: string): string {
  const m = /^_(Requirements|Boundary):\s*(.*?)_?\s*$/.exec(text.trim());
  if (!m) return text;
  return `${LABEL_MAP[m[1]!]}：${m[2]}`;
}

// 拆單全文裡的標記：對應需求與要等，好幾個用「、」隔開，none 寫「無」。更新日誌的列表照舊用 displayNote。
export function tasksNote(text: string): string {
  const m = /^_(Requirements|Depends):\s*(.*?)_?\s*$/.exec(text.trim());
  if (!m) return text;
  const depends = m[1] === "Depends";
  const value = depends && m[2] === "none" ? "無" : m[2]!.replace(/\s*,\s*/g, "、");
  return `${depends ? "要等" : LABEL_MAP.Requirements}：${value}`;
}

// 拆單項目的編號怎麼寫：頂層是「1.」，子項目是「1.1」。
export const itemLabel = (id: string): string => (id.includes(".") ? id : `${id}.`);

const REQUIREMENT = /^Requirement (\d+)(?::\s*(.*))?$/;
const NUMBERED = /^(\d+(?:\.\d+)*\.?)\s+(.+)$/;

// 標題的顯示字。對不上的原樣回傳。編號留著，只換編號後面的字。
export function displayTitle(text: string): string {
  const t = text.trim();
  const mapped = TITLE_MAP[t];
  if (mapped !== undefined) return mapped;
  const n = NUMBERED.exec(t);
  if (n) {
    const rest = TITLE_MAP[n[2]!.trim()];
    if (rest !== undefined) return `${n[1]} ${rest}`;
  }
  const m = REQUIREMENT.exec(t);
  if (m) return m[2] ? `需求 ${m[1]}：${m[2]}` : `需求 ${m[1]}`;
  return text;
}

// 標題在頁面內的錨點。目錄與標題用同一個函式算。
export function headingId(display: string): string {
  return "doc-" + display.trim().replace(/\s+/g, "-").replace(/[^\p{L}\p{N}_-]/gu, "");
}

export interface TocEntry {
  depth: number;
  text: string;
  id: string;
}

// 行內的記號拿掉，跟畫面上看到的字一樣。
const plainInline = (s: string): string =>
  s
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/`([^`]*)`/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1");

// 拆單全文的目錄：標題行加編號的勾選項目，跟 remarkTasksDoc 畫出來的標題同一批。
export function tocOfTasks(markdown: string): TocEntry[] {
  const out: TocEntry[] = [];
  const add = (depth: number, raw: string): void => {
    const text = displayTitle(plainInline(raw));
    out.push({ depth, text, id: headingId(text) });
  };
  let fence = false;
  let first = true;
  for (const line of markdown.split(/\r?\n/)) {
    if (line.trim() === "") continue;
    const top = first;
    first = false;
    if (/^\s*(```|~~~)/.test(line)) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    const item = /^\s*- \[[ xX]\] (\d+(?:\.\d+)*)\.?[ \t]+(.*?)\s*$/.exec(line);
    if (item) {
      add(Math.min(1 + item[1]!.split(".").length, 4), `${itemLabel(item[1]!)} ${item[2]}`);
      continue;
    }
    const m = /^(#{1,4})\s+(.+?)\s*#*\s*$/.exec(line);
    // 最上面那一行大標題全文不畫，目錄也不列。
    if (m && !(top && m[1]!.length === 1)) add(m[1]!.length, m[2]!);
  }
  return out;
}

// 目錄：從 markdown 原文的標題行算出，字用顯示字。程式碼區塊裡的 # 不算。
// criteria：需求畫成左右對照時，底下有編號清單的「驗收條件」小標題不畫（remarkSpecCriteria），目錄也不列。
export function tocOf(markdown: string, spec: boolean, criteria = false): TocEntry[] {
  const out: TocEntry[] = [];
  let fence = false;
  // 上一個「驗收條件」標題列進去的那一項。下一個標題之前看到編號項目就拿掉。
  let pending: TocEntry | null = null;
  for (const line of markdown.split("\n")) {
    if (/^\s{0,3}(```|~~~)/.test(line)) {
      fence = !fence;
      continue;
    }
    if (fence) continue;
    if (/^#{1,6}\s/.test(line)) pending = null;
    else if (pending !== null && /^ {0,3}\d{1,9}[.)](\s|$)/.test(line)) {
      out.splice(out.indexOf(pending), 1);
      pending = null;
    }
    const m = /^(#{1,4})\s+(.+?)\s*#*\s*$/.exec(line);
    if (!m) continue;
    const text = spec ? displayTitle(m[2]) : m[2];
    const entry = { depth: m[1].length, text, id: headingId(text) };
    out.push(entry);
    if (criteria && m[2] === "Acceptance Criteria") pending = entry;
  }
  return out;
}
