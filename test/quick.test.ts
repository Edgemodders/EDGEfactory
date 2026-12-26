import { test } from "node:test";
import * as assert from "node:assert/strict";
import { BLOCK_KINDS } from "../src/core/blocks";
import { usualFolder } from "../src/core/groupFolder";
import { ICONS, OWN_ICON, PIPELINE_ICON, iconOf } from "../src/core/icons";
import { putQuick, readQuick } from "../src/core/quick";

test("every block has an icon of its own; a pipeline and one's own block have theirs", () => {
  assert.deepEqual(Object.keys(ICONS).sort(), BLOCK_KINDS.map((k) => k.kind).sort());
  assert.equal(new Set(Object.values(ICONS).map((i) => i.lines + i.filled)).size, BLOCK_KINDS.length);
  assert.equal(iconOf({ kind: "pipeline:C:/a/b.factory.json" }), PIPELINE_ICON);
  assert.equal(iconOf({ kind: "own-rust" }), OWN_ICON);
  assert.equal(iconOf({ kind: "constructor" }), OWN_ICON);
});

test("a tool goes where it is dropped, and one that is there already moves", () => {
  assert.deepEqual(putQuick([], "a", 0), ["a"]);
  assert.deepEqual(putQuick(["a", "b", "c"], "d", 1), ["a", "d", "b", "c"]);
  assert.deepEqual(putQuick(["a", "b", "c"], "a", 2), ["b", "a", "c"]);
  assert.deepEqual(putQuick(["a", "b", "c"], "c", 0), ["c", "a", "b"]);
  assert.deepEqual(putQuick(["a", "b", "c"], "b", 1), ["a", "b", "c"]);
  assert.deepEqual(putQuick(["a", "b", "c"], "b", 2), ["a", "b", "c"]);
  assert.deepEqual(putQuick(["a"], "b"), ["a", "b"]);
});

test("what was kept is read as a list, whatever it is", () => {
  assert.deepEqual(readQuick(undefined), []);
  assert.deepEqual(readQuick({ a: 1 }), []);
  assert.deepEqual(readQuick(["a", 3, "", "b", "a"]), ["a", "b"]);
});

test("a new pipeline in a group goes where most of the group's are", () => {
  assert.equal(usualFolder([]), undefined);
  assert.equal(usualFolder(["C:\\a", "C:\\b", "c:\\B"]), "C:\\b");
  assert.equal(usualFolder(["C:\\a", "C:\\b"]), "C:\\a");
});
