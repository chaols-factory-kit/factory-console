import type { PullRequest, Task } from "../../../shared/model.ts";
import { pickSource } from "../../actions/decision.ts";

// 「紅的那一條」。只在停下原因有 CI 紅（開著的 PR 的 CI 是 failure）時才有。
// 第一行：派工那一則附了 job 網址與行號才有（腳手架 #323 之前多半沒有）。不猜，不補。
export interface RedLine {
  pull: PullRequest;
  // job 網址與行號。缺任何一個就是 null，第一行不畫。
  failure: { href: string; line: number } | null;
}

const JOB_URL = /https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/\d+\/job\/\d+/;
const STEP = /#step:(\d+):(\d+)/;

export function redLine(task: Task): RedLine | null {
  const pull = task.pulls.filter((p) => p.state === "open").at(-1);
  if (pull === undefined || pull.ci !== "failure") return null;
  const body = pickSource(task)?.body ?? "";
  const url = JOB_URL.exec(body);
  if (url === null) return { pull, failure: null };
  // 行號：網址後面的 #step:<步>:<行>，或同一行寫的「第 N 行」。
  const rest = body.slice(url.index + url[0].length);
  const step = STEP.exec(rest.split(/\s/, 1)[0] ?? "");
  const said = /第\s*(\d+)\s*行/.exec(body.slice(url.index, url.index + url[0].length + 200).split("\n", 1)[0] ?? "");
  const line = step !== null ? Number(step[2]) : said !== null ? Number(said[1]) : null;
  if (line === null || !Number.isSafeInteger(line) || line < 1) return { pull, failure: null };
  const href = step !== null ? `${url[0]}#step:${step[1]}:${step[2]}` : url[0];
  return { pull, failure: { href, line } };
}
