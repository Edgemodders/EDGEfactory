// The side bar: Pipelines (the pipeline files in the open folders, and those made or opened elsewhere) and Blocks (the block kinds by group).
import * as vscode from "vscode";
import * as path from "node:path";
import { Catalogue } from "./catalogue";
import { BlockKind, RUNNER_NAMES } from "./core/blocks";
import { FILE_ENDING, newPipeline, serializePipeline, withEnding } from "./core/pipeline";
import { DESK, deskFiles, deskFolder, onDesk } from "./desk";
import { CANVAS_VIEW_TYPE } from "./editor";
import { resultsFolder } from "./run/store";

const PIPELINES = `**/*${FILE_ENDING}`;
const KNOWN_KEY = "edgefactory.pipelines";
/** The person's groups of pipelines, on this PC: their names in order, and the group of each pipeline put in one. */
const GROUPS_KEY = "edgefactory.pipelineGroups";
interface PipelineLayout {
  groups: string[];
  placed: Record<string, string>;
}
/** A row of the Pipelines view: a group by its name, or a pipeline. */
export type PipelineRow = string | vscode.Uri;
const PIPELINE_ROWS = "application/vnd.code.tree.edgefactory.pipelines";

const nameOf = (uri: vscode.Uri) => path.basename(uri.path).slice(0, -FILE_ENDING.length) || path.basename(uri.path);

export class PipelinesView implements vscode.TreeDataProvider<PipelineRow>, vscode.TreeDragAndDropController<PipelineRow>, vscode.Disposable {
  readonly dropMimeTypes = [PIPELINE_ROWS, "text/uri-list"];
  readonly dragMimeTypes = [PIPELINE_ROWS];
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;
  private readonly subs: vscode.Disposable[];

  constructor(private readonly context: vscode.ExtensionContext) {
    const watcher = vscode.workspace.createFileSystemWatcher(PIPELINES, false, true, false);
    const refresh = () => this.changed.fire();
    this.subs = [this.changed, watcher, watcher.onDidCreate(refresh), watcher.onDidDelete(refresh), vscode.workspace.onDidChangeWorkspaceFolders(refresh),
      // Nothing watches the files outside the folders: coming back to the window looks again.
      vscode.window.onDidChangeWindowState((e) => e.focused && this.known().length && refresh())];
  }

  dispose(): void {
    for (const s of this.subs) s.dispose();
  }

  /** The Desk first while something is on it, then the person's groups, then the pipelines in none. */
  async getChildren(parent?: PipelineRow): Promise<PipelineRow[]> {
    if (parent instanceof vscode.Uri) return [];
    return this.rows(await this.list(), parent);
  }

  private rows(all: readonly vscode.Uri[], parent?: string): PipelineRow[] {
    const l = this.layout();
    const groupOf = (u: vscode.Uri) => (l.groups.includes(l.placed[u.toString()]) ? l.placed[u.toString()] : onDesk(u.fsPath) ? DESK : undefined);
    if (parent !== undefined) return all.filter((u) => groupOf(u) === parent);
    return [...(all.some((u) => groupOf(u) === DESK) ? [DESK] : []), ...l.groups, ...all.filter((u) => !groupOf(u))];
  }

  refresh(): void {
    this.changed.fire();
  }

  /** Takes a pipeline off the Desk for good, with what it made: into the Recycle Bin. */
  async deleteFromDesk(uri: vscode.Uri): Promise<void> {
    if (!onDesk(uri.fsPath)) return;
    const yes = "Delete Pipeline";
    const detail = "It goes to the Recycle Bin, with the results it made. A pipeline that has it as a block shows that it is not there.";
    if ((await vscode.window.showWarningMessage(`Delete "${nameOf(uri)}" from the Desk?`, { modal: true, detail }, yes)) !== yes) return;
    await vscode.workspace.fs.delete(uri, { useTrash: true });
    const results = vscode.Uri.file(resultsFolder(uri.fsPath));
    if (await exists(results)) await vscode.workspace.fs.delete(results, { recursive: true, useTrash: true });
    this.changed.fire();
  }

  /** The groups and the pipelines in each, for a canvas's drawer: the person's, then those in none. */
  async groupsOf(): Promise<{ name: string; own: boolean; files: vscode.Uri[] }[]> {
    const l = this.layout();
    const all = await this.list(); // one search of the folders, however many groups there are
    const rows = this.rows(all);
    const rest = rows.filter((r): r is vscode.Uri => r instanceof vscode.Uri);
    const desk = rows.includes(DESK) && !l.groups.includes(DESK) ? [{ name: DESK, own: false, files: this.rows(all, DESK) as vscode.Uri[] }] : [];
    const own = l.groups.map((g) => ({ name: g, own: true, files: this.rows(all, g) as vscode.Uri[] }));
    const others = l.groups.length + desk.length;
    return [...desk, ...own, ...(rest.length || !others ? [{ name: others ? "In no group" : "Pipelines", own: false, files: rest }] : [])];
  }

  /** Every pipeline: those in the open folders, and those made or opened elsewhere that are still there. Asked for again while it looks, it looks once. */
  list(): Promise<vscode.Uri[]> {
    this.looking ??= this.look().finally(() => (this.looking = undefined));
    return this.looking;
  }
  private looking: Promise<vscode.Uri[]> | undefined;

  private async look(): Promise<vscode.Uri[]> {
    const found = await vscode.workspace.findFiles(PIPELINES, "**/node_modules/**");
    const here = new Set(found.map((f) => f.toString()));
    const desk = deskFiles().map((f) => vscode.Uri.file(f));
    for (const f of desk) here.add(f.toString());
    const others = this.known().filter((f) => !here.has(f.toString()));
    const there = await Promise.all(others.map(exists));
    return [...found.filter((f) => !onDesk(f.fsPath)), ...desk, ...others.filter((_, i) => there[i])].sort((a, b) => nameOf(a).localeCompare(nameOf(b), undefined, { numeric: true }) || a.path.localeCompare(b.path));
  }

  /** The pipelines made or opened on this PC, so that one saved outside the open folder is not lost from sight. */
  private known(): vscode.Uri[] {
    return this.context.globalState.get<string[]>(KNOWN_KEY, []).map((s) => vscode.Uri.parse(s));
  }

  /** Keeps a pipeline in the list, the newest 50. */
  async remember(uri: vscode.Uri): Promise<void> {
    if (uri.scheme !== "file" || onDesk(uri.fsPath)) return;
    const all = this.context.globalState.get<string[]>(KNOWN_KEY, []);
    if (all.includes(uri.toString())) return;
    await this.context.globalState.update(KNOWN_KEY, [...all.slice(-49), uri.toString()]);
    this.changed.fire();
  }

  /** Takes one outside the open folders off the list; its file stays. */
  async forget(uri: vscode.Uri): Promise<void> {
    const all = this.context.globalState.get<string[]>(KNOWN_KEY, []);
    await this.context.globalState.update(KNOWN_KEY, all.filter((s) => s !== uri.toString()));
    this.changed.fire();
  }

  private layout(): PipelineLayout {
    return this.context.globalState.get<PipelineLayout>(GROUPS_KEY, { groups: [], placed: {} });
  }

  private async arrange(change: (l: PipelineLayout) => PipelineLayout): Promise<void> {
    await this.context.globalState.update(GROUPS_KEY, change(this.layout()));
    this.changed.fire();
  }

  /** New Group...: a group of pipelines of the person's own, to drag pipelines into. */
  async newGroup(): Promise<void> {
    const name = await this.askName("New Group", "Make a group in the Pipelines view, then drag pipelines into it");
    if (name) await this.arrange((l) => ({ ...l, groups: [...l.groups, name] }));
  }

  async renameGroup(group: string): Promise<void> {
    const name = await this.askName("Rename Group", `The new name of "${group}"`, group);
    if (name && name !== group) await this.arrange((l) => ({ groups: l.groups.map((g) => (g === group ? name : g)), placed: Object.fromEntries(Object.entries(l.placed).map(([u, g]) => [u, g === group ? name : g])) }));
  }

  /** The group goes; its pipelines stay, in no group. */
  async removeGroup(group: string): Promise<void> {
    await this.arrange((l) => ({ groups: l.groups.filter((g) => g !== group), placed: Object.fromEntries(Object.entries(l.placed).filter(([, g]) => g !== group)) }));
  }

  private async askName(title: string, prompt: string, from?: string): Promise<string | undefined> {
    const taken = this.layout().groups;
    const name = await vscode.window.showInputBox({
      title, prompt, value: from,
      validateInput: (v) => {
        const n = v.trim();
        if (!n) return "Give the group a name";
        if (n.length > 40) return "Use 40 letters or fewer";
        if (["in no group", "pipelines", "desk"].includes(n.toLowerCase()) || taken.some((g) => g.toLowerCase() === n.toLowerCase() && g !== from)) return `There is a group "${n}" already`;
        return undefined;
      },
    });
    return name?.trim() || undefined;
  }

  handleDrag(rows: readonly PipelineRow[], data: vscode.DataTransfer): void {
    const files = rows.flatMap((r) => (r instanceof vscode.Uri ? [r.toString()] : []));
    if (files.length) data.set(PIPELINE_ROWS, new vscode.DataTransferItem(files));
  }

  /** On a group, or a pipeline in it: into that group. Elsewhere: in no group. */
  async handleDrop(on: PipelineRow | undefined, data: vscode.DataTransfer): Promise<void> {
    const files: unknown = data.get(PIPELINE_ROWS)?.value;
    if (!Array.isArray(files)) return;
    const l = this.layout();
    const group = typeof on === "string" ? (l.groups.includes(on) ? on : undefined) : on && l.groups.includes(l.placed[on.toString()]) ? l.placed[on.toString()] : undefined;
    await this.arrange((x) => {
      const placed = { ...x.placed };
      for (const f of files.filter((f): f is string => typeof f === "string")) {
        if (group) placed[f] = group;
        else delete placed[f];
      }
      return { ...x, placed };
    });
  }

  getTreeItem(row: PipelineRow): vscode.TreeItem {
    if (typeof row === "string") {
      const item = new vscode.TreeItem(row, vscode.TreeItemCollapsibleState.Expanded);
      item.id = `group:${row}`;
      if (row === DESK) {
        item.contextValue = "pipelineDesk";
        item.iconPath = new vscode.ThemeIcon("inbox");
        item.tooltip = `Pipelines of your own, outside any project: ${deskFolder()}`;
        return item;
      }
      item.contextValue = "pipelineGroup";
      item.iconPath = new vscode.ThemeIcon("folder");
      if (!Object.values(this.layout().placed).includes(row)) item.description = "drag pipelines here";
      return item;
    }
    const uri = row;
    const item = new vscode.TreeItem(nameOf(uri));
    const desk = onDesk(uri.fsPath);
    const inside = !desk && !!vscode.workspace.getWorkspaceFolder(uri);
    const folder = inside ? path.posix.dirname(vscode.workspace.asRelativePath(uri)) : path.dirname(uri.fsPath);
    item.description = desk || folder === "." ? "" : folder;
    item.tooltip = uri.fsPath;
    item.iconPath = new vscode.ThemeIcon("type-hierarchy-sub");
    item.contextValue = desk ? "pipeline desk" : inside ? "pipeline" : "pipeline outside";
    item.command = { command: "vscode.openWith", title: "Open", arguments: [uri, CANVAS_VIEW_TYPE] };
    return item;
  }
}

/** A row: a group by its name, or a block. */
export type Row = string | BlockKind;
const ROWS = "application/vnd.code.tree.edgefactory.blocks";

export class BlocksView implements vscode.TreeDataProvider<Row>, vscode.TreeDragAndDropController<Row> {
  readonly dropMimeTypes = [ROWS];
  readonly dragMimeTypes = [ROWS];
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;
  /** The groups Collapse All closed, and how often it did: VS Code keeps a row open or closed by its id. */
  private closed: ReadonlySet<string> = new Set();
  private turn = 0;

  constructor(private readonly blocks: Catalogue) {
    blocks.onDidChange(() => this.changed.fire());
  }

  /** Collapse All: the groups come again as new rows, closed. VS Code's own command closes the list with the keyboard's focus only. */
  collapseAll(): void {
    this.closed = new Set(this.blocks.groups.map((g) => g.name));
    this.turn++;
    this.changed.fire();
  }

  getChildren(parent?: Row): Row[] {
    const groups = this.blocks.groups.filter((g) => !g.hidden);
    if (!parent) return groups.map((g) => g.name);
    return typeof parent === "string" ? groups.find((g) => g.name === parent)?.kinds ?? [] : [];
  }

  /** VS Code asks for it to open a row by itself (Expand All). */
  getParent(row: Row): string | undefined {
    return typeof row === "string" ? undefined : this.blocks.groupOf(row);
  }

  getTreeItem(row: Row): vscode.TreeItem {
    if (typeof row === "string") {
      const group = this.blocks.groups.find((g) => g.name === row);
      const item = new vscode.TreeItem(row, this.closed.has(row) ? vscode.TreeItemCollapsibleState.Collapsed : vscode.TreeItemCollapsibleState.Expanded);
      item.id = `group:${this.turn}:${row}`;
      item.contextValue = group?.own ? "group own" : "group";
      // Open even when it is empty: VS Code would keep it closed once it is filled.
      if (group?.own && !group.kinds.length) item.description = "drag blocks here";
      return item;
    }
    const item = new vscode.TreeItem(row.title);
    item.id = row.kind;
    item.tooltip = `${row.description}\n${RUNNER_NAMES[row.runner]}.\n\nDouble-click to add it to the canvas.`;
    item.contextValue = row.own ? "block own" : "block";
    item.command = { command: "edgefactory.blockClicked", title: "Add to the Canvas", arguments: [row] };
    return item;
  }

  handleDrag(rows: readonly Row[], data: vscode.DataTransfer): void {
    const kinds = rows.flatMap((r) => (typeof r === "string" ? [] : [r.kind]));
    if (kinds.length) data.set(ROWS, new vscode.DataTransferItem(kinds));
  }

  /** On a group, or on a block in it. */
  handleDrop(on: Row | undefined, data: vscode.DataTransfer): void {
    const kinds: unknown = data.get(ROWS)?.value;
    if (!on || !Array.isArray(kinds)) return;
    this.blocks.put(kinds.filter((k): k is string => typeof k === "string"), typeof on === "string" ? on : this.blocks.groupOf(on));
  }
}

/** Opens every group; from the last to the first, so the list ends at its top. VS Code has only Collapse All of its own. */
export async function expandAll(view: vscode.TreeView<Row>, blocks: Catalogue): Promise<void> {
  for (const group of blocks.groups.filter((g) => !g.hidden && g.kinds.length).reverse()) await view.reveal(group.name, { expand: true, select: false, focus: false });
}

/** VS Code tells a view's single clicks only: two on the same row within half a second are a double-click. */
export function doubleClick(act: (kind: BlockKind) => void): (kind: BlockKind) => void {
  let last: { kind: string; at: number } | undefined;
  return (kind) => {
    const twice = last?.kind === kind.kind && Date.now() - last.at < 500;
    last = twice ? undefined : { kind: kind.kind, at: Date.now() };
    if (twice) act(kind);
  };
}

/** New Pipeline...: asks where, writes an empty pipeline and opens it. */
export async function createPipeline(): Promise<void> {
  const folder = vscode.workspace.workspaceFolders?.[0]?.uri;
  const picked = await vscode.window.showSaveDialog({
    title: "New Pipeline",
    saveLabel: "Create",
    filters: { "EDGEfactory pipeline": ["factory.json"] },
    ...(folder ? { defaultUri: vscode.Uri.joinPath(folder, `Pipeline${FILE_ENDING}`) } : {}),
  });
  if (!picked) return;
  const file = picked.with({ path: withEnding(picked.path) });
  if (file.path !== picked.path && (await exists(file))) {
    // The dialog asked about the name as typed, not about this one.
    void vscode.window.showWarningMessage(`${path.basename(file.path)} is already there. Choose another name.`);
    return;
  }
  await vscode.workspace.fs.writeFile(file, new TextEncoder().encode(serializePipeline(newPipeline(nameOf(file)))));
  await vscode.commands.executeCommand("vscode.openWith", file, CANVAS_VIEW_TYPE);
}

async function exists(uri: vscode.Uri): Promise<boolean> {
  try {
    await vscode.workspace.fs.stat(uri);
    return true;
  } catch {
    return false;
  }
}
