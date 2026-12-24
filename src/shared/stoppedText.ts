// 停下來那四種的字：字頭、標題、副標、「要你做什麼」、最後輸出。純函式，不讀任何來源。
// 表見 specs/stopped-label-unchanged/design.md 6.2、6.3。標題與步驟寫死，不從留言取。
import type { Task } from "./model.ts";
import { dispatchFirstLine, latestDispatchComment, type StoppedKind } from "./stoppedKind.ts";

const SUBTITLE_MAX = 300;

const KIND_NAME: Record<StoppedKind, string> = {
  failed: "工人失敗",
  stopped: "工人停了",
  stuck: "標籤沒變",
  cut: "連續被砍掉",
};

export function stoppedKindName(kind: StoppedKind): string {
  return KIND_NAME[kind];
}

const TITLE: Record<StoppedKind, string> = {
  failed: "工人失敗了，任務的狀態沒有往前",
  stopped: "工人停下來了，沒有寫問題",
  stuck: "工人記成往前了，標籤卻沒變",
  cut: "工人連續跑到一半被砍掉",
};

// 派工的簽名只看標籤，同一個標籤派過就不再派，--only 繞不過（dispatch.py 的 signature）。
// 所以「讓派工再派」寫成換標籤再換回來。沒有可複製的指令：dispatch.py 沒有清簽名的入口，不放驗不出來的指令。
const RESEND = "把標籤換成別的、等派工看過，再換回來，讓派工再派。";

const TODO: Record<StoppedKind, string[]> = {
  failed: [
    "看最後的輸出。",
    `跟這筆任務無關（機器、網路、用量）：${RESEND}`,
    "跟這筆任務有關：補說明，再把標籤換回來。",
  ],
  stopped: [
    "看最後的輸出，確認做完沒。",
    `沒做完：${RESEND}`,
    "做完了：自己把標籤換到下一步。",
  ],
  stuck: [
    "看執行紀錄，確認工人有沒有做。",
    "有做：自己換標籤。",
    `沒做：${RESEND}`,
  ],
  cut: [
    "先看這台機器怎麼了（重開、記憶體、行程被砍）。",
    `機器好了再讓派工再派：${RESEND}`,
    "問題不在這筆任務，不用改任務內文。",
  ],
};

export interface StoppedHead {
  station: string;
  kindName: string;
  who: string;
  // 派工貼上的時間（ISO）。沒有留言就用等待檔的時間；兩邊都沒有或讀不出來是 null，畫面不畫那一段。
  at: string | null;
  // 等了多久，毫秒。at 是 null 時也是 null。
  waitedMs: number | null;
}

export interface StoppedText {
  head: StoppedHead;
  title: string;
  subtitle: string;
  todo: string[];
  output: string | null;
}

function clip(s: string): string {
  const chars = Array.from(s);
  return chars.length > SUBTITLE_MAX ? `${chars.slice(0, SUBTITLE_MAX).join("")}…` : s;
}

// 第一個 ~~~~text 到下一個 ~~~~ 之間的原文。拆不出（沒開、沒關、空的）回 null。
export function extractOutput(body: string): string | null {
  const lines = body.split(/\r?\n/);
  const open = lines.findIndex((l) => /^~{4}text\s*$/.test(l));
  if (open < 0) return null;
  const close = lines.findIndex((l, i) => i > open && /^~{4}\s*$/.test(l));
  if (close < 0) return null;
  const text = lines.slice(open + 1, close).join("\n");
  return text.trim() === "" ? null : text;
}

export function stoppedText(task: Task, kind: StoppedKind, now: number): StoppedText {
  const comment = latestDispatchComment(task);
  const first = comment === null ? "" : dispatchFirstLine(comment.body);
  const label = task.status_labels.length === 0 ? "沒有狀態標籤" : task.status_labels.join("、");
  const labelSentence = `標籤現在是 ${label}。`;
  const subtitle = first === "" ? labelSentence : `${clip(first)} ${labelSentence}`;

  const rawAt = comment?.at ?? task.waiting_note?.at ?? null;
  const t = rawAt === null ? Number.NaN : Date.parse(rawAt);
  const at = Number.isFinite(t) ? rawAt : null;

  return {
    head: {
      station: task.place?.box ?? "",
      kindName: KIND_NAME[kind],
      who: "派工",
      at,
      waitedMs: Number.isFinite(t) ? Math.max(0, now - t) : null,
    },
    title: TITLE[kind],
    subtitle,
    todo: [...TODO[kind]],
    output: comment === null ? null : extractOutput(comment.body),
  };
}
