import { Group, Text as MText } from "@mantine/core";
import type { ReactNode } from "react";
import type { Task } from "../../shared/model.ts";
import { SHOWCASE } from "../showcase/flag.ts";

// 讀到現在過了幾分鐘。時間讀不懂或在未來就當 0。
export function minutesAgo(cachedAt: string, now: string): number {
  const diff = Date.parse(now) - Date.parse(cachedAt);
  return Number.isFinite(diff) && diff > 0 ? Math.floor(diff / 60_000) : 0;
}

// GitHub 讀不到、退回舊資料時的那一句。桌面與手機共用，兩邊才會一樣。
export function staleNote(cachedAt: string, now: string): string {
  return `GitHub 讀不到，這是 ${minutesAgo(cachedAt, now)} 分鐘前的資料`;
}

// 任務詳細頁標題列旁：只有讀失敗、退回舊資料（cached_at 有值）才出現。平常什麼都不畫。
// 沒有按鈕：重新整理頁面就是重讀。
export function CacheNote({ task, now }: { task: Task; now: string }): ReactNode {
  if (SHOWCASE || !task.cached_at) return null;
  return (
    <Group gap="xs" my="xs" className="cache-note">
      <MText span size="sm" role="status">{staleNote(task.cached_at, now)}</MText>
    </Group>
  );
}
