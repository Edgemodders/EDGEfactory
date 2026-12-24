import { test } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { setPipelineKinds } from "../src/core/blocks";
import { Op, applyOps, clipOf, clipText, replaceOps, sharedPorts } from "../src/core/ops";
import { Pipeline, checkPipeline, newPipeline, parsePipeline } from "../src/core/pipeline";
import { flatten, pipelineKind } from "../src/core/pipes";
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
    const { file } = putOnDesk(" Crates ", clipText(clipOf(p, ["b3", "b4"]), "C:/work"));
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

test("the new pipeline takes the blocks' place, and what ran before still runs the same", () => {
  const was = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = fs.mkdtempSync(path.join(os.tmpdir(), "edgefactory-desk-"));
  try {
    // b2 feeds b3 beside it and b4, which stays; b3 is the second of b6's three pictures; b2 takes b1's words and b5's picture.
    const p = applyOps(newPipeline("outer"), [
      add("b1", "text", 0, { text: "a crate" }), add("b2", "text-to-image", 320), add("b3", "upscale", 640), add("b4", "upscale", 960), add("b5", "image-file", 0), add("b6", "text-to-image", 1280),
      wire("b1", "text", "b2", "prompt"), wire("b5", "image", "b2", "references"), wire("b2", "image", "b3", "image"), wire("b2", "image", "b4", "image"),
      wire("b5", "image", "b6", "references"), wire("b3", "image", "b6", "references"), wire("b4", "image", "b6", "references"), wire("b1", "text", "b6", "prompt"),
    ]);
    const ids = ["b2", "b3"];
    assert.deepEqual(sharedPorts(p, ids), [{ block: "b2", port: "image", side: "out" }]);
    const { file, renamed } = putOnDesk("Kit", clipText(clipOf(p, ids), ""), sharedPorts(p, ids));
    const inner = parsePipeline(fs.readFileSync(file, "utf8")).pipeline!;
    const kind = pipelineKind(inner, file, "Desk", []);
    assert.deepEqual([kind.inputs.map((i) => i.id), kind.outputs.map((o) => o.id)], [["b1.prompt", "b1.references"], ["b1.image", "b2.image"]]);
    setPipelineKinds([kind]);
    const { ops, id } = replaceOps(p, ids, kind.kind, renamed, 8);
    const now = applyOps(p, ops);
    assert.equal(id, "b9");
    assert.deepEqual([now.blocks.map((b) => b.id), now.blocks.at(-1)!.x, checkPipeline(now)], [["b1", "b4", "b5", "b6", "b9"], 480, []]);
    // Laid out again, it has the same wires into every input, in the same order.
    const old = (x: string) => x.replace("b9-b1", "b2").replace("b9-b2", "b3");
    const into = (q: Pipeline) => Object.fromEntries(["b2/prompt", "b2/references", "b3/image", "b4/image", "b6/prompt", "b6/references"].map((to) => [to, q.wires.filter((w) => `${old(w.to.block)}/${w.to.port}` === to).map((w) => `${old(w.from.block)}/${w.from.port}`)]));
    assert.deepEqual(into(flatten(now, () => inner).pipeline), into(p));
  } finally {
    process.env.LOCALAPPDATA = was;
    setPipelineKinds([]);
  }
});
