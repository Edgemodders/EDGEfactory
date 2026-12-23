// EDGEfactory's extension, at S0: the side bar's Pipelines view (empty, with a link to the plan) and
// one command. The pipeline builder comes with the phases in docs/design.md.
import * as vscode from "vscode";
import { DOCS_URL } from "./links";

/** The Pipelines view has no rows yet; its welcome text (package.json) says so. */
class PipelinesView implements vscode.TreeDataProvider<never> {
  getTreeItem(): vscode.TreeItem {
    throw new Error("The Pipelines view has no rows yet");
  }
  getChildren(): never[] {
    return [];
  }
}

export function activate(context: vscode.ExtensionContext): void {
  context.subscriptions.push(
    vscode.window.registerTreeDataProvider("edgefactory.pipelines", new PipelinesView()),
    vscode.commands.registerCommand("edgefactory.openDocs", () => vscode.env.openExternal(vscode.Uri.parse(DOCS_URL))),
  );
}

export function deactivate(): void {}
