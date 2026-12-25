// An embedded pipeline: one that is only in the pipeline it was made in, with no file of its own (no VS Code imports).
// In the file its block is `"kind": "pipeline"` with the name in its settings and the blocks under `pipeline`. In
// memory its kind is `pipeline:#` and a hash of what its block shows, so two that show the same share one kind, and
// every place that asks for a kind's ports finds them (blocks.ts). Its blocks' ids are used nowhere else in the
// file: moving blocks into one, or out, leaves their ids and with them their results as they are.
import { BlockKind, InputPort, OutputPort, PIPELINE_PREFIX, addEmbeddedKind, blockKind } from "./blocks";
import { Block, End, Pipeline, findBlock, idsIn, inputPort, outputPort, outputType, titleOf } from "./pipeline";
import { SettingsSchema } from "./settings";

const EMBEDDED = `${PIPELINE_PREFIX}#`;
/** Marks a block that holds the pipeline it is in, which cannot run. */
export const LOOP = "|in:";

/** The full path a pipeline block's kind names; none for an embedded one. */
export const fileOfKind = (kind: string): string => (kind.startsWith(EMBEDDED) ? "" : kind.slice(PIPELINE_PREFIX.length).split(LOOP)[0]);

/** A port shown on a pipeline's block although it is wired inside, kept in the pipeline under `exposed`. */
export interface Shared extends End {
  side: "in" | "out";
  /** For an input that takes several: the places the wires from outside have among all of them. */
  at?: number[];
}

/** A port's id on the block: the inner block's and its port's. */
const portId = (block: string, port: string) => `${block}.${port}`;
/** The two again; the port of a pipeline block in there may have dots of its own. */
const inPort = (id: string): End => {
  const dot = id.indexOf(".");
  return { block: id.slice(0, dot), port: id.slice(dot + 1) };
};

export const sharedOf = (p: Pipeline): Shared[] => (Array.isArray(p.exposed) ? p.exposed : []).filter((e: Partial<Shared> | null): e is Shared => typeof e?.block === "string" && typeof e.port === "string");

/** What a pipeline shows as a block: its loose ends, each input with no wire into it and each output with none out of it. */
export function portsOf(p: Pipeline): { inputs: InputPort[]; outputs: OutputPort[] } {
  const inputs: InputPort[] = [];
  const outputs: OutputPort[] = [];
  // Make Pipeline marks the ports the blocks left behind use too: they show although they are wired inside.
  const marked = new Set(sharedOf(p).map((e) => `${e.side} ${portId(e.block, e.port)}`));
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
  return { inputs, outputs };
}

const SETTINGS: SettingsSchema = { type: "object", properties: { name: { type: "string", title: "Name", default: "Pipeline" } } };

/** The block with its kind as what is in it makes it, known from now on. Every change inside one ends here. */
export function embedded(b: Block): Block {
  const said = typeof b.settings.name === "string" ? b.settings.name.trim() : "";
  const pipeline: Pipeline = { ...b.pipeline!, name: said || "Pipeline" };
  const holds = pipeline.blocks.flatMap((x) => (x.kind.startsWith(PIPELINE_PREFIX) ? [fileOfKind(x.kind), ...(blockKind(x.kind)?.holds ?? [])] : [])).filter((f, i, all) => f && all.indexOf(f) === i);
  const shows: Omit<BlockKind, "kind"> = {
    title: pipeline.name, group: "Pipelines", description: "An embedded pipeline: it is only in this one, with no file of its own. Double-click it to open it.",
    ...portsOf(pipeline), settings: SETTINGS, runner: "pipeline", works: true, holds,
  };
  const kind = `${EMBEDDED}${hash(JSON.stringify(shows))}`;
  addEmbeddedKind({ kind, ...shows });
  return { ...b, kind, pipeline };
}

/** The same for every embedded pipeline in one that came from elsewhere, the innermost first. */
export function knowEmbedded(p: Pipeline): Pipeline {
  if (!p.blocks.some((b) => b.pipeline)) return p;
  return { ...p, blocks: p.blocks.map((b) => (b.pipeline ? embedded({ ...b, pipeline: knowEmbedded(b.pipeline) }) : b)) };
}

/** A short name for a text, the same everywhere (cyrb53). */
function hash(text: string): string {
  let [a, b] = [0xdeadbeef, 0x41c6ce57];
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    a = Math.imul(a ^ c, 2654435761);
    b = Math.imul(b ^ c, 1597334677);
  }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909);
  return (4294967296 * (2097151 & b) + (a >>> 0)).toString(36);
}

// ---- a place inside: the embedded pipelines on the way to it, by their blocks' ids

export function pipelineAt(p: Pipeline, scope: readonly string[]): Pipeline | undefined {
  return scope.reduce<Pipeline | undefined>((at, id) => at && findBlock(at, id)?.pipeline, p);
}

/** A port of blocks a change moves elsewhere, as it is after. */
export type Moved = (e: End) => End | undefined;

/** Changes the pipeline at a place, and each block on the way to it. With `moved`, wires outside follow the ports it moves. */
export function changeAt(p: Pipeline, scope: readonly string[], change: (p: Pipeline) => Pipeline, moved?: Moved): Pipeline {
  return changed(p, scope, change, [], moved).p;
}

/** The ends of a block's wires, and of those that come to it from further out (`used`). */
const usedOf = (p: Pipeline, id: string, used: readonly Shared[]): Shared[] => [
  ...p.wires.flatMap((w): Shared[] => [...(w.from.block === id ? [{ ...w.from, side: "out" as const }] : []), ...(w.to.block === id ? [{ ...w.to, side: "in" as const }] : [])]),
  ...used.filter((e) => e.block === id),
];

/** The ports of the embedded pipeline at a place that have wires outside it. */
export function outsideOf(p: Pipeline, scope: readonly string[]): Shared[] {
  return scope.reduce<Shared[]>((used, id, i) => usedOf(pipelineAt(p, scope.slice(0, i))!, id, used).map((e) => ({ ...inPort(e.port), side: e.side })), []);
}

/** `used` is what of `p`'s ports has a wire outside it; `to` gives a port of `p` as it is after. */
function changed(p: Pipeline, scope: readonly string[], change: (p: Pipeline) => Pipeline, used: readonly Shared[], moved?: Moved): { p: Pipeline; to: (e: End) => End } {
  const [id, ...rest] = scope;
  if (id === undefined) {
    const to = (e: End) => moved?.(e) ?? e;
    const next = change(p);
    return { p: moved && sharedOf(next).length ? { ...next, exposed: sharedOf(next).map((e) => ({ ...e, ...to(e) })) } : next, to };
  }
  const b = findBlock(p, id);
  if (!b?.pipeline) throw new Error("The pipeline changed meanwhile. Try again");
  const had = blockKind(b.kind);
  const outside = usedOf(p, id, used).filter((e) => (e.side === "in" ? inputPort(had, e.port) : outputPort(had, e.port)));
  const inner = changed(b.pipeline, rest, change, outside.map((e) => ({ ...inPort(e.port), side: e.side })), moved);
  const to = (e: End): End => {
    if (e.block !== id) return e;
    const at = inner.to(inPort(e.port));
    return { block: id, port: portId(at.block, at.port) };
  };
  const after = outside.map((e) => ({ ...e, ...to(e) }));
  const next = embedded({ ...b, pipeline: keepShown(inner.p, after) });
  const now = blockKind(next.kind)!;
  // A wire goes with the port it was on, as when a block is removed.
  const gone = new Set(after.filter((e) => !(e.side === "in" ? inputPort(now, e.port) : outputPort(now, e.port))).map((e) => `${e.side} ${e.port}`));
  const wires = p.wires.map((w) => ({ ...w, from: to(w.from), to: to(w.to) })).filter((w) => !(w.from.block === id && gone.has(`out ${w.from.port}`)) && !(w.to.block === id && gone.has(`in ${w.to.port}`)));
  const shared = sharedOf(p);
  return { p: { ...p, blocks: p.blocks.map((x) => (x === b ? next : x)), wires, ...(shared.length ? { exposed: shared.map((e) => ({ ...e, ...to(e) })) } : {}) }, to };
}

/** A port with a wire outside stays when it is wired inside too, if it can have both. */
function keepShown(p: Pipeline, outside: readonly Shared[]): Pipeline {
  const shown = portsOf(p);
  const add: Shared[] = [];
  for (const e of outside) {
    const at = inPort(e.port);
    if (add.some((x) => x.side === e.side && x.block === at.block && x.port === at.port)) continue;
    if ((e.side === "in" ? shown.inputs : shown.outputs).some((x) => x.id === e.port)) continue;
    const b = findBlock(p, at.block);
    const kind = b && blockKind(b.kind);
    if (e.side === "out" ? !outputPort(kind, at.port) : !inputPort(kind, at.port)?.list) continue;
    // The wires from outside were there first.
    add.push({ ...at, side: e.side, ...(e.side === "in" ? { at: outside.filter((x) => x.side === "in" && x.port === e.port).map((_, i) => i) } : {}) });
  }
  return add.length ? { ...p, exposed: [...sharedOf(p), ...add] } : p;
}

// ---- copies

/** An embedded pipeline without its results' choices: a copy starts with none. */
export function bare(p: Pipeline): Pipeline {
  return {
    ...p,
    blocks: p.blocks.map((b) => {
      const { take: _t, takeKey: _k, inside: _i, ...rest } = b;
      return structuredClone({ ...rest, ...(b.pipeline ? { pipeline: bare(b.pipeline) } : {}) }) as Block;
    }),
  };
}

/** An end by its blocks' new ids; `b` is the end's block with the ids it had. A port of a pipeline from a file has that file's ids. */
export function renamedEnd(e: End, b: Block | undefined, ids: ReadonlyMap<string, string>): End {
  const block = ids.get(e.block) ?? e.block;
  if (!b?.pipeline) return { block, port: e.port };
  const at = inPort(e.port);
  const to = renamedEnd(at, findBlock(b.pipeline, at.block), ids);
  return { block, port: portId(to.block, to.port) };
}

export function renamedIn(p: Pipeline, ids: ReadonlyMap<string, string>): Pipeline {
  const end = (e: End) => renamedEnd(e, findBlock(p, e.block), ids);
  const shared = sharedOf(p);
  return {
    ...p,
    blocks: p.blocks.map((b) => ({ ...b, id: ids.get(b.id) ?? b.id, ...(b.pipeline ? { pipeline: renamedIn(b.pipeline, ids) } : {}) })),
    wires: p.wires.map((w) => ({ ...w, from: end(w.from), to: end(w.to) })),
    ...(shared.length ? { exposed: shared.map((e) => ({ ...e, ...end(e) })) } : {}),
  };
}

/** The ids used twice in a file, at any depth. */
export const repeated = (p: Pipeline): string[] => idsIn(p).filter((id, i, all) => all.indexOf(id) !== i);
