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
import { Pipeline, findBlock, newPipeline } from "./core/pipeline";
import { Progress, Take, Value, World, isPick } from "./core/state";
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

  constructor(private readonly context: vscode.ExtensionContext, private readonly blocks: Catalogue) {}

  of(document: vscode.TextDocument): Run {
    const key = document.uri.toString();
    let run = this.open.get(key);
    if (!run) this.open.set(key, (run = new Run(this.context, this.blocks, document.uri, () => this.open.delete(key))));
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

  constructor(private readonly context: vscode.ExtensionContext, private readonly blocks: Catalogue, private readonly uri: vscode.Uri, private readonly over: () => void) {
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
      pipeline: () => this.pipeline(),
      world: this.world,
      store: this.store,
      worker: (kind) => this.worker(kind),
      allow: (kinds) => this.allow(kinds),
      agree,
      key: async (service) => (STAND_IN ? "stand-in" : serviceKey(this.context, service)),
      newest: async (id) => this.write([{ op: "take", id }]),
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
    const toast = (text: string, block: string) => {
      const show = "Show Block";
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

  private async write(ops: Op[]): Promise<void> {
    await [...this.canvases][0]?.write(ops);
  }

  private changed(): void {
    for (const c of this.canvases) c.showState();
    if (!this.canvases.size && !this.runner.busy) this.over();
  }

  /** The result that goes on from a block: one of its own, or for a Pick, one of the block's before it. */
  async choose(id: string, takeId: string): Promise<void> {
    const s = this.runner.see().get(id);
    const take = s?.takes.find((t) => t.id === takeId);
    const block = findBlock(this.pipeline(), id);
    if (!s || !take || !block) return;
    if (isPick(block.kind)) return this.write([{ op: "take", id, take: `${s.picksFrom}/${takeId}`, key: s.key }]);
    // The newest goes on by itself, unless it was made with other settings: then the choice is the person's.
    const plain = take === s.takes[s.takes.length - 1] && take.key === s.key;
    await this.write([plain ? { op: "take", id } : { op: "take", id, take: takeId, key: s.key }]);
  }

  /** The picture a block shows, or the one of its takes named. */
  fileOf(id: string, takeId?: string): string | undefined {
    const s = this.runner.see().get(id);
    const take = takeId ? s?.takes.find((t) => t.id === takeId) : s?.take;
    return imageIn(take?.outputs ?? s?.outputs)?.file;
  }

  /** What every block shows; `address` turns a result's file into one the page may load. */
  views(address: (file: string) => string): { blocks: Record<string, BlockView>; progress?: Progress } {
    const seen = this.runner.see();
    const progress = this.runner.progress(seen);
    return { blocks: Object.fromEntries([...seen].map(([id, s]) => [id, this.view(s, address)])), ...(progress ? { progress } : {}) };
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
