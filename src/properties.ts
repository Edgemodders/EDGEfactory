// A block's properties in a tab (the gear on its row): its name, its group, its description, and its page, a
// guide in markdown with the preview beside it; and the same but the page in the side bar's Properties view, for the
// block chosen in the Blocks view. What the block does is not here. What is typed is kept as it
// is typed; the page's markdown is drawn by VS Code's own renderer and cleaned by src/webview/properties.ts.
import * as vscode from "vscode";
import * as crypto from "node:crypto";
import { Catalogue } from "./catalogue";
import { BLOCK_KINDS, BlockKind, blockKind } from "./core/blocks";
import { FromProperties, ToProperties } from "./messages";

/** What the checkbox for a block used on the canvas itself says, by what it takes. */
const INLINE_WORDS = { multiline: "Type in the block on the canvas", file: "Click in the block on the canvas to choose the file", folder: "Click in the block on the canvas to choose the folder" };

const open = new Map<string, Properties>();

export function showProperties(context: vscode.ExtensionContext, blocks: Catalogue, kind: BlockKind): void {
  const there = open.get(kind.kind);
  if (there) return there.panel.reveal();
  open.set(kind.kind, new Properties(context, blocks, kind.kind));
}

/** One block's properties on one page, the tab's or the side bar's: what is shown, and what is typed until it is kept. */
class Sheet {
  /** What is typed and not in its files yet. */
  private about: { title: string; description: string; inline?: boolean } | undefined;
  private page: string | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(private readonly blocks: Catalogue, private readonly webview: vscode.Webview, private current: string | undefined, private readonly withPage: boolean) {}

  get kind(): string | undefined {
    return this.current;
  }

  /** Shows another block; what was typed for the one before is kept first. */
  set kind(kind: string | undefined) {
    if (kind === this.current) return;
    this.save();
    this.current = kind;
    this.show();
  }

  private post(m: ToProperties): void {
    void this.webview.postMessage(m);
  }

  show(): void {
    const k = this.current === undefined ? undefined : blockKind(this.current);
    if (!k) return this.post({ type: "none" });
    const shipped = BLOCK_KINDS.find((b) => b.kind === k.kind);
    this.post({
      type: "block", kind: k.kind, title: this.about?.title ?? k.title, description: this.about?.description ?? k.description, group: this.blocks.groupOf(k), groups: this.blocks.groups.map((g) => g.name),
      page: this.withPage ? this.page ?? this.blocks.files.page(k.kind) : "", own: !!k.own, changed: !!shipped && (shipped.title !== k.title || shipped.description !== k.description),
      ...(shipped?.inline ? { inline: this.about?.inline ?? k.inline, inlineWords: INLINE_WORDS[shipped.settings.properties[shipped.shows!].format ?? "multiline"] } : {}),
    });
  }

  hear(m: FromProperties): void {
    const kind = this.current;
    if (m.type === "ready") {
      this.show();
      if (this.withPage && kind) void this.draw(this.blocks.files.page(kind));
      return;
    }
    if (m.type === "tab") {
      const k = kind && blockKind(kind);
      if (k) void vscode.commands.executeCommand("edgefactory.blockProperties", k);
      return;
    }
    // A message sent for the block shown before is not for this one.
    if (!kind || m.kind !== kind) return;
    switch (m.type) {
      case "about":
        this.about = { title: m.title, description: m.description, inline: m.inline };
        return this.soon();
      case "page":
        this.page = m.text;
        void this.draw(m.text);
        return this.soon();
      case "group":
        this.save();
        return this.blocks.put([kind], m.group);
      case "reset": {
        const shipped = BLOCK_KINDS.find((b) => b.kind === kind);
        if (!shipped) return;
        this.about = { title: shipped.title, description: shipped.description, inline: blockKind(kind)?.inline };
        return this.save();
      }
    }
  }

  private async draw(text: string): Promise<void> {
    const drawn = await Promise.resolve(vscode.commands.executeCommand<string>("markdown.api.render", text)).catch(() => undefined);
    this.post({ type: "preview", of: text, ...(drawn !== undefined ? { html: drawn } : {}) });
  }

  private soon(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.save(), 600);
  }

  save(): void {
    clearTimeout(this.timer);
    const { about, page, current: kind } = this;
    this.about = undefined;
    this.page = undefined;
    if (!kind || (!about && page === undefined)) return;
    try {
      if (page !== undefined) this.blocks.files.setPage(kind, page);
      if (about) this.blocks.files.setAbout(kind, about);
      this.post({ type: "saved" });
      this.blocks.refresh();
    } catch (err) {
      this.post({ type: "saved", error: (err as Error).message }); // the page still shows it, with why it is not kept
    }
  }
}

/** The gear's tab: one block's properties and its page. */
class Properties {
  readonly panel: vscode.WebviewPanel;

  constructor(context: vscode.ExtensionContext, blocks: Catalogue, kind: string) {
    const root = context.extensionUri;
    this.panel = vscode.window.createWebviewPanel("edgefactory.properties", title(kind), vscode.ViewColumn.Active, { enableScripts: true, localResourceRoots: roots(root) });
    this.panel.iconPath = new vscode.ThemeIcon("gear") as any;
    const sheet = new Sheet(blocks, this.panel.webview, kind, true);
    const subs = [
      this.panel.webview.onDidReceiveMessage((m: FromProperties) => sheet.hear(m)),
      blocks.onDidChange(() => {
        if (!blockKind(kind)) return this.panel.dispose();
        this.panel.title = title(kind);
        sheet.show();
      }),
    ];
    this.panel.onDidDispose(() => {
      sheet.save();
      for (const s of subs) s.dispose();
      open.delete(kind);
    });
    this.panel.webview.html = html(this.panel.webview, root, false);
  }
}

const title = (kind: string) => `${blockKind(kind)?.title ?? kind} (block)`;
const roots = (root: vscode.Uri) => [vscode.Uri.joinPath(root, "dist", "webview"), vscode.Uri.joinPath(root, "media")];

/** The side bar's Properties view: the properties of the block chosen in the Blocks view, without its page. */
export class PropertiesView implements vscode.WebviewViewProvider {
  private sheet: Sheet | undefined;
  private chosen: string | undefined;

  constructor(private readonly context: vscode.ExtensionContext, private readonly blocks: Catalogue) {}

  /** A row chosen in the Blocks view; none, or a group, leaves the block shown before. */
  choose(kind: BlockKind | undefined): void {
    if (!kind) return;
    this.chosen = kind.kind;
    if (this.sheet) this.sheet.kind = kind.kind;
  }

  resolveWebviewView(view: vscode.WebviewView): void {
    const root = this.context.extensionUri;
    view.webview.options = { enableScripts: true, localResourceRoots: roots(root) };
    const sheet = new Sheet(this.blocks, view.webview, this.chosen, false);
    this.sheet = sheet;
    const subs = [
      view.webview.onDidReceiveMessage((m: FromProperties) => sheet.hear(m)),
      this.blocks.onDidChange(() => {
        if (sheet.kind && !blockKind(sheet.kind)) sheet.kind = this.chosen = undefined;
        else sheet.show();
      }),
    ];
    view.onDidDispose(() => {
      sheet.save();
      for (const s of subs) s.dispose();
      if (this.sheet === sheet) this.sheet = undefined;
    });
    view.webview.html = html(view.webview, root, true);
  }
}

function html(webview: vscode.Webview, root: vscode.Uri, side: boolean): string {
  const nonce = crypto.randomBytes(16).toString("base64");
  const uri = (...parts: string[]) => webview.asWebviewUri(vscode.Uri.joinPath(root, ...parts));
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'nonce-${nonce}'; style-src ${webview.cspSource}; base-uri 'none'; form-action 'none'">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Block properties</title>
<link rel="stylesheet" href="${uri("media", "properties.css")}">
<link rel="stylesheet" href="${uri("media", "buttons.css")}">
</head>
<body${side ? ' class="side"' : ""}>
<script nonce="${nonce}" src="${uri("dist", "webview", "properties.js")}"></script>
</body>
</html>`;
}
