// 剛啟動的那一筆外迴圈。GitHub 的任務清單剛開完那幾秒可能還沒有它，所以記著編號，清單裡沒有就照編號直接問。
// 只記在記憶體。算不算開著照 GitHub 的回答：關掉或刪掉就忘掉。
import { OUTER_LABEL, type OuterTaskRef } from "../../shared/outer-loop.ts";
import type { EventContext } from "../events/context.ts";

export interface StartedOuter {
  // 開任務回來的網址。
  remember(url: string | undefined): void;
  // 記著的那一筆還開著、而 listed 裡沒有它，就回它；其他回 null。問不到就丟例外。
  missing(listed: readonly { number: number }[]): Promise<OuterTaskRef | null>;
}

export function createStartedOuter(events: EventContext | undefined): StartedOuter {
  let last: number | null = null;

  async function ask(issue: number): Promise<OuterTaskRef | null> {
    let data;
    try {
      data = (await events!.request("GET /repos/{owner}/{repo}/issues/{issue_number}", { issue_number: issue })).data as {
        state?: string;
        labels?: (string | { name?: string })[];
        created_at?: string;
      };
    } catch (e) {
      const status = (e as { status?: number }).status;
      if (status === 404 || status === 410) return null;
      throw e;
    }
    const labels = (data.labels ?? []).map((l) => (typeof l === "string" ? l : String(l.name)));
    if (data.state !== "open" || !labels.includes(OUTER_LABEL)) return null;
    return { number: issue, labels, created_at: data.created_at ?? "" };
  }

  return {
    remember(url) {
      const found = /\/issues\/(\d+)$/.exec(url ?? "")?.[1];
      if (found) last = Number(found);
    },
    async missing(listed) {
      const issue = last;
      if (issue === null || !events || listed.some((t) => t.number === issue)) return null;
      const open = await ask(issue);
      // 問的時候可能又啟動了新的一筆，不要忘錯。
      if (open === null && last === issue) last = null;
      return open;
    },
  };
}
