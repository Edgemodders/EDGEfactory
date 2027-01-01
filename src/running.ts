// A pipeline's runs in VS Code: one runner per file, shared by the canvases that show it, with the question
// before a paid call, the keys, and what each block shows. What runs when a canvas closes ends and is kept.
import * as vscode from "vscode";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { codeHash } from "./blocks/files";
import { openPage } from "./browser";
import { Catalogue } from "./catalogue";
import { blockKind } from "./core/blocks";
import { pipelineAt } from "./core/embedded";
import { Op } from "./core/ops";
import { Look } from "./core/effects";
import { Block, Pipeline, findBlock, newPipeline, titleOf } from "./core/pipeline";
import { Flat, Spot, flatten } from "./core/pipes";
import { Progress, Take, Value, World, isJudge, isPick, isWay, isYesNo, makesTakes } from "./core/state";
import { isPicture } from "./core/types";
import { waitsFor } from "./core/waits";
import { edgefx } from "./edgefx";
import { packs, redbridge } from "./redcode";
import { SERVICES, serviceKey } from "./keys";
import { BlockView, ModelView, TakeView } from "./messages";
import { shadowBox } from "./run/box";
import { effectWorkers } from "./run/effects";
import { upscale } from "./run/local";
import { animateEffect, editImage, effectDesign, effectPicture, imageToViews, materialPicture, textToImage } from "./run/images";
import { judge } from "./run/judge";
import { lookAt } from "./run/look";
import { ownWorker } from "./run/own";
import { pictureOf } from "./run/pictures";
import { Asker, Estimate, Runner, Seen, Trouble, Worker } from "./run/runner";
import { Store, resultsFolder } from "./run/store";
import { edgefabCore } from "./run/edgefab";
import { Mod, packProjects } from "./run/pack";
import { newMaterial } from "./run/material";
import { addToProject, makeProp } from "./run/prop";
import { imageTo3D, tripoCreditsLeft } from "./run/tripo";
import { Trees } from "./run/trees";
import { yesNo } from "./run/yesno";

/** A stand-in for the services, for the tests: on this PC only, and no real key goes to it. */
const STAND_IN = /^http:\/\/127\.0\.0\.1:\d+$/.exec(process.env.EDGEFACTORY_IMAGES ?? "")?.[0];
const PICTURES = textToImage(STAND_IN);
/** The open pipelines, whose packed projects may change. */
const packing = new Set<() => void>();
const trees = new Trees(() => packing.forEach((changed) => changed()));
const VERSION: string = vscode.extensions.getExtension("edgemodders.edgefactory")?.packageJSON.version ?? "";
const WORKERS: Record<string, Worker> = { upscale, "text-to-image": PICTURES, "edit-image": editImage(STAND_IN), "image-to-views": imageToViews(STAND_IN), "edgefx-design": effectDesign(STAND_IN), "edgefx-animate": animateEffect(STAND_IN), "edgefx-effect-picture": effectPicture(STAND_IN), judge: judge(STAND_IN), "yes-or-no": yesNo(STAND_IN), "image-to-3d": imageTo3D(() => edgefabCore().readSettings().tripoPlan, STAND_IN), ...effectWorkers(edgefx), "edgefab-make-prop": makeProp(VERSION), "add-to-project": addToProject({ bridge: redbridge, replace: askReplace }), "edgemat-material-picture": materialPicture(STAND_IN), "edgemat-new-material": newMaterial({ bridge: redbridge, replace: askReplace }), "project-pack": packProjects({ ...packs, stamp: (folder) => trees.look(folder) }), "shadow-box": shadowBox(redbridge) };
const PLAY = "edgefx-play";
/** What plays in the game: the block, in its run, that had it played last. EDGEfx plays one at a time. */
let playing: { run: Run; block: string } | undefined;
const ALLOWED_KEY = "edgefactory.allowedScripts";
/** The largest picture from outside the results folder shown in its block. */
const PREVIEW_LIMIT = 16 * 1024 * 1024;
/** The largest model a block draws, and the largest it draws a picture of before it is clicked. */
const [MODEL_LIMIT, MODEL_LARGE] = [512 * 1024 * 1024, 64 * 1024 * 1024];

/** A canvas that shows the pipeline. */
export interface Canvas {
  readonly document: vscode.TextDocument;
  pipeline(): Pipeline | undefined;
  /** Changes the file; `scope` is the way to an embedded pipeline, for blocks in one. */
  write(ops: Op[], scope?: readonly string[]): Promise<void>;
  showState(): void;
  reveal(block: string, scope?: readonly string[]): void;
}

/** A place inside a pipeline's run: the pipeline block on its canvas, and the ones inside that, by id and by title; none: the canvas itself. */
export interface Place {
  path: readonly string[];
  names: readonly string[];
}
const TOP: Place = { path: [], names: [] };

/** One that shows a part of this run on a canvas of another file. */
export interface Watcher {
  changed(): void;
  /** The last canvas of the run's own pipeline is closed. */
  ended(): void;
}

/** Blocks to go to once the canvas of their file is open again, by its address. */
const wanted = new Map<string, Wanted>();
export interface Wanted {
  id: string;
  scope: readonly string[];
}

export class Runs {
  private readonly open = new Map<string, Run>();

  constructor(private readonly context: vscode.ExtensionContext, private readonly blocks: Catalogue, private readonly inside: (kind: string) => Pipeline | undefined) {
    // A project is changed in another program, or by one of the tools here.
    context.subscriptions.push(vscode.window.onDidChangeWindowState((e) => void (e.focused && trees.refresh())));
  }

  of(document: vscode.TextDocument): Run {
    const key = document.uri.toString();
    let run = this.open.get(key);
    if (!run) this.open.set(key, (run = new Run(this.context, this.blocks, this.inside, document.uri, () => this.open.delete(key))));
    return run;
  }
}

export class Run {
  readonly store: Store;
  readonly runner: Runner;
  private readonly canvases = new Set<Canvas>();
  private readonly watchers = new Set<Watcher>();
  /** The pipeline as last read whole: while the file is being mended by hand, runs go on from it. */
  private last: Pipeline = newPipeline("");
  private readonly world: World;
  private readonly previews = new Map<string, string | undefined>();
  /** What each Play block had last, by its key: with Live on, it plays when that changes. */
  private readonly had = new Map<string, string>();

  constructor(private readonly context: vscode.ExtensionContext, private readonly blocks: Catalogue, private readonly inside: (kind: string) => Pipeline | undefined, private readonly uri: vscode.Uri, private readonly over: () => void) {
    const folder = uri.scheme === "file" ? path.dirname(uri.fsPath) : undefined;
    this.store = new Store(folder && resultsFolder(uri.fsPath));
    this.world = {
      takes: (block) => this.store.takes(block),
      hash: (text) => crypto.createHash("sha256").update(text).digest("hex").slice(0, 16),
      file: (name) => {
        if (!folder && !path.isAbsolute(name)) return undefined;
        const full = path.resolve(folder ?? "", name);
        try {
          const s = fs.statSync(full);
          return { full, stamp: s.isFile() ? `${s.size}-${s.mtimeMs}` : "folder" };
        } catch {
          return undefined;
        }
      },
      project: (at) => trees.stamp(at),
    };
    packing.add(this.packed);
    this.runner = new Runner({
      pipeline: () => this.flat().pipeline,
      world: this.world,
      store: this.store,
      worker: (kind) => this.worker(kind),
      allow: (kinds, assistant) => this.allow(kinds, assistant),
      agree: (costs, assistant) => agree(costs, (service) => this.key(service), assistant),
      write: askToWrite,
      key: (service) => this.key(service),
      newest: async (id) => this.pick(this.flat().spots.get(id)),
      failed: (errors) => this.tell(errors),
      changed: () => this.changed(),
      atOnce: () => vscode.workspace.getConfiguration("edgefactory").get("atOnce", 2),
    });
  }

  /** What is packed changed, or is known now. */
  private readonly packed = () => this.changed();

  private async key(service: string): Promise<string | undefined> {
    return STAND_IN ? "stand-in" : serviceKey(this.context, service);
  }

  private worker(kind: string): Worker | undefined {
    const does = this.blocks.behaviour(kind);
    const k = blockKind(kind);
    if (does && k) return ownWorker(k, does, PICTURES, (hash) => this.allowed().includes(hash));
    const w = WORKERS[kind];
    if (kind !== PLAY) return w;
    return {
      ...w,
      run: (work) => w.run({
        ...work,
        keep: async (made) => {
          const before = playing;
          playing = { run: this, block: work.block };
          await work.keep(made);
          if (before && before.run !== this) before.run.changed();
        },
      }),
    };
  }

  /** Stops what plays in the game. The block that had it played may play it again. */
  async stopEffect(): Promise<void> {
    const was = playing;
    playing = undefined;
    try {
      await (await edgefx()).stop();
    } finally {
      was?.run.store.forget(was.block);
      was?.run.changed();
      if (was?.run !== this) this.changed();
    }
  }

  /** Plays what is new in each Play block with Live on. What is there when the pipeline opens is not new. */
  private live(): void {
    const { pipeline } = this.flat();
    const plays = pipeline.blocks.filter((b) => b.kind === PLAY);
    if (!plays.length) return;
    const seen = this.runner.see();
    const now: string[] = [];
    for (const b of plays) {
      const s = seen.get(b.id)!;
      if (!this.had.has(b.id)) this.had.set(b.id, s.key);
      if (s.status === "running" || s.status === "waiting" || s.skipped || s.missing || !s.inputsFresh || this.had.get(b.id) === s.key) continue;
      this.had.set(b.id, s.key);
      if (b.settings.live === true && s.status !== "done" && s.status !== "failed") now.push(b.id);
    }
    if (now.length) void this.runner.start(now);
  }

  private allowed(): string[] {
    return this.context.globalState.get<string[]>(ALLOWED_KEY, []);
  }

  /** Asks once for each script, and again when its text changes: a script can do whatever the person can. */
  private async allow(kinds: string[], assistant: boolean): Promise<boolean> {
    for (const kind of kinds) {
      const does = this.blocks.behaviour(kind);
      if (!does || !("code" in does) || this.allowed().includes(codeHash(does.code))) continue;
      const [run, look] = ["Allow and Run", "Read the Script"];
      const answer = await vscode.window.showWarningMessage(`Run the script in "${blockKind(kind)?.title ?? kind}"?`, {
        modal: true,
        detail: `${assistant ? `${BY_ASSISTANT}\n\n` : ""}This block runs a script of its own on this PC, with your rights: it can read and change your files and use the internet. Allow it if you trust who wrote it. You are asked again only if the script changes.`,
      }, run, look);
      // Not waited for: until this answers, the runner is still asking, and takes no other press.
      if (answer === look) void vscode.window.showTextDocument(vscode.Uri.file(path.join(this.blocks.files.folder, kind, "run.mjs")), { preview: true });
      if (answer !== run) return false;
      await this.context.globalState.update(ALLOWED_KEY, [...this.allowed().slice(-499), codeHash(does.code)]);
    }
    return true;
  }

  /** A toast for each error, with a way to its block; for more than VS Code shows at once, one for all. */
  private tell(errors: Trouble[]): void {
    const toast = (text: string, inner: string) => {
      const show = "Show Block";
      const spot = this.flat().spots.get(inner);
      void vscode.window.showErrorMessage(text, show).then((answer) => answer === show && spot && this.reveal(spot));
    };
    const say = (e: Trouble) => `${e.title}: ${e.why}`;
    if (errors.length <= 3) for (const e of errors) toast(say(e), e.block);
    else toast(`${errors.length} blocks have errors. The first is ${say(errors[0])}`, errors[0].block);
  }

  private reveal({ id, scope }: Spot): void {
    const [canvas] = this.canvases;
    if (canvas) return canvas.reveal(id, scope);
    this.toReveal = { id, scope };
    void vscode.commands.executeCommand("vscode.openWith", this.uri, "edgefactory.canvas");
  }

  get toReveal(): Wanted | undefined {
    return wanted.get(this.uri.toString());
  }
  set toReveal(block: Wanted | undefined) {
    if (block) wanted.set(this.uri.toString(), block);
    else wanted.delete(this.uri.toString());
  }

  /** Follows the run from a canvas of a pipeline inside this one; gives what ends it. */
  watch(w: Watcher): () => void {
    this.watchers.add(w);
    return () => void this.watchers.delete(w);
  }

  /** Its pipeline's name, and its results' folder. */
  get name(): string {
    return this.pipeline().name;
  }

  attach(canvas: Canvas): void {
    this.canvases.add(canvas);
    this.live();
  }

  detach(canvas: Canvas): void {
    this.canvases.delete(canvas);
    if (this.canvases.size) return;
    for (const w of [...this.watchers]) w.ended();
    this.runner.wind();
    this.changed();
  }

  private pipeline(): Pipeline {
    for (const c of this.canvases) {
      const p = c.pipeline();
      if (p) return (this.last = p);
    }
    return this.last;
  }

  /** The pipeline as it runs, the blocks inside its pipeline blocks among its own (core/pipes.ts). */
  private flat(): Flat {
    return flatten(this.pipeline(), this.inside);
  }

  /** Keeps which result goes on from a block that runs, where the file has it; none: its newest. */
  private async pick(spot: Spot | undefined, take?: string, key?: string): Promise<void> {
    if (!spot) return;
    const { id, inside, scope } = spot;
    await [...this.canvases][0]?.write([{ op: "take", id, ...(inside ? { inside } : {}), ...(take ? { take, key } : {}) }], scope);
  }

  /** What runs for a block of a canvas: itself, or the blocks inside a pipeline block. With no block, all there is at the place. */
  within(id: string | undefined, at = TOP, flat = this.flat()): string[] | undefined {
    if (id === undefined && !at.path.length) return undefined;
    const path = [...at.path, ...(id === undefined ? [] : [id])];
    const own = flat.at(path);
    return own === undefined ? flat.under(path) : [own];
  }

  /**
   * Runs blocks again, or with none named, every block that is not done. A pipeline block runs what in it is not
   * done, and when all of it is, all of it again. `onward`: with every block after them. False when there was nothing
   * to do.
   */
  async start(ids?: readonly string[], at = TOP, onward = false, by?: Asker): Promise<boolean> {
    await trees.refresh();
    if (!ids && !at.path.length) return this.runner.start("all", true, by);
    const flat = this.flat();
    const seen = this.runner.see();
    // On the way a Yes or No did not take, or one that waits for the person's answer: a run has nothing to do there.
    const settled = (x: string) => ["done", "skipped"].includes(seen.get(x)?.status ?? "") || !!seen.get(x)?.asked?.unsure;
    const undone = (inner: string[]) => {
      const makes = inner.filter((x) => makesTakes(findBlock(flat.pipeline, x)?.kind ?? ""));
      return { makes, left: makes.filter((x) => !settled(x)) };
    };
    if (!ids) {
      const { left } = undone(this.within(undefined, at, flat)!);
      return left.length > 0 && this.runner.start(left, true, by);
    }
    const what = ids.flatMap((id) => {
      const inner = this.within(id, at, flat)!;
      if (flat.at([...at.path, id]) !== undefined) return inner;
      const { makes, left } = undone(inner);
      return left.length ? left : makes;
    });
    if (!onward) return this.runner.start(what, true, by);
    // After what a pipeline block has done already, only what is not done.
    const rest = undone([...this.runner.onward(ids.flatMap((id) => this.within(id, at, flat)!))]).left;
    return this.runner.start([...new Set([...this.runner.onward(what), ...rest])], true, by);
  }

  private changed(): void {
    // After what is under way: a run may be the one that says so.
    if (this.canvases.size) setImmediate(() => this.live());
    for (const c of this.canvases) c.showState();
    for (const w of this.watchers) w.changed();
    if (this.canvases.size || this.runner.busy) return;
    packing.delete(this.packed);
    this.over();
  }

  /** The result that goes on from a block: one of its own, or for a Pick or a Judge, one of the block's before it; for a Yes or No, the person's answer. */
  async choose(shown: string, takeId: string, inside?: string, place = TOP): Promise<void> {
    const flat = this.flat();
    const id = inside ?? flat.at([...place.path, shown]) ?? "";
    const s = this.runner.see().get(id);
    const take = s && takeOf(s, takeId);
    const block = findBlock(flat.pipeline, id);
    const spot = flat.spots.get(id);
    if (s && block && isYesNo(block.kind)) {
      // The model's own answer is no overruling.
      if (isWay(takeId) && !s.missing) await (s.asked?.model === takeId && !s.asked.old ? this.pick(spot) : this.pick(spot, takeId, s.key));
      return;
    }
    if (!s || !take || !block) return;
    const name = `${take.block}/${take.id}`;
    // The one the model chose is no overruling.
    if (isJudge(block.kind) && name === s.verdict?.name && !s.verdict.old) return this.pick(spot);
    if (isPick(block.kind) || isJudge(block.kind)) return this.pick(spot, name, s.key);
    // The newest goes on by itself, unless it was made with other settings: then the choice is the person's.
    const plain = take === s.takes[s.takes.length - 1] && take.key === s.key;
    await (plain ? this.pick(spot) : this.pick(spot, takeId, s.key));
  }

  /** The block that runs by a name an assistant has for it: one of the canvas, or one inside a pipeline block there. */
  private named(said: string, at: Place, flat: Flat): string | undefined {
    return flat.at([...at.path, said]) ?? (flat.spots.has(said) ? said : undefined);
  }

  /** What a block chooses among, or the results it has, by the names `choose` takes, for an assistant. */
  choices(said: string, at = TOP): { id: string; kind: string; results: string[] } | undefined {
    const flat = this.flat();
    const id = this.named(said, at, flat);
    const s = id === undefined ? undefined : this.runner.see().get(id);
    return s && { id: id!, kind: findBlock(flat.pipeline, id!)!.kind, results: s.takes.map((t) => takeName(s, t)) };
  }

  /** What there is to look at of a block: each of its results, newest last, or what goes out of it. None: there is no such block. */
  looks(said: string, at = TOP): { id?: string; goesOn?: boolean; port?: string; value: Value; model?: string }[] | undefined {
    const flat = this.flat();
    const seen = this.runner.see();
    const one = (outputs: Record<string, Value>, more: { id?: string; goesOn?: boolean; port?: string } = {}) => {
      const all = Object.values(outputs);
      const value = all.find((v) => v.picture || lookAt(v)) ?? all.find((v) => modelIn({ v })) ?? all[0];
      const model = value && modelView({ value })?.key;
      return value ? [{ ...more, value, ...(model ? { model } : {}) }] : [];
    };
    const id = this.named(said, at, flat);
    const s = id === undefined ? undefined : seen.get(id);
    if (s) return s.takes.length ? s.takes.flatMap((t) => one(t.outputs, { id: takeName(s, t), ...(t === s.take ? { goesOn: true } : {}) })) : one(s.outputs);
    const path = [...at.path, said];
    const kind = flat.under(path).length ? blockKind(findBlock(pipelineAt(this.pipeline(), at.path) ?? newPipeline(""), said)?.kind ?? "") : undefined;
    return kind?.outputs.flatMap((o) => {
      const end = portAt(path, o.id, flat);
      const v = seen.get(end.block)?.outputs[end.port];
      return v ? one({ v }, { port: o.id }) : [];
    });
  }

  /** How far the run is; none when nothing runs, waits or went wrong. */
  get progress(): Progress | undefined {
    return this.runner.progress(this.runner.see());
  }

  /** The blocks of a canvas that the run is over, or was. */
  ran(at = TOP): Set<string> {
    const { spots } = this.flat();
    return new Set([...this.runner.over].flatMap((id) => {
      const path = spots.get(id)?.path ?? [];
      return at.path.every((x, i) => path[i] === x) ? path[at.path.length] ?? [] : [];
    }));
  }

  /** Whether a pipeline put in this one's place would have a block that waits to write into a project or the game write something else. */
  wouldWrite(instead: Pipeline): string | undefined {
    const now = this.runner.waitsToWrite();
    if (!now.size) return undefined;
    const { pipeline } = flatten(instead, this.inside);
    const then = this.runner.waitsToWrite(pipeline);
    const other = [...now].find(([id, mark]) => findBlock(pipeline, id) && then.get(id) !== mark);
    return other && titleOf(findBlock(pipeline, other[0])!);
  }

  /** The picture a block shows, or the one of its takes named; for a pipeline block, one of its ports' or of a Pick's in it. */
  fileOf(id: string, which: { take?: string; port?: string; inside?: string } = {}, at = TOP): string | undefined {
    const seen = this.runner.see();
    const flat = this.flat();
    if (which.port !== undefined) {
      const end = portAt([...at.path, id], which.port, flat);
      return seen.get(end.block)?.outputs[end.port]?.file;
    }
    const s = seen.get(which.inside ?? flat.at([...at.path, id]) ?? "");
    const take = which.take ? s && takeOf(s, which.take) : s?.take;
    // What a Yes or No is asked about is shown before it is answered.
    return (shownOf(take?.outputs ?? s?.outputs) ?? shownOf(s?.takes[0]?.outputs))?.file;
  }

  /** The folder of the mod a block packed, as it goes into the game's. */
  modOf(id: string, at = TOP): string | undefined {
    const file = this.runner.see().get(this.flat().at([...at.path, id]) ?? "")?.take?.outputs.mod?.file;
    return file && path.join(path.dirname(file), (JSON.parse(fs.readFileSync(file, "utf8")) as Mod).folder);
  }

  /** The file of the model a block shows, or of one that comes out of a pipeline block. */
  async model(id: string, port: string | undefined, at = TOP): Promise<ArrayBuffer> {
    const seen = this.runner.see();
    const flat = this.flat();
    const end = port === undefined ? undefined : portAt([...at.path, id], port, flat);
    const s = end ? undefined : seen.get(flat.at([...at.path, id]) ?? "");
    const value = end && seen.get(end.block)?.outputs[end.port];
    const file = modelIn(end ? value && { value } : s?.take?.outputs ?? s?.outputs);
    if (!file) throw new Error("The model is not there any more");
    const { size } = await fs.promises.stat(file);
    if (size > MODEL_LIMIT) throw new Error("This model is too large to show in a block");
    const bytes = await fs.promises.readFile(file);
    // A buffer of its own, whole: a small file's bytes lie in one that others share.
    return bytes.byteLength === bytes.buffer.byteLength ? (bytes.buffer as ArrayBuffer) : new Uint8Array(bytes).buffer;
  }

  /** What every block shows; `address` turns a result's file into one the page may load. For a place inside, what the blocks of its pipeline show. */
  views(address: (file: string) => string, at = TOP, shown = this.pipeline()): { blocks: Record<string, BlockView>; progress?: Progress } {
    const seen = this.runner.see();
    const progress = this.runner.progress(seen);
    const flat = this.flat();
    const blocks = Object.fromEntries(shown.blocks.flatMap((b) => {
      const path = [...at.path, b.id];
      const s = seen.get(flat.at(path) ?? "");
      if (s) {
        const shown = this.view(s, address, this.plays([flat.at(path)!]));
        Object.assign(shown, this.waits(flat.at(path)!, flat, seen));
        if ((s.picksFrom?.length ?? 0) > 1) shown.takes = shown.takes.map((t) => ({ ...t, from: flat.spots.get(t.id.split("/")[0])?.path[at.path.length] }));
        return [[b.id, shown]];
      }
      const inner = flat.under(path);
      // Neither: one not saved yet, on a canvas of a pipeline inside.
      return inner.length || b.pipeline ? [[b.id, this.pipeView(b, { path, names: [...at.names, titleOf(b)] }, inner, flat, seen, address)]] : [];
    }));
    return { blocks, ...(progress ? { progress } : {}) };
  }

  /** What a pipeline block shows: how the blocks in it stand as one, what comes out of it, and its Picks. */
  private pipeView(b: Block, at: Place, inner: string[], flat: Flat, seen: ReadonlyMap<string, Seen>, address: (file: string) => string): BlockView {
    const all = inner.map((id) => ({ id, block: findBlock(flat.pipeline, id)!, s: seen.get(id)! }));
    const name = (x: Block) => titleOf(x).slice(at.names.join(", ").length).replace(/^[:,]\s*/, "");
    const working = all.filter((x) => makesTakes(x.block.kind) || isPick(x.block.kind));
    const over = (x: { s: Seen }) => x.s.status === "done" || x.s.status === "skipped";
    const has = (status: Seen["status"]) => working.find((x) => x.s.status === status);
    const failed = all.find((x) => x.s.status === "failed");
    // A Pick waits for the person once what it chooses among is up to date.
    const picking = (x: { s: Seen }) => x.s.status === "pick" && !!x.s.asked || x.s.status === "pick" && !!x.s.picksFrom?.some((f) => seen.get(f)?.status === "done");
    const waits = working.find(picking);
    const status = has("running") ? "running" : failed ? "failed" : waits ? "pick" : has("waiting") ? "waiting"
      : working.length && working.every((x) => x.s.skipped) ? "skipped" : (working.length ? working.every(over) : all.every((x) => !x.s.missing)) ? "done"
        : working.some((x) => x.s.take) ? "stale" : "idle";
    const since = Math.min(...all.flatMap((x) => x.s.since ?? []));
    const next = status === "waiting" || status === "skipped" || status === "running" ? has(status) : undefined;
    const free = working.some((x) => x.s.take?.plan === "free");
    const missing = all.find((x) => x.s.missing)?.s.missing;
    const results = blockKind(b.kind)!.outputs.flatMap((o) => {
      const end = portAt(at.path, o.id, flat);
      const v = seen.get(end.block)?.outputs[end.port];
      if (!v) return [];
      const shown = shownOf({ v });
      const picture = shown && (this.store.holds(shown.file) ? address(shown.file) : this.preview(shown.file));
      const model = modelView({ v });
      const text = picture || model ? undefined : v.text ?? (v.file && path.basename(v.file));
      return [{ port: o.id, title: o.title, ...(picture ? { url: picture, type: v.type, ...(shown.look ? { look: shown.look } : {}) } : {}), ...(model ? { model } : {}), ...(text ? { text: text.slice(0, 2000) } : {}) }];
    });
    const picks = all.filter((x) => (isPick(x.block.kind) || isJudge(x.block.kind) || isYesNo(x.block.kind)) && x.s.takes.length).map((x) => {
      const v = this.view(x.s, address, false);
      return { inner: x.id, title: name(x.block), takes: v.takes, ...(v.take ? { take: v.take } : {}), ...(v.verdict !== undefined ? { verdict: v.verdict } : {}), ...(v.asks ? { asks: v.asks } : {}), waits: picking(x) };
    });
    return {
      status, takes: [], results, picks,
      ...(failed ? { failure: `${name(failed.block)}: ${failed.s.failure}` } : {}),
      ...(all.some((x) => x.s.halted) ? { halted: true } : {}),
      ...(missing ? { missing } : {}),
      ...(Number.isFinite(since) ? { since } : {}),
      ...(next ? this.waits(next.id, flat, seen) : {}),
      ...(free ? { terms: FREE_TERMS } : {}),
      ...(this.plays(inner) ? { playing: true } : {}),
    };
  }

  /** What a waiting block waits for, what skipped one, or how far one is that runs, in words. */
  private waits(id: string, flat: Flat, seen: ReadonlyMap<string, Seen>): { waits?: string } {
    const name = (x: string) => titleOf(findBlock(flat.pipeline, x)!);
    const { status, skipped, says, begun } = seen.get(id)!;
    if (status === "running") return says ? { waits: says } : {};
    if (begun && status !== "waiting") return { waits: "Begun before and not fetched yet: run it again, at no new cost for that part" };
    if (status === "skipped") return { waits: `Skipped: ${name(skipped!.by)} said ${WAYS[skipped!.said]}` };
    const w = status === "waiting" ? waitsFor(flat.pipeline, id, seen) : undefined;
    if (!w) return {};
    const how = !w.choice ? "" : isYesNo(findBlock(flat.pipeline, w.block)!.kind) ? "you to say Yes or No in " : "you to choose in ";
    return { waits: `Waiting for ${how}${name(w.block)}` };
  }

  /** One of these blocks had what plays in the game now played. */
  private plays(ids: readonly string[]): boolean {
    return playing?.run === this && ids.includes(playing.block);
  }

  private view(s: Seen, address: (file: string) => string, playing: boolean): BlockView {
    const takes = s.takes.map((t): TakeView => {
      const image = shownOf(t.outputs);
      const model = modelView(t.outputs);
      const first = Object.values(t.outputs)[0];
      const text = image ? undefined : first?.text ?? [...(first?.file && first.type !== "mod" && first.type !== "gameobject" ? [path.basename(first.file)] : []), ...(t.note ? [t.note] : [])].join("\n");
      const url = image && (this.store.holds(image.file) ? address(image.file) : this.preview(image.file));
      return { id: takeName(s, t), ...(image && url ? { url, type: image.type, ...(image.look ? { look: image.look } : {}) } : {}), ...(model ? { model } : {}), ...(text ? { text: text.slice(0, 2000) } : {}), ...(first?.view && t.note ? { brief: /^.*?\.(?= |$)/.exec(t.note)?.[0] ?? t.note } : {}), ...(first?.type === "mod" ? { mod: true } : {}), about: aboutTake(t) };
    });
    const own = s.takes.length || s.picksFrom ? undefined : shownOf(s.outputs);
    const url = own && this.preview(own.file);
    const model = s.takes.length || s.picksFrom ? undefined : modelView(s.outputs);
    return {
      status: s.status, takes,
      ...(s.take ? { take: takeName(s, s.take) } : {}),
      ...(s.among ? { verdict: verdictOf(s) } : {}),
      ...(s.yesNo ? { verdict: answerOf(s), asks: s.fresh || s.asked?.byHand ? { answer: s.asked!.answer! } : {} } : {}),
      ...(s.failure ? { failure: s.failure } : {}),
      ...(s.halted ? { halted: true } : {}),
      ...(s.missing ? { missing: s.missing } : {}),
      ...(s.since ? { since: s.since } : {}),
      ...(playing ? { playing } : {}),
      ...(s.take?.plan === "free" ? { terms: FREE_TERMS } : {}),
      ...(url ? { url } : {}),
      ...(model ? { model } : {}),
    };
  }

  /** A picture from anywhere on this PC, as data: the page may load files only from the results folder. */
  private preview(file: string): string | undefined {
    try {
      const { size, mtimeMs } = fs.statSync(file);
      const key = `${file}|${size}|${mtimeMs}`;
      if (!this.previews.has(key)) {
        const bytes = size <= PREVIEW_LIMIT ? fs.readFileSync(file) : undefined;
        const is = bytes && pictureOf(bytes);
        for (const old of this.previews.keys()) if (old.startsWith(`${file}|`)) this.previews.delete(old);
        this.previews.set(key, is && `data:image/${is.type};base64,${bytes.toString("base64")}`);
      }
      return this.previews.get(key);
    } catch {
      return undefined;
    }
  }
}

/** The port of the block that has it, for a port of a pipeline block at a place. */
const portAt = ([block, ...inside]: readonly string[], port: string, flat: Flat) => flat.end({ block, port: [...inside, port].join(".") });

/** The picture that shows what came out: a picture itself, or the one an effect plays, with how. */
function shownOf(outputs: Record<string, Value> | undefined): { file: string; type: Value["type"]; look?: Look } | undefined {
  for (const { type, file, look, picture } of Object.values(outputs ?? {})) {
    if (picture) return { file: picture, type };
    if (look) return { file: look.file, type, look: { columns: look.columns, rows: look.rows, seconds: look.seconds, ...(look.colour ? { colour: look.colour } : {}) } };
    if (file && isPicture(type)) return { file, type };
  }
  return undefined;
}

/** The model that came out, or what came of one, when a block can draw it. */
const modelIn = (outputs: Record<string, Value> | undefined): string | undefined => Object.values(outputs ?? {}).map((v) => v.view ?? (v.type === "model" ? v.file : undefined)).find((f) => f && /\.glb$/i.test(f));

function modelView(outputs: Record<string, Value> | undefined): ModelView | undefined {
  const file = modelIn(outputs);
  if (!file) return undefined;
  try {
    const { size, mtimeMs } = fs.statSync(file);
    return { key: crypto.createHash("sha1").update(`${file}|${size}|${mtimeMs}`).digest("hex"), ...(size > MODEL_LARGE ? { large: true } : {}) };
  } catch {
    return undefined;
  }
}

/** What a Judge has to say, with the numbers its results have. */
function verdictOf({ among = [], verdict, byHand, take }: Seen): string {
  const number = (name: string | undefined) => {
    const at = among.findIndex((x) => x.name === name);
    return at < 0 ? "" : `${among[at].value.text === undefined ? "Image" : "Text"} ${at + 1}`;
  };
  if (among.length < 2) return among.length ? "Only one came in, so it goes on" : "";
  const chose = verdict && !verdict.old && number(verdict.name);
  const why = chose ? `${chose}: ${verdict.why}` : "";
  if (byHand && take) return `You chose ${number(`${take.block}/${take.id}`)}.${why ? ` The model chose ${why}` : ""}`;
  return why;
}

const WAYS = { yes: "Yes", no: "No" };

/** What a Yes or No has to say; nothing once its answer is for something else. */
function answerOf({ asked }: Seen): string {
  if (!asked) return "";
  const model = asked.old || !asked.why ? "" : `${isWay(asked.model) ? WAYS[asked.model] : "Not sure"}: ${asked.why}`;
  return asked.byHand ? `You said ${WAYS[asked.answer!]}.${model ? ` The model said ${model}` : ""}` : model;
}

/** A take as the page names it: a Pick or a Judge among several blocks has their ids too. */
const takeName = (s: Seen, t: Take): string => ((s.picksFrom?.length ?? 0) > 1 ? `${t.block}/${t.id}` : t.id);
const takeOf = (s: Seen, name: string): Take | undefined => s.takes.find((t) => takeName(s, t) === name);

const dollars = (usd: number, upTo?: boolean): string => (usd < 0.01 ? "less than $0.01" : `${upTo ? "up to" : "about"} $${usd.toFixed(2)}`);

function aboutTake(t: Take): string[] {
  const words = Object.values(t.inputs).flat().filter((x) => !/^[\w-]+\/t\d+$/.test(x));
  return [
    ...(t.date ? [`Made ${new Date(t.date).toLocaleString()}, in ${t.seconds} s`] : [blockKind(t.kind)?.title ?? t.kind]),
    ...(t.model ? [`By ${SERVICES[t.service ?? ""]?.name ?? t.service ?? ""} ${t.model}${t.usd !== undefined ? `, ${dollars(t.usd)}` : ""}${t.credits ? `, ${t.credits} credits` : ""}`] : []),
    ...(t.plan ? [t.plan === "paid" ? "Made on a paid plan: it is yours to use and release" : FREE_TERMS] : []),
    ...(words.length ? [`From: ${words.join("; ")}`] : []),
    ...(t.note ? [t.note] : []),
    ...Object.entries(t.settings).filter(([k, v]) => k !== "provider" && v !== "" && !blockKind(t.kind)?.settings.properties[k]?.runOnly).map(([k, v]) => {
      const s = blockKind(t.kind)?.settings.properties[k];
      return `${s?.title ?? k}: ${s?.enumTitles?.[s.enum?.indexOf(String(v)) ?? -1] ?? v}`;
    }),
  ];
}

const FREE_TERMS = "Made on a free Tripo plan: the rights are Tripo's, so it cannot go in a released mod";

/** Asks before a prop or a material takes the place of one in the project that this block did not put there. */
async function askReplace(name: string, project: string, what: "prop" | "material"): Promise<boolean> {
  const yes = "Replace It";
  return (await vscode.window.showWarningMessage(`${project} already has a ${what} named ${name}. Replace it?`, {
    modal: true,
    detail: `This block did not put it there. Its files in the project are overwritten${what === "material" ? ", for everything that wears it" : ""}. To keep both, cancel and give this one another ${what === "prop" ? "File name" : "Name"} in the block's settings.`,
  }, yes)) === yes;
}

/**
 * Whether the person's Tripo plan is paid or free, which decides whose a model is (Tripo's terms, 5.2). Asked once:
 * the answer is EDGEfab's own setting, so it holds for both tools. False when it is not given.
 */
export async function askTripoPlan(): Promise<boolean> {
  const { readSettings, writeSettings } = edgefabCore();
  const now = readSettings().tripoPlan;
  const picked = await vscode.window.showQuickPick([
    { label: "Paid plan", description: now === "paid" ? "(now)" : "", detail: "The models are yours to use, change and release in mods.", plan: "paid" as const },
    { label: "Free plan", description: now === "free" ? "(now)" : "", detail: "Tripo keeps all rights to the models, so they cannot go in a released mod. Each is marked so.", plan: "free" as const },
    { label: "Read Tripo's terms", detail: "www.tripo3d.ai/terms, section 5.2", plan: undefined },
  ], { title: "Which Tripo plan is your key on?", placeHolder: "Kept with each model. EDGEfab uses the same answer", ignoreFocusOut: true });
  if (!picked) return false;
  if (!picked.plan) {
    await openPage("https://www.tripo3d.ai/terms");
    return false;
  }
  writeSettings({ tripoPlan: picked.plan });
  return true;
}

const BY_ASSISTANT = "An assistant started this run.";

/** Asks before a run of an assistant's writes into a project or the game: one question for the run, with all it would write. */
async function askToWrite(what: { title: string; says: string }[]): Promise<boolean> {
  const yes = "Allow This Run";
  return (await vscode.window.showWarningMessage("Let an assistant's run write into your project or the game?", {
    modal: true,
    detail: [...what.map((w) => `${w.title}: ${w.says}.`), "", `${BY_ASSISTANT} You are asked each time. A run you start yourself is not asked about.`].join("\n"),
  }, yes)) === yes;
}

/** Says what a run will spend and waits for a yes, unless it is under what the person lets go unasked. */
async function agree(costs: { title: string; estimate: Estimate }[], keyOf: (service: string) => Promise<string | undefined>, assistant: boolean): Promise<boolean> {
  const usd = costs.reduce((n, c) => n + c.estimate.usd, 0);
  const calls = costs.reduce((n, c) => n + c.estimate.calls, 0);
  const credits = costs.reduce((n, c) => n + (c.estimate.credits ?? 0), 0);
  // What goes unasked is for the person's own runs: an assistant may start one after another.
  if (!assistant && !credits && usd <= vscode.workspace.getConfiguration("edgefactory").get("spendWithoutAsking", 0)) return true;
  let has = "";
  if (credits) {
    if (!edgefabCore().readSettings().tripoPlan && !(await askTripoPlan())) return false;
    const key = await keyOf("tripo");
    if (!key) return false;
    let left: number;
    try {
      left = await tripoCreditsLeft(key, STAND_IN);
      if (left < credits) throw new Error(`Your Tripo account has ${left} credits left, and this run needs ${credits}`);
    } catch (err) {
      void vscode.window.showErrorMessage(`Nothing was run. ${(err as Error).message}`);
      return false;
    }
    has = `Your Tripo account has ${left} credits left. `;
  }
  const most = (e: Estimate) => e.upTo || e.maybe;
  const services = [...new Set(costs.map((c) => SERVICES[c.estimate.service]?.name ?? c.estimate.service))].join(" and ");
  const besides = [...new Set(costs.flatMap((c) => c.estimate.besides ?? []))];
  const asks = costs.filter((c) => c.estimate.judges);
  const things = costs.some((c) => c.estimate.makes);
  const price = [...(usd || !credits ? [dollars(usd, costs.some((c) => most(c.estimate)))] : []), ...(credits ? [`${credits} Tripo credits`] : [])].join(" and ");
  const yes = things && calls > 1 ? "Run Them" : asks.length === costs.length ? (calls === 1 ? "Ask It" : `Ask ${calls} Times`) : asks.length ? "Run Them" : calls === 1 ? "Make It" : `Make ${calls} Pictures`;
  const answer = await vscode.window.showInformationMessage(`${calls === 1 ? "1 call" : `${costs.some((c) => c.estimate.maybe) ? "Up to " : ""}${calls} calls`} to ${services}, ${price}`, {
    modal: true,
    detail: [
      ...costs.map((c) => `${c.title}: ${c.estimate.judges ? `looks at ${c.estimate.upTo ? "up to " : ""}${c.estimate.judges}` : c.estimate.makes ?? (c.estimate.calls === 1 ? "1 picture" : `${c.estimate.calls} pictures`)}, ${c.estimate.credits !== undefined ? `${c.estimate.credits} credits` : dollars(c.estimate.usd, c.estimate.upTo)}${c.estimate.maybe ? ", if a Yes or No sends it there" : ""}`),
      "",
      `${assistant ? `${BY_ASSISTANT} ` : ""}${has}Paid from your own ${services} account.${usd ? ` The figure is an estimate; it leaves out ${besides.length ? besides.join(" and ") : "the words sent, which add very little"}.` : ""}`,
    ].join("\n"),
  }, yes);
  return answer === yes;
}
