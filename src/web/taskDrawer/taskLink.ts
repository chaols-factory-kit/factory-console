import type { RunAt } from "../../shared/run-position.ts";
import { parseRoute } from "../route.ts";

// 判斷一個連結是不是這座工廠的任務連結。回編號，或 null（照舊的連結）。
// 編號的規則同 route.ts 的 taskNumber：1 到 9 位的正整數，不帶前導零。

const NUMBER = /^[1-9]\d{0,8}$/;

// 帶位置的任務連結（#/task/… 與 #/m/task/…）回編號與位置。不帶位置、位置寫法認不得回 null。
export function positionLinkOfHref(href: string): { number: number; at: RunAt } | null {
  if (!href.startsWith("#")) return null;
  const route = parseRoute(href);
  if ((route.page !== "task" && route.page !== "m-task") || route.number === null || route.at === undefined) return null;
  return { number: route.number, at: route.at };
}

function numberOf(raw: string | undefined): number | null {
  return raw !== undefined && NUMBER.test(raw) ? Number(raw) : null;
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function taskNumberOfHref(href: string, repo: string): number | null {
  const hash = /^#\/(?:m\/)?task\/([^/]*)/.exec(href);
  if (hash) return numberOf(hash[1]);
  // repo 還沒讀到：完整網址不認，照舊開 GitHub。
  if (repo === "") return null;
  const full = new RegExp(`^https://github\\.com/${escapeRegExp(repo)}/issues/([^/?#]+)(?:[/?#].*)?$`, "i").exec(href);
  return full ? numberOf(full[1]) : null;
}
