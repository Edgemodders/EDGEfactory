// Run On: what a block that is done would go on to. Its own ▶ runs only itself and what it needs, so a new result may
// leave the blocks after it behind; the canvas then offers to run those, and not the block again.
import { Pipeline } from "./pipeline";
import { Status, isPick } from "./state";

/**
 * The blocks after a done one that run and are not done, in the order they are reached. None while one of them runs or
 * waits, or was left by a run that stopped: Resume is for those. Past another done block it does not look, since that
 * one offers its own, and not past a Pick that waits: nothing after it can run before the choice.
 */
export function runOn(p: Pipeline, id: string, seen: Readonly<Record<string, { status: Status; halted?: boolean } | undefined>>, runs: (id: string) => boolean): string[] {
  const at = (x: string) => p.blocks.find((b) => b.id === x);
  const offers = (x: string) => runs(x) || isPick(at(x)?.kind ?? "");
  if (seen[id]?.status !== "done" || !offers(id)) return [];
  const reached = new Set([id]);
  const left: string[] = [];
  // A set grows while it is gone through.
  for (const x of reached) {
    if (x !== id && offers(x)) {
      const s = seen[x];
      if (s?.status === "done" || s?.status === "skipped") continue;
      if (s?.halted || s?.status === "running" || s?.status === "waiting") return [];
      if (!runs(x)) continue;
      left.push(x);
    }
    for (const w of p.wires) if (w.from.block === x) reached.add(w.to.block);
  }
  return left;
}
