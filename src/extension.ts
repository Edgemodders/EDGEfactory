// EDGEfactory's extension: the canvas (a custom editor on *.factory.json), the side bar's Pipelines,
// Blocks and Properties, and their commands. What a pipeline is lives in src/core, with no VS Code in it.
import * as vscode from "vscode";
import { Assistant } from "./assistant";
import { openPage } from "./browser";
import { Catalogue } from "./catalogue";
import { BlockKind } from "./core/blocks";
import { CANVAS_VIEW_TYPE, CanvasProvider } from "./editor";
import { clearKey } from "./keys";
import { HOME, VIEW_PAGES, pageForTab, urlOf } from "./docsPages";
import { openDoor } from "./door";
import { askTripoPlan } from "./running";
import { connectAssistant, installServer, registerWithEditor } from "./mcp";
import { PropertiesView, showProperties } from "./properties";
import { BlocksView, PipelineRow, PipelinesView, Row, doubleClick } from "./views";
import { Pipes } from "./pipes";

export function activate(context: vscode.ExtensionContext): void {
  const catalogue = new Catalogue();
  const out = vscode.window.createOutputChannel("EDGEfactory");
  const log = (line: string) => out.appendLine(line);
  const pipelines = new PipelinesView(context);
  const files = vscode.window.createTreeView<PipelineRow>("edgefactory.pipelines", { treeDataProvider: pipelines, dragAndDropController: pipelines, canSelectMany: true });
  pipelines.view = files;
  const pipes = new Pipes(pipelines);
  void pipes.refresh();
  const canvas = new CanvasProvider(context, catalogue, pipes, (file) => void pipelines.remember(file));
  const rows = new BlocksView(context, catalogue);
  const blocks = vscode.window.createTreeView<Row>("edgefactory.blocks", { treeDataProvider: rows, dragAndDropController: rows, canSelectMany: true });
  const properties = new PropertiesView(context, catalogue);
  const chosen = blocks.onDidChangeSelection((e) => properties.choose(e.selection.find((r): r is BlockKind => typeof r !== "string")));
  // Not from an F5 window: the assistant's server stays the installed EDGEfactory's until a row of Connect an Assistant is picked.
  if (context.extensionMode !== vscode.ExtensionMode.Development) installServer(context.extensionPath, log);
  // For an assistant's requests, which come from its MCP server (door.ts).
  const assistant = new Assistant(canvas, pipelines, pipes);
  let over = false;
  let close: (() => void) | undefined;
  openDoor(assistant.answers).then((shut) => (over ? shut() : (close = shut)), (err: Error) => log(`MCP: assistants cannot reach the pipelines of this window: ${err.message}`));
  const door = new vscode.Disposable(() => {
    over = true;
    close?.();
  });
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
    catalogue,
    out,
    assistant,
    door,
    ...registerWithEditor(context.extension.packageJSON.version, log),
    pipelines,
    // A canvas behind another tab keeps its page: made again on each return, it would be seen to fill.
    vscode.window.registerCustomEditorProvider(CANVAS_VIEW_TYPE, canvas, { supportsMultipleEditorsPerDocument: true, webviewOptions: { retainContextWhenHidden: true } }),
    pipes,
    files,
    pipelines.narrow.follow(files, (r) => (typeof r === "string" ? r : undefined)),
    rows.narrow.follow(blocks, (r) => (typeof r === "string" ? r : undefined)),
    // The funnel is filled while a filter is on: VS Code cannot change a button's icon, so it is a second command.
    ...([["pipelines", pipelines.narrow], ["blocks", rows.narrow]] as const).flatMap(([id, narrow]) => [
      command(`edgefactory.${id}.filter`, () => narrow.ask()), command(`edgefactory.${id}.filterOn`, () => narrow.ask()), command(`edgefactory.${id}.clearFilter`, () => narrow.set("")),
    ]),
    command("edgefactory.makePipeline", () => canvas.makePipeline()),
    command("edgefactory.removeQuick", (on?: { edgefactoryQuick?: unknown }) => typeof on?.edgefactoryQuick === "string" && canvas.removeQuick(on.edgefactoryQuick)),
    command("edgefactory.refreshPipelines", () => pipelines.refresh()),
    command("edgefactory.deletePipeline", (uri?: PipelineRow) => uri instanceof vscode.Uri && pipelines.deleteFromDesk(uri)),
    command("edgefactory.newPipelineGroup", () => pipelines.newGroup()),
    command("edgefactory.renamePipelineGroup", (group?: PipelineRow) => typeof group === "string" && pipelines.renameGroup(group)),
    command("edgefactory.removePipelineGroup", (group?: PipelineRow) => typeof group === "string" && pipelines.removeGroup(group)),
    blocks,
    chosen,
    vscode.window.registerWebviewViewProvider("edgefactory.properties", properties),
    command("edgefactory.newPipeline", () => pipelines.create()),
    command("edgefactory.newPipelineInGroup", (group?: PipelineRow) => typeof group === "string" && pipelines.createIn(group)),
    command("edgefactory.forgetPipeline", (uri?: vscode.Uri) => uri && pipelines.forget(uri)),
    command("edgefactory.addBlock", (kind?: BlockKind) => kind && canvas.addBlock(kind.kind)),
    command("edgefactory.blockClicked", doubleClick((kind) => canvas.addBlock(kind.kind))),
    command("edgefactory.expandBlocks", () => rows.foldAll(true)),
    // VS Code's own Collapse All always goes last on the view's title bar; this one lets the book be last.
    command("edgefactory.collapseBlocks", () => rows.foldAll(false)),
    command("edgefactory.newGroup", () => catalogue.newGroup()),
    command("edgefactory.showGroups", () => catalogue.showGroups()),
    command("edgefactory.renameGroup", (group?: Row) => typeof group === "string" && catalogue.rename(group)),
    command("edgefactory.removeGroup", (group?: Row) => typeof group === "string" && catalogue.remove(group)),
    command("edgefactory.hideGroup", (group?: Row) => typeof group === "string" && catalogue.hide(group)),
    command("edgefactory.blockProperties", (kind?: BlockKind) => kind && showProperties(context, catalogue, kind)),
    command("edgefactory.deleteBlock", (kind?: BlockKind) => kind && catalogue.delete(kind)),
    command("edgefactory.connectAssistant", () => connectAssistant(context, out)),
    command("edgefactory.openAsText", (uri?: vscode.Uri) => openWith(uri, "default")),
    command("edgefactory.openAsCanvas", (uri?: vscode.Uri) => openWith(uri, CANVAS_VIEW_TYPE)),
    command("edgefactory.clearKey", () => clearKey(context)),
    command("edgefactory.tripoPlan", askTripoPlan),
    command("edgefactory.openDocs", () => openPage(urlOf(HOME))),
    ...Object.entries(VIEW_PAGES).map(([view, page]) => command(`edgefactory.docs.${view}`, () => openPage(urlOf(page)))),
    command("edgefactory.docs.editor", () => openPage(urlOf(pageForTab(activeViewType())))),
  );
}

/** The tab in front's view type, for its page in the docs. */
function activeViewType(): string | undefined {
  const input = vscode.window.tabGroups.activeTabGroup.activeTab?.input;
  return input instanceof vscode.TabInputCustom || input instanceof vscode.TabInputWebview ? input.viewType : undefined;
}

export function deactivate(): void {}
