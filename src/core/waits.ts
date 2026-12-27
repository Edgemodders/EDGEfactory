// What a block that waits its turn waits for, so that it can say so: most of all a choice, which only the person can make.
import { Pipeline } from "./pipeline";
import { Status, isYesNo } from "./state";

/**
 * The block before it, however far, that keeps a waiting one: a Pick with something to choose from, a Yes or No that is not sure, or else the nearest
 * that runs. None when it only waits for room, such as one of many on this PC.
 */
export function waitsFor(p: Pipeline, id: string, seen: ReadonlyMap<string, { status: Status; picksFrom?: readonly string[] }>): { block: string; choice: boolean } | undefined {
  const reached = new Set([id]);
  let runs: string | undefined;
  // A set grows while it is gone through.
  for (const x of reached) {
    const s = seen.get(x);
    if (x !== id) {
      if (!s || s.status === "done") continue;
      if (s.status === "pick" && (isYesNo(p.blocks.find((b) => b.id === x)?.kind ?? "") || s.picksFrom?.some((f) => seen.get(f)?.status === "done"))) return { block: x, choice: true };
      if (s.status === "running") runs ??= x;
    }
    for (const w of p.wires) if (w.to.block === x) reached.add(w.from.block);
  }
  return runs ? { block: runs, choice: false } : undefined;
}
