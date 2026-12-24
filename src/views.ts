// The side bar: Pipelines (the pipeline files in the open folders) and Blocks (the block kinds by group).
import * as vscode from "vscode";
import * as path from "node:path";
import { BLOCK_KINDS, BlockKind, GROUPS, RUNNER_NAMES } from "./core/blocks";
import { FILE_ENDING, newPipeline, serializePipeline, withEnding } from "./core/pipeline";
import { CANVAS_VIEW_TYPE } from "./editor";

const PIPELINES = `**/*${FILE_ENDING}`;

const nameOf = (uri: vscode.Uri) => path.basename(uri.path).slice(0, -FILE_ENDING.length) || path.basename(uri.path);

export class PipelinesView implements vscode.TreeDataProvider<vscode.Uri>, vscode.Disposable {
  private readonly changed = new vscode.EventEmitter<void>();
  readonly onDidChangeTreeData = this.changed.event;
  private readonly subs: vscode.Disposable[];

  constructor() {
    const watcher = vscode.workspace.createFileSystemWatcher(PIPELINES, false, true, false);
    const refresh = () => this.changed.fire();
    this.subs = [this.changed, watcher, watcher.onDidCreate(refresh), watcher.onDidDelete(refresh), vscode.workspace.onDidChangeWorkspaceFolders(refresh)];
  }

  dispose(): void {
    for (const s of this.subs) s.dispose();
  }

  async getChildren(parent?: vscode.Uri): Promise<vscode.Uri[]> {
    if (parent) return [];
    const files = await vscode.workspace.findFiles(PIPELINES, "**/node_modules/**");
    return files.sort((a, b) => nameOf(a).localeCompare(nameOf(b), undefined, { numeric: true }) || a.path.localeCompare(b.path));
  }

  getTreeItem(uri: vscode.Uri): vscode.TreeItem {
    const item = new vscode.TreeItem(nameOf(uri));
    const folder = path.posix.dirname(vscode.workspace.asRelativePath(uri));
    item.description = folder === "." ? "" : folder;
    item.tooltip = uri.fsPath;
    item.iconPath = new vscode.ThemeIcon("type-hierarchy-sub");
    item.contextValue = "pipeline";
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
