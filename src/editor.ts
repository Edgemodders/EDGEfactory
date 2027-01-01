// The canvas: a custom editor over a *.factory.json document. The document is the pipeline; every change
// from the page (src/webview/canvas.ts) goes through it, so undo, redo, save and the dirty mark are VS
// Code's own. The pattern is EDGEspace's level editor.
import * as vscode from "vscode";
import { AutoSave } from "./autoSave";
import { openPage } from "./browser";
import * as crypto from "node:crypto";
import * as path from "node:path";
import { Catalogue } from "./catalogue";
import { Planned, Request, described, plan } from "./core/assist";
import { PIPELINE_PREFIX, blockKind } from "./core/blocks";
import { Moved, embedded, knowEmbedded, outsideOf, pipelineAt } from "./core/embedded";
import { fileOfKind, sameFile } from "./core/pipes";
import { readQuick } from "./core/quick";
import { deskNameProblem, putOnDesk } from "./desk";
import { Pipes } from "./pipes";
import { Op, applyOpsAt, heldBetween, readClip, replaceOps, sharedPorts } from "./core/ops";
import { FILE_ENDING, Pipeline, findBlock, highestId, newPipeline, nextId, parsePipeline, serializePipeline, titleOf } from "./core/pipeline";
import { settingOf } from "./core/settings";
import { BlockView, Groups, ToExtension, ToPage } from "./messages";
import { resultsFolder } from "./run/store";
import { Canvas, Place, Run, Runs, Wanted } from "./running";

export const CANVAS_VIEW_TYPE = "edgefactory.canvas";
const DRAWER_KEY = "edgefactory.drawer";
const QUICK_KEY = "edgefactory.quick";
/** How many of a block's results an assistant is told of, the newest. */
const RESULTS_TOLD = 6;
/** How long the page has to draw a model. */
const STILL_MS = 20_000;

export class CanvasProvider implements vscode.CustomTextEditorProvider {
  private readonly sessions = new Set<CanvasSession>();
  /** The canvas last in front: where the side bar's blocks go. */
  private last: CanvasSession | undefined;
  private readonly runs: Runs;

  constructor(private readonly context: vscode.ExtensionContext, private readonly blocks: Catalogue, private readonly pipes: Pipes, private readonly opened: (file: vscode.Uri) => void) {
    this.runs = new Runs(context, blocks, pipes.inside);
    context.subscriptions.push(blocks.onDidChange(() => {
      for (const s of this.sessions) s.blocksChanged();
    }), pipes.onDidChange(() => {
      for (const s of this.sessions) s.pipesChanged();
    }));
  }

  resolveCustomTextEditor(document: vscode.TextDocument, panel: vscode.WebviewPanel): void {
    const root = this.context.extensionUri;
    const folders = [vscode.Uri.joinPath(root, "dist", "webview"), vscode.Uri.joinPath(root, "media")];
    // Its own results, and those of the pipelines open now: it may be a block in one, and show what it made there.
    for (const d of [document, ...[...this.sessions].map((s) => s.document)]) if (d.uri.scheme === "file") folders.push(vscode.Uri.file(resultsFolder(d.uri.fsPath)));
    panel.webview.options = { enableScripts: true, localResourceRoots: folders };
    const session = new CanvasSession(this.context, document, panel, this.runs.of(document), this.blocks, this.pipes, (file) => this.canvasOf(file), () => {
      for (const s of this.sessions) s.showQuick();
    });
    this.sessions.add(session);
    this.last = session;
    this.opened(document.uri);
    const subs = [
      new AutoSave(document, (work) => session.queue(work)),
      panel.webview.onDidReceiveMessage((m: ToExtension) => session.onMessage(m)),
      vscode.workspace.onDidChangeTextDocument((e) => {
        if (e.document === document && e.contentChanges.length) session.changed();
      }),
      panel.onDidChangeViewState(() => {
        if (panel.active) this.last = session;
        // A file it names may have changed meanwhile.
        if (panel.visible) session.showState();
      }),
    ];
    panel.onDidDispose(() => {
      for (const s of subs) s.dispose();
      session.close();
      this.sessions.delete(session);
      if (this.last === session) this.last = [...this.sessions].pop();
    });
    // VS Code takes its time to make a window's first page. Until that can say so itself, the Pipelines view's line
    // moves, and after a second a message says what is opening.
    const drawn = Promise.race([session.drawn, new Promise((r) => setTimeout(r, 15_000))]);
    void vscode.window.withProgress({ location: { viewId: "edgefactory.pipelines" } }, () => drawn);
    const slow = setTimeout(() => void vscode.window.withProgress({ location: vscode.ProgressLocation.Notification, title: `Opening ${path.basename(document.uri.path).replace(FILE_ENDING, "")}...` }, () => drawn), 1000);
    void drawn.then(() => clearTimeout(slow));
    panel.webview.html = pageHtml(panel.webview, root);
  }

  /** The canvas of a file, the one in front first. */
  private canvasOf(file: vscode.Uri): CanvasSession | undefined {
    const its = [...this.sessions].filter((s) => sameFile(s.document.uri.fsPath, file.fsPath));
    return its.find((s) => s.panel.active) ?? its[0];
  }

  /** The files of the pipelines open on a canvas, the one last in front first. */
  open(): string[] {
    const all = [...this.sessions].sort((a, b) => Number(b === this.last) - Number(a === this.last));
    return [...new Set(all.map((s) => s.document.uri).filter((u) => u.scheme === "file").map((u) => u.fsPath))];
  }

  /** A pipeline's canvas, for an assistant; none when it is not open. */
  canvas(file: string): CanvasSession | undefined {
    return this.canvasOf(vscode.Uri.file(file));
  }

  /** The same, opened when it is not, without taking the keyboard from where the person is. */
  async show(file: string): Promise<CanvasSession> {
    const uri = vscode.Uri.file(file);
    await vscode.commands.executeCommand("vscode.openWith", uri, CANVAS_VIEW_TYPE, { preserveFocus: true, preview: false });
    const canvas = this.canvasOf(uri);
    if (!canvas) throw new Error("VS Code did not open the pipeline's canvas");
    return canvas;
  }

  /** Make Pipeline, from the canvas's right-click menu. */
  makePipeline(): void {
    ([...this.sessions].find((s) => s.panel.active) ?? this.last)?.post({ type: "makePipeline" });
  }

  /** Remove from Quick Access, from a tool's right-click menu. */
  removeQuick(kind: string): void {
    ([...this.sessions].find((s) => s.panel.active) ?? this.last)?.post({ type: "unquick", kind });
  }

  /** Adds a block in the middle of the canvas in front; says so when there is none. */
  addBlock(kind: string): void {
    const session = [...this.sessions].find((s) => s.panel.active) ?? [...this.sessions].find((s) => s === this.last && s.panel.visible) ?? [...this.sessions].find((s) => s.panel.visible);
    if (!session) {
      void vscode.window.showInformationMessage("Open a pipeline first: the block goes onto its canvas.");
      return;
    }
    session.post({ type: "add", kind });
  }
}

/** A place in a run (running.ts), and the run. */
interface Look extends Place {
  run: Run;
}

export class CanvasSession implements Canvas {
  private ack = 0;
  /** The page has asked for its pipeline and has it. */
  private shown = false;
  private isDrawn!: () => void;
  /** Its page has the pipeline for the first time, or is closed. */
  readonly drawn = new Promise<void>((done) => (this.isDrawn = done));
  /** Changes are made one after another: each needs the document the one before it left. */
  private tail: Promise<void> = Promise.resolve();

  constructor(private readonly context: vscode.ExtensionContext, readonly document: vscode.TextDocument, readonly panel: vscode.WebviewPanel, readonly run: Run, private readonly blocks: Catalogue, private readonly pipes: Pipes, private readonly canvasOf: (file: vscode.Uri) => CanvasSession | undefined, private readonly quickChanged: () => void) {
    this.look = { run, path: [], names: [] };
    run.attach(this);
  }

  close(): void {
    this.isDrawn();
    this.lookEnds?.();
    this.run.detach(this);
  }

  pipeline() {
    return this.read().pipeline;
  }

  /** The document changed: the page shows it, and what waited for a pick may go on. */
  changed(): void {
    this.load();
    this.run.runner.pipelineChanged();
  }

  /** The block list changed: the page shows it, and results made by an older block are out of date. */
  blocksChanged(): void {
    this.queue(async () => {
      await this.showBlocks();
      this.load(); // an embedded pipeline's ports are its blocks'
      this.showState();
    });
  }

  /** The pipelines changed on disk: what this one holds may have other ports now. */
  pipesChanged(): void {
    this.queue(async () => {
      await this.showBlocks();
      this.load();
      this.run.runner.pipelineChanged();
      this.showState();
    });
  }

  // ---- the embedded pipeline shown

  /** The way to it, by the ids of the blocks on it; none: the file's own pipeline. */
  private scope: readonly string[] = [];

  /** The blocks on the way, each in the pipeline around it. One that is gone (an undo) ends it: what is around it is shown. */
  private way(whole: Pipeline | undefined): { id: string; name: string }[] {
    if (!whole) return this.scope.map((id) => ({ id, name: "" }));
    while (this.scope.length && !pipelineAt(whole, this.scope)) this.scope = this.scope.slice(0, -1);
    return this.scope.map((id, i) => ({ id, name: titleOf(findBlock(pipelineAt(whole, this.scope.slice(0, i))!, id)!) }));
  }

  /** What the canvas shows, as a place in the run whose results it shows. */
  private place(whole = this.pipeline()): Look {
    const { run, path, names } = this.look;
    const way = this.way(whole);
    return { run, path: [...path, ...way.map((w) => w.id)], names: [...names, ...way.map((w) => w.name)] };
  }

  private enter(scope: readonly string[]): void {
    this.scope = scope;
    this.load(this.state());
    this.showState();
  }

  /** Sent before the pipeline whenever both are: a block whose ports the page does not know yet is drawn as wrong. */
  private async showBlocks(): Promise<void> {
    // The pipelines the page knows go with the blocks, in one message, so it never has a block without its ports.
    const pipes = await this.pipes.drawer(this.document.uri.fsPath);
    this.post({ type: "catalogue", kinds: this.blocks.files.kinds, groups: this.blockGroups(), pipes });
    this.showQuick();
  }

  private quick(): string[] {
    return readQuick(this.context.globalState.get(QUICK_KEY));
  }

  showQuick(): void {
    const wrong: Record<string, string> = {};
    for (const kind of this.quick()) {
      const problem = blockKind(kind)?.problem ?? (kind.startsWith(PIPELINE_PREFIX) ? this.pipes.refuses(kind, this.document.uri.fsPath) : blockKind(kind) ? undefined : "This block is not there any more");
      if (problem) wrong[kind] = problem;
    }
    this.post({ type: "quick", kinds: this.quick(), wrong });
  }

  private blockGroups(): Groups {
    return this.blocks.groups.filter((g) => !g.hidden).map((g) => ({ name: g.name, kinds: g.kinds.map((k) => k.kind) }));
  }

  showState(): void {
    this.post(this.state());
  }

  private state(): Extract<ToPage, { type: "state" }> {
    const { webview } = this.panel;
    const address = (file: string) => webview.asWebviewUri(vscode.Uri.file(file)).toString();
    const { run, path, names } = this.look;
    const whole = this.pipeline();
    const place = this.place(whole);
    const from = path.length ? { from: [run.name, ...names.slice(0, -1)].join(" › ") } : {};
    return { type: "state", ...run.views(address, place, whole && pipelineAt(whole, this.scope)), ...from };
  }

  /** Whose results the canvas shows and runs: its own, or a pipeline block's in the run of the pipeline that holds it. */
  private look: Look;
  private lookEnds: (() => void) | undefined;

  /** Shows this pipeline as a block of another's run has it; with nothing, its own results again. */
  lookAt(there?: Look): void {
    this.lookEnds?.();
    this.look = there ?? { run: this.run, path: [], names: [] };
    this.lookEnds = there?.run.watch({ changed: () => this.showState(), ended: () => this.lookAt() });
    if (there) this.allow(there.run.store.folder);
    this.showState();
  }

  /** Lets the page show the pictures in a folder. A page that could not until now is made again by VS Code, and asks (ready). */
  private allow(folder: string | undefined): void {
    const { webview } = this.panel;
    const roots = webview.options.localResourceRoots ?? [];
    if (!folder || roots.some((r) => sameFile(r.fsPath, folder))) return;
    webview.options = { ...webview.options, localResourceRoots: [...roots, vscode.Uri.file(folder)] };
  }

  /** Runs blocks; inside another's run, that runs this pipeline's file, so what is changed here is saved first. */
  private async start(ids?: string[], onward?: boolean): Promise<boolean> {
    if (this.look.path.length && this.document.isDirty) {
      await this.document.save();
      await this.pipes.refresh();
    }
    return this.look.run.start(ids, this.place(), onward);
  }

  /** Brings the canvas to the front, at a block. A page that is not there yet asks for it (ready). */
  reveal(id: string, scope: readonly string[] = []): void {
    if (this.shown) this.show({ id, scope });
    else this.run.toReveal = { id, scope };
    this.panel.reveal();
  }

  private show({ id, scope }: Wanted): void {
    this.queue(() => {
      if (scope.join() !== this.scope.join()) this.enter(scope);
      this.post({ type: "reveal", id });
    });
  }

  post(m: ToPage): void {
    void this.panel.webview.postMessage(m);
  }

  private read() {
    const { pipeline, error } = parsePipeline(this.document.getText(), path.basename(this.document.uri.path).replace(FILE_ENDING, ""));
    return { pipeline: pipeline && this.pipes.inDocument(pipeline, this.document.uri.fsPath), error };
  }

  load(state?: Extract<ToPage, { type: "state" }>): void {
    const { pipeline: whole, error } = this.read();
    const was = this.scope;
    const way = this.way(whole);
    if (this.scope !== was) state = this.state(); // the one shown is gone, by an undo
    const highest = Math.max(this.run.store.highestBlock(), whole ? highestId(whole) : 0);
    this.post({ type: "load", ack: this.ack, pipeline: whole && pipelineAt(whole, this.scope), error, highest, ...(way.length ? { way: [{ name: whole?.name ?? "" }, ...way], ...(whole ? { outside: outsideOf(whole, this.scope) } : {}) } : {}), ...(state ? { state } : {}), ...(this.document.uri.scheme === "file" ? { folder: path.dirname(this.document.uri.fsPath).split(path.sep).join("/") } : {}) });
  }

  queue(work: () => PromiseLike<unknown> | void): void {
    this.tail = this.tail.then(work).then(undefined, (err: Error) => this.post({ type: "refused", text: err.message }));
  }

  onMessage(m: ToExtension): void {
    switch (m.type) {
      case "ready":
        // A page made again (its tab moved to another window) counts its changes from one.
        this.queue(() => {
          this.ack = 0;
          this.post({ type: "drawer", drawer: this.context.globalState.get(DRAWER_KEY, { open: true, closed: [] }) });
          // The pipeline last: the page draws it once, whole. Its blocks' ports are known by then (read), and the
          // drawer's pipelines, which take a search of the open folders, come after it.
          this.read();
          // A pipeline kept in quick access may be from another folder than those open.
          for (const kind of this.quick()) if (kind.startsWith(PIPELINE_PREFIX)) this.pipes.know(fileOfKind(kind));
          this.post({ type: "catalogue", kinds: this.blocks.files.kinds, groups: this.blockGroups(), pipes: { kinds: this.pipes.known() } });
          this.showQuick();
          this.showState();
          this.load();
          this.shown = true;
          this.isDrawn();
          const block = this.run.toReveal;
          this.run.toReveal = undefined;
          if (block) this.show(block);
          this.queue(() => this.showBlocks());
        });
        return;
      case "ops":
        this.queue(async () => {
          this.ack = m.seq;
          try {
            if (!(await this.edit(m.ops, m.scope))) this.load();
          } catch (err) {
            this.load(); // the page goes back to what the file holds
            throw err;
          }
        });
        return;
      case "undo":
      case "redo":
        this.queue(() => vscode.commands.executeCommand(m.type));
        return;
      case "save":
        this.queue(() => this.document.save());
        return;
      case "openText":
        void vscode.commands.executeCommand("vscode.openWith", this.document.uri, "default");
        return;
      case "run":
        // After the changes sent before it; the question it may ask holds up nothing.
        this.queue(() => void this.start(m.ids, m.onward).then((some) => {
          if (!some) this.post({ type: "refused", text: "Every block is done. Press ▶ on a block to run it again." });
        }));
        return;
      case "resume":
        this.queue(() => void this.look.run.runner.resume(this.look.run.within(m.id, this.place())));
        return;
      case "clear":
        this.look.run.runner.clear(this.look.run.within(m.id, this.place()));
        return;
      case "stop":
        this.look.run.runner.stop(this.look.run.within(m.id, this.place()));
        return;
      case "stopEffect":
        void this.look.run.stopEffect().catch((err: Error) => this.post({ type: "refused", text: err.message }));
        return;
      case "choose":
        void this.look.run.choose(m.id, m.take, m.inside, this.place()).catch((err: Error) => this.post({ type: "refused", text: err.message }));
        return;
      case "guide":
        void vscode.commands.executeCommand("edgefactory.blockProperties", blockKind(m.kind));
        return;
      case "page":
        void this.page(m.kind);
        return;
      case "makePipeline":
        void this.makePipeline(m.clip, m.scope).catch((err: Error) => vscode.window.showErrorMessage(`The pipeline was not made: ${err.message}`));
        return;
      case "openPipeline":
        void this.openInside(m.kind, m.id);
        return;
      case "enter":
        this.queue(() => this.enter(m.scope));
        return;
      case "ownResults":
        this.lookAt();
        return;
      case "link":
        if (/^https?:\/\//i.test(m.url)) void openPage(m.url);
        return;
      case "drawer":
        void this.context.globalState.update(DRAWER_KEY, m.drawer);
        return;
      case "quick":
        void this.context.globalState.update(QUICK_KEY, readQuick(m.kinds)).then(this.quickChanged);
        return;
      case "picture": {
        const file = this.look.run.fileOf(m.id, m, this.place());
        if (file) void vscode.commands.executeCommand("vscode.open", vscode.Uri.file(file), { preview: true });
        return;
      }
      case "openMod": {
        const folder = this.look.run.modOf(m.id, this.place());
        if (folder) void vscode.env.openExternal(vscode.Uri.file(folder));
        return;
      }
      case "model":
        void this.look.run.model(m.id, m.port, this.place()).then((bytes) => this.post({ type: "model", key: m.key, bytes }), (err: Error) => this.post({ type: "model", key: m.key, error: err.message }));
        return;
      case "still":
        this.stills.get(m.key)?.(m);
        return;
      case "browse":
        void this.browse(m.id, m.key);
        return;
    }
  }

  /** Makes changes of the extension's own, after the ones under way. */
  write(ops: Op[] | ((p: Pipeline) => { ops: Op[]; moved?: Moved }), scope: readonly string[] = []): Promise<void> {
    const done = this.tail.then(() => {
      if (typeof ops !== "function") return this.edit(ops, scope);
      const whole = this.pipeline();
      const p = whole && pipelineAt(whole, scope);
      if (!p) throw new Error("The pipeline changed meanwhile. Try again");
      const made = ops(p);
      return this.edit(made.ops, scope, made.moved);
    });
    this.tail = done.then(() => undefined, () => undefined);
    return done.then(() => undefined);
  }

  /**
   * Makes the changes in the document, in the embedded pipeline at `scope`; false when they change nothing. VS Code may turn an edit down for a
   * moment (such as while it reads the file again), so it is asked again, on the document as it is by then.
   */
  private async edit(ops: Op[], scope: readonly string[] = [], moved?: Moved, tries = 3): Promise<boolean> {
    const { pipeline, error } = this.read();
    if (!pipeline) throw new Error(error);
    for (const op of ops) {
      if (op.op !== "add" || !(op.pipeline || op.kind.startsWith(PIPELINE_PREFIX))) continue;
      const kind = op.pipeline ? embedded({ id: "", kind: "", x: 0, y: 0, settings: {}, pipeline: knowEmbedded(op.pipeline) }).kind : op.kind;
      const no = this.pipes.refuses(kind, this.document.uri.fsPath);
      if (no) throw new Error(no);
    }
    const text = serializePipeline(this.pipes.outDocument(applyOpsAt(pipeline, scope, ops, moved), this.document.uri.fsPath));
    if (text === this.document.getText().replace(/\r\n/g, "\n")) return false;
    const edit = new vscode.WorkspaceEdit();
    const edits = [vscode.TextEdit.replace(new vscode.Range(0, 0, this.document.lineCount, 0), text)];
    if (this.document.eol === vscode.EndOfLine.CRLF) edits.push(vscode.TextEdit.setEndOfLine(vscode.EndOfLine.LF));
    edit.set(this.document.uri, edits);
    if (await vscode.workspace.applyEdit(edit)) return true;
    if (tries <= 1) throw new Error("VS Code did not take the change to the file");
    await new Promise((r) => setTimeout(r, 100));
    return this.edit(ops, scope, moved, tries - 1);
  }

  /** Makes what an assistant asks for, as one change that one undo takes back, and shows it. */
  async changeFor(request: Request): Promise<Planned> {
    let made: Planned = { ops: [], added: [] };
    const scope = request.inside ?? [];
    if (!pipelineAt(this.pipeline() ?? newPipeline(""), scope)) throw new Error(this.pipeline() ? `There is no embedded pipeline at ${scope.join(" > ")}` : "The pipeline's file cannot be read. The person can put it right with Open as Text");
    await this.write(() => {
      const whole = this.pipeline()!;
      made = plan(whole, request, this.run.store.highestBlock(), (file) => this.relative(path.normalize(file)));
      // The person said yes, or pressed run, for what it would write as it was.
      const writes = made.ops.length ? this.run.wouldWrite(applyOpsAt(whole, scope, made.ops)) : undefined;
      if (writes) throw new Error(`${writes} waits in a run to write into a project or the game, and this would change what it writes. Let the run end or stop it (factory_run with do: "stop") first. Nothing was changed`);
      return { ops: made.ops };
    }, scope);
    if (!made.ops.length) return made;
    void this.drawn.then(() => this.queue(() => {
      if (scope.join() !== this.scope.join()) this.enter(scope);
      this.post({ type: "changed", ids: made.added.map((a) => a.id) });
    }));
    return made;
  }

  /** The pipeline, and how each block stands, for an assistant. */
  told(): Record<string, unknown> {
    const { pipeline, error } = this.read();
    if (!pipeline) throw new Error(`The pipeline cannot be read: ${error}`);
    const { blocks } = this.run.views((file) => file);
    return described(pipeline, (b) => stood(blocks[b.id]));
  }

  /** A pipeline in this file, and its place in the run, by the ids of the blocks on the way to it. */
  placeOf(scope: readonly string[]): { pipeline: Pipeline; place: Place } {
    const { pipeline: whole, error } = this.read();
    if (!whole) throw new Error(`The pipeline cannot be read: ${error}`);
    const pipeline = pipelineAt(whole, scope);
    if (!pipeline) throw new Error(`There is no embedded pipeline at ${scope.join(" > ")}`);
    return { pipeline, place: { path: scope, names: scope.map((id, i) => titleOf(findBlock(pipelineAt(whole, scope.slice(0, i))!, id)!)) } };
  }

  private readonly stills = new Map<string, (m: { url?: string; error?: string }) => void>();

  /** A picture of a model as its block shows it, as a PNG in base64; the page draws it. */
  async still(key: string): Promise<string> {
    await this.drawn;
    const { url, error } = await new Promise<{ url?: string; error?: string }>((done) => {
      const late = setTimeout(() => done({ error: "The canvas did not draw it in time" }), STILL_MS);
      this.stills.set(key, (m) => (clearTimeout(late), done(m)));
      this.post({ type: "still", key });
    }).finally(() => this.stills.delete(key));
    const data = /^data:image\/png;base64,(.+)$/.exec(url ?? "")?.[1];
    if (!data) throw new Error(error ?? "There is no picture of it");
    return data;
  }

  /** Opens a pipeline block's pipeline, showing what the block made in the run shown here. An embedded one opens in this tab. */
  private async openInside(kind: string, id?: string): Promise<void> {
    const whole = this.pipeline();
    const { run, path, names } = this.place();
    const p = whole && pipelineAt(whole, this.scope);
    const b = p && id !== undefined ? findBlock(p, id) : undefined;
    if (b?.pipeline) return this.queue(() => this.enter([...this.scope, b.id]));
    const there = b && { run, path: [...path, b.id], names: [...names, titleOf(b)] };
    const file = vscode.Uri.file(fileOfKind(kind));
    await vscode.commands.executeCommand("vscode.openWith", file, CANVAS_VIEW_TYPE);
    const canvas = this.canvasOf(file);
    if (!there || !canvas) return;
    if (canvas.scope.length) canvas.enter([]);
    canvas.lookAt(there);
  }

  /** Asks what kind of pipeline the blocks become, and its name: one embedded in their place, or one of its own on the Desk. */
  private async makePipeline(clip: string, scope: readonly string[]): Promise<void> {
    const title = "Make Pipeline";
    const ignoreFocusOut = true; // the menu it is chosen from gives the focus back to the canvas a moment later
    const [embed, use, keep] = [
      { label: "Embed it in this pipeline", detail: "One block with them inside, only in this pipeline's file. Their results stay." },
      { label: "Make a pipeline of its own, and use it here", detail: "A file on the Desk, to use again. Its block here starts without results." },
      { label: "Make a pipeline of its own, and keep the blocks", detail: "A file on the Desk, to use again. The canvas stays as it is." },
    ];
    const answer = await vscode.window.showQuickPick([embed, use, keep], { title: `${title} (1 of 2)`, placeHolder: "What the blocks selected become", ignoreFocusOut });
    if (!answer) return;
    const ids = readClip(clip, "")?.blocks.map((b) => b.id) ?? [];
    const check = (p: Pipeline) => {
      if (ids.some((id) => !findBlock(p, id))) throw new Error("The blocks changed meanwhile. Try again");
      const between = heldBetween(p, ids);
      if (between) throw new Error(between);
    };
    if (answer !== keep) {
      // Before a name is asked for.
      const whole = this.pipeline();
      const p = whole && pipelineAt(whole, scope);
      if (p) check(p);
    }
    const name = (await vscode.window.showInputBox({
      title: `${title} (2 of 2)`, prompt: answer === embed ? "The name on its block" : "The name of the new pipeline. It goes on the Desk, in the Pipelines view", ignoreFocusOut,
      validateInput: (v) => (v.trim() && answer !== embed ? deskNameProblem(v) : undefined),
    }))?.trim();
    if (!name) return;
    const highest = () => Math.max(this.run.store.highestBlock(), highestId(this.pipeline()!));
    if (answer === embed) {
      return this.write((p) => {
        check(p);
        return { ops: [{ op: "embed", id: nextId(p, highest()), name, ids }] };
      }, scope);
    }
    let made!: ReturnType<typeof putOnDesk>;
    if (answer === keep) made = putOnDesk(name, clip);
    else await this.write((p) => {
      check(p);
      if (ids.some((id) => !blockKind(findBlock(p, id)!.kind))) throw new Error("One of the blocks is of a kind this EDGEfactory does not know");
      made = putOnDesk(name, clip, sharedPorts(p, ids));
      return replaceOps(p, ids, this.pipes.know(made.file), made.renamed, highest());
    }, scope);
    await vscode.commands.executeCommand("edgefactory.refreshPipelines");
    const open = "Open";
    if ((await vscode.window.showInformationMessage(`"${name}" is on the Desk.`, open)) === open) await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.file(made.file), CANVAS_VIEW_TYPE);
  }

  private async page(kind: string): Promise<void> {
    const text = this.blocks.files.page(kind);
    const html = text.trim() ? await Promise.resolve(vscode.commands.executeCommand<string>("markdown.api.render", text)).catch(() => undefined) : "";
    this.post({ type: "page", kind, text, ...(html !== undefined ? { html } : {}) });
  }

  private async browse(id: string, key: string): Promise<void> {
    const { scope } = this;
    const at = (whole = this.pipeline()) => whole && pipelineAt(whole, scope);
    const block = at()?.blocks.find((b) => b.id === id);
    const kind = block && blockKind(block.kind);
    const setting = kind && settingOf(kind.settings, key);
    if (!setting) return;
    const folder = setting.format === "folder";
    const picked = await vscode.window.showOpenDialog({
      title: `${kind.title}: ${setting.title}`,
      canSelectFiles: !folder,
      canSelectFolders: folder,
      ...(setting.extensions ? { filters: { [setting.title]: setting.extensions } } : {}),
      ...(this.document.uri.scheme === "file" ? { defaultUri: vscode.Uri.joinPath(this.document.uri, "..") } : {}),
    });
    if (!picked?.[0]) return;
    const value = this.relative(picked[0].fsPath);
    this.queue(async () => {
      const now = at();
      if (now && findBlock(now, id)) await this.edit([{ op: "set", id, key, value }], scope);
    });
  }

  /** A path inside the pipeline's folder is written from there, with /, so the folder can move; another is whole. */
  private relative(file: string): string {
    if (this.document.uri.scheme !== "file") return file;
    const rel = path.relative(path.dirname(this.document.uri.fsPath), file);
    if (path.isAbsolute(rel) || rel.split(path.sep)[0] === "..") return file;
    return rel.split(path.sep).join("/") || ".";
  }
}

/** How a block stands, for an assistant. */
export function stood(v: BlockView | undefined): Record<string, unknown> {
  if (!v) return {};
  const told = (takes: BlockView["takes"], goesOn: string | undefined) => {
    const results = takes.slice(-RESULTS_TOLD).map((t) => ({ id: t.id, ...(t.text ? { text: t.text.slice(0, 600) } : {}), ...(t.about.length ? { made: t.about } : {}) }));
    return results.length ? { results, ...(takes.length > results.length ? { resultsInAll: takes.length } : {}), goesOn } : {};
  };
  const gives = (v.results ?? []).flatMap((r) => (r.text ? [{ port: r.port, text: r.text.slice(0, 600) }] : []));
  return {
    state: v.status, ...(v.missing ? { missing: v.missing } : {}), ...(v.failure ? { error: v.failure } : {}), ...(v.waits ? { waits: v.waits } : {}), ...(v.verdict ? { verdict: v.verdict } : {}),
    ...told(v.takes, v.take),
    ...(gives.length ? { gives } : {}),
    ...(v.picks?.length ? { chooses: v.picks.map((p) => ({ block: p.inner, title: p.title, waits: p.waits, ...(p.verdict ? { verdict: p.verdict } : {}), ...told(p.takes, p.take) })) } : {}),
  };
}

function pageHtml(webview: vscode.Webview, root: vscode.Uri): string {
  const nonce = crypto.randomBytes(16).toString("base64");
  const uri = (...parts: string[]) => webview.asWebviewUri(vscode.Uri.joinPath(root, ...parts));
  // blob: is a model's own textures, which are read out of its file on the page (src/webview/model.ts).
  const csp = `default-src 'none'; script-src 'nonce-${nonce}'; style-src ${webview.cspSource}; img-src ${webview.cspSource} data:; connect-src blob:; base-uri 'none'; form-action 'none'`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>EDGEfactory</title>
<link rel="stylesheet" href="${uri("media", "canvas.css")}">
<link rel="stylesheet" href="${uri("media", "buttons.css")}">
</head>
<body>
<div id="opening" role="status"><p>Opening the pipeline...</p></div>
<script nonce="${nonce}" src="${uri("dist", "webview", "canvas.js")}" data-models="${uri("dist", "webview", "model.js")}"></script>
</body>
</html>`;
}
