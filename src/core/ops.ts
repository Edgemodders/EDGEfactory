// Every change to a pipeline, as data. The page sends these and the extension applies them to the file;
// F5's factory_edit takes the same ones, so a person and an assistant change a pipeline the same way.
// A batch is made whole or not at all: applyOps never changes the pipeline it is given.
import { blockKind } from "./blocks";
import { Shared, pickInside } from "./pipes";
import { settingOf, valueProblem } from "./settings";
import { Block, End, FORMAT, Pipeline, Wire, findBlock, nextId, parsePipeline, sameEnd, sameWire, snap, titleOf, wireProblem } from "./pipeline";

export type Op =
  | { op: "add"; kind: string; x: number; y: number; id?: string; settings?: Record<string, unknown> }
  | { op: "remove"; ids: string[] }
  | { op: "move"; moves: { id: string; x: number; y: number }[] }
  | { op: "connect"; from: End; to: End }
  | { op: "disconnect"; from: End; to: End }
  /** The wires into an input that takes several, in another order: `from` is every one of them. */
  | { op: "order"; to: End; from: End[] }
  /** The result that goes on; no take: the newest one. `key` is the block's key at the time (state.ts); `inside` a block in this pipeline block, by its id there. */
  | { op: "take"; id: string; take?: string; key?: string; inside?: string }
  /** No value: back to the kind's default. */
  | { op: "set"; id: string; key: string; value?: unknown };

export function applyOps(p: Pipeline, ops: readonly Op[]): Pipeline {
  return ops.reduce(applyOp, p);
}

function need(p: Pipeline, id: string): Block {
  const b = findBlock(p, id);
  if (!b) throw new Error(`There is no block "${id}"`);
  return b;
}

const place = (v: number): number => {
  if (!Number.isFinite(v)) throw new Error("A block's place must be two numbers");
  return snap(v);
};

function applyOp(p: Pipeline, op: Op): Pipeline {
  switch (op.op) {
    case "add": {
      if (!blockKind(op.kind)) throw new Error(`There is no block kind "${op.kind}"`);
      const id = op.id ?? nextId(p);
      if (!id || findBlock(p, id)) throw new Error(`The id "${id}" is taken`);
      const block: Block = { id, kind: op.kind, x: place(op.x), y: place(op.y), settings: { ...op.settings } };
      return { ...p, blocks: [...p.blocks, block] };
    }
    case "remove": {
      const gone = new Set(op.ids.map((id) => need(p, id).id));
      return {
        ...p,
        blocks: p.blocks.filter((b) => !gone.has(b.id)),
        wires: p.wires.filter((w) => !gone.has(w.from.block) && !gone.has(w.to.block)),
      };
    }
    case "move": {
      const to = new Map(op.moves.map((m) => [need(p, m.id).id, { x: place(m.x), y: place(m.y) }]));
      return { ...p, blocks: p.blocks.map((b) => (to.has(b.id) ? { ...b, ...to.get(b.id) } : b)) };
    }
    case "connect": {
      need(p, op.from.block);
      need(p, op.to.block);
      const why = wireProblem(p, op.from, op.to);
      if (why) throw new Error(why);
      return { ...p, wires: [...p.wires, { from: { ...op.from }, to: { ...op.to } }] };
    }
    case "disconnect": {
      const wires = p.wires.filter((w) => !sameWire(w, op));
      if (wires.length === p.wires.length) throw new Error("That wire is not there");
      return { ...p, wires };
    }
    case "order": {
      const there = p.wires.filter((w) => sameEnd(w.to, op.to));
      const next = op.from.map((f) => there.find((w) => sameEnd(w.from, f)));
      if (next.length !== there.length || new Set(next).size !== there.length || next.includes(undefined)) throw new Error("The wires changed meanwhile. Try again");
      return { ...p, wires: p.wires.map((w) => (there.includes(w) ? next.shift()! : w)) };
    }
    case "take": {
      if (op.inside) return pickInside(p, op.id, op.inside, op.take ? { take: op.take, key: op.key ?? "" } : undefined);
      const block = need(p, op.id);
      const { take: _t, takeKey: _k, ...rest } = block;
      const next = { ...rest, ...(op.take ? { take: op.take, takeKey: op.key ?? "" } : {}) } as Block;
      return { ...p, blocks: p.blocks.map((b) => (b === block ? next : b)) };
    }
    case "set": {
      const block = need(p, op.id);
      const settings = { ...block.settings };
      if (op.value === undefined || op.value === null) delete settings[op.key];
      else {
        const kind = blockKind(block.kind);
        const s = kind && settingOf(kind.settings, op.key);
        if (!s) throw new Error(`"${op.key}" is not a setting of ${titleOf(block)}`);
        const wrong = valueProblem(s, op.value);
        if (wrong) throw new Error(`${s.title} ${wrong}`);
        settings[op.key] = op.value;
      }
      return { ...p, blocks: p.blocks.map((b) => (b === block ? { ...b, settings } : b)) };
    }
  }
  throw new Error(`Unknown change "${(op as { op: unknown }).op}"`);
}

/** The changes that lay a wire: an input that takes one lets go of the wire it had. */
export function connectOps(p: Pipeline, from: End, to: End): { ops: Op[]; replaces?: Wire } {
  const block = findBlock(p, to.block);
  const input = block && blockKind(block.kind)?.inputs.find((i) => i.id === to.port);
  const old = input && !input.list ? p.wires.find((w) => sameEnd(w.to, to)) : undefined;
  const connect: Op = { op: "connect", from, to };
  if (!old) return { ops: [connect] };
  if (sameEnd(old.from, from)) return { ops: [] };
  return { ops: [{ op: "disconnect", from: old.from, to: old.to }, connect], replaces: old };
}

/** Blocks taken out of a pipeline to be put in again, there or in another: what they are set to, and the wires between them. Their results stay behind. */
export interface Clip {
  blocks: Pick<Block, "id" | "kind" | "x" | "y" | "settings">[];
  wires: Wire[];
}

export function clipOf(p: Pipeline, ids: readonly string[]): Clip {
  const has = new Set(ids);
  return {
    blocks: p.blocks.filter((b) => has.has(b.id)).map(({ id, kind, x, y, settings }) => ({ id, kind, x, y, settings: structuredClone(settings) })),
    wires: p.wires.filter((w) => has.has(w.from.block) && has.has(w.to.block)).map((w) => ({ from: { ...w.from }, to: { ...w.to } })),
  };
}

/** The changes that put blocks in, moved by so much, and their new ids. A kind this EDGEfactory does not know is left out. */
export function pasteOps(p: Pipeline, clip: Clip, by: { x: number; y: number }, after = 0): { ops: Op[]; ids: string[]; renamed: Map<string, string> } {
  let last = after;
  const copies = new Map<string, string>();
  const ops: Op[] = [];
  for (const b of clip.blocks.filter((x) => blockKind(x.kind))) {
    const id = nextId(p, last);
    last = Number(id.slice(1));
    copies.set(b.id, id);
    ops.push({ op: "add", id, kind: b.kind, x: b.x + by.x, y: b.y + by.y, settings: structuredClone(b.settings) });
  }
  let made = applyOps(p, ops);
  for (const w of clip.wires) {
    const [from, to] = [copies.get(w.from.block), copies.get(w.to.block)];
    if (!from || !to) continue;
    const wire = { from: { block: from, port: w.from.port }, to: { block: to, port: w.to.port } };
    if (wireProblem(made, wire.from, wire.to)) continue; // a wire that was wrong already is not copied
    const op: Op = { op: "connect", ...wire };
    made = applyOps(made, [op]);
    ops.push(op);
  }
  return { ops, ids: [...copies.values()], renamed: copies };
}

/** The changes that copy blocks beside themselves, and the copies' ids. */
export const duplicateOps = (p: Pipeline, ids: readonly string[], after = 0, by = 32) => pasteOps(p, clipOf(p, ids), { x: by, y: by }, after);

/** The ports of some blocks that both a wire between them and a wire to the rest of the pipeline use. An input and an output may have one name. */
export function sharedPorts(p: Pipeline, ids: readonly string[]): Shared[] {
  const has = new Set(ids);
  const of = (side: Shared["side"]) => {
    const mine = p.wires.map((w) => (side === "out" ? { end: w.from, other: w.to } : { end: w.to, other: w.from })).filter((x) => has.has(x.end.block));
    const [inside, across] = [mine.filter((x) => has.has(x.other.block)), mine.filter((x) => !has.has(x.other.block))];
    return across.filter((x, i) => inside.some((y) => sameEnd(y.end, x.end)) && across.findIndex((y) => sameEnd(y.end, x.end)) === i).map((x) => ({ ...x.end, side }));
  };
  return [...of("in"), ...of("out")];
}

/**
 * The changes that put one pipeline block in the place of the blocks it was made of, its wires to the rest where
 * theirs were. `renamed` gives each block's id inside the pipeline.
 */
export function replaceOps(p: Pipeline, ids: readonly string[], kind: string, renamed: ReadonlyMap<string, string>, after = 0): { ops: Op[]; id: string } {
  const gone = ids.map((id) => need(p, id));
  const has = new Set(ids);
  const id = nextId(p, after);
  const middle = (of: (b: Block) => number) => snap((Math.min(...gone.map(of)) + Math.max(...gone.map(of))) / 2);
  const end = (e: End): End => (has.has(e.block) ? { block: id, port: `${renamed.get(e.block)}.${e.port}` } : { ...e });
  const across = p.wires.filter((w) => has.has(w.from.block) !== has.has(w.to.block));
  const ops: Op[] = [
    { op: "remove", ids: [...ids] }, { op: "add", id, kind, x: middle((b) => b.x), y: middle((b) => b.y) },
    ...across.map((w): Op => ({ op: "connect", from: end(w.from), to: end(w.to) })),
  ];
  // An input outside that takes several keeps their order, such as reference pictures.
  for (const to of across.filter((w) => has.has(w.from.block)).map((w) => w.to).filter((e, i, all) => all.findIndex((x) => sameEnd(x, e)) === i)) {
    const from = p.wires.filter((w) => sameEnd(w.to, to)).map((w) => end(w.from));
    if (from.length > 1) ops.push({ op: "order", to, from });
  }
  return { ops, id };
}

const CLIP = "blocks";
/** Blocks as text for the clipboard; `folder` is their pipeline's, which the files they name are beside. */
export const clipText = (clip: Clip, folder: string): string => JSON.stringify({ format: FORMAT, edgefactory: CLIP, folder, ...clip }, null, 2);

/** The blocks in a clipboard's text, for a pipeline in `folder`: from another folder, their files are named in full. */
export function readClip(text: string, folder: string): Clip | undefined {
  if (!/"edgefactory"/.test(text)) return undefined;
  const { pipeline: p } = parsePipeline(text);
  if (p?.edgefactory !== CLIP || !p.blocks.length) return undefined;
  const from = typeof p.folder === "string" ? p.folder : "";
  const clip = clipOf(p, p.blocks.map((b) => b.id));
  if (!from || from === folder) return clip;
  for (const b of clip.blocks) {
    for (const [k, s] of Object.entries(blockKind(b.kind)?.settings.properties ?? {})) {
      const v = b.settings[k];
      if ((s.format === "file" || s.format === "folder") && typeof v === "string" && v.trim() && !/^([a-z]:)?[\\/]/i.test(v)) b.settings[k] = `${from}/${v}`;
    }
  }
  return clip;
}
