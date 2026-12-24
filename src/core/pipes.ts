// A pipeline used as a block in another (no VS Code imports). In the file it is `"kind": "pipeline"` with the other
// pipeline's file, relative to this one, in `settings.file`. In memory its kind is `pipeline:` and the file's full
// path, so that every canvas and the runner find its ports in one list (blocks.ts, setPipelineKinds) whichever
// folder it is opened from. Its ports are the other pipeline's loose ends: each input with no wire into it, and
// each output with no wire out of it, named after its block.
import { BlockKind, InputPort, OutputPort, PIPELINE_PREFIX, blockKind } from "./blocks";
import { Block, End, Pipeline, findBlock, inputPort, outputType, titleOf } from "./pipeline";
import { settingValue } from "./settings";

/** In the file. */
export const PIPELINE_KIND = "pipeline";
/** Marks a block that holds the pipeline it is in, which cannot run. */
const LOOP = "|in:";

export const pipelineKindOf = (file: string): string => `${PIPELINE_PREFIX}${file}`;
/** The full path a pipeline block's kind names. */
export const fileOfKind = (kind: string): string => kind.slice(PIPELINE_PREFIX.length).split(LOOP)[0];

/** A port shown on a pipeline's block although it is wired inside, kept in the pipeline's file under `exposed`. */
export interface Shared extends End {
  side: "in" | "out";
}

/** A port's id on the block: the inner block's and its port's. */
const portId = (block: string, port: string) => `${block}.${port}`;

/** The block another pipeline makes: its loose ends as ports. `holds` is every pipeline it uses, at any depth. */
export function pipelineKind(p: Pipeline, file: string, folder: string, holds: readonly string[]): BlockKind {
  const inputs: InputPort[] = [];
  const outputs: OutputPort[] = [];
  // Make Pipeline marks the ports the blocks left behind use too: they show although they are wired inside.
  const marked = new Set((Array.isArray(p.exposed) ? p.exposed : []).flatMap((e: Partial<Shared> | null) => (typeof e?.block === "string" && typeof e.port === "string" ? [`${e.side} ${portId(e.block, e.port)}`] : [])));
  // Two blocks of one name are told apart by their ids.
  const names = p.blocks.map((b) => titleOf(b));
  for (const b of p.blocks) {
    const kind = blockKind(b.kind);
    if (!kind) continue;
    const name = names.filter((n) => n === titleOf(b)).length > 1 ? `${titleOf(b)} (${b.id})` : titleOf(b);
    for (const port of kind.inputs) {
      if (p.wires.some((w) => w.to.block === b.id && w.to.port === port.id) && !(port.list && marked.has(`in ${portId(b.id, port.id)}`))) continue;
      inputs.push({ ...port, id: portId(b.id, port.id), title: `${name}: ${port.title}` });
    }
    for (const port of kind.outputs) {
      if (p.wires.some((w) => w.from.block === b.id && w.from.port === port.id) && !marked.has(`out ${portId(b.id, port.id)}`)) continue;
      const followed = port.follows && inputPort(kind, port.follows);
      const loose = followed && !p.wires.some((w) => w.to.block === b.id && w.to.port === port.follows);
      const { follows: _f, ...rest } = port;
      outputs.push({ ...rest, id: portId(b.id, port.id), title: `${name}: ${port.title}`, type: outputType(p, { block: b.id, port: port.id }), ...(loose ? { follows: portId(b.id, port.follows!) } : {}) });
    }
  }
  return {
    kind: pipelineKindOf(file), title: p.name, group: "Pipelines", description: `A pipeline, from ${folder}. Double-click it to open it.`,
    inputs, outputs, settings: { type: "object", properties: {} }, runner: "pipeline", works: true, holds: [...holds],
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

export interface Flat {
  pipeline: Pipeline;
  /** Each block inside a pipeline block: the block it is in on the canvas, and its id in there. */
  owners: ReadonlyMap<string, { block: string; inner: string }>;
  /** A port of the canvas's as the port of the block that has it. */
  end(e: End): End;
}

/**
 * The pipeline as it runs: each pipeline block replaced by the blocks in it, at any depth, their ids after its own
 * (`b5-b2`), its wires going to the blocks whose loose ends they are. A block that cannot be used stays as it is
 * and says why. `inside` gives a pipeline block's pipeline, as it is in memory.
 */
export function flatten(p: Pipeline, inside: (kind: string) => Pipeline | undefined): Flat {
  const owners = new Map<string, { block: string; inner: string }>();
  const parts = new Map<string, Flat>();
  const blocks: Block[] = [];
  const wires = [];
  for (const b of p.blocks) {
    const kind = b.kind.startsWith(PIPELINE_PREFIX) ? blockKind(b.kind) : undefined;
    const held = kind && !kind.problem ? inside(b.kind) : undefined;
    if (!held) {
      blocks.push(b);
      continue;
    }
    const part = flatten(held, inside);
    parts.set(b.id, part);
    const picked = insideOf(b);
    const named = (id: string) => `${b.id}-${id}`;
    for (const x of part.pipeline.blocks) {
      const { take: _t, takeKey: _k, within, ...rest } = x;
      const own = picked[x.id];
      blocks.push({ ...rest, id: named(x.id), within: `${titleOf(b)}${typeof within === "string" ? `, ${within}` : ""}`, ...(own ? { take: own.take, takeKey: own.key } : {}) } as Block);
      owners.set(named(x.id), { block: b.id, inner: x.id });
    }
    for (const w of part.pipeline.wires) wires.push({ from: { ...w.from, block: named(w.from.block) }, to: { ...w.to, block: named(w.to.block) } });
  }
  const end = (e: End): End => {
    const part = parts.get(e.block);
    const dot = e.port.indexOf(".");
    if (!part || dot < 0) return e;
    const to = part.end({ block: e.port.slice(0, dot), port: e.port.slice(dot + 1) });
    return { block: `${e.block}-${to.block}`, port: to.port };
  };
  for (const w of p.wires) wires.push({ ...w, from: end(w.from), to: end(w.to) });
  return { pipeline: { ...p, blocks, wires }, owners, end };
}

/** A pipeline whose files and folders are named in full, so that it can run inside one in another folder. */
export function withFullPaths(p: Pipeline, paths: Paths): Pipeline {
  return {
    ...p,
    blocks: p.blocks.map((b) => {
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
