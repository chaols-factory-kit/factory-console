// 快照時間的存放處。放在 shim 外面，頂端列讀它不會把 shim 帶進一般建置。
let snapshotTime: string | null = null;

export function setSnapshotTime(at: string | null): void {
  snapshotTime = at;
}

// ISO 字串轉成看的人所在時區的時間，例如 2026/12/12 11:00。解不開就寫「不明」。
export function formatSnapshotTime(at: string): string {
  const d = new Date(at);
  if (Number.isNaN(d.getTime())) return "不明";
  return d.toLocaleString("zh-TW", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
}

export function getSnapshotTime(): string | null {
  return snapshotTime;
}
