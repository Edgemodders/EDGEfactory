import { test } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { HOME, VIEW_PAGES, WIKI_LIVE, pageForTab, urlOf } from "../src/docsPages";

const pkg = JSON.parse(fs.readFileSync(path.resolve(__dirname, "..", "package.json"), "utf8"));

test("every view has a page, a command and a book on its title bar, hidden from the palette", () => {
  const views: string[] = pkg.contributes.views.edgefactory.map((v: { id: string }) => v.id.replace(/^edgefactory\./, ""));
  assert.deepEqual(Object.keys(VIEW_PAGES).sort(), [...views].sort());
  const commands = new Map(pkg.contributes.commands.map((c: { command: string; icon?: string }) => [c.command, c]));
  const titles = pkg.contributes.menus["view/title"] as { command: string; when: string; group: string }[];
  const hidden = new Set((pkg.contributes.menus.commandPalette as { command: string; when: string }[]).filter((c) => c.when === "false").map((c) => c.command));
  for (const view of views) {
    const command = `edgefactory.docs.${view}`;
    assert.equal((commands.get(command) as { icon?: string } | undefined)?.icon, "$(book)", command);
    assert.ok(titles.some((t) => t.command === command && t.when === `view == edgefactory.${view}` && t.group === "navigation@9"), `${command} on the view's title bar`);
    assert.ok(hidden.has(command), `${command} hidden from the palette`);
  }
  assert.ok(commands.has("edgefactory.openDocs") && !hidden.has("edgefactory.openDocs"), "EDGEfactory: Open the Docs in the palette");
});

test("the book in EDGEkit's side bar header is only in the copy packaged for EDGEkit: VS Code reports its menu as an error", () => {
  assert.equal(pkg.contributes.menus["viewContainer/title"], undefined);
  assert.equal(pkg.enabledApiProposals, undefined, "nor asked for: the Marketplace refuses that");
  const script = fs.readFileSync(path.resolve(__dirname, "..", "tools", "package-edgekit.mjs"), "utf8");
  const command = /const COMMAND = "([^"]+)"/.exec(script)?.[1];
  assert.equal(pkg.contributes.commands.find((c: { command: string }) => c.command === command)?.icon, "$(book)");
  assert.deepEqual(pkg.contributes.viewsContainers.activitybar.map((c: { id: string }) => c.id), ["edgefactory"]);
});

test("the canvas's tab and the properties tab have a book to their own page", () => {
  const book = (pkg.contributes.menus["editor/title"] as { command: string; when: string }[]).find((m) => m.command === "edgefactory.docs.editor");
  assert.match(book?.when ?? "", /activeCustomEditorId == edgefactory\.canvas/);
  assert.match(book?.when ?? "", /activeWebviewPanelId == 'edgefactory\.properties'/);
  assert.equal(pageForTab("edgefactory.canvas").wiki, "edgefactory/canvas.html");
  assert.equal(pageForTab("mainThreadWebview-edgefactory.properties"), VIEW_PAGES.properties);
  assert.equal(pageForTab(undefined), HOME);
});

test("before the first release, every book opens the docs site, on a page it has", () => {
  assert.equal(WIKI_LIVE, false);
  const docs = path.resolve(__dirname, "..", "docs");
  for (const page of [HOME, ...Object.values(VIEW_PAGES), pageForTab("edgefactory.canvas")]) {
    assert.ok(urlOf(page).startsWith(pkg.homepage), urlOf(page));
    const file = page.site.split("#")[0].replace(/\.html$/, ".md") || "index.md";
    assert.ok(fs.existsSync(path.join(docs, file)), file);
    const anchor = page.site.split("#")[1];
    if (anchor) assert.ok(fs.readFileSync(path.join(docs, file), "utf8").split("\n").some((l) => /^#+ /.test(l) && l.replace(/^#+ /, "").toLowerCase().replace(/[^a-z0-9 -]/g, "").replace(/ /g, "-") === anchor), anchor);
  }
});
