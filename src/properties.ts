// A block's properties in a tab (the gear on its row): its name, its group, its description, and its page, a
// guide in markdown with the preview beside it. What the block does is not here. What is typed is kept as it
// is typed; the page's markdown is drawn by VS Code's own renderer and cleaned by src/webview/properties.ts.
import * as vscode from "vscode";
import * as crypto from "node:crypto";
import { Catalogue } from "./catalogue";
import { BLOCK_KINDS, BlockKind, blockKind } from "./core/blocks";
import { FromProperties, ToProperties } from "./messages";

const open = new Map<string, Properties>();

export function showProperties(context: vscode.ExtensionContext, blocks: Catalogue, kind: BlockKind): void {
  const there = open.get(kind.kind);
  if (there) return there.panel.reveal();
  open.set(kind.kind, new Properties(context, blocks, kind.kind));
}

class Properties {
  readonly panel: vscode.WebviewPanel;
  /** What is typed and not in its files yet. */
  private about: { title: string; description: string; inline?: boolean } | undefined;
  private page: string | undefined;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(context: vscode.ExtensionContext, private readonly blocks: Catalogue, private readonly kind: string) {
    const root = context.extensionUri;
    const roots = [vscode.Uri.joinPath(root, "dist", "webview"), vscode.Uri.joinPath(root, "media")];
    this.panel = vscode.window.createWebviewPanel("edgefactory.properties", this.title(), vscode.ViewColumn.Active, { enableScripts: true, localResourceRoots: roots });
    this.panel.iconPath = new vscode.ThemeIcon("gear") as any;
    const subs = [
      this.panel.webview.onDidReceiveMessage((m: FromProperties) => this.hear(m)),
      blocks.onDidChange(() => {
        if (!blockKind(kind)) return this.panel.dispose();
        this.panel.title = this.title();
        this.show();
      }),
    ];
    this.panel.onDidDispose(() => {
      this.save();
      for (const s of subs) s.dispose();
      open.delete(kind);
    });
    this.panel.webview.html = html(this.panel.webview, root);
  }

  private title(): string {
    return `${blockKind(this.kind)?.title ?? this.kind} (block)`;
  }

  private post(m: ToProperties): void {
    void this.panel.webview.postMessage(m);
  }

  private show(): void {
    const k = blockKind(this.kind);
    if (!k) return;
    const shipped = BLOCK_KINDS.find((b) => b.kind === this.kind);
    this.post({
      type: "block", title: this.about?.title ?? k.title, description: this.about?.description ?? k.description, group: this.blocks.groupOf(k), groups: this.blocks.groups.map((g) => g.name),
      page: this.page ?? this.blocks.files.page(this.kind), own: !!k.own, changed: !!shipped && (shipped.title !== k.title || shipped.description !== k.description),
      ...(shipped?.inline ? { inline: this.about?.inline ?? k.inline } : {}),
    });
  }

  private hear(m: FromProperties): void {
    switch (m.type) {
      case "ready":
        this.show();
        void this.draw(this.blocks.files.page(this.kind));
        return;
      case "about":
        this.about = { title: m.title, description: m.description, inline: m.inline };
        return this.soon();
      case "page":
        this.page = m.text;
        void this.draw(m.text);
        return this.soon();
      case "group":
        this.save();
        return this.blocks.put([this.kind], m.group);
      case "reset": {
        const shipped = BLOCK_KINDS.find((b) => b.kind === this.kind);
        if (!shipped) return;
        this.about = { title: shipped.title, description: shipped.description, inline: blockKind(this.kind)?.inline };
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

  private save(): void {
    clearTimeout(this.timer);
    const { about, page } = this;
    if (!about && page === undefined) return;
    try {
      if (page !== undefined) this.blocks.files.setPage(this.kind, page);
      this.page = undefined;
      if (about) this.blocks.files.setAbout(this.kind, about);
      this.about = undefined;
      this.post({ type: "saved" });
      this.blocks.refresh();
    } catch (err) {
      this.about = undefined; // the page still shows it, with why it is not kept
      this.post({ type: "saved", error: (err as Error).message });
    }
  }
}

function html(webview: vscode.Webview, root: vscode.Uri): string {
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
<body>
<script nonce="${nonce}" src="${uri("dist", "webview", "properties.js")}"></script>
</body>
</html>`;
}
