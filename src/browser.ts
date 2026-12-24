// A docs page opens in a tab of the editor's own browser, which has its own "Open in External Browser" (the
// owner's rule for every EDGE tool, 2026-12-22; from EDGEmap's src/browser.ts). In order: the integrated
// browser, VS Code's Simple Browser for an older VS Code or VSCodium, the system browser.
import * as vscode from "vscode";

const OPENERS = ["workbench.action.browser.open", "simpleBrowser.show"] as const;

export async function openPage(url: string): Promise<void> {
  for (const command of OPENERS) {
    try {
      await vscode.commands.executeCommand(command, url);
      return;
    } catch {
      // Not in this editor: the next way.
    }
  }
  await vscode.env.openExternal(vscode.Uri.parse(url));
}
