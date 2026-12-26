/** The folder most of these are in, the first one's when that is even: where a new one beside them goes. */
export function usualFolder(folders: readonly string[]): string | undefined {
  const count = new Map<string, { folder: string; n: number }>();
  for (const f of folders) {
    const key = f.toLowerCase();
    count.set(key, { folder: count.get(key)?.folder ?? f, n: (count.get(key)?.n ?? 0) + 1 });
  }
  return [...count.values()].reduce<{ folder: string; n: number } | undefined>((best, c) => (best && best.n >= c.n ? best : c), undefined)?.folder;
}
