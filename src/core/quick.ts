// The quick access tools: block kinds kept on the canvas's toolbar, under its drawers, in the person's own order.

/** The list with a kind at a place among those there now; one that is there already moves. */
export function putQuick(list: readonly string[], kind: string, at = list.length): string[] {
  const others = (l: readonly string[]) => l.filter((k) => k !== kind);
  return [...others(list.slice(0, at)), kind, ...others(list.slice(at))];
}

/** What was kept, as a list of kinds, each once. */
export const readQuick = (raw: unknown): string[] => (Array.isArray(raw) ? [...new Set(raw.filter((k): k is string => typeof k === "string" && !!k))] : []);
