import type { ReactNode } from "react";
import { compareWaiting, taskHandling, type Handling, type HandlingCtx } from "../../shared/handling.ts";
import type { Task } from "../../shared/model.ts";
import { shipText } from "../../shared/ship.ts";
import { waitingLine, waitingTitle } from "../../shared/waitingLine.ts";
import type { Sent } from "../actions/sentDecision.ts";
import { Icon } from "../icons/Icon.tsx";
import { Refresh } from "../icons/index.ts";

// 每一筆待決定右邊那一句說明：三種都畫。意思靠文字節點，不靠顏色。
// 樣式的 flex-shrink: 0 在 styles.css 的 .auto-mark，標題截斷時說明不被擠掉，說明自己不截斷。
// 檔名沿用 AutoMark，元件改名 HandlingNote。判法見 specs/decide-three-groups/design.md 6.3。
// 這張表只給畫面上已經看得出是「待決定」的地方用，所以自動寫「自動」。桌面通知的標題看不出脈絡，另用 NOTIFY_AUTO_NAME。
export const HANDLING_NAME: Record<Handling, string> = {
  owner: "親自決定",
  parked: "待開工",
  auto: "自動",
};

// 任務頁「誰處理」那一格寫哪一種。合併過、等上線或上線中的沒有東西要廠主做，寫自動。
// 只用在這一格：它們不在待決定裡，分段、筆數、通知不看這一個。
export function shownHandling(task: Task, handling: Handling): Handling {
  const ship = task.place?.ship;
  return ship === "waiting" || ship === "running" ? "auto" : handling;
}

// 桌面通知標題的標記：通知沒有待決定的脈絡，照舊寫全。
export const NOTIFY_AUTO_NAME = "自動決定";

// 異常的說明：server 送來的整句是「異常：<名>（<意思>）」，卡上只寫最外層全形括號裡的字。
// 意思的字由 server 送，前端原始碼不放。開頭是「異常：」而形狀對不上時，顯示整句。
export function anomalyNote(sentence: string): string | undefined {
  if (!sentence.startsWith("異常：")) return undefined;
  const open = sentence.indexOf("（");
  const close = sentence.lastIndexOf("）");
  if (open < 0 || close <= open + 1) return sentence;
  return sentence.slice(open + 1, close);
}

const CELL_NAME: Record<string, string> = {
  requirements: "需求",
  design: "設計",
  tasks: "拆任務",
  review: "審查",
  verify: "驗證",
};

export interface NoteText {
  // owner 那一句：要廠主做什麼。
  what: string;
  // auto 那一句：卡在哪一關。
  gate: string;
  // 第三行的字（waitingLine 的結果）。沒有就是 null。
  reason: string | null;
  // 滑鼠提示：完整理由（waitingTitle 的結果）。沒有就是 undefined。
  title: string | undefined;
}

// 從已載入的 Task 取要用的字，不發請求。handling 是這一筆現在的分法，第三行的字看它。
export function noteText(task: Task, handling: Handling = "owner"): NoteText {
  const items = task.line?.waiting_items ?? [];
  const first = items[0];
  const box = task.place?.box ?? "";
  const gate = first?.cell !== undefined ? (CELL_NAME[first.cell] ?? box) : box;
  const labels = task.status_labels;
  const anomaly = anomalyNote((task.line?.waiting ?? [])[0] ?? "");
  // 合併過、還沒關的：沒有東西要合併或退回，寫上線到哪。
  const ship = shipText(task.place);
  let what: string;
  if (ship !== null) what = ship;
  else if (task.dispatch_stopped !== undefined && !task.dispatch_stopped.merged_at) what = task.dispatch_stopped.reason ?? "派工停手，等你";
  else if (labels.includes("fac-needs-info")) what = "回答分辨站的提問";
  else if (labels.includes("fac-needs-decision")) what = "決定要做還是不做";
  else if (labels.includes("fac-wont-do")) what = "確認不做，關掉任務";
  else if (labels.includes("fac-evidence")) what = "看證據，合併或退回";
  else if (first?.gate !== undefined) what = `看${CELL_NAME[first.gate] ?? ""}，核准或退回`;
  else if (labels.includes("fac-review-flagged")) what = "看風險說明，決定要不要往下走";
  else if (anomaly !== undefined) what = anomaly;
  else what = box === "" ? "要你處理" : `在${box}等你`;
  return { what, gate: gate === "" ? "關卡" : gate, reason: waitingLine(task, handling) ?? ship, title: waitingTitle(task, handling) };
}

export function HandlingNote({
  handling,
  what = "要你處理",
  gate = "關卡",
  reason = null,
  title,
  label,
  fact,
}: {
  // 任務卡的 data-fact（map/cardFacts.ts 的種類）。
  fact?: string | undefined;
  handling: Handling;
  what?: string;
  gate?: string;
  // 第三行的字。有就寫它，不再寫「停在<關卡>，等派工」。
  reason?: string | null;
  // 滑鼠提示：完整理由。沒有就不帶 title 屬性。
  title?: string | undefined;
  // 待決定卡的輪播沒有關卡名，寫短標。
  label?: string;
}): ReactNode {
  // 待開工不寫那一句，也不畫空的節點。
  if (handling === "parked" && label === undefined) return null;
  const text = label ?? (handling === "owner" ? (reason ?? what) : (reason ?? `停在${gate}，等派工`));
  return (
    <span
      className={`auto-mark handling-note handling-note-${handling}`}
      data-handling-note={handling}
      data-fact={fact}
      {...(title === undefined || label !== undefined ? {} : { title })}
      {...(handling === "auto" ? { "data-auto-mark": "" } : {})}
    >
      {handling === "auto" && label === undefined ? <Icon of={Refresh} size={14} /> : null}
      {text}
    </span>
  );
}

// 一筆任務的說明。待決定那一區、手機首頁、決定頁頭用。
export function TaskHandlingNote({ task, handling }: { task: Task; handling: Handling }): ReactNode {
  const t = noteText(task, handling);
  return <HandlingNote handling={handling} what={t.what} gate={t.gate} reason={t.reason} title={t.title} />;
}

export const SECTIONS: { handling: Handling; title: string }[] = [
  { handling: "owner", title: HANDLING_NAME.owner },
  { handling: "parked", title: HANDLING_NAME.parked },
  { handling: "auto", title: HANDLING_NAME.auto },
];

// 以同一個比較函式排好，再依三種分組。三組都在，沒有的是空陣列。
// 給了 sent，親自決定那一組裡已送出的移到最後（相對順序不變）。
export function groupWaiting(
  tasks: Task[],
  ctx: HandlingCtx,
  sent?: ReadonlyMap<number, Sent>,
): Record<Handling, Task[]> {
  const out: Record<Handling, Task[]> = { owner: [], parked: [], auto: [] };
  for (const t of [...tasks].sort(compareWaiting(ctx))) out[taskHandling(t, ctx)].push(t);
  if (sent !== undefined && sent.size > 0) {
    out.owner = [...out.owner.filter((t) => !isSentCard(t, sent)), ...out.owner.filter((t) => isSentCard(t, sent))];
  }
  return out;
}

// 本機記著已送出的（sent 或 ok 還沒放手），而且不是已經帶 fac-wont-do 的。不算進筆數。
// sent 畫成灰卡；ok 不畫（isClearedCard）。
// 判定不做成功之後帶 fac-wont-do，換成「確認不做，關掉任務」那張卡，不灰。
export function isSentCard(t: Task, sent: ReadonlyMap<number, Sent>): boolean {
  return sent.has(t.number) && !t.status_labels.includes("fac-wont-do");
}

// 成功了、讀回的資料還沒更新：整張拿掉。放手（reconcile）之前不會回來。
export function isClearedCard(t: Task, sent: ReadonlyMap<number, Sent>): boolean {
  return isSentCard(t, sent) && sent.get(t.number)?.phase === "ok";
}
