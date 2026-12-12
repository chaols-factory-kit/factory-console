// 快照時間的存放處。放在 shim 外面，頂端列讀它不會把 shim 帶進一般建置。
let snapshotTime: string | null = null;

export function setSnapshotTime(at: string | null): void {
  snapshotTime = at;
}

export function getSnapshotTime(): string | null {
  return snapshotTime;
}
