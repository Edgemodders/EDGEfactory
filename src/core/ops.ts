// Every change to a pipeline, as data. The page sends these and the extension applies them to the file;
// F5's factory_edit takes the same ones, so a person and an assistant change a pipeline the same way.
// A batch is made whole or not at all: applyOps never changes the pipeline it is given.
import { actionsOf, blockKind } from "./blocks";
import { Moved, Shared, bare, changeAt, embedded, knowEmbedded, renamedEnd, renamedIn, repeated, sharedOf } from "./embedded";
import { pickInside } from "./pipes";
import { settingOf, valueProblem } from "./settings";
import { Block, End, FORMAT, Pipeline, Wire, findBlock, highestId, idsIn, nextId, parsePipeline, sameEnd, sameWire, snap, titleOf, wireProblem } from "./pipeline";

export type Op =
  /** `pipeline`: the block is an embedded pipeline's, and its kind follows from what is in it. */
  | { op: "add"; kind: string; x: number; y: number; id?: string; settings?: Record<string, unknown>; pipeline?: Pipeline }
  | { op: "remove"; ids: string[] }
  | { op: "move"; moves: { id: string; x: number; y: number }[] }
  | { op: "connect"; from: End; to: End }
  | { op: "disconnect"; from: End; to: End }
  /** The wires into an input that takes several, in another order: `from` is every one of them. */
  | { op: "order"; to: End; from: End[] }
  /** The result that goes on; no take: the newest one. `key` is the block's key at the time (state.ts); `inside` a block in this pipeline block, by its id there. */
  | { op: "take"; id: string; take?: string; key?: string; inside?: string }
  /** No value: back to the kind's default. */
  | { op: "set"; id: string; key: string; value?: unknown }
  /** Gives a block another of its actions (BlockKind.family). Its wires to ports that the other has not are taken off. */
  | { op: "become"; id: string; kind: string }
  /** Puts blocks inside an embedded pipeline, whose block takes their place: they keep their ids, and so their results. */
  | { op: "embed"; id: string; name: string; ids: string[] };

export function applyOps(p: Pipeline, ops: readonly Op[]): Pipeline {
  return ops.reduce(applyOp, p);
}

/** The changes made in an embedded pipeline, by the way to it (embedded.ts); with none, in the pipeline itself. `moved` is replaceOps's. */
export function applyOpsAt(p: Pipeline, scope: readonly string[], ops: readonly Op[], moved?: Moved): Pipeline {
  const into = (e: End) => {
    const op = ops.find((o) => o.op === "embed" && o.ids.includes(e.block)) as Extract<Op, { op: "embed" }> | undefined;
    return op && { block: op.id, port: `${e.block}.${e.port}` };
  };
  const next = changeAt(p, scope, (at) => applyOps(at, ops), moved ?? (ops.some((o) => o.op === "embed") ? into : undefined));
  const [twice] = repeated(next);
  if (twice) throw new Error(`The id "${twice}" is taken`);
  return next;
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
      if (!op.pipeline && !blockKind(op.kind)) throw new Error(`There is no block kind "${op.kind}"`);
      const id = op.id ?? nextId(p);
      const has = new Set(idsIn(p));
      const taken = [id, ...(op.pipeline ? idsIn(op.pipeline) : [])].find((x) => !x || has.has(x));
      if (taken !== undefined) throw new Error(`The id "${taken}" is taken`);
      const plain: Block = { id, kind: op.kind, x: place(op.x), y: place(op.y), settings: { ...op.settings } };
      const block = op.pipeline ? embedded({ ...plain, pipeline: knowEmbedded(op.pipeline) }) : plain;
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
      const next = block.pipeline ? embedded({ ...block, settings }) : { ...block, settings };
      return { ...p, blocks: p.blocks.map((b) => (b === block ? next : b)) };
    }
    case "become": {
      const block = need(p, op.id);
      const [was, will] = [blockKind(block.kind), blockKind(op.kind)];
      if (!was || !will || !actionsOf(was).some((k) => k.kind === op.kind)) throw new Error(`${titleOf(block)} cannot be made "${op.kind}"`);
      // What the two have in common stays as it is set.
      const next: Block = { id: block.id, kind: op.kind, x: block.x, y: block.y, settings: Object.fromEntries(Object.entries(block.settings).filter(([key]) => settingOf(will.settings, key))) };
      const mine = (w: Wire) => w.from.block === op.id || w.to.block === op.id;
      let made: Pipeline = { ...p, blocks: p.blocks.map((b) => (b === block ? next : b)), wires: [] };
      // In their order, as an input that takes several keeps its.
      for (const w of p.wires) if (!mine(w) || !wireProblem(made, w.from, w.to)) made = { ...made, wires: [...made.wires, w] };
      return made;
    }
    case "embed": {
      const moved = op.ids.map((id) => need(p, id));
      if (!moved.length) throw new Error("There are no blocks to make a pipeline of");
      if (!op.id || idsIn(p).includes(op.id)) throw new Error(`The id "${op.id}" is taken`);
      const between = heldBetween(p, op.ids);
      if (between) throw new Error(between);
      const has = new Set(op.ids);
      const [left, top] = [Math.min(...moved.map((b) => b.x)), Math.min(...moved.map((b) => b.y))];
      const exposed = sharedPorts(p, op.ids);
      const block = embedded({
        id: op.id, kind: "", ...middleOf(moved), settings: { name: op.name.trim() },
        pipeline: {
          format: FORMAT, name: "", blocks: p.blocks.filter((b) => has.has(b.id)).map((b) => ({ ...b, x: b.x - left, y: b.y - top })),
          wires: p.wires.filter((w) => has.has(w.from.block) && has.has(w.to.block)), ...(exposed.length ? { exposed } : {}),
        },
      });
      const end = (e: End): End => (has.has(e.block) ? { block: op.id, port: `${e.block}.${e.port}` } : e);
      return {
        ...p,
        blocks: [...p.blocks.filter((b) => !has.has(b.id)), block],
        wires: p.wires.filter((w) => !(has.has(w.from.block) && has.has(w.to.block))).map((w) => ({ ...w, from: end(w.from), to: end(w.to) })),
      };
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
  blocks: Pick<Block, "id" | "kind" | "x" | "y" | "settings" | "pipeline">[];
  wires: Wire[];
}

export function clipOf(p: Pipeline, ids: readonly string[]): Clip {
  const has = new Set(ids);
  return {
    blocks: p.blocks.filter((b) => has.has(b.id)).map(({ id, kind, x, y, settings, pipeline }) => ({ id, kind, x, y, settings: structuredClone(settings), ...(pipeline ? { pipeline: bare(pipeline) } : {}) })),
    wires: p.wires.filter((w) => has.has(w.from.block) && has.has(w.to.block)).map((w) => ({ from: { ...w.from }, to: { ...w.to } })),
  };
}

/**
 * The changes that put blocks in, moved by so much, and their new ids. A kind this EDGEfactory does not know is left
 * out. `renamed` gives a port of theirs by the new ids, the ones inside embedded pipelines too.
 */
export function pasteOps(p: Pipeline, clip: Clip, by: { x: number; y: number }, after = 0): { ops: Op[]; ids: string[]; renamed: (e: End) => End | undefined } {
  let last = Math.max(after, highestId(p));
  const copies = new Map<string, string>();
  const ops: Op[] = [];
  const put = clip.blocks.filter((x) => x.pipeline || blockKind(x.kind));
  for (const b of put) {
    for (const id of [b.id, ...(b.pipeline ? idsIn(b.pipeline) : [])]) copies.set(id, `b${++last}`);
    ops.push({ op: "add", id: copies.get(b.id)!, kind: b.kind, x: b.x + by.x, y: b.y + by.y, settings: structuredClone(b.settings), ...(b.pipeline ? { pipeline: renamedIn(b.pipeline, copies) } : {}) });
  }
  const renamed = (e: End) => {
    const b = put.find((x) => x.id === e.block);
    return b && renamedEnd(e, b, copies);
  };
  let made = applyOps(p, ops);
  for (const w of clip.wires) {
    const [from, to] = [renamed(w.from), renamed(w.to)];
    if (!from || !to) continue;
    const wire = { from, to };
    if (wireProblem(made, wire.from, wire.to)) continue; // a wire that was wrong already is not copied
    const op: Op = { op: "connect", ...wire };
    made = applyOps(made, [op]);
    ops.push(op);
  }
  return { ops, ids: put.map((b) => copies.get(b.id)!), renamed };
}

/** The changes that copy blocks beside themselves, and the copies' ids. */
export const duplicateOps = (p: Pipeline, ids: readonly string[], after = 0, by = 32) => pasteOps(p, clipOf(p, ids), { x: by, y: by }, after);

/** The ports of some blocks that both a wire between them and a wire to the rest of the pipeline, or from outside it, use. An input and an output may have one name. */
export function sharedPorts(p: Pipeline, ids: readonly string[]): Shared[] {
  const has = new Set(ids);
  const of = (side: Shared["side"]) => {
    const mine = p.wires.map((w) => (side === "out" ? { end: w.from, other: w.to } : { end: w.to, other: w.from })).filter((x) => has.has(x.end.block));
    const [inside, across] = [mine.filter((x) => has.has(x.other.block)), mine.filter((x) => !has.has(x.other.block))];
    return across.filter((x, i) => inside.some((y) => sameEnd(y.end, x.end)) && across.findIndex((y) => sameEnd(y.end, x.end)) === i).map((x): Shared => {
      const all = mine.filter((y) => sameEnd(y.end, x.end));
      return { ...x.end, side, ...(side === "in" ? { at: all.flatMap((y, i) => (has.has(y.other.block) ? [] : [i])) } : {}) };
    });
  };
  const here = [...of("in"), ...of("out")];
  // One this pipeline shows itself although it is wired in here.
  const shown = sharedOf(p).filter((e) => has.has(e.block) && !here.some((x) => x.side === e.side && sameEnd(x, e)) && p.wires.some((w) => has.has(w.from.block) && has.has(w.to.block) && sameEnd(e.side === "in" ? w.to : w.from, e)));
  return [...here, ...shown];
}

/** Why some blocks cannot be one: another takes from them and gives to them, so the one would wait for itself. */
export function heldBetween(p: Pipeline, ids: readonly string[]): string | undefined {
  const has = new Set(ids);
  const reached = (way: (w: Wire) => [End, End]) => {
    const seen = new Set<string>();
    const todo = [...ids];
    while (todo.length) {
      const at = todo.pop()!;
      for (const [from, to] of p.wires.map(way)) if (from.block === at && !has.has(to.block) && !seen.has(to.block)) seen.add(to.block), todo.push(to.block);
    }
    return seen;
  };
  const [after, before] = [reached((w) => [w.from, w.to]), reached((w) => [w.to, w.from])];
  const between = p.blocks.find((b) => after.has(b.id) && before.has(b.id));
  return between && `${titleOf(between)} is between the blocks selected: it takes from one and gives to another. Select it too`;
}

const middleOf = (blocks: readonly Block[]): { x: number; y: number } => {
  const middle = (all: number[]) => snap((Math.min(...all) + Math.max(...all)) / 2);
  return { x: middle(blocks.map((b) => b.x)), y: middle(blocks.map((b) => b.y)) };
};

/**
 * The changes that put one pipeline block in the place of the blocks it was made of, its wires to the rest where
 * theirs were. `renamed` gives a port of theirs as it is inside the pipeline.
 */
export function replaceOps(p: Pipeline, ids: readonly string[], kind: string, renamed: (e: End) => End | undefined, after = 0): { ops: Op[]; id: string; moved: Moved } {
  const gone = ids.map((id) => need(p, id));
  const has = new Set(ids);
  const id = nextId(p, after);
  const moved = (e: End): End | undefined => {
    const to = has.has(e.block) ? renamed(e) : undefined;
    return to && { block: id, port: `${to.block}.${to.port}` };
  };
  const end = (e: End): End => moved(e) ?? { ...e };
  const across = p.wires.filter((w) => has.has(w.from.block) !== has.has(w.to.block));
  const ops: Op[] = [
    { op: "remove", ids: [...ids] }, { op: "add", id, kind, ...middleOf(gone) },
    ...across.map((w): Op => ({ op: "connect", from: end(w.from), to: end(w.to) })),
  ];
  // An input outside that takes several keeps their order, such as reference pictures.
  for (const to of across.filter((w) => has.has(w.from.block)).map((w) => w.to).filter((e, i, all) => all.findIndex((x) => sameEnd(x, e)) === i)) {
    const from = p.wires.filter((w) => sameEnd(w.to, to)).map((w) => end(w.from));
    if (from.length > 1) ops.push({ op: "order", to, from });
  }
  return { ops, id, moved };
}

const CLIP = "blocks";
/** Blocks as text for the clipboard; `folder` is their pipeline's, which the files they name are beside. */
export const clipText = (clip: Clip, folder: string): string => JSON.stringify({ format: FORMAT, edgefactory: CLIP, folder, ...clip }, null, 2);

/** The blocks in a clipboard's text, for a pipeline in `folder`: from another folder, their files are named in full. */
export function readClip(text: string, folder: string): Clip | undefined {
  if (!/"edgefactory"/.test(text)) return undefined;
  const { pipeline: read } = parsePipeline(text);
  if (read?.edgefactory !== CLIP || !read.blocks.length) return undefined;
  const from = typeof read.folder === "string" ? read.folder : "";
  const p = knowEmbedded(read); // it may come from another window
  const clip = clipOf(p, p.blocks.map((b) => b.id));
  if (from && from !== folder) inFull(clip.blocks, from);
  return clip;
}

function inFull(blocks: Clip["blocks"], from: string): void {
  for (const b of blocks) {
    if (b.pipeline) inFull(b.pipeline.blocks, from);
    for (const [k, s] of Object.entries(blockKind(b.kind)?.settings.properties ?? {})) {
      const v = b.settings[k];
      if ((s.format === "file" || s.format === "folder") && typeof v === "string" && v.trim() && !/^([a-z]:)?[\\/]/i.test(v)) b.settings[k] = `${from}/${v}`;
    }
  }
}
