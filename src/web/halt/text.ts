// DispatchHalt 轉成畫面上的字（specs/dispatch-paused requirements「每一種原因寫什麼字」）。
import type { DispatchHalt } from "../../shared/dispatch-halt.ts";
import type { Quota } from "../../shared/model.ts";
import { hhmm } from "../quota/api.ts";

// 一段是字與任務編號交錯的清單，元件把編號畫成連結。
export type Part = string | number;

// auto：灰色，會自己恢復。act：橘色，要廠主處理。
export type Tone = "auto" | "act";

export interface HaltText {
  title: string;
  tone: Tone;
  home: Part[];
  task: Part[];
}

const PAUSED = "派工暫停中";
const UNKNOWN = "不知道派工的狀態";
const NEXT = "恢復後會接著排這一筆。";

interface Row {
  tone: Tone;
  home: string;
  task: string;
}

const ROWS: ReadonlyMap<string, Row> = new Map<string, Row>([
  ["usage-limit", { tone: "auto", home: "撞到用量上限，正在冷卻。會自己恢復。", task: `撞到用量上限，正在冷卻。${NEXT}` }],
  [
    "docker-down",
    {
      tone: "act",
      home: "Docker 連不到，工人起不來。請打開 Docker Desktop，連上之後會自己恢復。",
      task: `Docker 連不到，工人起不來。請打開 Docker Desktop，${NEXT}`,
    },
  ],
  ["github-quota", { tone: "auto", home: "GitHub 額度低於派工的門檻。額度重置後會自己恢復。", task: `GitHub 額度低於派工的門檻。${NEXT}` }],
  ["github-down", { tone: "auto", home: "派工問 GitHub 失敗，下一次會再試。會自己恢復。", task: `派工問 GitHub 失敗。${NEXT}` }],
  ["network-down", { tone: "auto", home: "連不到模型的服務，正在等網路恢復。會自己恢復。", task: `連不到模型的服務。${NEXT}` }],
  ["max-starts", { tone: "auto", home: "連續起的工人到上限了，下一次派工會接著做。會自己恢復。", task: `連續起的工人到上限了。${NEXT}` }],
  [
    "github-app",
    {
      tone: "act",
      home: "換不到 GitHub App 的權杖。請檢查主機上 GitHub App 的設定，修好後會自己恢復。",
      task: `換不到 GitHub App 的權杖。請檢查主機上 GitHub App 的設定，${NEXT}`,
    },
  ],
  [
    "off-default-branch",
    {
      tone: "act",
      home: "主機上的工廠資料夾不在預設分支上。請切回預設分支，之後會自己恢復。",
      task: `主機上的工廠資料夾不在預設分支上。請切回預設分支，${NEXT}`,
    },
  ],
]);

// 換成新版：手上在跑的編號全部列出；一個都沒有就不寫編號。
function codeChanged(running: number[]): HaltText {
  const numbers: Part[] = running.flatMap((n, i) => (i === 0 ? [n] : ["、", n]));
  const base = { title: PAUSED, tone: "auto" as const };
  if (numbers.length === 0) {
    return {
      ...base,
      home: ["派工程式換了新版，等手上的工人結束就換過去。會自己恢復。"],
      task: [`派工換成新版，要先等手上的工人結束。${NEXT}`],
    };
  }
  return {
    ...base,
    home: ["派工程式換了新版，等 ", ...numbers, " 做完就換過去。會自己恢復。"],
    task: ["派工換成新版，要先等 ", ...numbers, ` 做完。${NEXT}`],
  };
}

export function haltText(halt: DispatchHalt): HaltText {
  if (halt.kind === "silent") {
    return {
      title: UNKNOWN,
      tone: "act",
      home: ["派工超過 5 分鐘沒有回報，可能沒有在跑。請看一下主機。"],
      task: ["派工超過 5 分鐘沒有回報，不知道什麼時候會排這一筆。"],
    };
  }
  if (halt.kind === "unreadable") {
    return {
      title: UNKNOWN,
      tone: "act",
      home: ["派工的紀錄讀不到。請看一下主機。"],
      task: ["派工的紀錄讀不到，不知道什麼時候會排這一筆。"],
    };
  }
  if (halt.code === "code-changed") return codeChanged(halt.running);
  const row = ROWS.get(halt.code);
  if (row !== undefined) return { title: PAUSED, tone: row.tone, home: [row.home], task: [row.task] };
  // 不認得的代號：照抄派工寫的那一句。
  return { title: PAUSED, tone: "auto", home: [halt.reason], task: [`${halt.reason.replace(/。+$/, "")}。${NEXT}`] };
}

function duration(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  if (minutes < 1) return "不到 1 分鐘";
  if (minutes < 60) return `已 ${minutes} 分鐘`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `已 ${h} 小時` : `已 ${h} 小時 ${m} 分鐘`;
}

// 右邊的灰色小字。now 是回應裡 server 的現在。算不出來回空字串。
export function sinceText(halt: DispatchHalt, now: string): string {
  if (halt.kind === "unreadable") return "";
  const current = new Date(now);
  if (halt.kind === "silent") {
    const last = new Date(halt.last_at);
    const time = hhmm(halt.last_at);
    if (time === "") return "";
    // 不是今天才加日期，照瀏覽器時區。
    const p = (n: number): string => String(n).padStart(2, "0");
    const day = last.toDateString() === current.toDateString() ? "" : `${p(last.getMonth() + 1)}-${p(last.getDate())} `;
    return `最後一次紀錄 ${day}${time}`;
  }
  if (halt.since === null) return "";
  const ms = current.getTime() - Date.parse(halt.since);
  return Number.isNaN(ms) ? "" : duration(ms);
}

// 原因是 GitHub 額度而畫面本來要顯示額度橫幅：兩條合成一條。
export function mergesQuota(halt: DispatchHalt | null, quota: Quota | null): quota is Quota {
  return quota !== null && halt?.kind === "halted" && halt.code === "github-quota";
}

// 合成那一條的原因。readAt 是畫面上資料讀到的時間；沒有就省掉「畫面停在」那一句。
export function quotaReason(quota: Quota, readAt: string | null): string {
  const reset = hhmm(quota.reset_at);
  if (quota.state === "low") return `GitHub 額度低於派工的門檻。剩 ${quota.remaining} 次，${reset} 重置。`;
  const read = readAt ? hhmm(readAt) : "";
  return `${read === "" ? "GitHub 額度用完。" : `GitHub 額度用完，畫面停在 ${read}。`}${reset} 恢復。`;
}
