// The canvas: a custom editor over a *.factory.json document. The document is the pipeline; every change
// from the page (src/webview/canvas.ts) goes through it, so undo, redo, save and the dirty mark are VS
// Code's own. The pattern is EDGEspace's level editor.
import * as vscode from "vscode";
import { openPage } from "./browser";
import * as crypto from "node:crypto";
import * as path from "node:path";
import { Catalogue } from "./catalogue";
import { PIPELINE_PREFIX, blockKind } from "./core/blocks";
import { fileOfKind, sameFile } from "./core/pipes";
import { deskNameProblem, putOnDesk } from "./desk";
import { Pipes } from "./pipes";
import { Op, applyOps, readClip, replaceOps, sharedPorts } from "./core/ops";
import { FILE_ENDING, findBlock, newPipeline, parsePipeline, serializePipeline, titleOf } from "./core/pipeline";
import { settingOf } from "./core/settings";
import { Groups, ToExtension, ToPage } from "./messages";
import { resultsFolder } from "./run/store";
import { Canvas, Place, Run, Runs } from "./running";

export const CANVAS_VIEW_TYPE = "edgefactory.canvas";
const DRAWER_KEY = "edgefactory.drawer";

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
    const session = new CanvasSession(this.context, document, panel, this.runs.of(document), this.blocks, this.pipes, (file) => this.canvasOf(file));
    this.sessions.add(session);
    this.last = session;
    this.opened(document.uri);
    const subs = [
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

  /** Make Pipeline, from the canvas's right-click menu. */
  makePipeline(): void {
    ([...this.sessions].find((s) => s.panel.active) ?? this.last)?.post({ type: "makePipeline" });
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

class CanvasSession implements Canvas {
  private ack = 0;
  /** The page has asked for its pipeline and has it. */
  private shown = false;
  private isDrawn!: () => void;
  /** Its page has the pipeline for the first time, or is closed. */
  readonly drawn = new Promise<void>((done) => (this.isDrawn = done));
  /** Changes are made one after another: each needs the document the one before it left. */
  private tail: Promise<void> = Promise.resolve();

  constructor(private readonly context: vscode.ExtensionContext, readonly document: vscode.TextDocument, readonly panel: vscode.WebviewPanel, private readonly run: Run, private readonly blocks: Catalogue, private readonly pipes: Pipes, private readonly canvasOf: (file: vscode.Uri) => CanvasSession | undefined) {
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

  /** Sent before the pipeline whenever both are: a block whose ports the page does not know yet is drawn as wrong. */
  private async showBlocks(): Promise<void> {
    // The pipelines the page knows go with the blocks, in one message, so it never has a block without its ports.
    const pipes = await this.pipes.drawer(this.document.uri.fsPath);
    this.post({ type: "catalogue", kinds: this.blocks.files.kinds, groups: this.blockGroups(), pipes });
  }

  private blockGroups(): Groups {
    return this.blocks.groups.filter((g) => !g.hidden).map((g) => ({ name: g.name, kinds: g.kinds.map((k) => k.kind) }));
  }

  showState(): void {
    const { webview } = this.panel;
    const address = (file: string) => webview.asWebviewUri(vscode.Uri.file(file)).toString();
    const { run, path, names } = this.look;
    if (!path.length) return this.post({ type: "state", ...run.views(address) });
    this.post({ type: "state", ...run.views(address, { path, names }, this.pipeline()), from: [run.name, ...names.slice(0, -1)].join(" › ") });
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
  private async start(ids?: string[]): Promise<boolean> {
    if (this.look.path.length && this.document.isDirty) {
      await this.document.save();
      await this.pipes.refresh();
    }
    return this.look.run.start(ids, this.look);
  }

  /** Brings the canvas to the front, at a block. A page that is not there yet asks for it (ready). */
  reveal(id: string): void {
    if (this.shown) this.post({ type: "reveal", id });
    else this.run.toReveal = id;
    this.panel.reveal();
  }

  post(m: ToPage): void {
    void this.panel.webview.postMessage(m);
  }

  private read() {
    const { pipeline, error } = parsePipeline(this.document.getText(), path.basename(this.document.uri.path).replace(FILE_ENDING, ""));
    return { pipeline: pipeline && this.pipes.inDocument(pipeline, this.document.uri.fsPath), error };
  }

  load(): void {
    this.post({ type: "load", ack: this.ack, ...this.read(), highest: this.run.store.highestBlock(), ...(this.document.uri.scheme === "file" ? { folder: path.dirname(this.document.uri.fsPath).split(path.sep).join("/") } : {}) });
  }

  private queue(work: () => PromiseLike<unknown> | void): void {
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
          this.post({ type: "catalogue", kinds: this.blocks.files.kinds, groups: this.blockGroups(), pipes: { kinds: this.pipes.known() } });
          this.showState();
          this.load();
          this.shown = true;
          this.isDrawn();
          const id = this.run.toReveal;
          this.run.toReveal = undefined;
          if (id) this.post({ type: "reveal", id });
          this.queue(() => this.showBlocks());
        });
        return;
      case "ops":
        this.queue(async () => {
          this.ack = m.seq;
          try {
            if (!(await this.edit(m.ops))) this.load();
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
        this.queue(() => void this.start(m.ids).then((some) => {
          if (!some) this.post({ type: "refused", text: "Every block is done. Press ▶ on a block to run it again." });
        }));
        return;
      case "resume":
        this.queue(() => void this.look.run.runner.resume(this.look.run.within(m.id, this.look)));
        return;
      case "clear":
        this.look.run.runner.clear(this.look.run.within(m.id, this.look));
        return;
      case "stop":
        this.look.run.runner.stop(this.look.run.within(m.id, this.look));
        return;
      case "choose":
        void this.look.run.choose(m.id, m.take, m.inside, this.look).catch((err: Error) => this.post({ type: "refused", text: err.message }));
        return;
      case "guide":
        void vscode.commands.executeCommand("edgefactory.blockProperties", blockKind(m.kind));
        return;
      case "page":
        void this.page(m.kind);
        return;
      case "makePipeline":
        void this.makePipeline(m.clip).catch((err: Error) => vscode.window.showErrorMessage(`The pipeline was not made: ${err.message}`));
        return;
      case "openPipeline":
        void this.openInside(m.kind, m.id);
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
      case "picture": {
        const file = this.look.run.fileOf(m.id, m, this.look);
        if (file) void vscode.commands.executeCommand("vscode.open", vscode.Uri.file(file), { preview: true });
        return;
      }
      case "browse":
        void this.browse(m.id, m.key);
        return;
    }
  }

  /** Makes changes of the extension's own, after the ones under way. */
  write(ops: Op[] | (() => Op[])): Promise<void> {
    const done = this.tail.then(() => this.edit(typeof ops === "function" ? ops() : ops));
    this.tail = done.then(() => undefined, () => undefined);
    return done.then(() => undefined);
  }

  /**
   * Makes the changes in the document; false when they change nothing. VS Code may turn an edit down for a
   * moment (such as while it reads the file again), so it is asked again, on the document as it is by then.
   */
  private async edit(ops: Op[], tries = 3): Promise<boolean> {
    const { pipeline, error } = this.read();
    if (!pipeline) throw new Error(error);
    for (const op of ops) {
      const no = op.op === "add" && op.kind.startsWith(PIPELINE_PREFIX) ? this.pipes.refuses(op.kind, this.document.uri.fsPath) : undefined;
      if (no) throw new Error(no);
    }
    const text = serializePipeline(this.pipes.outDocument(applyOps(pipeline, ops), this.document.uri.fsPath));
    if (text === this.document.getText().replace(/\r\n/g, "\n")) return false;
    const edit = new vscode.WorkspaceEdit();
    const edits = [vscode.TextEdit.replace(new vscode.Range(0, 0, this.document.lineCount, 0), text)];
    if (this.document.eol === vscode.EndOfLine.CRLF) edits.push(vscode.TextEdit.setEndOfLine(vscode.EndOfLine.LF));
    edit.set(this.document.uri, edits);
    if (await vscode.workspace.applyEdit(edit)) return true;
    if (tries <= 1) throw new Error("VS Code did not take the change to the file");
    await new Promise((r) => setTimeout(r, 100));
    return this.edit(ops, tries - 1);
  }

  /** Opens a pipeline block's pipeline, showing what the block made in the run shown here. */
  private async openInside(kind: string, id?: string): Promise<void> {
    const b = id === undefined ? undefined : findBlock(this.pipeline() ?? newPipeline(""), id);
    const { run, path, names } = this.look;
    const there = b && { run, path: [...path, b.id], names: [...names, titleOf(b)] };
    const file = vscode.Uri.file(fileOfKind(kind));
    await vscode.commands.executeCommand("vscode.openWith", file, CANVAS_VIEW_TYPE);
    if (there) this.canvasOf(file)?.lookAt(there);
  }

  /** Asks for a name, and whether the new pipeline takes the blocks' place here, and puts them on the Desk as a pipeline of their own. */
  private async makePipeline(clip: string): Promise<void> {
    const title = "Make Pipeline";
    const ignoreFocusOut = true; // the menu it is chosen from gives the focus back to the canvas a moment later
    const name = await vscode.window.showInputBox({
      title: `${title} (1 of 2)`, prompt: "The name of the new pipeline. It goes on the Desk, in the Pipelines view", ignoreFocusOut,
      validateInput: (v) => (v.trim() ? deskNameProblem(v) : undefined),
    });
    if (!name?.trim()) return;
    const [keep, replace] = [
      { label: "Keep the blocks here", detail: "The canvas stays as it is." },
      { label: "Replace them with the new pipeline", detail: "One block takes their place, with the wires to the rest. It starts without their results. Ctrl+Z brings the blocks back." },
    ];
    const answer = await vscode.window.showQuickPick([keep, replace], { title: `${title} (2 of 2)`, placeHolder: `The blocks you made "${name.trim()}" of`, ignoreFocusOut });
    if (!answer) return;
    const ids = readClip(clip, "")?.blocks.map((b) => b.id) ?? [];
    let made!: ReturnType<typeof putOnDesk>;
    const replacing = answer === replace && this.write(() => {
      const p = this.read().pipeline;
      if (!p || ids.some((id) => !findBlock(p, id))) throw new Error("The blocks changed meanwhile. Try again");
      if (ids.some((id) => !blockKind(findBlock(p, id)!.kind))) throw new Error("One of the blocks is of a kind this EDGEfactory does not know");
      made = putOnDesk(name, clip, sharedPorts(p, ids));
      return replaceOps(p, ids, this.pipes.know(made.file), made.renamed, this.run.store.highestBlock()).ops;
    });
    if (replacing) await replacing;
    else made = putOnDesk(name, clip);
    await vscode.commands.executeCommand("edgefactory.refreshPipelines");
    const open = "Open";
    if ((await vscode.window.showInformationMessage(`"${name.trim()}" is on the Desk.`, open)) === open) await vscode.commands.executeCommand("vscode.openWith", vscode.Uri.file(made.file), CANVAS_VIEW_TYPE);
  }

  private async page(kind: string): Promise<void> {
    const text = this.blocks.files.page(kind);
    const html = text.trim() ? await Promise.resolve(vscode.commands.executeCommand<string>("markdown.api.render", text)).catch(() => undefined) : "";
    this.post({ type: "page", kind, text, ...(html !== undefined ? { html } : {}) });
  }

  private async browse(id: string, key: string): Promise<void> {
    const block = this.read().pipeline?.blocks.find((b) => b.id === id);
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
      const now = this.read().pipeline;
      if (now && findBlock(now, id)) await this.edit([{ op: "set", id, key, value }]);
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

function pageHtml(webview: vscode.Webview, root: vscode.Uri): string {
  const nonce = crypto.randomBytes(16).toString("base64");
  const uri = (...parts: string[]) => webview.asWebviewUri(vscode.Uri.joinPath(root, ...parts));
  const csp = `default-src 'none'; script-src 'nonce-${nonce}'; style-src ${webview.cspSource}; img-src ${webview.cspSource} data:; base-uri 'none'; form-action 'none'`;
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
<script nonce="${nonce}" src="${uri("dist", "webview", "canvas.js")}"></script>
</body>
</html>`;
}
