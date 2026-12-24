// The side bar: Pipelines (the pipeline files in the open folders, and those made or opened elsewhere) and Blocks (the block kinds by group).
import * as vscode from "vscode";
import * as path from "node:path";
import { BLOCK_KINDS, BlockKind, GROUPS, RUNNER_NAMES } from "./core/blocks";
import { FILE_ENDING, newPipeline, serializePipeline, withEnding } from "./core/pipeline";
import { CANVAS_VIEW_TYPE } from "./editor";

const PIPELINES = `**/*${FILE_ENDING}`;
const KNOWN_KEY = "edgefactory.pipelines";

const nameOf = (uri: vscode.Uri) => path.basename(uri.path).slice(0, -FILE_ENDING.length) || path.basename(uri.path);

export class PipelinesView implements vscode.TreeDataProvider<vscode.Uri>, vscode.Disposable {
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

  async getChildren(parent?: vscode.Uri): Promise<vscode.Uri[]> {
    if (parent) return [];
    const found = await vscode.workspace.findFiles(PIPELINES, "**/node_modules/**");
    const here = new Set(found.map((f) => f.toString()));
    const others = this.known().filter((f) => !here.has(f.toString()));
    const there = await Promise.all(others.map(exists));
    return [...found, ...others.filter((_, i) => there[i])].sort((a, b) => nameOf(a).localeCompare(nameOf(b), undefined, { numeric: true }) || a.path.localeCompare(b.path));
  }

  /** The pipelines made or opened on this PC, so that one saved outside the open folder is not lost from sight. */
  private known(): vscode.Uri[] {
    return this.context.globalState.get<string[]>(KNOWN_KEY, []).map((s) => vscode.Uri.parse(s));
  }

  /** Keeps a pipeline in the list, the newest 50. */
  async remember(uri: vscode.Uri): Promise<void> {
    if (uri.scheme !== "file") return;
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

  getTreeItem(uri: vscode.Uri): vscode.TreeItem {
    const item = new vscode.TreeItem(nameOf(uri));
    const inside = !!vscode.workspace.getWorkspaceFolder(uri);
    const folder = inside ? path.posix.dirname(vscode.workspace.asRelativePath(uri)) : path.dirname(uri.fsPath);
    item.description = folder === "." ? "" : folder;
    item.tooltip = uri.fsPath;
    item.iconPath = new vscode.ThemeIcon("type-hierarchy-sub");
    item.contextValue = inside ? "pipeline" : "pipeline outside";
    item.command = { command: "vscode.openWith", title: "Open", arguments: [uri, CANVAS_VIEW_TYPE] };
    return item;
  }
}

export class BlocksView implements vscode.TreeDataProvider<string | BlockKind> {
  getChildren(parent?: string | BlockKind): (string | BlockKind)[] {
    if (!parent) return GROUPS;
    return typeof parent === "string" ? BLOCK_KINDS.filter((k) => k.group === parent) : [];
  }

  /** VS Code asks for it to open a row by itself (Expand All). */
  getParent(row: string | BlockKind): string | undefined {
    return typeof row === "string" ? undefined : row.group;
  }

  getTreeItem(row: string | BlockKind): vscode.TreeItem {
    if (typeof row === "string") {
      const group = new vscode.TreeItem(row, vscode.TreeItemCollapsibleState.Expanded);
      group.id = `group:${row}`;
      return group;
    }
    const item = new vscode.TreeItem(row.title);
    item.id = row.kind;
    item.tooltip = `${row.description}\n${RUNNER_NAMES[row.runner]}.\n\nDouble-click to add it to the canvas.`;
    item.contextValue = "block";
    item.command = { command: "edgefactory.blockClicked", title: "Add to the Canvas", arguments: [row] };
    return item;
  }
}

/** Opens every group; from the last to the first, so the list ends at its top. VS Code has only Collapse All of its own. */
export async function expandAll(view: vscode.TreeView<string | BlockKind>): Promise<void> {
  for (const group of [...GROUPS].reverse()) await view.reveal(group, { expand: true, select: false, focus: false });
}

/** VS Code tells a view's single clicks only: two on the same row within half a second are a double-click. */
export function doubleClick(act: (kind: BlockKind) => void): (kind: BlockKind) => void {
  let last: { kind: BlockKind; at: number } | undefined;
  return (kind) => {
    const twice = last?.kind === kind && Date.now() - last.at < 500;
    last = twice ? undefined : { kind, at: Date.now() };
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
