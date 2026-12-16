import { useEffect, useState, type ReactNode } from "react";
import type { SpecFeature, Task } from "../../shared/model.ts";
import type { UpdateLogResponse } from "../../shared/update-log.ts";
import { useReadyWhen } from "../ready/ReadyRegistry.tsx";

// 舊網址 #/specs/<名稱> 要導去哪。純函式。
// 來源任務還開著：規格站。已上線（更新日誌有一則的規格對得上）：那一則的規格頁。其餘：更新日誌。
export function redirectTarget(
  name: string,
  issue: number | null,
  tasks: readonly Pick<Task, "number" | "state">[],
  shipped: readonly { issue: number; spec: string | null }[],
): string {
  if (issue !== null && tasks.some((t) => t.number === issue && t.state === "open")) return `#/task/${issue}/spec`;
  const item = shipped.find((i) => i.spec === name && (issue === null || i.issue === issue)) ?? shipped.find((i) => i.spec === name);
  return item === undefined ? "#/update-log" : `#/update-log/${item.issue}`;
}

async function readJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url);
    return res.ok ? ((await res.json()) as T) : null;
  } catch {
    return null;
  }
}

// 讀規格與更新日誌，然後換掉網址。讀不到的當作找不到對應，導到更新日誌。
export function SpecRedirect({ name, tasks }: { name: string; tasks: readonly Pick<Task, "number" | "state">[] }): ReactNode {
  const [done, setDone] = useState(false);
  useReadyWhen("spec", done);
  useEffect(() => {
    let alive = true;
    void (async () => {
      const feature = await readJson<SpecFeature>(`/api/specs/${encodeURIComponent(name)}`);
      const issue = feature?.issue ?? null;
      const open = issue !== null && tasks.some((t) => t.number === issue && t.state === "open");
      const log = open ? null : await readJson<UpdateLogResponse>("/api/update-log");
      if (!alive) return;
      window.location.replace(redirectTarget(name, issue, tasks, log?.items ?? []));
      setDone(true);
    })();
    return () => {
      alive = false;
    };
  }, [name, tasks]);
  return <p>導向中</p>;
}
