// The pipelines that can be blocks (core/pipes.ts), in VS Code: each pipeline file known (the Pipelines view's,
// and any one a pipeline names), read from disk, its block worked out with the ones it holds first, and worked out
// again when a pipeline file is saved, made or taken away. A pipeline open in an editor counts as saved on disk.
import * as vscode from "vscode";
import * as fs from "node:fs";
import * as path from "node:path";
import { BlockKind, blockKind, pipelineKinds, setPipelineKinds } from "./core/blocks";
import { Block, FILE_ENDING, Pipeline, parsePipeline } from "./core/pipeline";
import { PIPELINE_KIND, Paths, brokenPipelineKind, fileOfKind, loopKind, pipelineKind, pipelineKindOf, pipesIn, pipesOut, sameFile, withFullPaths } from "./core/pipes";
import { Groups } from "./messages";
import { canon, pathsOf } from "./paths";
import { PipelinesView } from "./views";

const key = (file: string) => file.replace(/\\/g, "/").toLowerCase();

/** Its blocks, those of its embedded pipelines too. */
const everyBlock = (p: Pipeline): Block[] => p.blocks.flatMap((b) => [b, ...(b.pipeline ? everyBlock(b.pipeline) : [])]);
/** The pipeline files it names, in full. */
const namedIn = (p: Pipeline, paths: Paths): string[] =>
  everyBlock(p).flatMap((b) => (b.kind === PIPELINE_KIND && !b.pipeline && typeof b.settings.file === "string" && b.settings.file.trim() ? [paths.full(b.settings.file)] : []));

interface Read {
  pipeline?: Pipeline;
  error?: string;
  /** The pipelines it names, in full. */
  names: string[];
}

export class Pipes implements vscode.Disposable {
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChange = this.changed.event;
  private readonly subs: vscode.Disposable[];
  private reads = new Map<string, Read>();
  private kinds = new Map<string, BlockKind>();
  /** Each pipeline as it runs inside another: in memory, its files named in full. */
  private readonly held = new Map<string, Pipeline>();
  /** Files named by an open pipeline that are not in the Pipelines view. */
  private readonly named = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly view: PipelinesView) {
    const watcher = vscode.workspace.createFileSystemWatcher(`**/*${FILE_ENDING}`);
    const soon = () => {
      clearTimeout(this.timer);
      this.timer = setTimeout(() => void this.refresh(), 200);
    };
    this.subs = [this.changed, watcher, watcher.onDidCreate(soon), watcher.onDidChange(soon), watcher.onDidDelete(soon), view.onDidChange(soon),
      vscode.workspace.onDidSaveTextDocument((d) => d.uri.path.endsWith(FILE_ENDING) && soon())];
  }

  dispose(): void {
    clearTimeout(this.timer);
    for (const s of this.subs) s.dispose();
  }

  /** Reads every pipeline again and tells the canvases. */
  async refresh(): Promise<void> {
    const files = await this.view.list();
    this.reads = new Map();
    this.kinds = new Map();
    this.held.clear();
    for (const f of [...files.map((u) => canon(u.fsPath)), ...this.named]) this.kindOf(f);
    this.changed.fire();
  }

  /** A document's pipeline as it is in memory: its pipeline blocks known by their files in full. */
  inDocument(p: Pipeline, from: string): Pipeline {
    const file = canon(from);
    const paths = pathsOf(file);
    let added = false;
    for (const named of namedIn(p, paths)) {
      if (this.kinds.has(key(`pipeline:${named}`))) continue;
      this.named.add(named);
      this.kindOf(named);
      added = true;
    }
    const inside = pipesIn(p, paths, file);
    for (const b of everyBlock(inside)) if (b.kind.includes("|in:") && !blockKind(b.kind)) this.put(loopKind(blockKind(`pipeline:${fileOfKind(b.kind)}`)!, file), `${b.kind}`);
    if (added) this.changed.fire();
    return inside;
  }

  outDocument(p: Pipeline, file: string): Pipeline {
    return pipesOut(p, pathsOf(canon(file)));
  }

  /** The block kind of a pipeline just made, before the watcher tells of its file. */
  know(file: string): string {
    const full = canon(file);
    this.named.add(full);
    return this.kindOf(full).kind;
  }

  /** A pipeline block's pipeline, to run inside another. */
  readonly inside = (kind: string): Pipeline | undefined => this.held.get(key(kind));

  /** Why a pipeline cannot hold this one: it is the pipeline, or holds it. */
  refuses(kind: string, from: string): string | undefined {
    const file = canon(from);
    const k = blockKind(kind); // an embedded one has no file, and holds what is in it
    if (sameFile(fileOfKind(kind), file) || k?.holds?.some((h) => sameFile(h, file))) return "A pipeline cannot hold itself, or a pipeline that holds it";
    return undefined;
  }

  /** The pipelines known so far, for a canvas that opens: its own blocks' are among them (inDocument). */
  known(): readonly BlockKind[] {
    return pipelineKinds();
  }

  /** The pipelines drawer of a canvas: every pipeline but itself and those that hold it, by the Pipelines view's groups. */
  async drawer(file: string): Promise<{ kinds: readonly BlockKind[]; groups: Groups; barred: string[] }> {
    const groups = (await this.view.groupsOf()).map((g) => ({ name: g.name, kinds: g.files.map((f) => `pipeline:${canon(f.fsPath)}`).filter((k) => blockKind(k) && !this.refuses(k, file)) }));
    return { kinds: pipelineKinds(), groups, barred: pipelineKinds().map((k) => k.kind).filter((k) => this.refuses(k, file)) };
  }

  private put(kind: BlockKind, id = kind.kind): void {
    this.kinds.set(key(id), { ...kind, kind: id });
    setPipelineKinds([...this.kinds.values()]);
  }

  private read(file: string): Read {
    const had = this.reads.get(key(file));
    if (had) return had;
    const name = path.basename(file).replace(FILE_ENDING, "");
    let r: Read;
    try {
      const { pipeline, error } = parsePipeline(fs.readFileSync(file, "utf8"), name);
      const paths = pathsOf(file);
      r = error ? { error: `${name} cannot be read: ${error}`, names: [] } : { pipeline, names: namedIn(pipeline!, paths) };
    } catch {
      r = { error: `The pipeline "${name}" is not there`, names: [] };
    }
    this.reads.set(key(file), r);
    for (const n of r.names) this.read(n);
    return r;
  }

  /** Every pipeline a pipeline holds, at any depth. */
  private holds(file: string): string[] {
    const seen = new Map<string, string>();
    const todo = [...this.read(file).names];
    while (todo.length) {
      const f = todo.pop()!;
      if (seen.has(key(f))) continue;
      seen.set(key(f), f);
      todo.push(...this.read(f).names);
    }
    return [...seen.values()];
  }

  private kindOf(file: string): BlockKind {
    const had = this.kinds.get(key(`pipeline:${file}`));
    if (had) return had;
    const r = this.read(file);
    const name = r.pipeline?.name ?? path.basename(file).replace(FILE_ENDING, "");
    const holds = this.holds(file);
    if (r.error) {
      this.put(brokenPipelineKind(file, name, r.error));
    } else if (holds.some((h) => sameFile(h, file))) {
      this.put(brokenPipelineKind(file, name, "It holds itself, through the pipelines in it: a pipeline cannot hold itself"));
    } else {
      for (const n of r.names) this.kindOf(n);
      const folder = path.dirname(vscode.workspace.asRelativePath(file, false)).replace(/^\.$/, "this folder");
      const p = pipesIn(r.pipeline!, pathsOf(file), file);
      this.held.set(key(pipelineKindOf(file)), withFullPaths(p, pathsOf(file)));
      this.put(pipelineKind(p, file, folder, holds));
    }
    return this.kinds.get(key(`pipeline:${file}`))!;
  }
}
