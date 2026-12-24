import { test } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { setPipelineKinds } from "../src/core/blocks";
import { Op, applyOps, clipOf, clipText } from "../src/core/ops";
import { newPipeline } from "../src/core/pipeline";
import { pipelineKind } from "../src/core/pipes";
import { deskFile, deskFiles, deskNameProblem, onDesk, putOnDesk } from "../src/desk";

const add = (id: string, kind: string, x: number, settings = {}): Op => ({ op: "add", id, kind, x, y: 160, settings });
const wire = (a: string, ap: string, b: string, bp: string): Op => ({ op: "connect", from: { block: a, port: ap }, to: { block: b, port: bp } });

test("blocks selected become a pipeline on the Desk, a pipeline block among them as it is", () => {
  const was = process.env.LOCALAPPDATA;
  const dir = (process.env.LOCALAPPDATA = fs.mkdtempSync(path.join(os.tmpdir(), "edgefactory-desk-")));
  try {
    const held = path.join(dir, "kits", "crate.factory.json");
    const inner = applyOps(newPipeline("Crate"), [add("b1", "text-to-image", 0), add("b2", "upscale", 320), wire("b1", "image", "b2", "image")]);
    setPipelineKinds([pipelineKind(inner, held, "kits", [])]);
    const p = applyOps(newPipeline("outer"), [add("b3", "image-file", 320, { file: "a.png" }), add("b4", `pipeline:${held}`, 640), add("b5", "upscale", 960), wire("b3", "image", "b4", "b1.references"), wire("b4", "b2.image", "b5", "image")]);
    assert.deepEqual(deskFiles(), []);
    const file = putOnDesk(" Crates ", clipText(clipOf(p, ["b3", "b4"]), "C:/work"));
    assert.equal(file, deskFile("Crates"));
    assert.deepEqual([deskFiles(), onDesk(file), onDesk(held)], [[file], true, false]);
    const made = JSON.parse(fs.readFileSync(file, "utf8"));
    assert.equal(made.name, "Crates");
    assert.deepEqual(made.blocks, [
      { id: "b1", kind: "image-file", x: 0, y: 0, settings: { file: "C:/work/a.png" } },
      { id: "b2", kind: "pipeline", x: 320, y: 0, settings: { file: "../../kits/crate.factory.json" } },
    ]);
    assert.deepEqual(made.wires, [{ from: { block: "b1", port: "image" }, to: { block: "b2", port: "b1.references" } }]);
    assert.equal(fs.existsSync(held), false, "the pipeline used is named, not copied");
    assert.match(deskNameProblem("crates") ?? "", /already/);
    for (const bad of ["", "a/b", "nul", "end.", "what?"]) assert.ok(deskNameProblem(bad), bad);
    assert.throws(() => putOnDesk("Crates", "x"), /already/);
  } finally {
    process.env.LOCALAPPDATA = was;
    setPipelineKinds([]);
  }
});
