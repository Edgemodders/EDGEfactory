// A pipeline used as a block in another (no VS Code imports). In the file it is `"kind": "pipeline"` with the other
// pipeline's file, relative to this one, in `settings.file`. In memory its kind is `pipeline:` and the file's full
// path, so that every canvas and the runner find its ports in one list (blocks.ts, setPipelineKinds) whichever
// folder it is opened from. Its ports are the other pipeline's loose ends: each input with no wire into it, and
// each output with no wire out of it, named after its block.
// A pipeline embedded in this one has no file: embedded.ts.
import { BlockKind, PIPELINE_PREFIX, blockKind } from "./blocks";
import { LOOP, embedded, fileOfKind, portsOf, sharedOf } from "./embedded";
import { Block, End, Pipeline, Wire, findBlock, sameEnd, titleOf } from "./pipeline";
import { settingValue } from "./settings";

export { fileOfKind };

/** In the file. */
export const PIPELINE_KIND = "pipeline";

export const pipelineKindOf = (file: string): string => `${PIPELINE_PREFIX}${file}`;

/** The block another pipeline makes: its loose ends as ports. `holds` is every pipeline it uses, at any depth. */
export function pipelineKind(p: Pipeline, file: string, folder: string, holds: readonly string[]): BlockKind {
  return {
    kind: pipelineKindOf(file), title: p.name, group: "Pipelines", description: `A pipeline, from ${folder}. Double-click it to open it.`,
    ...portsOf(p), settings: { type: "object", properties: {} }, runner: "pipeline", works: true, holds: [...holds],
  };
}

/** A pipeline block whose file cannot be used: missing, broken, or holding itself. */
export function brokenPipelineKind(file: string, name: string, problem: string): BlockKind {
  return { kind: pipelineKindOf(file), title: name, group: "Pipelines", description: problem, inputs: [], outputs: [], settings: { type: "object", properties: {} }, runner: "pipeline", problem };
}

/** The kind of a block in `self` that holds `self`, at any depth. */
export function loopKind(kind: BlockKind, self: string): BlockKind {
  return { ...kind, kind: `${kind.kind}${LOOP}${self}`, inputs: [], outputs: [], problem: "It holds the pipeline it is in: a pipeline cannot hold itself" };
}

export interface Paths {
  /** A file named in a pipeline, as a full path. */
  full(file: string): string;
  /** A full path as it is written in this pipeline: relative to it, with forward slashes. */
  relative(full: string): string;
}

/** The pipeline as it is in memory: each pipeline block's kind names its file in full; `self` is its own file. */
export function pipesIn(p: Pipeline, paths: Paths, self?: string): Pipeline {
  if (!p.blocks.some((b) => b.kind === PIPELINE_KIND)) return p;
  return {
    ...p,
    blocks: p.blocks.map((b) => {
      if (b.kind !== PIPELINE_KIND) return b;
      if (b.pipeline) return embedded({ ...b, pipeline: pipesIn(b.pipeline, paths, self) });
      const { file, ...settings } = b.settings;
      const full = typeof file === "string" && file.trim() ? paths.full(file) : "";
      let kind = pipelineKindOf(full);
      const known = blockKind(kind);
      if (self && known && (sameFile(full, self) || known.holds?.some((h) => sameFile(h, self)))) kind = `${kind}${LOOP}${self}`;
      return { ...b, kind, settings };
    }),
  };
}

/** The pipeline as it is written: each pipeline block as `"kind": "pipeline"` with its file relative to this one. */
export function pipesOut(p: Pipeline, paths: Paths): Pipeline {
  if (!p.blocks.some((b) => b.kind.startsWith(PIPELINE_PREFIX))) return p;
  return {
    ...p,
    blocks: p.blocks.map((b) => {
      if (!b.kind.startsWith(PIPELINE_PREFIX)) return b;
      if (b.pipeline) return { ...b, kind: PIPELINE_KIND, pipeline: pipesOut(b.pipeline, paths) };
      const full = fileOfKind(b.kind);
      return { ...b, kind: PIPELINE_KIND, settings: { file: full ? paths.relative(full) : "", ...b.settings } };
    }),
  };
}

/** Paths on Windows are the same file whatever their letters' case. */
export const sameFile = (a: string, b: string): boolean => a.replace(/\\/g, "/").toLowerCase() === b.replace(/\\/g, "/").toLowerCase();

// ---- running

/** A take chosen for a block inside a pipeline block. It is the outer pipeline's, kept on its block under `inside`. */
export interface Inside {
  take: string;
  key: string;
}

export function insideOf(b: Block): Record<string, Inside> {
  const raw = b.inside && typeof b.inside === "object" ? Object.entries(b.inside as Record<string, Partial<Inside> | null>) : [];
  return Object.fromEntries(raw.filter((e): e is [string, Inside] => typeof e[1]?.take === "string" && typeof e[1].key === "string"));
}

/** Where a block that runs is. */
export interface Spot {
  /** Its way from the canvas: each pipeline block it is in, by its id there, and its own. */
  path: string[];
  /** Where in the file its choice is kept: the embedded pipelines on the way, the block, and for one from another file, its id under `inside`. */
  scope: string[];
  id: string;
  inside?: string;
}

export interface Flat {
  pipeline: Pipeline;
  /** Every block that runs, by its id in `pipeline`. */
  spots: ReadonlyMap<string, Spot>;
  /** The block that runs at the end of a way from the canvas; none for a pipeline block. */
  at(path: readonly string[]): string | undefined;
  /** The blocks that run in the pipeline block at the end of a way. */
  under(path: readonly string[]): string[];
  /** A port of the canvas's as the port of the block that has it. */
  end(e: End): End;
}

/**
 * The pipeline as it runs: each pipeline block replaced by the blocks in it, at any depth, its wires going to the
 * blocks whose loose ends they are. A block from another file has an id after its pipeline block's (`b5-b2`), and
 * its choice is on that block, under `inside`; one of an embedded pipeline has its own id and its own choice. A
 * block that cannot be used stays as it is and says why. `inside` gives a pipeline from a file, as it is in memory.
 */
export function flatten(p: Pipeline, inside: (kind: string) => Pipeline | undefined): Flat {
  const spots = new Map<string, Spot>();
  const parts = new Map<string, { flat: Flat; named: (id: string) => string }>();
  const blocks: Block[] = [];
  let wires: Wire[] = [];
  for (const b of p.blocks) {
    const kind = b.kind.startsWith(PIPELINE_PREFIX) ? blockKind(b.kind) : undefined;
    const held = kind && !kind.problem ? b.pipeline ?? inside(b.kind) : undefined;
    if (!held) {
      blocks.push(b);
      spots.set(b.id, { path: [b.id], scope: [], id: b.id });
      continue;
    }
    const flat = flatten(held, inside);
    const named = (id: string) => (b.pipeline ? id : `${b.id}-${id}`);
    parts.set(b.id, { flat, named });
    const picked = insideOf(b);
    for (const x of flat.pipeline.blocks) {
      const within = `${titleOf(b)}${typeof x.within === "string" ? `, ${x.within}` : ""}`;
      const spot = flat.spots.get(x.id)!;
      const path = [b.id, ...spot.path];
      if (b.pipeline) {
        blocks.push({ ...x, within });
        spots.set(x.id, { ...spot, path, scope: [b.id, ...spot.scope] });
        continue;
      }
      const { take: _t, takeKey: _k, ...rest } = x;
      const own = picked[x.id];
      blocks.push({ ...rest, id: named(x.id), within, ...(own ? { take: own.take, takeKey: own.key } : {}) } as Block);
      spots.set(named(x.id), { path, scope: [], id: b.id, inside: x.id });
    }
    for (const w of flat.pipeline.wires) wires.push({ from: { ...w.from, block: named(w.from.block) }, to: { ...w.to, block: named(w.to.block) } });
  }
  const end = (e: End): End => {
    const part = parts.get(e.block);
    const dot = e.port.indexOf(".");
    if (!part || dot < 0) return e;
    const to = part.flat.end({ block: e.port.slice(0, dot), port: e.port.slice(dot + 1) });
    return { block: part.named(to.block), port: to.port };
  };
  const outer = p.wires.map((w) => ({ ...w, from: end(w.from), to: end(w.to) }));
  // Wires from inside and outside into one input that takes several, such as pictures the words name by number.
  for (const [id] of parts) {
    const b = findBlock(p, id)!;
    for (const e of sharedOf(b.pipeline ?? inside(b.kind)!)) {
      if (e.side !== "in" || !Array.isArray(e.at)) continue;
      const to = end({ block: id, port: `${e.block}.${e.port}` });
      const [mine, others] = [wires, outer].map((all) => all.filter((w) => sameEnd(w.to, to)));
      if (!mine.length || !others.length) continue;
      const all = [...mine];
      others.forEach((w, i) => all.splice(e.at![i] ?? all.length, 0, w));
      wires = [...wires.filter((w) => !mine.includes(w)), ...all];
      for (const w of others) outer.splice(outer.indexOf(w), 1);
    }
  }
  wires.push(...outer);
  const starts = (s: Spot, path: readonly string[]) => path.every((id, i) => s.path[i] === id);
  return {
    pipeline: { ...p, blocks, wires }, spots, end,
    at: (path) => [...spots].find(([, s]) => s.path.length === path.length && starts(s, path))?.[0],
    under: (path) => [...spots].filter(([, s]) => s.path.length > path.length && starts(s, path)).map(([id]) => id),
  };
}

/** A pipeline whose files and folders are named in full, so that it can run inside one in another folder. */
export function withFullPaths(p: Pipeline, paths: Paths): Pipeline {
  return {
    ...p,
    blocks: p.blocks.map((b) => {
      if (b.pipeline) return { ...b, pipeline: withFullPaths(b.pipeline, paths) };
      const schema = blockKind(b.kind)?.settings;
      if (!schema) return b;
      const files = Object.entries(schema.properties).filter(([, s]) => s.format === "file" || s.format === "folder").flatMap(([k]) => {
        const v = settingValue(schema, b.settings, k);
        return typeof v === "string" && v.trim() ? [[k, paths.full(v)]] : [];
      });
      return files.length ? { ...b, settings: { ...b.settings, ...Object.fromEntries(files) } } : b;
    }),
  };
}

/** Picks a take for a block inside a pipeline block; none: its newest goes on. */
export function pickInside(p: Pipeline, id: string, inner: string, pick?: Inside): Pipeline {
  const b = findBlock(p, id);
  if (!b) throw new Error(`There is no block "${id}"`);
  const { [inner]: _old, ...others } = insideOf(b);
  const now = { ...others, ...(pick ? { [inner]: pick } : {}) };
  const { inside: _i, ...rest } = b;
  const next = { ...rest, ...(Object.keys(now).length ? { inside: now } : {}) } as Block;
  return { ...p, blocks: p.blocks.map((x) => (x === b ? next : x)) };
}
