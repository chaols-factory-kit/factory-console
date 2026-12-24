// 待裁決任務頁：把工人的字拆成標題、副標、「工人說」。純函式，不補字，不摘要。
// 規則見 specs/task-decide-page/design.md 6.4。認不出任何一個，整份回 null。

export interface WorkerText {
  title: string | null;
  subtitle: string | null;
  said: string | null;
  // 被拿去畫成標題、副標、「工人說」的原始行。畫內文時要把這幾行拿掉，免得重複。
  consumed: string[];
}

const NOTE = /^\s*<!--\s*fac-station:[^>]*-->\s*$/;
const HEADING = /^\s{0,3}#{1,6}\s+(.*?)\s*#*\s*$/;
const SAID = /^\s*(?:[*_]{0,2})工人說/;
const FENCE = /^\s{0,3}(`{3,}|~{3,})/;
const BLOCK_START = /^\s*(?:#{1,6}\s|[-*+]\s|\d+[.)]\s|>|\||(?:`{3,}|~{3,}))/;

function plain(s: string): string {
  return s.replace(/\*\*|`/g, "").trim();
}

// 程式碼框裡的行當成不存在，行數不變。
function outsideFences(lines: string[]): boolean[] {
  const out: boolean[] = [];
  let marker: string | null = null;
  for (const line of lines) {
    const m = FENCE.exec(line);
    if (marker === null) {
      if (m) {
        marker = m[1]!;
        out.push(false);
      } else out.push(true);
    } else {
      if (m && m[1]![0] === marker[0] && m[1]!.length >= marker.length) marker = null;
      out.push(false);
    }
  }
  return out;
}

export function parseWorkerText(body: string): WorkerText | null {
  const lines = body.split(/\r?\n/);
  const live = outsideFences(lines);
  const consumed: string[] = [];
  let title: string | null = null;
  let subtitle: string | null = null;
  let said: string | null = null;
  const used = new Set<number>();

  const h = lines.findIndex((l, i) => live[i] === true && HEADING.test(l));
  if (h >= 0) {
    const text = plain(HEADING.exec(lines[h]!)![1]!);
    let next = h + 1;
    while (next < lines.length && (lines[next]!.trim() === "" || NOTE.test(lines[next]!))) next++;
    const isGeneric = text === "要廠主決定";
    if (isGeneric) {
      // 標題本身只是「要廠主決定」：標題取它後面那一行。
      const first = lines[next];
      if (first !== undefined && live[next] === true && !BLOCK_START.test(first) && !SAID.test(first)) {
        title = plain(first);
        used.add(next);
        next++;
      }
    } else if (text !== "" && !/^(?:選項|問題|題)\s*\d+/.test(text)) {
      // 「問題 1」是題目的標題，拆題目要用它，不當成工人的標題。
      title = text;
      used.add(h);
    }
    if (title !== null) {
      // 副標：標題之後第一個段落。
      let i = isGeneric ? next : h + 1;
      while (i < lines.length && lines[i]!.trim() === "") i++;
      if (i < lines.length && live[i] === true && !BLOCK_START.test(lines[i]!) && !SAID.test(lines[i]!)) {
        const para: number[] = [];
        while (i < lines.length && lines[i]!.trim() !== "" && live[i] === true && !BLOCK_START.test(lines[i]!) && !SAID.test(lines[i]!)) {
          para.push(i);
          i++;
        }
        subtitle = para.map((n) => plain(lines[n]!)).join(" ");
        for (const n of para) used.add(n);
      }
    }
  }

  const s = lines.findIndex((l, i) => live[i] === true && SAID.test(l) && !used.has(i));
  if (s >= 0) {
    said = lines[s]!.trim();
    used.add(s);
  }

  if (title === null && subtitle === null && said === null) return null;
  for (const n of [...used].sort((a, b) => a - b)) consumed.push(lines[n]!);
  return { title, subtitle, said, consumed };
}

// 內文裡把 consumed 的行（各拿掉第一個吻合的）換成空行。行數不變，選項的位置不會跑掉。
export function blankConsumed(markdown: string, consumed: string[]): string {
  const lines = markdown.split("\n");
  for (const raw of consumed) {
    const at = lines.findIndex((l) => l.replace(/\r$/, "") === raw);
    if (at >= 0) lines[at] = "";
  }
  return lines.join("\n");
}
