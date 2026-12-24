import { test } from "node:test";
import * as assert from "node:assert/strict";
import { blockKind, setPipelineKinds } from "../src/core/blocks";
import { Op, applyOps } from "../src/core/ops";
import { checkPipeline, newPipeline, parsePipeline, serializePipeline } from "../src/core/pipeline";
import { Paths, brokenPipelineKind, fileOfKind, pipelineKind, pipesIn, pipesOut } from "../src/core/pipes";

const add = (id: string, kind: string, x = 0): Op => ({ op: "add", id, kind, x, y: 0 });
const wire = (a: string, ap: string, b: string, bp: string): Op => ({ op: "connect", from: { block: a, port: ap }, to: { block: b, port: bp } });
const paths: Paths = { full: (rel) => `/work/${rel}`, relative: (full) => full.replace(/^\/work\//, "") };

/** Words to a picture, made larger: the picture's references and the larger one are loose. */
const inner = () => applyOps(newPipeline("Crate picture"), [add("b1", "text"), add("b2", "text-to-image", 320), add("b3", "upscale", 640), wire("b1", "text", "b2", "prompt"), wire("b2", "image", "b3", "image")]);

test("a pipeline's block has its loose ends as ports, named after their blocks", () => {
  const k = pipelineKind(inner(), "/work/crate.factory.json", "this folder", []);
  assert.equal(k.kind, "pipeline:/work/crate.factory.json");
  assert.equal(k.title, "Crate picture");
  assert.deepEqual(k.inputs.map((i) => [i.id, i.title, !!i.list]), [["b2.references", "Text to image: References", true]]);
  assert.deepEqual(k.outputs.map((o) => [o.id, o.title, o.type]), [["b3.image", "Upscale: Image", "image"]]);
  assert.equal(k.runner, "pipeline");
  const two = pipelineKind(applyOps(inner(), [add("b4", "upscale", 900)]), "/work/crate.factory.json", "this folder", []);
  assert.deepEqual(two.outputs.map((o) => o.title), ["Upscale (b3): Image", "Upscale (b4): Image"], "two blocks of one name are told apart");
});

test("in the file it is a pipeline block naming the file relative to it; in memory its kind names the file in full", () => {
  setPipelineKinds([pipelineKind(inner(), "/work/crate.factory.json", "this folder", [])]);
  const text = JSON.stringify({ format: 1, name: "outer", blocks: [{ id: "b1", kind: "pipeline", x: 0, y: 0, settings: { file: "crate.factory.json" } }, { id: "b2", kind: "image-file", x: 0, y: 200, settings: { file: "ref.png" } }], wires: [{ from: { block: "b2", port: "image" }, to: { block: "b1", port: "b2.references" } }] });
  const p = pipesIn(parsePipeline(text).pipeline!, paths, "/work/outer.factory.json");
  assert.equal(p.blocks[0].kind, "pipeline:/work/crate.factory.json");
  assert.deepEqual(p.blocks[0].settings, {});
  assert.deepEqual(checkPipeline(p), []);
  const out = JSON.parse(serializePipeline(pipesOut(p, paths)));
  assert.deepEqual(out.blocks[0], { id: "b1", kind: "pipeline", x: 0, y: 0, settings: { file: "crate.factory.json" } });
  assert.equal(fileOfKind(p.blocks[0].kind), "/work/crate.factory.json");
});

test("a pipeline block that holds the pipeline it is in, or a missing one, says so", () => {
  setPipelineKinds([pipelineKind(inner(), "/work/crate.factory.json", "this folder", ["/work/outer.factory.json"]), brokenPipelineKind("/work/gone.factory.json", "gone", `The pipeline "gone" is not there`)]);
  const text = JSON.stringify({ format: 1, name: "outer", blocks: [{ id: "b1", kind: "pipeline", x: 0, y: 0, settings: { file: "crate.factory.json" } }, { id: "b2", kind: "pipeline", x: 0, y: 0, settings: { file: "gone.factory.json" } }], wires: [] });
  const p = pipesIn(parsePipeline(text).pipeline!, paths, "/work/outer.factory.json");
  assert.match(p.blocks[0].kind, /\|in:\/work\/outer\.factory\.json$/);
  assert.equal(fileOfKind(p.blocks[0].kind), "/work/crate.factory.json");
  assert.deepEqual(checkPipeline(p).map((x) => [x.block, x.text]), [["b1", "The pipeline it uses is not known yet"], ["b2", `The pipeline "gone" is not there`]]);
  assert.equal(JSON.parse(serializePipeline(pipesOut(p, paths))).blocks[0].settings.file, "crate.factory.json", "written back as it was");
  assert.ok(blockKind("pipeline:/work/gone.factory.json")?.problem);
});
