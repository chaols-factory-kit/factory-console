// 「沒有東西可看」：派工會替廠主過的那一筆驗證關卡。specs/no-screen-auto-mark/design.md B2。
// 條件抄自 .factory/dispatch.py 的 nothing_to_see。任務內文那一行見 specs/no-screen-body-line/design.md A1。
// 模式沿用自誰不在這裡看：那要主任務與關卡設定，在 shared/handling.ts。
import type { PullInfo } from "../source/types.ts";
import { matchesHead, notesOf } from "./pull.ts";

// 照抄 dispatch.py 的 SPEC_NO_SCREEN_RE，一個字都不改。
export const SPEC_NO_SCREEN = /^[\s>*_-]*驗證[：:][\s*_]*沒有可操作的畫面/m;
const NO_SCREEN = /^整筆沒有可操作的畫面：是\s*$/m;
const MISMATCH = /^兩次比對不一致：是\s*$/m;
const QUADRANT = /落在哪一格：\s*(好撤銷|難撤銷)\s*[×xX]\s*(小範圍|大範圍)/;

// pulls 是配到這一筆任務的 PR，body 是任務內文。讀不準的都回 false：寧可多叫廠主，不要漏叫。
export function nothingToSee(pulls: PullInfo[], account: string | null, body: unknown): boolean {
  if (typeof body !== "string" || !SPEC_NO_SCREEN.test(body)) return false;
  const [pull, ...rest] = pulls.filter((p) => p.state === "open");
  if (pull === undefined || rest.length > 0) return false;
  // 照留言時間取最新一則。不用 PullRequest.evidence：它先挑對得上 head 的，不一定是最新的。
  const evidence = notesOf(pull, "## 證據", account).at(-1);
  const risk = notesOf(pull, "## 風險說明", account).at(-1);
  if (evidence === undefined || risk === undefined) return false;
  if (!matchesHead(evidence, pull.head_sha) || !matchesHead(risk, pull.head_sha)) return false;
  if (!NO_SCREEN.test(evidence.body) || MISMATCH.test(evidence.body)) return false;
  const cell = QUADRANT.exec(risk.body);
  if (cell?.[1] !== "好撤銷" || cell[2] !== "小範圍") return false;
  return pull.ci === "success" || pull.ci === "pending" || (pull.ci === "failure" && pull.ci_followup === true);
}
