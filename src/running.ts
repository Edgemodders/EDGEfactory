// A pipeline's runs in VS Code: one runner per file, shared by the canvases that show it, with the question
// before a paid call, the keys, and what each block shows. What runs when a canvas closes ends and is kept.
import * as vscode from "vscode";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { codeHash } from "./blocks/files";
import { Catalogue } from "./catalogue";
import { blockKind } from "./core/blocks";
import { Op } from "./core/ops";
import { Block, Pipeline, findBlock, newPipeline, titleOf } from "./core/pipeline";
import { Flat, flatten } from "./core/pipes";
import { Progress, Take, Value, World, isPick, makesTakes } from "./core/state";
import { SERVICES, serviceKey } from "./keys";
import { BlockView, TakeView } from "./messages";
import { upscale } from "./run/local";
import { textToImage } from "./run/openai";
import { ownWorker } from "./run/own";
import { pictureOf } from "./run/pictures";
import { Estimate, Runner, Seen, Trouble, Worker } from "./run/runner";
import { Store, resultsFolder } from "./run/store";

/** A stand-in for the image services, for the tests: on this PC only, and no real key goes to it. */
const STAND_IN = /^http:\/\/127\.0\.0\.1:\d+$/.exec(process.env.EDGEFACTORY_IMAGES ?? "")?.[0];
const PICTURES = textToImage(STAND_IN);
const WORKERS: Record<string, Worker> = { upscale, "text-to-image": PICTURES };
const ALLOWED_KEY = "edgefactory.allowedScripts";
/** The largest picture from outside the results folder shown in its block. */
const PREVIEW_LIMIT = 16 * 1024 * 1024;

/** A canvas that shows the pipeline. */
export interface Canvas {
  readonly document: vscode.TextDocument;
  pipeline(): Pipeline | undefined;
  write(ops: Op[]): Promise<void>;
  showState(): void;
  reveal(block: string): void;
}

/** Blocks to go to once the canvas of their file is open again, by its address. */
const wanted = new Map<string, string>();

export class Runs {
  private readonly open = new Map<string, Run>();

  constructor(private readonly context: vscode.ExtensionContext, private readonly blocks: Catalogue, private readonly inside: (kind: string) => Pipeline | undefined) {}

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
  /** The pipeline as last read whole: while the file is being mended by hand, runs go on from it. */
  private last: Pipeline = newPipeline("");
  private readonly world: World;
  private readonly previews = new Map<string, string | undefined>();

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
    };
    this.runner = new Runner({
      pipeline: () => this.flat().pipeline,
      world: this.world,
      store: this.store,
      worker: (kind) => this.worker(kind),
      allow: (kinds) => this.allow(kinds),
      agree,
      key: async (service) => (STAND_IN ? "stand-in" : serviceKey(this.context, service)),
      newest: async (id) => this.write([{ op: "take", ...this.place(id) }]),
      failed: (errors) => this.tell(errors),
      changed: () => this.changed(),
      atOnce: () => vscode.workspace.getConfiguration("edgefactory").get("atOnce", 2),
    });
  }

  private worker(kind: string): Worker | undefined {
    const does = this.blocks.behaviour(kind);
    const k = blockKind(kind);
    return does && k ? ownWorker(k, does, PICTURES, (hash) => this.allowed().includes(hash)) : WORKERS[kind];
  }

  private allowed(): string[] {
    return this.context.globalState.get<string[]>(ALLOWED_KEY, []);
  }

  /** Asks once for each script, and again when its text changes: a script can do whatever the person can. */
  private async allow(kinds: string[]): Promise<boolean> {
    for (const kind of kinds) {
      const does = this.blocks.behaviour(kind);
      if (!does || !("code" in does) || this.allowed().includes(codeHash(does.code))) continue;
      const [run, look] = ["Allow and Run", "Read the Script"];
      const answer = await vscode.window.showWarningMessage(`Run the script in "${blockKind(kind)?.title ?? kind}"?`, {
        modal: true,
        detail: "This block runs a script of its own on this PC, with your rights: it can read and change your files and use the internet. Allow it if you trust who wrote it. You are asked again only if the script changes.",
      }, run, look);
      if (answer === look) await vscode.window.showTextDocument(vscode.Uri.file(path.join(this.blocks.files.folder, kind, "run.mjs")), { preview: true });
      if (answer !== run) return false;
      await this.context.globalState.update(ALLOWED_KEY, [...this.allowed().slice(-499), codeHash(does.code)]);
    }
    return true;
  }

  /** A toast for each error, with a way to its block; for more than VS Code shows at once, one for all. */
  private tell(errors: Trouble[]): void {
    const toast = (text: string, inner: string) => {
      const show = "Show Block";
      const block = this.place(inner).id;
      void vscode.window.showErrorMessage(text, show).then((answer) => answer === show && this.reveal(block));
    };
    const say = (e: Trouble) => `${e.title}: ${e.why}`;
    if (errors.length <= 3) for (const e of errors) toast(say(e), e.block);
    else toast(`${errors.length} blocks have errors. The first is ${say(errors[0])}`, errors[0].block);
  }

  private reveal(block: string): void {
    const [canvas] = this.canvases;
    if (canvas) return canvas.reveal(block);
    this.toReveal = block;
    void vscode.commands.executeCommand("vscode.openWith", this.uri, "edgefactory.canvas");
  }

  get toReveal(): string | undefined {
    return wanted.get(this.uri.toString());
  }
  set toReveal(block: string | undefined) {
    if (block) wanted.set(this.uri.toString(), block);
    else wanted.delete(this.uri.toString());
  }

  attach(canvas: Canvas): void {
    this.canvases.add(canvas);
  }

  detach(canvas: Canvas): void {
    this.canvases.delete(canvas);
    if (this.canvases.size) return;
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

  /** Where a running block is on the canvas: itself, or the pipeline block it is inside. */
  private place(id: string): { id: string; inside?: string } {
    const at = this.flat().owners.get(id);
    return at ? { id: at.block, inside: at.inner } : { id };
  }

  /** What runs for a block of the canvas: itself, or the blocks inside a pipeline block. */
  within(id: string | undefined, flat = this.flat()): string[] | undefined {
    if (id === undefined) return undefined;
    const inner = [...flat.owners].filter(([, at]) => at.block === id).map(([x]) => x);
    return inner.length ? inner : [id];
  }

  /**
   * Runs blocks again, or with none named, every block that is not done. A pipeline block runs what in it is not
   * done, and when all of it is, all of it again. False when there was nothing to do.
   */
  async start(ids?: readonly string[]): Promise<boolean> {
    if (!ids) return this.runner.start("all");
    const flat = this.flat();
    const seen = this.runner.see();
    const what = ids.flatMap((id) => {
      const inner = this.within(id, flat)!;
      if (inner[0] === id) return inner;
      const makes = inner.filter((x) => makesTakes(findBlock(flat.pipeline, x)!.kind));
      const left = makes.filter((x) => seen.get(x)?.status !== "done");
      return left.length ? left : makes;
    });
    return this.runner.start(what);
  }

  private async write(ops: Op[]): Promise<void> {
    await [...this.canvases][0]?.write(ops);
  }

  private changed(): void {
    for (const c of this.canvases) c.showState();
    if (!this.canvases.size && !this.runner.busy) this.over();
  }

  /** The result that goes on from a block: one of its own, or for a Pick, one of the block's before it. */
  async choose(outer: string, takeId: string, inside?: string): Promise<void> {
    const id = inside === undefined ? outer : `${outer}-${inside}`;
    const s = this.runner.see().get(id);
    const take = s?.takes.find((t) => t.id === takeId);
    const block = findBlock(this.flat().pipeline, id);
    const at = { id: outer, ...(inside === undefined ? {} : { inside }) };
    if (!s || !take || !block) return;
    if (isPick(block.kind)) return this.write([{ op: "take", ...at, take: `${s.picksFrom}/${takeId}`, key: s.key }]);
    // The newest goes on by itself, unless it was made with other settings: then the choice is the person's.
    const plain = take === s.takes[s.takes.length - 1] && take.key === s.key;
    await this.write([plain ? { op: "take", ...at } : { op: "take", ...at, take: takeId, key: s.key }]);
  }

  /** The picture a block shows, or the one of its takes named; for a pipeline block, one of its ports' or of a Pick's in it. */
  fileOf(id: string, which: { take?: string; port?: string; inside?: string } = {}): string | undefined {
    const seen = this.runner.see();
    if (which.port !== undefined) {
      const end = this.flat().end({ block: id, port: which.port });
      return seen.get(end.block)?.outputs[end.port]?.file;
    }
    const s = seen.get(which.inside === undefined ? id : `${id}-${which.inside}`);
    const take = which.take ? s?.takes.find((t) => t.id === which.take) : s?.take;
    return imageIn(take?.outputs ?? s?.outputs)?.file;
  }

  /** What every block shows; `address` turns a result's file into one the page may load. */
  views(address: (file: string) => string): { blocks: Record<string, BlockView>; progress?: Progress } {
    const seen = this.runner.see();
    const progress = this.runner.progress(seen);
    const flat = this.flat();
    const blocks = Object.fromEntries(this.pipeline().blocks.map((b) => {
      const inner = this.within(b.id, flat)!;
      return [b.id, inner[0] === b.id ? this.view(seen.get(b.id)!, address) : this.pipeView(b, inner, flat, seen, address)];
    }));
    return { blocks, ...(progress ? { progress } : {}) };
  }

  /** What a pipeline block shows: how the blocks in it stand as one, what comes out of it, and its Picks. */
  private pipeView(b: Block, inner: string[], flat: Flat, seen: ReadonlyMap<string, Seen>, address: (file: string) => string): BlockView {
    const all = inner.map((id) => ({ id, block: findBlock(flat.pipeline, id)!, s: seen.get(id)! }));
    const name = (x: Block) => titleOf(x).slice(titleOf(b).length).replace(/^[:,]\s*/, "");
    const working = all.filter((x) => makesTakes(x.block.kind) || isPick(x.block.kind));
    const has = (status: Seen["status"]) => working.find((x) => x.s.status === status);
    const failed = all.find((x) => x.s.status === "failed");
    // A Pick waits for the person once what it chooses among is up to date.
    const picking = (x: { s: Seen }) => x.s.status === "pick" && seen.get(x.s.picksFrom!)?.status === "done";
    const waits = working.find(picking);
    const status = has("running") ? "running" : failed ? "failed" : waits ? "pick" : has("waiting") ? "waiting"
      : (working.length ? working.every((x) => x.s.status === "done") : all.every((x) => !x.s.missing)) ? "done"
        : working.some((x) => x.s.take) ? "stale" : "idle";
    const since = Math.min(...all.flatMap((x) => x.s.since ?? []));
    const missing = all.find((x) => x.s.missing)?.s.missing;
    const results = blockKind(b.kind)!.outputs.flatMap((o) => {
      const end = flat.end({ block: b.id, port: o.id });
      const v = seen.get(end.block)?.outputs[end.port];
      if (!v) return [];
      const picture = v.file && (v.type === "image" || v.type === "views") ? (this.store.holds(v.file) ? address(v.file) : this.preview(v.file)) : undefined;
      const text = picture ? undefined : v.text ?? (v.file && path.basename(v.file));
      return [{ port: o.id, title: o.title, ...(picture ? { url: picture } : {}), ...(text ? { text: text.slice(0, 2000) } : {}) }];
    });
    const picks = all.filter((x) => isPick(x.block.kind) && x.s.takes.length).map((x) => {
      const v = this.view(x.s, address);
      return { inner: flat.owners.get(x.id)!.inner, title: name(x.block), takes: v.takes, ...(v.take ? { take: v.take } : {}), waits: picking(x) };
    });
    return {
      status, takes: [], results, picks,
      ...(failed ? { failure: `${name(failed.block)}: ${failed.s.failure}` } : {}),
      ...(all.some((x) => x.s.halted) ? { halted: true } : {}),
      ...(missing ? { missing } : {}),
      ...(Number.isFinite(since) ? { since } : {}),
    };
  }

  private view(s: Seen, address: (file: string) => string): BlockView {
    const takes = s.takes.map((t): TakeView => {
      const image = imageIn(t.outputs);
      const first = Object.values(t.outputs)[0];
      const text = image ? undefined : first?.text ?? (first?.file && path.basename(first.file));
      return { id: t.id, ...(image ? { url: address(image.file!) } : {}), ...(text ? { text: text.slice(0, 2000) } : {}), about: aboutTake(t) };
    });
    const own = s.takes.length || s.picksFrom ? undefined : imageIn(s.outputs);
    const url = own && this.preview(own.file!);
    return {
      status: s.status, takes,
      ...(s.take ? { take: s.take.id } : {}),
      ...(s.failure ? { failure: s.failure } : {}),
      ...(s.halted ? { halted: true } : {}),
      ...(s.missing ? { missing: s.missing } : {}),
      ...(s.since ? { since: s.since } : {}),
      ...(url ? { url } : {}),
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

const imageIn = (outputs: Record<string, Value> | undefined): Value | undefined => Object.values(outputs ?? {}).find((v) => (v.type === "image" || v.type === "views") && v.file);

const dollars = (usd: number): string => (usd < 0.01 ? "less than $0.01" : `about $${usd.toFixed(2)}`);

function aboutTake(t: Take): string[] {
  const words = Object.values(t.inputs).flat().filter((x) => !/^[\w-]+\/t\d+$/.test(x));
  return [
    `Made ${new Date(t.date).toLocaleString()}, in ${t.seconds} s`,
    ...(t.model ? [`By ${SERVICES[t.service ?? ""]?.name ?? t.service ?? ""} ${t.model}${t.usd !== undefined ? `, ${dollars(t.usd)}` : ""}`] : []),
    ...(words.length ? [`From: ${words.join("; ")}`] : []),
    ...Object.entries(t.settings).filter(([k]) => k !== "count" && k !== "provider").map(([k, v]) => `${k}: ${v}`),
  ];
}

/** Says what a run will spend and waits for a yes, unless it is under what the person lets go unasked. */
async function agree(costs: { title: string; estimate: Estimate }[]): Promise<boolean> {
  const usd = costs.reduce((n, c) => n + c.estimate.usd, 0);
  const calls = costs.reduce((n, c) => n + c.estimate.calls, 0);
  if (usd <= vscode.workspace.getConfiguration("edgefactory").get("spendWithoutAsking", 0)) return true;
  const services = [...new Set(costs.map((c) => SERVICES[c.estimate.service]?.name ?? c.estimate.service))].join(" and ");
  const besides = [...new Set(costs.flatMap((c) => c.estimate.besides ?? []))];
  const yes = calls === 1 ? "Make It" : `Make ${calls} Pictures`;
  const answer = await vscode.window.showInformationMessage(`${calls === 1 ? "1 call" : `${calls} calls`} to ${services}, ${dollars(usd)}`, {
    modal: true,
    detail: [
      ...costs.map((c) => `${c.title}: ${c.estimate.calls === 1 ? "1 picture" : `${c.estimate.calls} pictures`}, ${dollars(c.estimate.usd)}`),
      "",
      `Paid from your own ${services} account. The figure is an estimate; it leaves out ${besides.length ? besides.join(" and ") : "the words sent, which add very little"}.`,
    ].join("\n"),
  }, yes);
  return answer === yes;
}
