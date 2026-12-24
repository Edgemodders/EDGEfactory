// A pipeline used as a block in another (no VS Code imports). In the file it is `"kind": "pipeline"` with the other
// pipeline's file, relative to this one, in `settings.file`. In memory its kind is `pipeline:` and the file's full
// path, so that every canvas and the runner find its ports in one list (blocks.ts, setPipelineKinds) whichever
// folder it is opened from. Its ports are the other pipeline's loose ends: each input with no wire into it, and
// each output with no wire out of it, named after its block.
import { BlockKind, InputPort, OutputPort, PIPELINE_PREFIX, blockKind } from "./blocks";
import { Pipeline, inputPort, outputType, titleOf } from "./pipeline";

/** In the file. */
export const PIPELINE_KIND = "pipeline";
/** Marks a block that holds the pipeline it is in, which cannot run. */
const LOOP = "|in:";

export const pipelineKindOf = (file: string): string => `${PIPELINE_PREFIX}${file}`;
/** The full path a pipeline block's kind names. */
export const fileOfKind = (kind: string): string => kind.slice(PIPELINE_PREFIX.length).split(LOOP)[0];

/** A port's id on the block: the inner block's and its port's. */
const portId = (block: string, port: string) => `${block}.${port}`;

/** The block another pipeline makes: its loose ends as ports. `holds` is every pipeline it uses, at any depth. */
export function pipelineKind(p: Pipeline, file: string, folder: string, holds: readonly string[]): BlockKind {
  const inputs: InputPort[] = [];
  const outputs: OutputPort[] = [];
  // Two blocks of one name are told apart by their ids.
  const names = p.blocks.map((b) => titleOf(b));
  for (const b of p.blocks) {
    const kind = blockKind(b.kind);
    if (!kind) continue;
    const name = names.filter((n) => n === titleOf(b)).length > 1 ? `${titleOf(b)} (${b.id})` : titleOf(b);
    for (const port of kind.inputs) {
      if (p.wires.some((w) => w.to.block === b.id && w.to.port === port.id)) continue;
      inputs.push({ ...port, id: portId(b.id, port.id), title: `${name}: ${port.title}` });
    }
    for (const port of kind.outputs) {
      if (p.wires.some((w) => w.from.block === b.id && w.from.port === port.id)) continue;
      const followed = port.follows && inputPort(kind, port.follows);
      const loose = followed && !p.wires.some((w) => w.to.block === b.id && w.to.port === port.follows);
      const { follows: _f, ...rest } = port;
      outputs.push({ ...rest, id: portId(b.id, port.id), title: `${name}: ${port.title}`, type: outputType(p, { block: b.id, port: port.id }), ...(loose ? { follows: portId(b.id, port.follows!) } : {}) });
    }
  }
  return {
    kind: pipelineKindOf(file), title: p.name, group: "Pipelines", description: `A pipeline, from ${folder}. Double-click it to open it.`,
    inputs, outputs, settings: { type: "object", properties: {} }, runner: "pipeline", holds: [...holds],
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
