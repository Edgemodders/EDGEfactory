// A pipeline as an assistant reads it, and an assistant's request as the changes a person makes (ops.ts). A wire is
// "b1.text -> b2.prompt". New blocks may be named for the length of a request ("words"), and those with no place are
// laid out by their wires. No VS Code in here.
import { BlockKind, blockKind } from "./blocks";
import { pipelineAt } from "./embedded";
import { Op, applyOps, connectOps } from "./ops";
import { Block, End, GRID, Pipeline, checkPipeline, findBlock, inputPort, outputPort, snap, titleOf } from "./pipeline";
import { settingOf } from "./settings";

export interface Request {
  /** The way to an embedded pipeline, by the ids of the blocks on it; none: the pipeline itself. */
  inside?: string[];
  remove?: string[];
  disconnect?: string[];
  add?: { as?: string; kind: string; settings?: Record<string, unknown>; x?: number; y?: number }[];
  /** A value of null: back to the block's own. */
  set?: { block: string; settings: Record<string, unknown> }[];
  connect?: string[];
  order?: { into: string; from: string[] }[];
  move?: { block: string; x: number; y: number }[];
}

export interface Planned {
  ops: Op[];
  /** The ids of the blocks added, by the name the request gave each, else by their kind. */
  added: { as: string; id: string }[];
}

/** A block's width on the paper, and what is left between two. */
const [WIDTH, GAP] = [240, 80];
const STEP = WIDTH + GAP;

// ---- reading

const endText = (e: End) => `${e.block}.${e.port}`;
const wireText = (w: { from: End; to: End }) => `${endText(w.from)} -> ${endText(w.to)}`;

/** The inputs a block cannot do without that have no wire. */
const unwired = (p: Pipeline, b: Block, kind: BlockKind | undefined) =>
  (kind?.inputs ?? []).filter((i) => !i.optional && !p.wires.some((w) => w.to.block === b.id && w.to.port === i.id)).map((i) => i.id);

/** What an assistant is told of a pipeline. `more` is what is known of a block besides: its state and its results. */
export function described(p: Pipeline, more: (b: Block) => Record<string, unknown> = () => ({})): Record<string, unknown> {
  const problems = checkPipeline(p);
  const loose = problems.filter((x) => x.block === undefined).map((x) => x.text);
  return {
    blocks: p.blocks.map((b) => {
      const kind = blockKind(b.kind);
      const wrong = problems.filter((x) => x.block === b.id).map((x) => x.text);
      const needs = unwired(p, b, kind);
      return {
        id: b.id, kind: b.kind, title: titleOf(b), at: [b.x, b.y],
        ...(Object.keys(b.settings).length ? { settings: b.settings } : {}),
        ...(needs.length ? { notWired: needs } : {}),
        ...(wrong.length ? { problems: wrong } : {}),
        ...more(b),
        ...(b.pipeline ? { holds: described(b.pipeline) } : {}),
      };
    }),
    wires: p.wires.map(wireText),
    ...(loose.length ? { problems: loose } : {}),
  };
}

// ---- changing

/**
 * The changes a request asks for, in one batch that is made whole or not at all; an error says what cannot be done.
 * `whole` is the file's pipeline, `highest` the highest number a block's id ever had, and `file` how a file or
 * folder is written in a setting.
 */
export function plan(whole: Pipeline, r: Request, highest = 0, file: (path: string) => string = (f) => f): Planned {
  const p = pipelineAt(whole, r.inside ?? []);
  if (!p) throw new Error(`There is no embedded pipeline at ${(r.inside ?? []).join(" > ")}`);
  let now = p;
  const ops: Op[] = [];
  const make = (more: Op[], what: string) => {
    try {
      now = applyOps(now, more);
    } catch (err) {
      throw new Error(`${what}: ${(err as Error).message}. Nothing was changed`);
    }
    ops.push(...more);
  };

  const names = new Map<string, string>();
  const idOf = (name: string) => names.get(name) ?? name;
  const end = (text: string): End => {
    const dot = text.indexOf(".");
    if (dot < 1 || dot === text.length - 1) throw new Error(`"${text}" is not a block and its port, such as b1.text. Nothing was changed`);
    return { block: idOf(text.slice(0, dot).trim()), port: text.slice(dot + 1).trim() };
  };
  const wire = (text: string): { from: End; to: End } => {
    const [from, to, ...more] = text.split("->").map((s) => s.trim());
    if (!from || !to || more.length) throw new Error(`"${text}" is not a wire, such as "b1.text -> b2.prompt". Nothing was changed`);
    return { from: end(from), to: end(to) };
  };
  /** The ports there are, for one that is not. */
  const ports = ({ from, to }: { from: End; to: End }): string => {
    const [a, b] = [from, to].map((e) => blockKind(findBlock(now, e.block)?.kind ?? ""));
    const list = (k: BlockKind, side: "outputs" | "inputs") => `. The ${side} of ${k.title}: ${k[side].map((x) => x.id).join(", ") || "none"}`;
    return a && !outputPort(a, from.port) ? list(a, "outputs") : b && !inputPort(b, to.port) ? list(b, "inputs") : "";
  };
  const set = (id: string, given: Record<string, unknown>) => {
    const kind = blockKind(findBlock(now, id)?.kind ?? "");
    for (const [key, value] of Object.entries(given)) {
      const s = kind && settingOf(kind.settings, key);
      if (kind && !s) throw new Error(`"${key}" is not a setting of ${kind.title}. Its settings: ${Object.keys(kind.settings.properties).join(", ") || "none"}. Nothing was changed`);
      // Live plays each new effect in the game by itself, with no question: the person's to turn on.
      if (kind?.kind === "edgefx-play" && key === "live" && value === true) throw new Error("Live has each new effect played in the game by itself: only the person can turn it on, in the block's settings. Nothing was changed");
      const said = (s?.format === "file" || s?.format === "folder") && typeof value === "string" && value.trim() ? file(value.trim()) : value;
      make([{ op: "set", id, key, ...(said === null ? {} : { value: said }) }], `Setting ${key} of ${id}`);
    }
  };

  if (r.remove?.length) make([{ op: "remove", ids: [...new Set(r.remove)] }], "Removing blocks");
  for (const text of r.disconnect ?? []) make([{ op: "disconnect", ...wire(text) }], `Taking off ${text}`);

  const placed = new Set<string>();
  const adds: Extract<Op, { op: "add" }>[] = [];
  let number = Math.max(highest, ...idNumbers(whole));
  for (const a of r.add ?? []) {
    const id = `b${++number}`;
    if (a.as !== undefined) {
      if (!/^[\w-]+$/.test(a.as)) throw new Error(`"${a.as}" cannot name a block: use letters, digits, - and _. Nothing was changed`);
      if (names.has(a.as) || findBlock(whole, a.as)) throw new Error(`Two blocks would be called "${a.as}". Nothing was changed`);
      names.set(a.as, id);
    }
    const kind = blockKind(a.kind);
    if (!kind) throw new Error(`There is no block kind "${a.kind}": factory_blocks lists them. Nothing was changed`);
    if (kind.problem) throw new Error(`${kind.title}: ${kind.problem}. Nothing was changed`);
    if (a.x !== undefined && a.y !== undefined) placed.add(id);
    const op: Op = { op: "add", kind: a.kind, id, x: a.x ?? 0, y: a.y ?? 0 };
    adds.push(op);
    make([op], `Adding ${a.kind}`);
    set(id, a.settings ?? {});
  }
  for (const s of r.set ?? []) {
    if (!findBlock(now, idOf(s.block))) throw new Error(`There is no block "${s.block}". Nothing was changed`);
    set(idOf(s.block), s.settings);
  }
  for (const text of r.connect ?? []) {
    const w = wire(text);
    try {
      make(connectOps(now, w.from, w.to).ops, `Connecting ${text}`);
    } catch (err) {
      const more = ports(w);
      throw more ? new Error((err as Error).message.replace(/\. Nothing was changed$/, `${more}. Nothing was changed`)) : err;
    }
  }
  for (const o of r.order ?? []) make([{ op: "order", to: end(o.into), from: o.from.map(end) }], `Ordering ${o.into}`);
  if (r.move?.length) make([{ op: "move", moves: r.move.map((m) => ({ id: idOf(m.block), x: m.x, y: m.y })) }], "Moving blocks");

  const moved = new Set((r.move ?? []).map((m) => idOf(m.block)));
  const places = layOut(now, adds.map((a) => a.id!).filter((id) => !placed.has(id) && !moved.has(id)));
  for (const a of adds) Object.assign(a, places.get(a.id!));
  const aside = [...places].filter(([id]) => !adds.some((a) => a.id === id)).map(([id, at]) => ({ id, ...at }));
  if (aside.length) ops.push({ op: "move", moves: aside });
  return { ops, added: adds.map((a) => ({ as: [...names].find(([, id]) => id === a.id)?.[0] ?? a.kind, id: a.id! })) };
}

const idNumbers = (p: Pipeline): number[] => p.blocks.flatMap((b) => [Number(/^b(\d{1,9})$/.exec(b.id)?.[1] ?? 0), ...(b.pipeline ? idNumbers(b.pipeline) : [])]);

/** About how high a block is once it has its result: a picture as wide as the block, or a few lines. */
function heightOf(b: Block): number {
  const kind = blockKind(b.kind);
  const rows = Math.max(kind?.inputs.length ?? 0, kind?.outputs.length ?? 0);
  const small = ["text", "note", "project"].includes(b.kind);
  return 32 + rows * 24 + (small ? 130 : 330);
}

/**
 * Places for new blocks: in columns, left to right in the order of their wires, each near what feeds it, and on
 * nothing that is there. New blocks with no wire to those there go below them. For new ones between two that are
 * there, everything from the second on is moved to the right, and is in the answer too.
 */
export function layOut(p: Pipeline, ids: readonly string[]): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>();
  if (!ids.length) return out;
  const fresh = new Set(ids);
  let there = p.blocks.filter((b) => !fresh.has(b.id));
  const feeders = (id: string) => p.wires.filter((w) => w.to.block === id).map((w) => w.from.block);
  const takers = (id: string) => p.wires.filter((w) => w.from.block === id).map((w) => w.to.block);

  // The column of each: after everything that feeds it, and for one that nothing feeds, just before what it feeds.
  const column = new Map<string, number>();
  const columnOf = (id: string, on: ReadonlySet<string> = new Set()): number => {
    if (column.has(id) || on.has(id)) return column.get(id) ?? 0;
    const c = Math.max(-1, ...feeders(id).filter((f) => fresh.has(f)).map((f) => columnOf(f, new Set([...on, id])))) + 1;
    column.set(id, c);
    return c;
  };
  for (const id of ids) columnOf(id);
  for (const id of ids) {
    if (feeders(id).length) continue;
    const next = takers(id).filter((t) => fresh.has(t)).map((t) => column.get(t)!);
    if (next.length) column.set(id, Math.max(0, Math.min(...next) - 1));
  }

  const old = (id: string) => there.find((b) => b.id === id);
  const after = ids.flatMap((id) => feeders(id).flatMap((f) => old(f) ?? []).map((f) => f.x + STEP - column.get(id)! * STEP));
  const before = ids.flatMap((id) => takers(id).flatMap((t) => old(t) ?? []).map((t) => t.x - STEP - column.get(id)! * STEP));
  const left = after.length ? Math.max(...after) : before.length ? Math.min(...before) : there.length ? Math.min(...there.map((b) => b.x)) : 0;
  const top = there.length ? Math.max(...there.map((b) => b.y + heightOf(b))) + GAP : 0;

  const feed = ids.flatMap((id) => feeders(id).flatMap((f) => old(f) ?? []));
  const take = ids.flatMap((id) => takers(id).flatMap((t) => old(t) ?? []).map((t) => ({ x: t.x, short: left + (column.get(id)! + 1) * STEP - t.x })));
  const [second, short] = [Math.min(...take.map((t) => t.x)), snap(Math.max(0, ...take.map((t) => t.short)))];
  if (feed.length && short > 0 && Math.max(...feed.map((f) => f.x)) < second) {
    there = there.map((b) => (b.x >= second ? { ...b, x: b.x + short } : b));
    for (const b of there) if (b.x >= second + short) out.set(b.id, { x: b.x, y: b.y });
  }

  const taken = there.map((b) => ({ x: b.x, y: b.y, h: heightOf(b) }));
  const placeOf = (id: string) => old(id) ?? out.get(id);
  const order = [...ids].sort((a, b) => column.get(a)! - column.get(b)!);
  for (const id of order) {
    const x = snap(left + column.get(id)! * STEP);
    const near = [...feeders(id), ...takers(id)].flatMap((n) => placeOf(n) ?? []);
    // As high as the highest it is wired to, so that a row of blocks is a straight one.
    let y = near.length ? Math.min(...near.map((n) => n.y)) : after.length || before.length ? Math.min(...there.map((b) => b.y)) : top;
    const h = heightOf(findBlock(p, id)!);
    for (let hit; (hit = taken.find((t) => t.x < x + WIDTH + GRID && x < t.x + WIDTH + GRID && t.y < y + h + GRID && y < t.y + t.h + GRID)); ) y = hit.y + hit.h + 2 * GRID;
    const at = { x, y: Math.ceil(y / GRID) * GRID };
    out.set(id, at);
    taken.push({ ...at, h });
  }
  return out;
}
