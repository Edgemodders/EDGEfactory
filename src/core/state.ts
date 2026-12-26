// What each block has: the result that goes on from it, and whether that result is still what its settings
// and inputs would make. Worked out from the pipeline, the takes kept and the files named; nothing is stored,
// so undoing a change makes the result up to date again. No VS Code, no page and no disk in here.
import { blockKind } from "./blocks";
import { Block, Pipeline, checkPipeline, findBlock, titleOf } from "./pipeline";
import { Look } from "./effects";
import { settingKeys, settingValue } from "./settings";
import { PortType } from "./types";

/** What goes along a wire: words, or a file or folder by its full path. */
export interface Value {
  type: PortType;
  text?: string;
  file?: string;
  /** For an effect made with a picture: the picture, and how it plays. */
  look?: Look & { file: string };
}

/** One result of a block, kept in the results folder. */
export interface Take {
  /** `t` and a number, above every one the block had. */
  id: string;
  block: string;
  kind: string;
  /** The block's key when it was made. */
  key: string;
  outputs: Record<string, Value>;
  /** When it was made (ISO), and in how many seconds. */
  date: string;
  seconds: number;
  /** What it was made with. */
  settings: Record<string, unknown>;
  inputs: Record<string, string[]>;
  service?: string;
  model?: string;
  /** What it cost, in US dollars, worked out from what the service counted. */
  usd?: number;
  /** What the tool that made it said of it. */
  note?: string;
}

export interface World {
  takes(block: string): readonly Take[];
  /** A file or folder as the pipeline names it: its full path, and a stamp that changes when it does; none when it is not there. */
  file(path: string): { full: string; stamp: string } | undefined;
  /** A short hash. */
  hash(text: string): string;
}

export interface BlockState {
  /** Its settings and what comes in, in one short word. */
  key: string;
  /** What goes on, by output port. */
  outputs: Record<string, Value>;
  /** Names what goes on, for the key of the blocks after it. */
  identity: string;
  /** It has something, and that is what its settings and inputs make now. */
  fresh: boolean;
  /** Everything coming in is up to date. */
  inputsFresh: boolean;
  takes: readonly Take[];
  /** The take that goes on; for a Pick, the picked take of the block before it. */
  take?: Take;
  /** For a Pick: the block whose takes it chooses among. */
  picksFrom?: string;
  /** Why it cannot give anything or run, in words. */
  missing?: string;
  /** The block that is so because of: itself, or one before it. */
  cause?: string;
}

/** What a block is doing, or how what it has stands. */
export type Status = "idle" | "waiting" | "running" | "pick" | "done" | "stale" | "failed";

/** How far a run is. */
export interface Progress {
  done: number;
  total: number;
  /** Something runs or is about to. */
  going: boolean;
  /** Nothing runs until the person picks. */
  picking: boolean;
}

/** The kinds with nothing to run: they have what they were given at once. */
export const isInput = (kind: string): boolean => {
  const k = blockKind(kind);
  return !!k?.works && !!k.shows;
};
export const isPick = (kind: string): boolean => kind === "pick";
/** The kinds that make takes. */
export const makesTakes = (kind: string): boolean => {
  const k = blockKind(kind);
  return !!k && k.runner !== "none" && !k.shows && !isPick(kind);
};

/** Every block's state. */
export function evaluate(p: Pipeline, world: World): Map<string, BlockState> {
  const done = new Map<string, BlockState>();
  const wrong = new Map<string, string>();
  for (const x of checkPipeline(p)) if (x.block && !wrong.has(x.block)) wrong.set(x.block, x.text);
  const open = new Set<string>();

  const of = (id: string): BlockState => {
    const had = done.get(id);
    if (had) return had;
    const b = findBlock(p, id)!;
    // A loop is a problem of its own (checkPipeline); here it only must end.
    const s = open.has(id) ? nothing("It is part of a loop") : (open.add(id), work(b));
    open.delete(id);
    if (s.missing) s.cause ??= id;
    done.set(id, s);
    return s;
  };

  const nothing = (missing: string, more: Partial<BlockState> = {}): BlockState => ({
    key: "", outputs: {}, identity: "none", fresh: false, inputsFresh: false, takes: [], missing, ...more,
  });

  const work = (b: Block): BlockState => {
    const kind = blockKind(b.kind);
    if (!kind) return nothing(wrong.get(b.id) ?? "Unknown block");
    if (kind.runner === "none") return nothing("");
    if (isInput(b.kind)) return given(b);

    const sources = kind.inputs.map((port) => ({
      port,
      from: p.wires.filter((w) => w.to.block === b.id && w.to.port === port.id && findBlock(p, w.from.block)).map((w) => ({ w, s: of(w.from.block) })),
    }));
    let missing = wrong.get(b.id);
    let cause: string | undefined;
    for (const { port, from } of sources) {
      if (missing) break;
      if (!from.length && !port.optional) missing = `"${port.title}" needs a wire`;
      const bare = from.find((x) => x.s.missing);
      if (!missing && bare) {
        const before = bare.w.from.block;
        cause = bare.s.cause;
        missing = cause === before ? `${titleOf(findBlock(p, before)!)}: ${bare.s.missing}` : bare.s.missing;
      }
    }
    const inputsFresh = !missing && sources.every(({ from }) => from.every(({ s }) => s.fresh));

    if (isPick(b.kind)) {
      const w = sources[0].from[0];
      if (!w || missing) return nothing(missing ?? "", { cause });
      const before = w.w.from.block;
      const through = (outputs: Record<string, Value>, more: Partial<BlockState>): BlockState => ({
        key: w.s.key, outputs, identity: w.s.identity, fresh: false, inputsFresh: w.s.inputsFresh, takes: [], ...more,
      });
      const value = (from: Record<string, Value>): Record<string, Value> => (from[w.w.from.port] ? { out: from[w.w.from.port] } : {});
      // Nothing to choose among: what comes in goes on.
      if (!makesTakes(findBlock(p, before)!.kind)) return through(value(w.s.outputs), { fresh: w.s.fresh });
      const take = w.s.takes.find((t) => `${before}/${t.id}` === b.take);
      return through(take ? value(take.outputs) : {}, {
        takes: w.s.takes, take, picksFrom: before, identity: take ? `${before}/${take.id}` : "none", fresh: !!take && w.s.inputsFresh && b.takeKey === w.s.key,
      });
    }

    const settings = settingKeys(kind.settings, b.settings).filter((k) => !kind.settings.properties[k].runOnly).map((k) => [k, settingValue(kind.settings, b.settings, k)]);
    const key = world.hash(JSON.stringify([b.kind, ...(kind.version ? [kind.version] : []), settings, sources.map(({ port, from }) => [port.id, from.map(({ w, s }) => [w.from.port, s.identity === "none" ? `none:${s.key}` : s.identity])])]));
    const takes = world.takes(b.id).filter((t) => t.kind === b.kind);
    const picked = b.take ? takes.find((t) => t.id === b.take) : undefined;
    const take = picked ?? takes[takes.length - 1];
    return {
      key, takes, take, missing, cause, inputsFresh,
      outputs: take?.outputs ?? {},
      identity: take ? `${b.id}/${take.id}` : "none",
      fresh: !!take && inputsFresh && (picked ? b.takeKey : take.key) === key,
    };
  };

  /** What a block of words, a file or a folder gives. */
  const given = (b: Block): BlockState => {
    const kind = blockKind(b.kind)!;
    const setting = kind.settings.properties[kind.shows!];
    const text = String(settingValue(kind.settings, b.settings, kind.shows!) ?? "").trim();
    const port = kind.outputs[0];
    const type = port.type as PortType;
    const has = (value: Value, identity: string): BlockState => ({ key: identity, outputs: { [port.id]: value }, identity, fresh: true, inputsFresh: true, takes: [] });
    if (wrong.has(b.id)) return nothing(wrong.get(b.id)!);
    if (setting.format !== "file" && setting.format !== "folder") return text ? has({ type, text }, `text:${world.hash(text)}`) : nothing("It is empty. Write some text in it");
    if (!text) return nothing(setting.format === "file" ? "No file is chosen. Choose one in its settings" : "No folder is chosen. Choose one in its settings");
    const f = world.file(text);
    return f ? has({ type, file: f.full }, `file:${world.hash(`${f.full}|${f.stamp}`)}`) : nothing(`"${text}" is not there`);
  };

  for (const b of p.blocks) of(b.id);
  return done;
}
