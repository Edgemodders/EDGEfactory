// Every change to a pipeline, as data. The page sends these and the extension applies them to the file;
// F5's factory_edit takes the same ones, so a person and an assistant change a pipeline the same way.
// A batch is made whole or not at all: applyOps never changes the pipeline it is given.
import { blockKind } from "./blocks";
import { pickInside } from "./pipes";
import { settingOf, valueProblem } from "./settings";
import { Block, End, Pipeline, Wire, findBlock, nextId, sameEnd, sameWire, snap, titleOf, wireProblem } from "./pipeline";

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

/** The changes that copy blocks, the wires between them included, and the copies' ids. */
export function duplicateOps(p: Pipeline, ids: readonly string[], after = 0, by = 32): { ops: Op[]; ids: string[] } {
  let last = after;
  const copies = new Map<string, string>();
  const ops: Op[] = [];
  for (const b of p.blocks.filter((x) => ids.includes(x.id) && blockKind(x.kind))) {
    const id = nextId(p, last);
    last = Number(id.slice(1));
    copies.set(b.id, id);
    ops.push({ op: "add", id, kind: b.kind, x: b.x + by, y: b.y + by, settings: structuredClone(b.settings) });
  }
  let made = applyOps(p, ops);
  for (const w of p.wires) {
    const [from, to] = [copies.get(w.from.block), copies.get(w.to.block)];
    if (!from || !to) continue;
    const wire = { from: { block: from, port: w.from.port }, to: { block: to, port: w.to.port } };
    if (wireProblem(made, wire.from, wire.to)) continue; // a wire that was wrong already is not copied
    const op: Op = { op: "connect", ...wire };
    made = applyOps(made, [op]);
    ops.push(op);
  }
  return { ops, ids: [...copies.values()] };
}
