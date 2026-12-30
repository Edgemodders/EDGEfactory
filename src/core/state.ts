// What each block has: the result that goes on from it, and whether that result is still what its settings
// and inputs would make. Worked out from the pipeline, the takes kept and the files named; nothing is stored,
// so undoing a change makes the result up to date again. No VS Code, no page and no disk in here.
import { blockKind } from "./blocks";
import { Block, Pipeline, Wire, checkPipeline, findBlock, titleOf } from "./pipeline";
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
  /** For a 3D model: a picture of it, to show. */
  picture?: string;
  /** For what is made of a model: a GLB of it, to look at. */
  view?: string;
  /** The plan it was made on, or what it was made of (Take.plan). Whatever comes of it has it too. */
  plan?: "paid" | "free";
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
  /** What it cost in the service's own credits. */
  credits?: number;
  /** The plan it was made on, where that decides whose it is: on a free one it is the service's. */
  plan?: "paid" | "free";
  /** What the tool that made it said of it. */
  note?: string;
  /** The projects it was made from, by folder, each with its stamp then (run/trees.ts). */
  from?: Record<string, string>;
}

export interface World {
  takes(block: string): readonly Take[];
  /** A file or folder as the pipeline names it: its full path, and a stamp that changes when it does; none when it is not there. */
  file(path: string): { full: string; stamp: string } | undefined;
  /** A short hash. */
  hash(text: string): string;
  /** A project's stamp now, which changes when what is packed of it does; none while that is not known. */
  project?(folder: string): string | undefined;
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
  /** For a Pick or a Judge: the blocks whose takes it chooses among. */
  picksFrom?: string[];
  /** For a Judge: what it chooses among, numbered from 1 in this order, each as `b2/t3`. */
  among?: { name: string; value: Value }[];
  /** For a Judge: what the model chose, and why. It holds for what comes in now unless `old`. */
  verdict?: { name: string; why: string; old?: boolean };
  /** For a Judge: the person chose, not the model. */
  byHand?: boolean;
  yesNo?: true;
  /** For a Yes or No: how it stands. `answer` is the way taken, the person's or the model's; without one and `unsure`, the person is to say. */
  asked?: { answer?: Way; unsure?: boolean; model?: string; why: string; old?: boolean; byHand?: boolean };
  /** The flow does not come here: a Yes or No before it sent it the other way. It has nothing to do. */
  skipped?: { by: string; said: Way };
  /** For a block that runs: what comes in, in order, each with its name for the record. What a Yes or No lets through comes as if wired straight. */
  feeds?: { port: string; from: string; value: Value; used: string }[];
  /** Why it cannot give anything or run, in words. */
  missing?: string;
  /** The block that is so because of: itself, or one before it. */
  cause?: string;
}

/** What a block is doing, or how what it has stands. */
export type Status = "idle" | "waiting" | "running" | "pick" | "done" | "stale" | "failed" | "skipped";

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
export const isJudge = (kind: string): boolean => kind === "judge";
export const isYesNo = (kind: string): boolean => kind === "yes-or-no";
/** Its ways out, which are its ports. */
export type Way = "yes" | "no";
export const isWay = (x: unknown): x is Way => x === "yes" || x === "no";
/** The most results a Judge looks at, unless more blocks than that are wired in: then one of each. */
export const JUDGED = 12;
/** How many results of one block a Judge takes, of so many blocks wired in. */
export const judgedOfEach = (blocks: number): number => Math.max(1, Math.floor(JUDGED / blocks));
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

  interface Fed { w: Wire; s: BlockState; through?: boolean; skipped?: BlockState["skipped"] }
  /** What a wire brings. From a Yes or No that is what goes into it, on the way it said, and on the other nothing. */
  const brings = (w: Wire): Fed[] => {
    const s = of(w.from.block);
    if (s.skipped) return [{ w, s, skipped: s.skipped }];
    if (!isYesNo(findBlock(p, w.from.block)!.kind) || !s.fresh) return [{ w, s }];
    const answer = s.asked!.answer!;
    if (w.from.port !== answer) return [{ w, s, skipped: { by: w.from.block, said: answer } }];
    return p.wires.filter((x) => x.to.block === w.from.block).flatMap(brings).filter((x) => !x.skipped).map((x) => ({ ...x, through: true }));
  };
  const feedsOf = (sources: { port: { id: string }; from: Fed[] }[]): BlockState["feeds"] => sources.flatMap(({ port, from }) => from.flatMap(({ w, s }) => {
    const value = s.outputs[w.from.port];
    return value ? [{ port: port.id, from: w.from.block, value, used: value.text ?? (s.take ? s.identity : value.file ?? "") }] : [];
  }));

  const work = (b: Block): BlockState => {
    const kind = blockKind(b.kind);
    if (!kind) return nothing(wrong.get(b.id) ?? "Unknown block");
    if (kind.runner === "none") return nothing("");
    if (isInput(b.kind)) return given(b);

    const wired = kind.inputs.map((port) => ({ port, all: p.wires.filter((w) => w.to.block === b.id && w.to.port === port.id && findBlock(p, w.from.block)).flatMap(brings) }));
    const sources = wired.map(({ port, all }) => ({ port, from: all.filter((x) => !x.skipped) }));
    let missing = wrong.get(b.id);
    let cause: string | undefined;
    // Nothing comes into a port that has a wire: the block is on the way not taken.
    const off = missing ? undefined : wired.find(({ all }) => all.length && all.every((x) => x.skipped))?.all[0].skipped;
    if (off) return { key: "", outputs: {}, identity: "none", fresh: false, inputsFresh: false, takes: [], skipped: off };
    for (const { port, from } of sources) {
      if (missing) break;
      if (!from.length && !port.optional) missing = `"${port.title}" needs a wire`;
      if (from.length > 1 && !port.list) missing = `"${port.title}" takes one thing, and ${from.length} come through ${titleOf(findBlock(p, p.wires.find((w) => w.to.block === b.id && w.to.port === port.id)!.from.block)!)}`;
      const bare = from.find((x) => x.s.missing);
      // A Pick chooses among those that can give something.
      if (!missing && bare && !(isPick(b.kind) && from.some((x) => !x.s.missing))) {
        const before = bare.w.from.block;
        cause = bare.s.cause;
        missing = cause === before ? `${titleOf(findBlock(p, before)!)}: ${bare.s.missing}` : bare.s.missing;
      }
    }
    const inputsFresh = !missing && sources.every(({ from }) => from.every(({ s }) => s.fresh));
    if (isYesNo(b.kind)) return missing ? nothing(missing, { cause }) : yesNo(b, sources[0].from, inputsFresh, feedsOf(sources));

    if (isPick(b.kind) || isJudge(b.kind)) {
      const from = sources[0].from;
      const w = from[0];
      if (!w || missing) return nothing(missing ?? "", { cause });
      const value = (outputs: Record<string, Value>, port: string): Record<string, Value> => (outputs[port] ? { out: outputs[port] } : {});
      // A Judge has verdicts, not results of its own: it gives what it chose, as a Pick does.
      // What came through a Yes or No is that one result, and not the others of its block.
      const makes = (x: typeof w) => !x.through && makesTakes(findBlock(p, x.w.from.block)!.kind) && !isJudge(findBlock(p, x.w.from.block)!.kind) && !isYesNo(findBlock(p, x.w.from.block)!.kind);
      // Nothing to choose among: what comes in goes on. So does the way that was taken, where two meet again.
      if (isPick(b.kind) && from.length === 1 && (!makes(w) || wired[0].all.length > 1)) return { key: w.s.key, outputs: value(w.s.outputs, w.w.from.port), identity: w.s.identity, fresh: w.s.fresh, inputsFresh: w.s.inputsFresh, takes: [] };
      const groups = from.filter((x, i) => from.findIndex((y) => y.w.from.block === x.w.from.block) === i).map((x) => {
        const block = x.w.from.block;
        // What a block was given, such as a file, stands beside the results as one of them.
        const given = (): Take[] => (x.s.outputs[x.w.from.port] ? [{ id: "t0", block, kind: findBlock(p, block)!.kind, key: x.s.key, outputs: x.s.outputs, date: "", seconds: 0, settings: {}, inputs: {} }] : []);
        return { ...x, block, takes: makes(x) ? x.s.takes : given() };
      });
      // What a block was given is known by what it is, so what comes after is made again for another file.
      const identityOf = (name: string, s: BlockState) => (name.endsWith("/t0") ? s.identity : name);
      if (isJudge(b.kind)) {
        const s = judge(b, groups, identityOf, value);
        return { ...s, feeds: s.among!.map((x) => ({ port: "in", from: x.name.split("/")[0], value: x.value, used: x.name })) };
      }
      const at = groups.find((g) => g.takes.some((t) => `${g.block}/${t.id}` === b.take));
      const take = at?.takes.find((t) => `${at.block}/${t.id}` === b.take);
      // Whatever it chooses among changes it: a new one of three is to be looked at too.
      const key = groups.length === 1 ? w.s.key : world.hash(JSON.stringify(groups.map((g) => `${g.block}.${g.w.from.port} ${makes(g) ? g.s.key : g.s.identity}`).sort()));
      const inputsFresh = at ? at.s.inputsFresh : groups.some((g) => g.s.inputsFresh);
      return {
        key, takes: groups.flatMap((g) => g.takes), take, picksFrom: groups.map((g) => g.block), inputsFresh,
        outputs: take ? value(take.outputs, at!.w.from.port) : {}, identity: take ? identityOf(b.take!, at!.s) : "none", fresh: !!take && inputsFresh && b.takeKey === key,
      };
    }

    const settings = settingsOf(b);
    const key = world.hash(JSON.stringify([b.kind, ...(kind.version ? [kind.version] : []), settings, sources.map(({ port, from }) => [port.id, from.map(({ w, s }) => [w.from.port, s.identity === "none" ? `none:${s.key}` : s.identity])])]));
    const all = world.takes(b.id).filter((t) => t.kind === b.kind);
    const takes = kind.latest ? all.slice(-1) : all;
    const picked = b.take ? takes.find((t) => t.id === b.take) : undefined;
    const take = picked ?? takes[takes.length - 1];
    const changed = Object.entries(take?.from ?? {}).some(([folder, stamp]) => (world.project?.(folder) ?? stamp) !== stamp);
    return {
      key, takes, take, missing, cause, inputsFresh, feeds: feedsOf(sources),
      outputs: take?.outputs ?? {},
      identity: take ? `${b.id}/${take.id}` : "none",
      fresh: !!take && inputsFresh && !changed && (picked ? b.takeKey : take.key) === key,
    };
  };

  /** The settings that decide what a block makes. */
  const settingsOf = (b: Block): [string, unknown][] => {
    const { settings } = blockKind(b.kind)!;
    return settingKeys(settings, b.settings).filter((k) => !settings.properties[k].runOnly).map((k) => [k, settingValue(settings, b.settings, k)]);
  };

  /**
   * A Judge: of each block wired in, the results its settings make now, and the one chosen there. Its verdicts are kept
   * as takes, each with what it was given, and one holds as long as the words and all it chooses among stay the same.
   */
  const judge = (b: Block, groups: { block: string; w: { from: { port: string } }; s: BlockState; takes: readonly Take[] }[], identityOf: (name: string, s: BlockState) => string, out: (outputs: Record<string, Value>, port: string) => Record<string, Value>): BlockState => {
    const inputsFresh = groups.every((g) => g.s.fresh);
    const all = groups.flatMap((g) => {
      const now = g.takes.filter((t) => t.outputs[g.w.from.port] && (t.id === "t0" || t.key === g.s.key || t === g.s.take));
      const kept = now.slice(-judgedOfEach(groups.length));
      if (g.s.take && now.includes(g.s.take) && !kept.includes(g.s.take)) kept[0] = g.s.take;
      return kept.map((take) => ({ take, name: `${g.block}/${take.id}`, port: g.w.from.port, s: g.s }));
    });
    const key = world.hash(JSON.stringify([b.kind, settingsOf(b), all.map((x) => [identityOf(x.name, x.s), x.port])]));
    const verdicts = world.takes(b.id).filter((t) => t.kind === b.kind);
    const last = verdicts.filter((t) => t.key === key).at(-1) ?? verdicts.at(-1);
    const named = last?.inputs.in?.[Number(last.outputs.choice?.text) - 1];
    const holds = last?.key === key;
    const byHand = b.takeKey === key && all.some((x) => x.name === b.take);
    // One alone needs no choosing. Out of date, what went on last still shows.
    const name = byHand ? b.take : all.length === 1 ? all[0].name : holds ? named : b.take ?? named;
    const at = all.find((x) => x.name === name);
    return {
      key, takes: all.map((x) => x.take), take: at?.take, picksFrom: groups.map((g) => g.block), inputsFresh,
      among: all.map((x) => ({ name: x.name, value: x.take.outputs[x.port] })),
      outputs: at ? out(at.take.outputs, at.port) : {}, identity: at ? identityOf(at.name, at.s) : "none",
      fresh: !!at && inputsFresh && (byHand || all.length === 1 || holds),
      ...(named && last ? { verdict: { name: named, why: last.note ?? "", ...(holds ? {} : { old: true }) } } : {}), ...(byHand ? { byHand } : {}),
    };
  };

  /**
   * A Yes or No: what comes in, and the way the model or the person sent it. An answer holds as long as the question
   * and all that comes in stay the same.
   */
  const yesNo = (b: Block, from: Fed[], inputsFresh: boolean, feeds: BlockState["feeds"]): BlockState => {
    const key = world.hash(JSON.stringify([b.kind, settingsOf(b), from.map(({ w, s }) => [w.from.port, s.identity === "none" ? `none:${s.key}` : s.identity])]));
    const answers = world.takes(b.id).filter((t) => t.kind === b.kind);
    const last = answers.filter((t) => t.key === key).at(-1) ?? answers.at(-1);
    const model = last?.outputs.answer?.text;
    const holds = last?.key === key;
    const byHand = b.takeKey === key && isWay(b.take);
    const answer = byHand ? (b.take as Way) : isWay(model) ? model : undefined;
    const now = byHand || holds;
    return {
      yesNo: true, key, inputsFresh, feeds, identity: "none", fresh: inputsFresh && now && !!answer,
      takes: from.flatMap(({ w, s, through }): Take[] => {
        const value = s.outputs[w.from.port];
        const block = w.from.block;
        const about = s.take && !through && s.take.block === block ? s.take : { id: "t0", block, kind: findBlock(p, block)!.kind, key: s.key, date: "", seconds: 0, settings: {}, inputs: {} };
        return value ? [{ ...about, outputs: { [w.from.port]: value } }] : [];
      }),
      picksFrom: [...new Set(from.map((x) => x.w.from.block))],
      // The first of what goes on, for what shows it: a block after it is given all of it.
      outputs: answer && now && feeds?.[0] ? { [answer]: feeds[0].value } : {},
      ...(answer || last ? { asked: { ...(answer ? { answer } : {}), ...(inputsFresh && now && !answer ? { unsure: true } : {}), ...(model ? { model } : {}), why: last?.note ?? "", ...(holds || !last ? {} : { old: true }), ...(byHand ? { byHand } : {}) } } : {}),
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
