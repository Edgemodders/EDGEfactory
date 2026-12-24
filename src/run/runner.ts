// Runs a pipeline: what must run, in which order, side by side where nothing waits, stopping at a Pick. It
// reads the pipeline as it is at each step, so a pick or a change made meanwhile counts. What a paid call
// may cost is agreed before the first one, and a block that would cost more by then does not start.
// No VS Code in here: the host brings the pipeline, the question and the keys.
import { blockKind } from "../core/blocks";
import { Pipeline, findBlock, titleOf } from "../core/pipeline";
import { settingValue } from "../core/settings";
import { BlockState, Status, Value, World, evaluate, isPick, makesTakes } from "../core/state";
import { Made, Store } from "./store";

export interface Work {
  settings: Record<string, unknown>;
  inputs: Record<string, Value[]>;
  signal: AbortSignal;
  /** The service's key, for a paid block. */
  key?: string;
  /** Keeps a result, as a take of its own. Called as soon as each is there: it may be paid for, and the next may fail. */
  keep(made: Made): Promise<void>;
}

export interface Estimate {
  service: string;
  calls: number;
  /** About what it costs, in US dollars. */
  usd: number;
  /** What the figure leaves out. */
  besides?: string;
}

export interface Worker {
  /** Why these settings cannot run in this version. */
  refuses?(settings: Record<string, unknown>): string | undefined;
  /** For a block that calls a paid service. */
  estimate?(settings: Record<string, unknown>, inputs: number): Estimate;
  run(work: Work): Promise<void>;
}

export interface Host {
  pipeline(): Pipeline;
  world: World;
  store: Store;
  /** What runs a kind; none: it does not run in this version. */
  worker(kind: string): Worker | undefined;
  /** Asks before a script the person has not seen runs; false: do not run. */
  allow(kinds: string[]): Promise<boolean>;
  /** Asks before spending; false: do not run. */
  agree(costs: { title: string; estimate: Estimate }[]): Promise<boolean>;
  /** The key of a service, asked for when there is none; undefined: the person gave none. */
  key(service: string): Promise<string | undefined>;
  /** The newest result goes on again, instead of one picked before this run. */
  newest(block: string): Promise<void>;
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
}

export class Runner {
  private readonly plan = new Set<string>();
  private readonly running = new Map<string, { since: number; stop: AbortController; service: string }>();
  private readonly failed = new Map<string, { key: string; why: string }>();
  private readonly agreed = new Map<string, Estimate>();
  private readonly keys = new Map<string, string>();
  private asking = false;
  private pumping = false;

  constructor(private readonly host: Host) {}

  get busy(): boolean {
    return this.running.size > 0 || [...this.plan].some((id) => !isPick(findBlock(this.host.pipeline(), id)?.kind ?? "pick"));
  }

  /** Every block's state with what the run is doing to it. */
  see(): Map<string, Seen> {
    const p = this.host.pipeline();
    const out = new Map<string, Seen>();
    for (const [id, s] of evaluate(p, this.host.world)) {
      const kind = findBlock(p, id)!.kind;
      const run = this.running.get(id);
      const failure = this.failed.get(id);
      const failedNow = failure && failure.key === s.key;
      const status: Status = run ? "running"
        : this.plan.has(id) && !isPick(kind) ? "waiting"
          : failedNow ? "failed"
            : s.fresh ? "done"
              : isPick(kind) && !s.missing && s.picksFrom && s.takes.length ? "pick"
                : s.take ? "stale" : "idle";
      out.set(id, { ...s, status, ...(failedNow && !run ? { failure: failure.why } : {}), ...(run ? { since: run.since } : {}) });
    }
    return out;
  }

  /**
   * Runs the blocks named again, with what they need before them, or every block that is not done. Answers what
   * was left out and why, in words; throws when nothing can run.
   */
  async start(what: readonly string[] | "all"): Promise<string[]> {
    if (this.asking) return [];
    const p = this.host.pipeline();
    const states = evaluate(p, this.host.world);
    const next = new Set<string>();
    const why = new Map<string, string | undefined>();

    /** Puts a block and what it needs into the plan; answers why it cannot be. */
    const need = (id: string): string | undefined => {
      if (why.has(id)) return why.get(id);
      const b = findBlock(p, id)!;
      const s = states.get(id)!;
      why.set(id, undefined);
      const no = ((): string | undefined => {
        if (s.missing) return s.missing;
        if (!isPick(b.kind) && !makesTakes(b.kind)) return undefined;
        if (s.fresh && (what === "all" || !what.includes(id))) return undefined;
        if (this.running.has(id) || this.plan.has(id)) return undefined;
        const kind = blockKind(b.kind)!;
        if (!isPick(b.kind)) {
          const worker = this.host.worker(b.kind);
          if (!worker) return "This block does not run in this version yet";
          const refused = worker.refuses?.(this.settings(p, id));
          if (refused) return refused;
        }
        for (const w of p.wires.filter((x) => x.to.block === id && kind.inputs.some((i) => i.id === x.to.port))) {
          const before = need(w.from.block);
          if (before) return `${titleOf(findBlock(p, w.from.block)!)}: ${before}`;
        }
        next.add(id);
        return undefined;
      })();
      why.set(id, no);
      return no;
    };

    const left: string[] = [];
    for (const b of p.blocks) {
      if (!makesTakes(b.kind) || (what !== "all" && !what.includes(b.id))) continue;
      const no = need(b.id);
      if (no) left.push(`${titleOf(b)}: ${no}`);
    }
    if (![...next].some((id) => makesTakes(findBlock(p, id)!.kind))) {
      if (left.length) throw new Error(left.join("\n"));
      return [];
    }

    // What it may cost, agreed before anything runs.
    const costs = [...next].flatMap((id) => {
      const b = findBlock(p, id)!;
      const worker = this.host.worker(b.kind);
      return worker?.estimate ? [{ id, title: titleOf(b), estimate: worker.estimate(this.settings(p, id), this.wiresInto(p, id)) }] : [];
    });
    this.asking = true;
    try {
      if (!(await this.host.allow([...new Set([...next].map((id) => findBlock(p, id)!.kind))]))) return [];
      if (costs.length && !(await this.host.agree(costs))) return [];
      for (const service of new Set(costs.map((c) => c.estimate.service))) {
        const key = await this.host.key(service);
        if (!key) return [];
        this.keys.set(service, key);
      }
    } finally {
      this.asking = false;
    }
    for (const c of costs) this.agreed.set(c.id, c.estimate);
    for (const id of next) {
      this.failed.delete(id);
      this.plan.add(id);
    }
    this.pump();
    return left;
  }

  /** Stops one block, or all of it. Results already here stay. */
  stop(id?: string): void {
    if (id === undefined) this.plan.clear();
    else this.plan.delete(id);
    for (const [r, x] of this.running) if (id === undefined || r === id) x.stop.abort();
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
    return Object.fromEntries(Object.keys(schema.properties).map((k) => [k, settingValue(schema, b.settings, k)]));
  }

  private wiresInto(p: Pipeline, id: string): number {
    return p.wires.filter((w) => w.to.block === id).length;
  }

  /** Starts what can start, and lets go of what no longer can. */
  private pump(): void {
    if (this.pumping) return;
    this.pumping = true;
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
          const drop = () => {
            this.plan.delete(id);
            again = true;
          };
          if (!b || !s || s.missing) {
            drop();
            continue;
          }
          if (before.some((x) => this.plan.has(x) || this.running.has(x))) continue;
          if (isPick(b.kind)) {
            // It stays until something is picked, unless what it chooses among never came.
            if (s.fresh || !s.inputsFresh || !s.takes.length) drop();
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
    this.host.changed();
  }

  private begin(p: Pipeline, id: string, s: BlockState, service: string): void {
    const b = findBlock(p, id)!;
    const stop = new AbortController();
    const since = Date.now();
    this.running.set(id, { since, stop, service });
    const settings = this.settings(p, id);
    const states = evaluate(p, this.host.world);
    const inputs: Record<string, Value[]> = {};
    const used: Record<string, string[]> = {};
    for (const w of p.wires.filter((x) => x.to.block === id)) {
      const from = states.get(w.from.block)!;
      const v = from.outputs[w.from.port];
      if (!v) continue;
      (inputs[w.to.port] ??= []).push(v);
      (used[w.to.port] ??= []).push(v.text ?? (from.take ? from.identity : v.file ?? ""));
    }
    const work = async () => {
      const worker = this.host.worker(b.kind);
      if (!worker) throw new Error("This block is not in EDGEfactory any more");
      const refused = worker.refuses?.(settings);
      if (refused) throw new Error(refused);
      const agreed = this.agreed.get(id);
      this.agreed.delete(id);
      if (worker.estimate) {
        const now = worker.estimate(settings, this.wiresInto(p, id));
        if (!agreed || now.service !== agreed.service || now.calls > agreed.calls || now.usd > agreed.usd + 1e-9) throw new Error("Its settings changed after you agreed to the cost. Run it again");
      }
      // A result is kept even when the run was stopped or the block is gone by now.
      const keep = async (made: Made) => {
        const seconds = Math.round((Date.now() - since) / 100) / 10;
        await this.host.store.save(made, { block: id, kind: b.kind, key: s.key, date: new Date().toISOString(), seconds, settings, inputs: used });
        // Before the blocks after it look: they go on from the newest.
        if (findBlock(this.host.pipeline(), id)?.take) await this.host.newest(id);
        this.host.changed();
      };
      await worker.run({ settings, inputs, signal: stop.signal, key: this.keys.get(service), keep });
    };
    void work().then(
      () => this.running.delete(id),
      (err: Error) => {
        this.running.delete(id);
        if (!stop.signal.aborted) this.failed.set(id, { key: s.key, why: err.message || String(err) });
      },
    ).then(() => this.pump());
  }
}
