// 把 worktree 前綴拿掉，剩下 repo 裡的相對路徑。
const WORKTREE_RES = [
  /(?:\/[^\s"'`]*)?\/\.factory\/[^\s"'`]*?\/worktrees\/[^/\s"'`]+\//g,
  /(?:\/[^\s"'`]*)?\/\.worktrees\/[^/\s"'`]+\//g,
];

export function stripWorktree(s: string): string {
  let t = s;
  for (const re of WORKTREE_RES) t = t.replace(re, "");
  return t;
}
