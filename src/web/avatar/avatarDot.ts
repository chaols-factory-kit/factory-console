// 頭像上的點：一次只亮一個。優先順序只寫在這一處（specs/multi-machine design 第 6 節 Boundary 3）。
import type { MachinesResponse } from "../../shared/machines.ts";

export type AvatarDot = "credential" | "lost" | "new";

export const AVATAR_DOT_LABEL: Record<AvatarDot, string> = {
  credential: "沒有憑證",
  lost: "輔機連不上",
  new: "有新版本",
};

// 沒有憑證是現在就壞的事，輔機連不上其次，新版本可以晚點做。
export function avatarDot(x: { hasCredential: boolean; lost: boolean; newVersion: boolean }): AvatarDot | null {
  if (!x.hasCredential) return "credential";
  if (x.lost) return "lost";
  return x.newVersion ? "new" : null;
}

export function anyLost(machines: MachinesResponse | null): boolean {
  return machines?.machines.some((m) => m.state === "lost") ?? false;
}
