import { test } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { DOCS_URL } from "../src/links";

const root = path.resolve(__dirname, "..");

test("the docs link is the site package.json names", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  assert.equal(DOCS_URL, pkg.homepage);
});

test("the side bar's view and command are the ones the extension registers", () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
  const src = fs.readFileSync(path.join(root, "src", "extension.ts"), "utf8");
  for (const view of pkg.contributes.views.edgefactory) assert.ok(src.includes(`"${view.id}"`), view.id);
  for (const cmd of pkg.contributes.commands) assert.ok(src.includes(`"${cmd.command}"`) || /^edgefactory\.(docs\.(pipelines|blocks|properties)|(pipelines|blocks)\.(filter|filterOn|clearFilter))$/.test(cmd.command), cmd.command);
});

test("the pages' buttons are EDGEfx's file as it is", () => {
  const css = fs.readFileSync(path.join(root, "media", "buttons.css"), "utf8");
  assert.match(css, /How EDGEfx's buttons answer/);
});
