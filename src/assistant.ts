// What an assistant asks of the open EDGEfactory (door.ts): its pipelines, one of them, and changes to one, which are
// made on its canvas as if by hand. Nothing here runs a block.
import * as vscode from "vscode";
import * as fs from "node:fs";
import * as path from "node:path";
import { PIPELINE_PREFIX } from "./core/blocks";
import { Request, described } from "./core/assist";
import { FILE_ENDING, parsePipeline } from "./core/pipeline";
import { fileOfKind, pipelineKindOf } from "./core/pipes";
import { deskFolder, fileNameProblem, onDesk } from "./desk";
import { Answers, Hello, isNamed } from "./door";
import { CanvasProvider } from "./editor";
import { canon } from "./paths";
import { Pipes } from "./pipes";
import { PipelinesView } from "./views";

interface Named {
  name: string;
  file: string;
}
const named = (file: string): Named => ({ name: path.basename(file).replace(FILE_ENDING, ""), file });

export class Assistant implements vscode.Disposable {
  private used = Date.now();
  private readonly subs = vscode.window.onDidChangeWindowState((e) => e.focused && (this.used = Date.now()));

  constructor(private readonly canvases: CanvasProvider, private readonly pipelines: PipelinesView, private readonly pipes: Pipes) {}

  dispose(): void {
    this.subs.dispose();
  }

  readonly answers: Answers = {
    hello: (): Hello => ({ used: vscode.window.state.focused ? Date.now() : this.used, open: this.canvases.open().map(named) }),
    read: (args: { pipeline?: string }) => (args.pipeline === undefined ? this.list() : this.read(args.pipeline)),
    edit: (args: Request & { pipeline?: string; new?: { name: string; folder?: string } }) => this.edit(args),
  };

  private async list() {
    const open = this.canvases.open();
    const [front] = open;
    const all = [...new Set([...open, ...(await this.pipelines.list()).map((u) => u.fsPath)].map(canon))];
    return {
      pipelines: all.map((file) => ({ ...named(file), kind: pipelineKindOf(file), ...(open.some((f) => canon(f) === file) ? { open: true } : {}), ...(front && canon(front) === file ? { inFront: true } : {}), ...(onDesk(file) ? { onDesk: true } : {}) })),
      desk: deskFolder(),
    };
  }

  /** The file of the pipeline meant: an open one first, then one of the list, or any by its full path. */
  private async find(said: string): Promise<string> {
    const pick = (files: string[]) => [...new Set(files.map(canon))].filter((f) => isNamed(named(f), said));
    const open = pick(this.canvases.open());
    const all = open.length ? open : pick((await this.pipelines.list()).map((u) => u.fsPath));
    if (all.length === 1) return all[0];
    if (all.length) throw new Error(`There are ${all.length} pipelines called "${said}". Say which by its file: ${all.join(", ")}`);
    if (path.isAbsolute(said) && said.toLowerCase().endsWith(FILE_ENDING) && fs.existsSync(said)) return canon(said);
    throw new Error(`There is no pipeline "${said}". factory_read with nothing named lists them`);
  }

  private async read(said: string) {
    const file = await this.find(said);
    const canvas = this.canvases.canvas(file);
    if (canvas) return { ...named(file), open: true, ...canvas.told() };
    const { pipeline, error } = parsePipeline(await fs.promises.readFile(file, "utf8"), named(file).name);
    if (!pipeline) throw new Error(`${named(file).name} cannot be read: ${error}`);
    return { ...named(file), open: false, note: "It is not open in EDGEfactory, so how its blocks stand is not told", ...described(this.pipes.inDocument(pipeline, file)) };
  }

  private async edit({ pipeline, new: made, ...request }: Request & { pipeline?: string; new?: { name: string; folder?: string } }) {
    if ((pipeline === undefined) === (made === undefined)) throw new Error("Name the pipeline to change, or give `new` to make one");
    for (const a of request.add ?? []) {
      if (!a.kind.startsWith(PIPELINE_PREFIX)) continue;
      const inside = fileOfKind(a.kind);
      if (!path.isAbsolute(inside) || !fs.existsSync(inside)) throw new Error(`"${a.kind}" is not a pipeline that can be a block: factory_read lists each with its kind. Nothing was changed`);
      a.kind = this.pipes.know(inside);
    }
    let file: string;
    if (made) {
      const folder = made.folder ?? deskFolder();
      if (!path.isAbsolute(folder)) throw new Error(`"${folder}" is not a whole path to a folder`);
      if (made.folder !== undefined && !fs.existsSync(folder)) throw new Error(`There is no folder ${folder}`);
      const no = fileNameProblem(made.name, folder);
      if (no) throw new Error(no);
      file = path.join(folder, `${made.name.trim()}${FILE_ENDING}`);
      await this.pipelines.make(vscode.Uri.file(file));
    } else file = await this.find(pipeline!);
    const canvas = await this.canvases.show(file);
    try {
      const { added } = await canvas.changeFor(request);
      return { ...named(file), ...(added.length ? { added } : {}), ...canvas.told(), undo: "The person can take all of this back with one Ctrl+Z" };
    } catch (err) {
      if (!made) throw err;
      throw new Error(`The pipeline "${made.name.trim()}" was made and is empty: ${(err as Error).message}. Go on with it by its name`);
    }
  }
}
