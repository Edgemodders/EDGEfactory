// A pipeline: the file's format (1), reading and writing it, and the checks (docs/build-plan.md, "The
// pipeline file"). What a file breaks is told in words and shown on the canvas; only a file whose blocks
// cannot be told apart, or that is not a pipeline at all, does not open.
import { BlockKind, InputPort, OutputPort, PIPELINE_PREFIX, blockKind } from "./blocks";
import { Settings, settingOf, valueProblem } from "./settings";
import { WireType, fits, isPicture, typeName, typeNames } from "./types";

export const FORMAT = 1;
export const FILE_ENDING = ".factory.json";
/** Pixels of the paper per grid square; blocks stand on its multiples. */
export const GRID = 16;

export interface Block {
  id: string;
  kind: string;
  x: number;
  y: number;
  settings: Settings;
  /** The result picked by hand; none: the newest. For a Pick block, the block before it and its take: `b2/t3`. */
  take?: string;
  /** What the block's settings and inputs were when it was picked (state.ts): after a change, the pick is out of date. */
  takeKey?: string;
  /** An embedded pipeline's block: the pipeline in it (embedded.ts). */
  pipeline?: Pipeline;
  /** What a later version wrote is kept as it is. */
  [more: string]: unknown;
}

export interface End {
  block: string;
  port: string;
}

export interface Wire {
  from: End;
  to: End;
  [more: string]: unknown;
}

export interface View {
  x: number;
  y: number;
  zoom: number;
}

export interface Pipeline {
  format: number;
  name: string;
  blocks: Block[];
  wires: Wire[];
  /** Where a pipeline opens the first time; after that each PC keeps its own view, out of the file. */
  view?: View;
  [more: string]: unknown;
}

export interface Problem {
  text: string;
  /** The block it shows on. */
  block?: string;
  /** Its place in `wires`, for a wire. */
  wire?: number;
  /** The setting it is about. */
  setting?: string;
}

export function newPipeline(name: string): Pipeline {
  return { format: FORMAT, name, blocks: [], wires: [] };
}

export const snap = (v: number): number => Math.round(v / GRID) * GRID || 0;

/** A file's path with the pipeline's ending, once: a dialog may have left it out, cut it short or put it on twice. */
export function withEnding(file: string): string {
  return file.replace(/((\.factory)?\.json|\.factory)+$/i, "") + FILE_ENDING;
}

// ---- reading and writing

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object" && !Array.isArray(v);
const isEnd = (v: unknown): v is End => isObject(v) && typeof v.block === "string" && typeof v.port === "string";

/** Reads a file's text. An empty file is a new pipeline. */
export function parsePipeline(text: string, name = "Pipeline"): { pipeline?: Pipeline; error?: string } {
  if (!text.replace(/^\uFEFF/, "").trim()) return { pipeline: newPipeline(name) };
  let raw: unknown;
  try {
    raw = JSON.parse(text.replace(/^\uFEFF/, ""));
  } catch (err) {
    return { error: `The file is not valid JSON: ${(err as Error).message}` };
  }
  const bad = (error: string) => ({ error });
  if (!isObject(raw)) return bad("The file does not hold a pipeline");
  if (typeof raw.format !== "number") return bad(`The file has no "format" number, so it is not a pipeline`);
  if (raw.format !== FORMAT) return bad(`The file is in format ${raw.format}, and this EDGEfactory reads format ${FORMAT}`);
  if (raw.name !== undefined && typeof raw.name !== "string") return bad(`"name" is not text`);
  const parts = readParts(raw, new Set());
  if ("error" in parts) return bad(parts.error);
  const v = raw.view;
  if (v !== undefined && !(isObject(v) && [v.x, v.y, v.zoom].every(Number.isFinite) && (v.zoom as number) > 0)) return bad(`"view" needs the numbers "x", "y" and "zoom"`);
  return { pipeline: { ...raw, format: FORMAT, name: raw.name ?? name, ...parts } as Pipeline };
}

/** The blocks and wires of a pipeline in the file, or of one embedded in it; `ids` are those seen so far in the file. */
function readParts(raw: Record<string, unknown>, ids: Set<string>): { blocks: Block[]; wires: Wire[] } | { error: string } {
  const bad = (error: string) => ({ error });
  const [blocksIn, wiresIn] = [raw.blocks ?? [], raw.wires ?? []];
  if (!Array.isArray(blocksIn)) return bad(`"blocks" is not a list`);
  if (!Array.isArray(wiresIn)) return bad(`"wires" is not a list`);

  const blocks: Block[] = [];
  for (const [i, b] of blocksIn.entries()) {
    const at = `Block ${i + 1} in the file`;
    if (!isObject(b)) return bad(`${at} is not an object`);
    if (typeof b.id !== "string" || !b.id) return bad(`${at} has no "id"`);
    if (ids.has(b.id)) return bad(`Two blocks have the id "${b.id}", so its wires could be either's`);
    ids.add(b.id);
    if (typeof b.kind !== "string" || !b.kind) return bad(`Block "${b.id}" has no "kind"`);
    const [x, y] = [b.x ?? 0, b.y ?? 0];
    if (!Number.isFinite(x) || !Number.isFinite(y)) return bad(`Block "${b.id}": "x" and "y" must be numbers`);
    if (b.settings !== undefined && !isObject(b.settings)) return bad(`Block "${b.id}": "settings" is not an object`);
    for (const k of ["take", "takeKey"]) if (b[k] !== undefined && typeof b[k] !== "string") return bad(`Block "${b.id}": "${k}" is not text`);
    const block: Block = { ...b, id: b.id, kind: b.kind, x: x as number, y: y as number, settings: (b.settings as Settings) ?? {}, pipeline: undefined };
    delete block.pipeline;
    if (b.pipeline !== undefined) {
      if (!isObject(b.pipeline)) return bad(`Block "${b.id}": "pipeline" is not an object`);
      const parts = readParts(b.pipeline, ids);
      if ("error" in parts) return bad(`In block "${b.id}": ${parts.error}`);
      block.pipeline = { ...b.pipeline, format: FORMAT, name: "", ...parts };
    }
    blocks.push(block);
  }
  const wires: Wire[] = [];
  for (const [i, w] of wiresIn.entries()) {
    if (!isObject(w) || !isEnd(w.from) || !isEnd(w.to)) return bad(`Wire ${i + 1} in the file needs "from" and "to", each with a "block" and a "port"`);
    wires.push({ ...w, from: w.from, to: w.to });
  }
  return { blocks, wires };
}

/** The object with these keys first, in this order, and whatever else it has after them. */
function ordered(o: Record<string, unknown>, keys: string[]): Record<string, unknown> {
  const known = keys.filter((k) => o[k] !== undefined).map((k) => [k, o[k]] as const);
  return Object.fromEntries([...known, ...Object.entries(o).filter(([k]) => !keys.includes(k))]);
}

/** The file's text: two spaces, a fixed order of keys, LF, and a newline at the end. */
export function serializePipeline(p: Pipeline): string {
  return `${JSON.stringify(written(p), null, 2)}\n`;
}

function written(p: Pipeline): Record<string, unknown> {
  const end = (e: End) => ordered({ ...e }, ["block", "port"]);
  // An embedded one's format is the file's, and its name is its block's setting.
  const inner = ({ format: _f, name: _n, ...rest }: Record<string, unknown>) => rest;
  return ordered({
    ...p,
    blocks: p.blocks.map((b) => ordered({ ...b, ...(b.pipeline ? { pipeline: inner(written(b.pipeline)) } : {}) }, ["id", "kind", "x", "y", "settings", "take", "takeKey", "pipeline"])),
    wires: p.wires.map((w) => ordered({ ...w, from: end(w.from), to: end(w.to) }, ["from", "to"])),
  }, ["format", "name", "blocks", "wires", "view"]);
}

/** Every block's id in the file, those in embedded pipelines too. */
export const idsIn = (p: Pipeline): string[] => p.blocks.flatMap((b) => [b.id, ...(b.pipeline ? idsIn(b.pipeline) : [])]);

/** An id no block has: `b` and a number above every one in use and above `after`, the highest used before. */
export function nextId(p: Pipeline, after = 0): string {
  return `b${Math.max(after, highestId(p)) + 1}`;
}

export function highestId(p: Pipeline): number {
  return idsIn(p).reduce((n, id) => Math.max(n, Number(/^b(\d{1,9})$/.exec(id)?.[1] ?? 0)), 0);
}

// ---- ports and wires

export const findBlock = (p: Pipeline, id: string): Block | undefined => p.blocks.find((b) => b.id === id);
export const sameEnd = (a: End, b: End): boolean => a.block === b.block && a.port === b.port;
export const sameWire = (a: Wire, b: Wire): boolean => sameEnd(a.from, b.from) && sameEnd(a.to, b.to);

export function inputPort(kind: BlockKind | undefined, id: string): InputPort | undefined {
  return kind?.inputs.find((i) => i.id === id);
}

export function outputPort(kind: BlockKind | undefined, id: string): OutputPort | undefined {
  return kind?.outputs.find((o) => o.id === id);
}

export function titleOf(b: Block): string {
  const title = blockKind(b.kind)?.title ?? b.kind;
  // One inside a pipeline block says whose it is (pipes.ts, flatten).
  return typeof b.within === "string" ? `${b.within}: ${title}` : title;
}

/** The type that comes out of a port: its own, or what goes into the input it follows. */
export function outputType(p: Pipeline, end: End, seen: ReadonlySet<string> = new Set()): WireType {
  const block = findBlock(p, end.block);
  const kind = block && blockKind(block.kind);
  const port = outputPort(kind, end.port);
  if (!port) return "any";
  const key = `${end.block}\n${end.port}`;
  if (!port.follows || seen.has(key)) return port.type;
  const into = p.wires.filter((w) => w.to.block === end.block && w.to.port === port.follows);
  if (!into.length) return port.type;
  const types = [...new Set(into.map((w) => outputType(p, w.from, new Set([...seen, key]))))];
  // Pictures of several kinds are pictures; else what comes out is known once it is there.
  const from = types.length === 1 ? types[0] : types.every(isPicture) ? "image" : "any";
  const accepts = inputPort(kind, port.follows)?.accepts ?? [];
  return from !== "any" && fits(from, accepts) ? from : port.type;
}

/** The places in `wires` of the wires that lie on a loop. */
function loopWires(p: Pipeline): Set<number> {
  const next = new Map<string, string[]>();
  for (const w of p.wires) next.set(w.from.block, [...(next.get(w.from.block) ?? []), w.to.block]);
  const reaches = (from: string, to: string): boolean => {
    const seen = new Set<string>();
    const todo = [from];
    while (todo.length) {
      const at = todo.pop()!;
      if (at === to) return true;
      if (seen.has(at)) continue;
      seen.add(at);
      todo.push(...(next.get(at) ?? []));
    }
    return false;
  };
  return new Set(p.wires.flatMap((w, i) => (reaches(w.to.block, w.from.block) ? [i] : [])));
}

/** Everything the pipeline breaks. An input with no wire yet is not a problem: the pipeline is still being made. */
export function checkPipeline(p: Pipeline): Problem[] {
  const out: Problem[] = [];
  for (const b of p.blocks) {
    const kind = blockKind(b.kind);
    if (!kind) {
      out.push({ block: b.id, text: b.kind.startsWith(PIPELINE_PREFIX) ? "The pipeline it uses is not known yet" : `This EDGEfactory has no block "${b.kind}"` });
      continue;
    }
    if (kind.problem) {
      out.push({ block: b.id, text: kind.problem });
      continue;
    }
    for (const [key, value] of Object.entries(b.settings)) {
      const s = settingOf(kind.settings, key);
      const wrong = s ? valueProblem(s, value) : undefined;
      if (!s) out.push({ block: b.id, setting: key, text: `"${key}" is not a setting of ${kind.title}` });
      else if (wrong) out.push({ block: b.id, setting: key, text: `${s.title} ${wrong}` });
    }
    const [first, ...more] = b.pipeline ? checkPipeline(b.pipeline) : [];
    if (first) {
      const at = first.block === undefined ? undefined : findBlock(b.pipeline!, first.block);
      out.push({ block: b.id, text: `Inside it, ${at && !first.text.startsWith(titleOf(at)) ? `${titleOf(at)}: ` : ""}${first.text}${more.length ? `, and ${more.length} more` : ""}` });
    }
  }
  const loops = loopWires(p);
  const taken: Wire[] = [];
  for (const [i, w] of p.wires.entries()) {
    const [from, to] = [findBlock(p, w.from.block), findBlock(p, w.to.block)];
    const problem = (text: string) => out.push({ wire: i, block: to?.id ?? from?.id, text });
    if (!from || !to) {
      problem(`A wire goes ${from ? "to" : "from"} a block that is not there ("${from ? w.to.block : w.from.block}")`);
      continue;
    }
    const [fromKind, toKind] = [blockKind(from.kind), blockKind(to.kind)];
    const [output, input] = [outputPort(fromKind, w.from.port), inputPort(toKind, w.to.port)];
    if (fromKind && !output) problem(`${fromKind.title} has no output "${w.from.port}"`);
    if (toKind && !input) problem(`${toKind.title} has no input "${w.to.port}"`);
    if (taken.some((t) => sameWire(t, w))) problem(`The same wire is there twice`);
    else if (input && !input.list && taken.some((t) => sameEnd(t.to, w.to))) problem(`"${input.title}" takes one wire`);
    taken.push(w);
    if (loops.has(i)) problem(`This wire is part of a loop: a block would wait for itself`);
    if (output && input) {
      const type = outputType(p, w.from);
      if (!fits(type, input.accepts)) problem(misfit(type, input, toKind!));
    }
  }
  return out;
}

function misfit(type: WireType, input: InputPort, kind: BlockKind): string {
  const tip = type === "text" && input.accepts.includes("sheet") ? ". Put an EDGEfx: Effect picture block between them"
    : type === "text" && input.accepts.includes("design") ? ". Put an EDGEfx: Effect design block between them, and write the motion in the block itself"
    : type === "image" && input.accepts.includes("views") ? ". Put an Image to views block between them"
    : type === "text" && input.accepts.includes("image") ? ". Put a Text to image block between them" : "";
  return `${kind.title} takes ${typeNames(input.accepts)} at "${input.title}", not ${typeName(type)}${tip}`;
}

/** Why a wire cannot be added, in words; undefined when it can. The other wires it would break count too. */
export function wireProblem(p: Pipeline, from: End, to: End): string | undefined {
  if (from.block === to.block) return "A block cannot feed itself";
  const wire: Wire = { from: { ...from }, to: { ...to } };
  const count = (list: Problem[]) => {
    const m = new Map<string, number>();
    for (const x of list) if (x.wire !== undefined) m.set(`${x.wire}\n${x.text}`, 1);
    return m;
  };
  const before = count(checkPipeline(p));
  const after = checkPipeline({ ...p, wires: [...p.wires, wire] }).filter((x) => x.wire !== undefined && !before.has(`${x.wire}\n${x.text}`));
  return (after.find((x) => x.wire === p.wires.length) ?? after[0])?.text;
}
