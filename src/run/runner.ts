// Runs a pipeline: what must run, in which order, side by side where nothing waits, stopping at a Pick. It
// reads the pipeline as it is at each step, so a pick or a change made meanwhile counts. What a paid call
// may cost is agreed before the first one, and a block that would cost more by then does not start.
// No VS Code in here: the host brings the pipeline, the question and the keys.
import { blockKind } from "../core/blocks";
import { Pipeline, findBlock, titleOf } from "../core/pipeline";
import { settingKeys, settingValue } from "../core/settings";
import { BlockState, Progress, Status, Take, Value, World, evaluate, isInput, isJudge, isPick, isYesNo, judgedOfEach, makesTakes } from "../core/state";
import { Made, Room, Store } from "./store";

export interface Work {
  /** The block's id. */
  block: string;
  /** The pipeline's name. */
  pipeline: string;
  /** The block's results so far. */
  earlier: readonly Take[];
  settings: Record<string, unknown>;
  /** A file or folder a setting names, in full; none when it is not there. */
  file(name: string): string | undefined;
  inputs: Record<string, Value[]>;
  signal: AbortSignal;
  /** The service's key, for a paid block. */
  key?: string;
  /** A new folder in the results for the next result's files, for a tool that writes them itself. Kept with that result, taken away without one. */
  room(): Promise<string>;
  /** What an earlier run with the same settings and inputs began at a service and did not fetch. */
  left?: Record<string, unknown>;
  /** Keeps that for the next run, or with nothing given forgets it. Called as soon as a service has begun what is paid for. */
  hold(what?: Record<string, unknown>): Promise<void>;
  /** How far it is, in words. */
  say(words: string): void;
  /** Keeps a result, as a take of its own. Called as soon as each is there: it may be paid for, and the next may fail. */
  keep(made: Made): Promise<void>;
}

export interface Estimate {
  service: string;
  /** None: it has nothing to ask after all, and no key is needed. */
  calls: number;
  /** It asks for an answer, not for pictures: about so many results at most. */
  judges?: number;
  /** About what it costs, in US dollars. */
  usd: number;
  /** What it costs in the service's own credits, for one that counts in those. */
  credits?: number;
  /** What it makes, in words, when that is no picture. */
  makes?: string;
  /** It calls the service though it costs nothing: to fetch what was paid for before. */
  needsKey?: boolean;
  /** What the figure leaves out. */
  besides?: string;
  /** It is the most it can be: what comes in is still to be made. */
  upTo?: boolean;
  /** A Yes or No before it is asked in this run, so it may not run at all. */
  maybe?: boolean;
}

/** What comes into each input, as far as it is known before a run: nothing for what is still to be made. */
export type Coming = Record<string, (Value | undefined)[]>;

/** What a block writes into a project or the game: in words, and the folder it goes into, as far as that is known. */
export interface Writes {
  says: string;
  where?: string;
}

/** An assistant that started a run. It is told why nothing was run; what its run would write is asked first. */
export interface Asker {
  no(why: string): void;
}

export interface Worker {
  /** For a block that changes something outside the pipeline's results. */
  writes?(settings: Record<string, unknown>, coming: Coming): Writes;
  /** Why these settings cannot run in this version. */
  refuses?(settings: Record<string, unknown>): string | undefined;
  /** For a block that calls a paid service. */
  estimate?(settings: Record<string, unknown>, coming: Coming, left?: Record<string, unknown>): Estimate;
  run(work: Work): Promise<void>;
}

/** Why a block stopped a run, or could not begin one. */
export interface Trouble {
  block: string;
  title: string;
  why: string;
  /** What the block is given does not change it: it lasts until its settings do, or for "always" until it is cleared. */
  lasts?: "settings" | "always";
}

export interface Host {
  pipeline(): Pipeline;
  world: World;
  store: Store;
  /** What runs a kind; none: it does not run in this version. */
  worker(kind: string): Worker | undefined;
  /** Asks before a script the person has not seen runs; false: do not run. `assistant`: one started the run, here and below. */
  allow(kinds: string[], assistant: boolean): Promise<boolean>;
  /** Asks before spending; false: do not run. */
  agree(costs: { title: string; estimate: Estimate }[], assistant: boolean): Promise<boolean>;
  /** Asks before an assistant's run writes into a project or the game; false: do not run. Without it, no such run does. */
  write?(what: { title: string; says: string }[]): Promise<boolean>;
  /** The key of a service, asked for when there is none; undefined: the person gave none. */
  key(service: string): Promise<string | undefined>;
  /** The newest result goes on again, instead of one picked before this run. */
  newest(block: string): Promise<void>;
  /** Tells the person of errors, once each. */
  failed(errors: Trouble[]): void;
  changed(): void;
  /** How many calls to one service, and how many blocks on this PC, go at once. */
  atOnce(): number;
}

export interface Seen extends BlockState {
  status: Status;
  /** Why it failed. */
  failure?: string;
  /** When it started, for one that runs. */
  since?: number;
  /** A run stopped before it: Resume goes on with it. */
  halted?: boolean;
  /** How far it is, in words, for one that runs. */
  says?: string;
  /** Something it began at a service is not fetched yet. */
  begun?: boolean;
}

/** A failure is over when what the block is given or lacks changes. */
const markOf = (s: BlockState): string => `${s.key}|${s.missing ?? ""}`;

/** What a yes to writing was for. Where it goes may come to be known only in the run. */
interface Mark {
  /** The block's settings and what is wired into it. */
  made: string;
  where?: string;
}

const ASKING = "EDGEfactory is asking the person something already, in VS Code. Try again once they have answered";
const AGAIN = ". Do not ask for it again unless they say so";
const NO_WRITING = `The person said no to what it would write into a project or the game${AGAIN}`;

export class Runner {
  private readonly plan = new Set<string>();
  /** Those of the plan that run even when they turn out to be up to date: they were asked for by name. */
  private readonly must = new Set<string>();
  private readonly running = new Map<string, { since: number; stop: AbortController; service: string; says?: string }>();
  private readonly failed = new Map<string, { mark: string; lasts?: Trouble["lasts"]; why: string }>();
  /** Of the plan, each Yes or No that is not sure: it waits for the person, as a Pick does. */
  private readonly open = new Set<string>();
  /** What a run left undone, with the blocks that stopped it. */
  private readonly halted = new Set<string>();
  /** The blocks the run is over, for how far it is. */
  private readonly scope = new Set<string>();
  private readonly agreed = new Map<string, Estimate>();
  private readonly keys = new Map<string, string>();
  /** Of the plan, what the person let an assistant's run write, as it was then. */
  private readonly let = new Map<string, Mark>();
  private asking = false;
  private pumping = false;

  constructor(private readonly host: Host) {}

  get busy(): boolean {
    return this.running.size > 0 || [...this.plan].some((id) => !this.open.has(id) && !isPick(findBlock(this.host.pipeline(), id)?.kind ?? "pick"));
  }

  /** Every block's state with what the run is doing to it. */
  see(): Map<string, Seen> {
    const p = this.host.pipeline();
    const out = new Map<string, Seen>();
    for (const [id, s] of evaluate(p, this.host.world)) {
      const kind = findBlock(p, id)!.kind;
      const run = this.running.get(id);
      const failedNow = this.failsNow(id, s);
      const status: Status = run ? "running"
        : this.plan.has(id) && !isPick(kind) && !s.asked?.unsure ? "waiting"
          : s.skipped ? "skipped"
          : failedNow ? "failed"
            : s.fresh ? "done"
              : s.asked?.unsure ? "pick" : s.asked ? "stale" : isPick(kind) && !s.missing && s.picksFrom && s.takes.length ? "pick"
                : s.take ? "stale" : "idle";
      out.set(id, { ...s, status, ...(status === "failed" ? { failure: this.failed.get(id)!.why } : {}), ...(run ? { since: run.since, ...(run.says ? { says: run.says } : {}) } : {}), ...(!run && s.key && this.host.store.left(id, s.key) ? { begun: true } : {}) });
    }
    const left = [...this.halted].filter((id) => ["idle", "stale", "failed", "pick"].includes(out.get(id)?.status ?? "") || (out.has(id) && isInput(findBlock(p, id)!.kind)));
    // A block of words put right is one to go on from only while something after it waits.
    if (left.some((id) => !isInput(findBlock(p, id)!.kind))) for (const id of left) out.get(id)!.halted = true;
    return out;
  }

  private failsNow(id: string, s: BlockState): boolean {
    const f = this.failed.get(id);
    return !!f && (f.lasts === "always" || f.mark === this.markFor(id, s, f.lasts));
  }

  private markFor(id: string, s: BlockState, lasts: Trouble["lasts"]): string {
    const p = this.host.pipeline();
    return lasts && blockKind(findBlock(p, id)!.kind) ? JSON.stringify(this.settings(p, id)) : markOf(s);
  }

  progress(seen: ReadonlyMap<string, Seen>): Progress | undefined {
    const all = [...this.scope].flatMap((id) => seen.get(id) ?? []);
    // What can start has started (pump): with nothing running, all that is planned waits for a pick.
    const going = this.running.size > 0;
    const picking = !going && this.plan.size > 0;
    if (!all.length || !(going || picking || [...seen.values()].some((s) => s.failure || s.halted))) return undefined;
    return { done: all.filter((s) => s.status === "done" || s.status === "skipped").length, total: all.length, going, picking };
  }

  /** Takes errors away: some blocks', or all. One with an older result that still holds is done again. */
  clear(ids?: readonly string[]): void {
    if (!ids) this.failed.clear();
    else for (const id of ids) this.failed.delete(id);
    const seen = this.see();
    for (const h of [...this.halted]) if (seen.get(h)?.status === "done" && makesTakes(findBlock(this.host.pipeline(), h)!.kind)) this.halted.delete(h);
    this.host.changed();
  }

  /** These blocks and every block after them, however far. */
  onward(from: readonly string[]): Set<string> {
    const { wires } = this.host.pipeline();
    const reached = new Set(from);
    // A set grows while it is gone through.
    for (const id of reached) for (const w of wires) if (w.from.block === id) reached.add(w.to.block);
    return reached;
  }

  /** Goes on with what a run left undone: all of it, or the part from some blocks on. What is done stays. */
  async resume(from?: readonly string[]): Promise<boolean> {
    const p = this.host.pipeline();
    const reached = from ? this.onward(from) : new Set(p.blocks.map((b) => b.id));
    const ids = p.blocks.filter((b) => this.halted.has(b.id) && reached.has(b.id) && makesTakes(b.kind)).map((b) => b.id);
    return ids.length ? this.start(ids, false) : false;
  }

  /**
   * Runs the blocks named, with what they need before them, or every block that is not done. A block that keeps
   * others from running gets the error; the rest runs. `again` runs the ones named even when they are done. False
   * when there was nothing to do.
   */
  async start(what: readonly string[] | "all", again = true, by?: Asker): Promise<boolean> {
    if (this.asking) {
      by?.no(ASKING);
      return true;
    }
    const p = this.host.pipeline();
    const states = evaluate(p, this.host.world);
    const next = new Set<string>();
    const must = new Set<string>();
    const why = new Map<string, Trouble | undefined>();
    const trouble = (id: string, text: string): Trouble => ({ block: id, title: titleOf(findBlock(p, id)!), why: text });

    const aside: Trouble[] = [];
    /** Each Yes or No that was asked before and waits for the person. */
    const waits = new Set<string>();
    /** Puts a block and what it needs into the plan; answers what keeps it out. */
    const need = (id: string): Trouble | undefined => {
      if (why.has(id)) return why.get(id);
      const b = findBlock(p, id)!;
      const s = states.get(id)!;
      why.set(id, undefined);
      const no = ((): Trouble | undefined => {
        if (s.missing) return trouble(s.cause!, states.get(s.cause!)!.missing!);
        if (!isPick(b.kind) && !makesTakes(b.kind)) return undefined;
        // The flow does not come here, unless what is asked or made again before it sends it here.
        if (s.skipped) {
          const before = [...new Set(p.wires.filter((x) => x.to.block === id).map((w) => w.from.block))];
          if (before.flatMap((x) => need(x) ?? []).length || !before.some((x) => next.has(x))) return undefined;
        }
        // One run again that failed keeps its older result: named, it runs once more; for a block after it, that result does.
        const named = what === "all" || what.includes(id);
        if (s.fresh && !(named && (this.failsNow(id, s) || (again && what !== "all")))) return undefined;
        if (this.running.has(id) || (this.plan.has(id) && !(named && this.open.has(id)))) return undefined;
        // Asked already, and not sure: the person is to say, unless it was named to ask again.
        if (s.asked?.unsure && !(named && again && what !== "all")) {
          next.add(id);
          waits.add(id);
          return undefined;
        }
        const kind = blockKind(b.kind)!;
        if (!isPick(b.kind)) {
          const worker = this.host.worker(b.kind);
          if (!worker) return { ...trouble(id, "This block does not run in this version yet"), lasts: "always" };
          const refused = worker.refuses?.(this.settings(p, id));
          if (refused) return { ...trouble(id, refused), lasts: "settings" };
        }
        const before = [...new Set(p.wires.filter((x) => x.to.block === id && kind.inputs.some((i) => i.id === x.to.port)).map((w) => w.from.block))];
        if (isPick(b.kind)) {
          // It chooses among those that run; the others say what is wrong with them.
          const noes = before.flatMap((x) => need(x) ?? []);
          if (noes.length === before.length) return noes[0];
          aside.push(...noes);
        } else for (const x of before) {
          const no = need(x);
          if (no) return no;
        }
        next.add(id);
        if (named && what !== "all" && (again || this.failsNow(id, s))) must.add(id);
        return undefined;
      })();
      why.set(id, no);
      return no;
    };

    const left = new Map<string, Trouble>();
    for (const b of p.blocks) {
      if (!makesTakes(b.kind) || (what !== "all" && !what.includes(b.id))) continue;
      const no = need(b.id);
      if (no) left.set(b.id, no);
    }
    for (const x of aside) if (![...left.values()].some((y) => y.block === x.block)) left.set(x.block, x);
    if (again && !this.plan.size && !this.running.size) this.scope.clear();
    for (const id of what === "all" ? p.blocks.filter((b) => makesTakes(b.kind) || isPick(b.kind)).map((b) => b.id) : [...next, ...left.keys()]) this.scope.add(id);
    for (const [id, x] of left) this.halted.add(id).add(x.block);
    this.fail([...left.values()], states);
    if (![...next].some((id) => makesTakes(findBlock(p, id)!.kind))) return left.size > 0 || this.busy;

    // What it may cost, agreed before anything runs.
    const turns = this.onward([...next].filter((id) => isYesNo(findBlock(p, id)!.kind)).flatMap((id) => p.wires.filter((w) => w.from.block === id).map((w) => w.to.block)));
    const costs = [...next].flatMap((id) => {
      const b = findBlock(p, id)!;
      const worker = waits.has(id) ? undefined : this.host.worker(b.kind);
      if (!worker?.estimate) return [];
      const s = states.get(id)!;
      const estimate = worker.estimate(this.settings(p, id), this.coming(p, id, states, next), s.inputsFresh ? this.host.store.left(id, s.key) : undefined);
      return [{ id, title: titleOf(b), estimate: turns.has(id) ? { ...estimate, maybe: true } : estimate }];
    });
    const writing = by ? this.writing(p, [...next], new Set([...next, ...this.plan, ...this.running.keys()]), states) : [];
    const no = (why: string): true => {
      by?.no(why);
      return true;
    };
    this.asking = true;
    try {
      if (!(await this.host.allow([...new Set([...next].map((id) => findBlock(p, id)!.kind))], !!by))) return no(`The person did not allow a script in it${AGAIN}`);
      if (writing.length && !(await this.host.write?.(writing))) return no(NO_WRITING);
      const paid = costs.filter((c) => c.estimate.calls);
      if (paid.length && !(await this.host.agree(paid, !!by))) return no(`The person did not agree to what it costs${AGAIN}`);
      for (const service of new Set(costs.filter((c) => c.estimate.calls || c.estimate.needsKey).map((c) => c.estimate.service))) {
        const key = await this.host.key(service);
        if (!key) return no(`EDGEfactory has no key for the service "${service}", and the person gave none`);
        this.keys.set(service, key);
      }
      // A Pick among results about to be made again asks again: what was picked before is not what this run is for.
      if (what !== "all") for (const id of what) if (isPick(findBlock(p, id)!.kind) && states.get(id)!.fresh && states.get(id)!.picksFrom?.some((x) => next.has(x))) await this.host.newest(id);
    } finally {
      this.asking = false;
    }
    for (const c of costs) this.agreed.set(c.id, c.estimate);
    for (const id of this.halted) if (states.has(id) && isInput(findBlock(p, id)!.kind) && !states.get(id)!.missing) this.halted.delete(id);
    for (const id of next) {
      this.failed.delete(id);
      this.halted.delete(id);
      this.plan.add(id);
      if (waits.has(id)) this.open.add(id);
      else this.open.delete(id);
      if (must.has(id)) this.must.add(id);
      else this.must.delete(id);
      this.let.delete(id);
    }
    for (const w of writing) this.let.set(w.id, w.mark);
    this.pump();
    return true;
  }

  /** Those of some blocks that write into a project or the game, with what each would, as things are. `made`: what is still to be made. */
  private writing(p: Pipeline, ids: readonly string[], made: ReadonlySet<string>, states: ReadonlyMap<string, BlockState> = evaluate(p, this.host.world)): { id: string; title: string; says: string; mark: Mark }[] {
    return ids.flatMap((id) => {
      const b = findBlock(p, id);
      const worker = b && this.host.worker(b.kind);
      if (!b || !worker?.writes) return [];
      const { says, where } = worker.writes(this.settings(p, id), this.coming(p, id, states, made));
      return [{ id, title: titleOf(b), says, mark: this.mark(p, id, where) }];
    });
  }

  private mark(p: Pipeline, id: string, where: string | undefined): Mark {
    const from = p.wires.filter((w) => w.to.block === id).map((w) => `${w.to.port}<${w.from.block}.${w.from.port}`).sort();
    return { made: JSON.stringify([this.settings(p, id), from]), ...(where === undefined ? {} : { where }) };
  }

  /** What waits to write into a project or the game, by its id, each with what it would: for whether a change to the pipeline changes that. */
  waitsToWrite(p = this.host.pipeline()): Map<string, string> {
    return new Map(this.writing(p, [...this.plan], new Set([...this.plan, ...this.running.keys()])).map((w) => [w.id, JSON.stringify(w.mark)]));
  }

  /** An assistant chooses what goes on from a block: what waits for that in a run of the person's may write only once they say so. */
  async letOn(id: string, by: Asker): Promise<boolean> {
    if (this.asking) return by.no(ASKING), false;
    const after = this.onward([id]);
    const writing = this.writing(this.host.pipeline(), [...this.plan].filter((x) => x !== id && after.has(x) && !this.let.has(x)), new Set([...this.plan, ...this.running.keys()]));
    if (!writing.length) return true;
    this.asking = true;
    try {
      if (!(await this.host.write?.(writing))) return by.no(NO_WRITING), false;
    } finally {
      this.asking = false;
    }
    for (const w of writing) if (this.plan.has(w.id)) this.let.set(w.id, w.mark);
    return true;
  }

  /** The blocks the run is over, or was. */
  get over(): ReadonlySet<string> {
    return this.scope;
  }

  /** Puts errors on their blocks and tells of them; the same block's twice is one. */
  private fail(errors: Trouble[], states: ReadonlyMap<string, BlockState>): void {
    const each = [...new Map(errors.map((e) => [e.block, e])).values()].filter((e) => states.has(e.block));
    if (!each.length) return;
    for (const e of each) {
      this.halted.add(e.block);
      this.failed.set(e.block, { mark: this.markFor(e.block, states.get(e.block)!, e.lasts), lasts: e.lasts, why: e.why });
    }
    this.host.changed();
    this.host.failed(each);
  }

  /** Stops some blocks, or all of it. Results already here stay. */
  stop(ids?: readonly string[]): void {
    if (!ids) {
      this.plan.clear();
      this.open.clear();
      this.halted.clear();
    } else for (const id of ids) this.plan.delete(id);
    for (const [r, x] of this.running) if (!ids || ids.includes(r)) x.stop.abort();
    this.pump();
  }

  /** Lets what runs end, and starts nothing more: the canvas is closed. */
  wind(): void {
    this.plan.clear();
  }

  /** The pipeline changed: a pick may let a waiting block go on. */
  pipelineChanged(): void {
    this.pump();
  }

  private settings(p: Pipeline, id: string): Record<string, unknown> {
    const b = findBlock(p, id)!;
    const schema = blockKind(b.kind)!.settings;
    return Object.fromEntries(settingKeys(schema, b.settings).map((k) => [k, settingValue(schema, b.settings, k)]));
  }

  private coming(p: Pipeline, id: string, states: ReadonlyMap<string, BlockState>, next: ReadonlySet<string>): Coming {
    const made = (from: string): boolean => next.has(from) || p.wires.some((w) => w.to.block === from && made(w.from.block));
    const out: Coming = {};
    // Nothing before it runs: it is given what is there.
    if (!p.wires.some((w) => w.to.block === id && made(w.from.block))) {
      for (const f of states.get(id)?.feeds ?? []) (out[f.port] ??= []).push(f.value);
      return out;
    }
    /** What a wire brings; through a Yes or No, what goes into it. */
    const brings = (w: Pipeline["wires"][number]): (Value | undefined)[] => {
      const from = w.from.block;
      const s = states.get(from);
      if (!isYesNo(findBlock(p, from)?.kind ?? "")) return [made(from) ? undefined : s?.outputs[w.from.port]];
      if (made(from)) return p.wires.filter((x) => x.to.block === from).flatMap(brings);
      return s?.asked?.answer === w.from.port ? (s.feeds ?? []).map((f) => f.value) : [];
    };
    if (isJudge(findBlock(p, id)!.kind)) {
      // It looks at every result of a block: those there, and those the run adds.
      const from = [...new Set(p.wires.filter((w) => w.to.block === id).map((w) => w.from.block))];
      const among = states.get(id)?.among ?? [];
      out.in = from.flatMap((x) => {
        const block = findBlock(p, x)!;
        if (isYesNo(block.kind)) return p.wires.filter((w) => w.from.block === x && w.to.block === id).flatMap(brings);
        const there = among.filter((a) => a.name.startsWith(`${x}/`)).map((a) => a.value);
        if (!made(x)) return there;
        const kind = blockKind(block.kind);
        const most = judgedOfEach(from.length);
        const adds = kind?.settings.properties.count ? Number(settingValue(kind.settings, block.settings, "count")) : kind?.own ? most : 1;
        return Array.from({ length: Math.min(most, there.length + adds) }, () => undefined);
      });
      return out;
    }
    for (const w of p.wires) if (w.to.block === id) (out[w.to.port] ??= []).push(...brings(w));
    return out;
  }

  /** Starts what can start, and lets go of what no longer can. */
  private pump(): void {
    if (this.pumping) return;
    this.pumping = true;
    const errors: Trouble[] = [];
    try {
      let again = true;
      while (again) {
        again = false;
        const p = this.host.pipeline();
        const states = evaluate(p, this.host.world);
        for (const id of [...this.plan]) {
          const b = findBlock(p, id);
          const s = states.get(id);
          const before = p.wires.filter((w) => w.to.block === id).map((w) => w.from.block);
          // Its run ends short of it, so Resume can go on with it.
          const drop = () => {
            this.plan.delete(id);
            this.halted.add(id);
            again = true;
          };
          if (!b || !s) {
            this.plan.delete(id);
            continue;
          }
          // Sent the other way: it is done with, at no cost.
          if (s.skipped && !before.some((x) => this.plan.has(x) || this.running.has(x))) {
            this.plan.delete(id);
            this.agreed.delete(id);
            again = true;
            continue;
          }
          if (s.missing) {
            drop();
            errors.push({ block: s.cause!, title: titleOf(findBlock(p, s.cause!)!), why: states.get(s.cause!)!.missing! });
            continue;
          }
          if (before.some((x) => this.plan.has(x) || this.running.has(x))) continue;
          if (isPick(b.kind)) {
            // It stays until something is picked, unless what it chooses among never came.
            if (s.fresh) {
              this.plan.delete(id);
              again = true;
            } else if (!s.takes.length || !s.picksFrom?.some((x) => states.get(x)?.fresh)) drop(); // all it chooses among failed, was stopped, or changed again
            continue;
          }
          if (this.open.has(id)) {
            if (s.asked?.unsure) continue; // until the person says
            this.open.delete(id);
            this.must.delete(id);
            if (!s.fresh) {
              drop(); // the question changed, or what comes in: asking again is for the person to start
              continue;
            }
          }
          // What came before came out as it was, such as the same choice of a Judge: nothing to make again.
          if (s.fresh && !this.must.has(id)) {
            this.plan.delete(id);
            this.agreed.delete(id);
            again = true;
            continue;
          }
          if (!s.inputsFresh) {
            drop(); // what it waited for failed, was stopped, or changed again
            continue;
          }
          const service = this.agreed.get(id)?.service ?? "this PC";
          if ([...this.running.values()].filter((r) => r.service === service).length >= Math.max(1, this.host.atOnce())) continue;
          this.plan.delete(id);
          this.begin(p, id, s, service);
          again = true;
        }
      }
    } finally {
      this.pumping = false;
    }
    if (errors.length) this.fail(errors, evaluate(this.host.pipeline(), this.host.world));
    else this.host.changed();
  }

  private begin(p: Pipeline, id: string, s: BlockState, service: string): void {
    const b = findBlock(p, id)!;
    const stop = new AbortController();
    const since = Date.now();
    this.running.set(id, { since, stop, service });
    const settings = this.settings(p, id);
    const inputs: Record<string, Value[]> = {};
    const used: Record<string, string[]> = {};
    for (const f of s.feeds ?? []) {
      (inputs[f.port] ??= []).push(f.value);
      (used[f.port] ??= []).push(f.used);
    }
    let room: Room | undefined;
    const work = async () => {
      const worker = this.host.worker(b.kind);
      if (!worker) throw new Error("This block is not in EDGEfactory any more");
      const refused = worker.refuses?.(settings);
      if (refused) throw new Error(refused);
      const yes = this.let.get(id);
      this.let.delete(id);
      if (yes) {
        const now = this.mark(p, id, worker.writes?.(settings, inputs).where);
        if (now.made !== yes.made || (yes.where !== undefined && now.where !== yes.where)) throw new Error("It changed after you agreed to what it writes. Run it again");
      }
      const left = this.host.store.left(id, s.key);
      const agreed = this.agreed.get(id);
      this.agreed.delete(id);
      if (worker.estimate) {
        const now = worker.estimate(settings, inputs, left);
        if (!agreed || now.service !== agreed.service || now.calls > agreed.calls || now.usd > agreed.usd + 1e-9 || (now.credits ?? 0) > (agreed.credits ?? 0)) throw new Error("Its settings changed after you agreed to the cost. Run it again");
      }
      // A result is kept even when the run was stopped or the block is gone by now.
      const keep = async (made: Made) => {
        const seconds = Math.round((Date.now() - since) / 100) / 10;
        await this.host.store.save(made, { block: id, kind: b.kind, key: s.key, date: new Date().toISOString(), seconds, settings, inputs: used }, room);
        room = undefined;
        // Before the blocks after it look: they go on from the newest.
        if (findBlock(this.host.pipeline(), id)?.take) await this.host.newest(id);
        this.host.changed();
      };
      const say = (words: string) => {
        const run = this.running.get(id);
        if (!run || run.stop !== stop || run.says === words) return;
        run.says = words;
        this.host.changed();
      };
      const makeRoom = async () => (room ??= await this.host.store.room(id)).folder;
      try {
        await worker.run({ block: id, pipeline: p.name, earlier: this.host.store.takes(id).filter((t) => t.kind === b.kind), settings, file: (name) => this.host.world.file(name)?.full, inputs, signal: stop.signal, key: this.keys.get(service), left, hold: (what) => this.host.store.hold(id, s.key, what), say, room: makeRoom, keep });
      } finally {
        // Not after a stop: the tool may still be writing in it.
        if (room && !stop.signal.aborted) await this.host.store.drop(room).catch(() => undefined);
      }
    };
    void work().then(
      () => {
        this.running.delete(id);
        // Not sure: it waits in the plan for the person, and what comes after it with it.
        const now = this.host.pipeline();
        if (!stop.signal.aborted && isYesNo(b.kind) && findBlock(now, id) && evaluate(now, this.host.world).get(id)?.asked?.unsure) {
          this.plan.add(id);
          this.open.add(id);
        }
      },
      (err: Error) => {
        this.running.delete(id);
        if (!stop.signal.aborted) this.fail([{ block: id, title: titleOf(b), why: err.message || String(err) }], new Map([[id, s]]));
      },
    ).then(() => this.pump());
  }
}
