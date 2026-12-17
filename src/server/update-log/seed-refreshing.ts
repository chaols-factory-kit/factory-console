// 預覽造「更新中」：每一次被叫回這一次該不該 refreshing。
// 第一次被叫起算 windowMs 內回真，之後回假。與上一次被叫相隔超過 resetMs，當成重新開頁，從頭起算。
export function createSeedRefreshing(
  now: () => number,
  windowMs = 4000,
  resetMs = 6000,
): () => boolean {
  let start: number | null = null;
  let last = 0;
  return () => {
    const t = now();
    if (start === null || t - last > resetMs) start = t;
    last = t;
    return t - start <= windowMs;
  };
}
