import { Button, Group, Text as MText } from "@mantine/core";
import { useState, type ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { SHOWCASE } from "../showcase/flag.ts";

// 讀到現在過了幾分鐘。時間讀不懂或在未來就當 0。
export function minutesAgo(cachedAt: string, now: string): number {
  const diff = Date.parse(now) - Date.parse(cachedAt);
  return Number.isFinite(diff) && diff > 0 ? Math.floor(diff / 60_000) : 0;
}

// 任務詳細頁標題列旁：這一筆是快取讀的才出現。沒有 cached_at 就什麼都不畫。
// 按鈕只作用在這一筆：POST refresh，204 之後重讀這一筆，成功就交給 onReloaded。
// 失敗顯示原文，標示與畫面上其他內容維持按之前的樣子。
export function CacheNote({ task, now, onReloaded }: { task: Task; now: string; onReloaded: (t: Task) => void }): ReactNode {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (SHOWCASE || !task.cached_at) return null;

  const reload = async (): Promise<void> => {
    setPending(true);
    setError(null);
    try {
      const post = await fetch(`/api/tasks/${task.number}/refresh`, { method: "POST" });
      if (!post.ok) {
        setError(`重新讀取失敗：${post.status} ${(await post.text()).slice(0, 500)}`);
        return;
      }
      const get = await fetch(`/api/tasks/${task.number}`);
      if (!get.ok) {
        setError(`重新讀取失敗：${get.status} ${(await get.text()).slice(0, 500)}`);
        return;
      }
      onReloaded((await get.json()) as Task);
    } catch (e) {
      setError(`重新讀取失敗：${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setPending(false);
    }
  };

  return (
    <Group gap="xs" my="xs" className="cache-note">
      <MText span size="sm">{minutesAgo(task.cached_at, now)} 分鐘前更新</MText>
      <Button type="button" size="compact-sm" variant="default" disabled={pending} onClick={() => void reload()}>
        更新
      </Button>
      {error === null ? null : (
        <MText span size="sm" role="alert" className="error">{error}</MText>
      )}
    </Group>
  );
}
