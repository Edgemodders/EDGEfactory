// The side bar: Pipelines (the pipeline files in the open folders, and those made or opened elsewhere) and Blocks (the block kinds by group).
import * as vscode from "vscode";
import * as path from "node:path";
import { Catalogue } from "./catalogue";
import { BlockKind, RUNNER_NAMES } from "./core/blocks";
import { usualFolder } from "./core/groupFolder";
import { nameIn } from "./core/groups";
import { FILE_ENDING, newPipeline, serializePipeline, withEnding } from "./core/pipeline";
import { DESK, deskFiles, deskFolder, fileNameProblem, onDesk } from "./desk";
import { CANVAS_VIEW_TYPE } from "./editor";
import { resultsFolder } from "./run/store";
import { ViewFilter } from "./viewFilter";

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

/** The folder a pipeline's row names: none for one on the Desk or at the top of the open folder. */
function whereOf(uri: vscode.Uri): string {
  if (onDesk(uri.fsPath)) return "";
  const folder = vscode.workspace.getWorkspaceFolder(uri) ? path.posix.dirname(vscode.workspace.asRelativePath(uri)) : path.dirname(uri.fsPath);
  return folder === "." ? "" : folder;
}

export class PipelinesView implements vscode.TreeDataProvider<PipelineRow>, vscode.TreeDragAndDropController<PipelineRow>, vscode.Disposable {
  readonly dropMimeTypes = [PIPELINE_ROWS, "text/uri-list"];
  readonly dragMimeTypes = [PIPELINE_ROWS];
  /** The pipelines, or their groups, changed; the filter changes only what the view draws of them. */
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChange = this.changed.event;
  private readonly drawn = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.drawn.event;
  private readonly subs: vscode.Disposable[];
  readonly narrow: ViewFilter<PipelineRow>;
  /** Its rows on the screen, for showing one. */
  view: vscode.TreeView<PipelineRow> | undefined;

  constructor(private readonly context: vscode.ExtensionContext) {
    this.narrow = new ViewFilter(context, "pipelines", "Pipelines", () => this.drawn.fire());
    const watcher = vscode.workspace.createFileSystemWatcher(PIPELINES, false, true, false);
    // The Desk is outside the folders, so it has a watcher of its own.
    const desk = vscode.workspace.createFileSystemWatcher(new vscode.RelativePattern(vscode.Uri.file(deskFolder()), `*${FILE_ENDING}`), false, true, false);
    const refresh = () => this.refresh();
    const again = () => this.refresh(false);
    this.subs = [desk, desk.onDidCreate(again), desk.onDidDelete(again), this.changed, this.drawn, this.changed.event(() => this.drawn.fire()), watcher, watcher.onDidCreate(refresh), watcher.onDidDelete(refresh), vscode.workspace.onDidChangeWorkspaceFolders(refresh),
      // Nothing watches the files outside the folders: coming back to the window looks again.
      vscode.window.onDidChangeWindowState((e) => e.focused && this.known().length && refresh())];
  }

  dispose(): void {
    for (const s of this.subs) s.dispose();
  }

  /** The Desk first while something is on it, then the person's groups, then the pipelines in none. */
  async getChildren(parent?: PipelineRow): Promise<PipelineRow[]> {
    if (parent instanceof vscode.Uri) return [];
    const all = await this.list();
    const { filter } = this.narrow;
    const kept = filter.on ? all.filter((u) => filter.keeps(nameOf(u), this.groupOf(u), whereOf(u))) : all;
    const rows = this.rows(kept, parent);
    if (parent !== undefined) return rows;
    this.narrow.tell(kept.length, all.length, "pipelines");
    // A group with nothing kept in it goes too, unless it is the one named.
    return filter.on ? rows.filter((r) => typeof r !== "string" || filter.keeps(r) || kept.some((u) => this.groupOf(u) === r)) : rows;
  }

  private groupOf(u: vscode.Uri, l = this.layout()): string | undefined {
    const put = l.placed[u.toString()];
    return l.groups.includes(put) ? put : onDesk(u.fsPath) ? DESK : undefined;
  }

  private rows(all: readonly vscode.Uri[], parent?: string): PipelineRow[] {
    const l = this.layout();
    const groupOf = (u: vscode.Uri) => this.groupOf(u, l);
    if (parent !== undefined) return all.filter((u) => groupOf(u) === parent);
    return [...(all.some((u) => groupOf(u) === DESK) ? [DESK] : []), ...l.groups, ...all.filter((u) => !groupOf(u))];
  }

  /** VS Code asks for it to show a row (reveal). */
  getParent(row: PipelineRow): PipelineRow | undefined {
    return row instanceof vscode.Uri ? this.groupOf(row) : undefined;
  }

  /**
   * Something changed: a look under way may be from before it, so the next one looks again. The open folders, which may
   * be large, are searched again only when what is in them may have changed.
   */
  refresh(folders = true): void {
    this.looking = undefined;
    if (folders) this.found = undefined;
    this.changed.fire();
  }

  /** A pipeline just made, in a group when it is for one: in the list at once, before any watcher tells of its file. */
  private async made(file: vscode.Uri, group?: string): Promise<void> {
    if (group !== undefined) {
      const l = this.layout();
      const { [file.toString()]: _before, ...placed } = l.placed; // one of this name may have been elsewhere, and is gone
      await this.context.globalState.update(GROUPS_KEY, { ...l, placed: l.groups.includes(group) ? { ...placed, [file.toString()]: group } : placed });
    }
    if (this.found && vscode.workspace.getWorkspaceFolder(file)) this.found = this.found.then((all) => (all.some((f) => f.toString() === file.toString()) ? all : [...all, file]));
    await this.remember(file);
    this.refresh(false);
    if (group !== undefined) this.narrow.open(group);
    // Its row may be below those that fit. One the filter keeps out is not there to show.
    if (this.view?.visible) void this.view.reveal(file, { select: true, focus: false }).then(undefined, () => undefined);
  }

  /** New Pipeline...: asks where, writes an empty pipeline and opens it. */
  async create(): Promise<void> {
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
    await this.write(file);
  }

  /**
   * New Pipeline in This Group...: asks for its name only. It goes in the folder where most of the group's pipelines
   * are; for an empty group, in the open folder, or on the Desk with none open.
   */
  async createIn(group: string): Promise<void> {
    const inside = (await this.list()).filter((u) => this.groupOf(u) === group);
    const usual = group === DESK ? deskFolder() : usualFolder(inside.map((u) => path.dirname(u.fsPath)));
    const folder = usual ?? vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? deskFolder();
    const said = onDesk(path.join(folder, "x")) ? "on the Desk" : `in ${folder}`;
    const bare = (v: string) => (v.trim().toLowerCase().endsWith(FILE_ENDING) ? v.trim().slice(0, -FILE_ENDING.length) : v.trim());
    const name = await vscode.window.showInputBox({
      title: group === DESK ? "New Pipeline on the Desk" : `New Pipeline in ${group}`,
      prompt: `Its name. The file goes ${said}`,
      validateInput: (v) => (v.trim() ? fileNameProblem(bare(v), folder) : undefined),
    });
    if (!name?.trim()) return;
    await this.write(vscode.Uri.file(path.join(folder, `${bare(name)}${FILE_ENDING}`)), group);
  }

  /** Writes an empty pipeline and lists it. */
  async make(file: vscode.Uri, group?: string): Promise<void> {
    try {
      await vscode.workspace.fs.writeFile(file, new TextEncoder().encode(serializePipeline(newPipeline(nameOf(file)))));
    } catch (err) {
      const why = (err as vscode.FileSystemError).code === "NoPermissions" || /EPERM|EACCES/.test((err as Error).message) ? "Windows does not let it be written there. Choose another folder" : (err as Error).message;
      throw new Error(`"${nameOf(file)}" was not made in ${path.dirname(file.fsPath)}: ${why}`);
    }
    await this.made(file, group);
  }

  private async write(file: vscode.Uri, group?: string): Promise<void> {
    try {
      await this.make(file, group);
    } catch (err) {
      void vscode.window.showErrorMessage((err as Error).message);
      return;
    }
    await vscode.commands.executeCommand("vscode.openWith", file, CANVAS_VIEW_TYPE);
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
    this.refresh();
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
    if (this.looking) return this.looking;
    const look = this.look().finally(() => {
      if (this.looking === look) this.looking = undefined;
    });
    this.looking = look;
    return look;
  }
  private looking: Promise<vscode.Uri[]> | undefined;
  /** Those in the open folders, as last searched for. */
  private found: Promise<vscode.Uri[]> | undefined;

  private async look(): Promise<vscode.Uri[]> {
    const search = (this.found ??= Promise.resolve(vscode.workspace.findFiles(PIPELINES, "**/node_modules/**")));
    const found = await search.catch((err) => {
      if (this.found === search) this.found = undefined; // the next look tries again
      throw err;
    });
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
    this.refresh(false);
  }

  /** Takes one outside the open folders off the list; its file stays. */
  async forget(uri: vscode.Uri): Promise<void> {
    const all = this.context.globalState.get<string[]>(KNOWN_KEY, []);
    await this.context.globalState.update(KNOWN_KEY, all.filter((s) => s !== uri.toString()));
    this.refresh(false);
  }

  private layout(): PipelineLayout {
    return this.context.globalState.get<PipelineLayout>(GROUPS_KEY, { groups: [], placed: {} });
  }

  private async arrange(change: (l: PipelineLayout) => PipelineLayout): Promise<void> {
    await this.context.globalState.update(GROUPS_KEY, change(this.layout()));
    this.refresh(false);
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
      const item = this.narrow.group(row);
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
    item.id = uri.toString();
    const desk = onDesk(uri.fsPath);
    const inside = !desk && !!vscode.workspace.getWorkspaceFolder(uri);
    item.description = whereOf(uri);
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
  readonly narrow: ViewFilter<Row>;

  constructor(context: vscode.ExtensionContext, private readonly blocks: Catalogue) {
    this.narrow = new ViewFilter(context, "blocks", "Blocks", () => this.changed.fire());
    blocks.onDidChange(() => this.changed.fire());
  }

  /** Expand All and Collapse All. VS Code's own Collapse All closes the list with the keyboard's focus only. */
  foldAll(open: boolean): void {
    this.narrow.foldAll(this.blocks.groups.map((g) => g.name), open);
  }

  getChildren(parent?: Row): Row[] {
    const { filter } = this.narrow;
    const groups = this.blocks.groups.filter((g) => !g.hidden).map((g) => ({ ...g, kept: g.kinds.filter((k) => filter.keeps(k.title, g.name)) }));
    if (parent) return typeof parent === "string" ? groups.find((g) => g.name === parent)?.kept ?? [] : [];
    const count = (of: "kept" | "kinds") => groups.reduce((n, g) => n + g[of].length, 0);
    const { problems } = this.blocks.files;
    this.narrow.tell(count("kept"), count("kinds"), "blocks", problems.length ? `Not read: ${problems.join(". ")}` : undefined);
    return groups.filter((g) => g.kept.length || filter.keeps(g.name)).map((g) => g.name);
  }

  getTreeItem(row: Row): vscode.TreeItem {
    if (typeof row === "string") {
      const group = this.blocks.groups.find((g) => g.name === row);
      const item = this.narrow.group(row);
      item.contextValue = group?.own ? "group own" : "group";
      // Open even when it is empty: VS Code would keep it closed once it is filled.
      if (group?.own && !group.kinds.length) item.description = "drag blocks here";
      return item;
    }
    const item = new vscode.TreeItem(nameIn(this.blocks.groupOf(row), row.title));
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

/** VS Code tells a view's single clicks only: two on the same row within half a second are a double-click. */
export function doubleClick(act: (kind: BlockKind) => void): (kind: BlockKind) => void {
  let last: { kind: string; at: number } | undefined;
  return (kind) => {
    const twice = last?.kind === kind.kind && Date.now() - last.at < 500;
    last = twice ? undefined : { kind: kind.kind, at: Date.now() };
    if (twice) act(kind);
  };
}

async function exists(uri: vscode.Uri): Promise<boolean> {
  try {
    await vscode.workspace.fs.stat(uri);
    return true;
  } catch {
    return false;
  }
}
