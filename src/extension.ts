// EDGEfactory's extension: the canvas (a custom editor on *.factory.json), the side bar's Pipelines and
// Blocks, and their commands. What a pipeline is lives in src/core, with no VS Code in it.
import * as vscode from "vscode";
import { openPage } from "./browser";
import { BlockKind } from "./core/blocks";
import { CANVAS_VIEW_TYPE, CanvasProvider } from "./editor";
import { clearKey } from "./keys";
import { DOCS_URL } from "./links";
import { BlocksView, PipelinesView, createPipeline, doubleClick, expandAll } from "./views";

export function activate(context: vscode.ExtensionContext): void {
  const pipelines = new PipelinesView(context);
  const canvas = new CanvasProvider(context, (file) => void pipelines.remember(file));
  const blocks = vscode.window.createTreeView("edgefactory.blocks", { treeDataProvider: new BlocksView(), showCollapseAll: true });
  const command = (id: string, run: (...args: any[]) => unknown) => vscode.commands.registerCommand(id, run);
  /** The file a command is for: the row it was pressed on, or the tab in front. */
  const target = (uri?: vscode.Uri) => {
    const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
    return uri ?? (input instanceof vscode.TabInputCustom || input instanceof vscode.TabInputText ? input.uri : undefined);
  };
  const openWith = (uri: vscode.Uri | undefined, editor: string) => {
    const file = target(uri);
    return file && vscode.commands.executeCommand("vscode.openWith", file, editor);
  };
  context.subscriptions.push(
    pipelines,
    vscode.window.registerCustomEditorProvider(CANVAS_VIEW_TYPE, canvas, { supportsMultipleEditorsPerDocument: true }),
    vscode.window.registerTreeDataProvider("edgefactory.pipelines", pipelines),
    blocks,
    command("edgefactory.newPipeline", createPipeline),
    command("edgefactory.forgetPipeline", (uri?: vscode.Uri) => uri && pipelines.forget(uri)),
    command("edgefactory.addBlock", (kind?: BlockKind) => kind && canvas.addBlock(kind.kind)),
    command("edgefactory.blockClicked", doubleClick((kind) => canvas.addBlock(kind.kind))),
    command("edgefactory.expandBlocks", () => expandAll(blocks)),
    command("edgefactory.openAsText", (uri?: vscode.Uri) => openWith(uri, "default")),
    command("edgefactory.openAsCanvas", (uri?: vscode.Uri) => openWith(uri, CANVAS_VIEW_TYPE)),
    command("edgefactory.clearKey", () => clearKey(context)),
    command("edgefactory.openDocs", () => openPage(DOCS_URL)),
  );
}

export function deactivate(): void {}
