import { test } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import { Filter, Folds } from "../src/core/filter";

test("a filter keeps the rows with every word typed, in any order, in their name or path", () => {
  const f = new Filter("  Images  up ");
  assert.equal(f.text, "Images  up");
  assert.ok(f.keeps("Upscale", "Images"));
  assert.ok(!f.keeps("Upscale", "3D"));
  assert.ok(new Filter("").keeps("anything") && !new Filter(" ").on);
});

test("the line above the rows says what is typed and how many stay, or that nothing does and why", () => {
  assert.equal(new Filter("up").line(1, 20, "blocks"), 'Filter "up": 1 of 20 blocks');
  assert.match(new Filter("zz").line(0, 20, "blocks")!, /^Filter "zz": none of the 20 blocks has that .*Clear the Filter/);
  assert.equal(new Filter("").line(20, 20, "blocks"), undefined);
});

test("a row folded while filtering stays folded until a new filter finds something in it", () => {
  const f = new Folds();
  f.note("Images", false);
  f.narrow(true);
  assert.ok(f.isOpen("Images"), "a filter opens what its matches are in");
  f.note("3D", false);
  f.narrow(true); // other words
  assert.ok(!f.isOpen("3D"));
  f.narrow(false);
  assert.deepEqual([f.isOpen("3D"), f.isOpen("Images"), f.isOpen("Game")], [false, false, true], "folded by hand; as it was; never touched");
  f.narrow(true);
  assert.ok(f.isOpen("3D"));
  f.narrow(false);
  assert.ok(!f.isOpen("3D"));
});

test("each view has one funnel and one Clear at a time, and says it is filtered where it would say it is empty", () => {
  const { contributes: c } = JSON.parse(fs.readFileSync("package.json", "utf8"));
  const icon = (id: string) => c.commands.find((x: { command: string }) => x.command === id).icon;
  for (const v of ["pipelines", "blocks"]) {
    const shown = (on: boolean) => c.menus["view/title"].filter((m: { command: string; when: string }) => m.command.startsWith(`edgefactory.${v}.`) && m.when.includes(`!edgefactory.filtering.${v}`) !== on).map((m: { command: string }) => icon(m.command));
    assert.deepEqual([shown(false), shown(true)], [["$(filter)"], ["$(filter-filled)", "$(clear-all)"]]);
  }
  for (const w of c.viewsWelcome) assert.match(w.when, /!edgefactory\.filtering\.pipelines/);
});
