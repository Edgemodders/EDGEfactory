import { test } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { blockKind, setPipelineKinds } from "../src/core/blocks";
import { outsideOf, pipelineAt } from "../src/core/embedded";
import { Op, applyOps, applyOpsAt, clipOf, clipText, duplicateOps, heldBetween, pasteOps, readClip, replaceOps, sharedPorts } from "../src/core/ops";
import { Pipeline, checkPipeline, findBlock, highestId, idsIn, newPipeline, parsePipeline, serializePipeline, titleOf } from "../src/core/pipeline";
import { Paths, flatten, pipelineKind, pipesIn, pipesOut } from "../src/core/pipes";
import { putOnDesk } from "../src/desk";

const add = (id: string, kind: string, x = 0, settings = {}): Op => ({ op: "add", id, kind, x, y: 160, settings });
const wire = (a: string, ap: string, b: string, bp: string): Op => ({ op: "connect", from: { block: a, port: ap }, to: { block: b, port: bp } });
const paths: Paths = { full: (rel) => `/work/${rel}`, relative: (full) => full.replace(/^\/work\//, "") };
const embed = (id: string, name: string, ...ids: string[]): Op => ({ op: "embed", id, name, ids });
const none = () => undefined;
const block = (p: Pipeline, id: string) => findBlock(p, id)!;
const ports = (p: Pipeline, id: string) => {
  const k = blockKind(block(p, id).kind)!;
  return [k.inputs.map((x) => x.id), k.outputs.map((x) => x.id)];
};
/** Every wire into a port, by its input, in order: what a block is made from. */
const into = (p: Pipeline) => {
  const all: Record<string, string[]> = {};
  for (const w of flatten(p, none).pipeline.wires) (all[`${w.to.block}/${w.to.port}`] ??= []).push(`${w.from.block}/${w.from.port}`);
  return Object.fromEntries(Object.entries(all).sort());
};
const again = (p: Pipeline) => pipesIn(parsePipeline(serializePipeline(pipesOut(p, paths))).pipeline!, paths);

/** b2 feeds b3 beside it and b4, which stays; b6 takes three pictures, one from the blocks and two from outside. */
const base = () => applyOps(newPipeline("outer"), [
  add("b1", "text", 0, { text: "a crate" }), add("b2", "text-to-image", 320), add("b3", "upscale", 640), add("b4", "upscale", 960), add("b5", "image-file", 0), add("b6", "text-to-image", 1280),
  wire("b1", "text", "b2", "prompt"), wire("b5", "image", "b2", "references"), wire("b2", "image", "b3", "image"), wire("b2", "image", "b4", "image"),
  wire("b5", "image", "b6", "references"), wire("b3", "image", "b6", "references"), wire("b4", "image", "b6", "references"), wire("b1", "text", "b6", "prompt"),
]);

test("blocks become an embedded pipeline in their place: their ids, their choices and what goes into each stay", () => {
  const chosen = applyOps(base(), [{ op: "take", id: "b2", take: "t1", key: "k" }]);
  const p = applyOpsAt(chosen, [], [embed("b7", " Kit ", "b2", "b3")]);
  assert.deepEqual([p.blocks.map((b) => b.id), titleOf(block(p, "b7")), block(p, "b7").x], [["b1", "b4", "b5", "b6", "b7"], "Kit", 480]);
  assert.deepEqual(ports(p, "b7"), [["b2.prompt", "b2.references"], ["b2.image", "b3.image"]]);
  assert.deepEqual([checkPipeline(p), into(p)], [[], into(base())]);
  const flat = flatten(p, none);
  assert.deepEqual([block(flat.pipeline, "b2").take, titleOf(block(flat.pipeline, "b2"))], ["t1", "Kit: Text to image"]);
  assert.deepEqual(flat.spots.get("b2"), { path: ["b7", "b2"], scope: ["b7"], id: "b2" });
  assert.deepEqual(again(p), p, "read again from the file it is the same");
  const file = JSON.parse(serializePipeline(pipesOut(p, paths))).blocks.at(-1);
  assert.deepEqual([file.kind, file.settings, Object.keys(file.pipeline)], ["pipeline", { name: "Kit" }, ["blocks", "wires", "exposed"]]);
  assert.equal(titleOf(block(applyOps(p, [{ op: "set", id: "b7", key: "name", value: "Case" }]), "b7")), "Case");
});

test("pictures from inside and outside into one input keep their order", () => {
  for (const ids of [["b3", "b6"], ["b4", "b6"], ["b3", "b4", "b6"]]) {
    const p = applyOpsAt(base(), [], [embed("b7", "Kit", ...ids)]);
    assert.deepEqual([checkPipeline(p), into(p)], [[], into(base())], ids.join());
  }
});

test("blocks with another between them do not become one", () => {
  assert.match(heldBetween(base(), ["b2", "b6"])!, /is between the blocks selected/);
  assert.equal(heldBetween(base(), ["b1", "b5"]), undefined);
  assert.throws(() => applyOps(base(), [embed("b7", "Kit", "b2", "b6")]), /Select it too/);
});

test("a change inside keeps the wires outside while their port can be there, and takes them with it when it cannot", () => {
  const p = applyOpsAt(base(), [], [embed("b7", "Kit", "b2", "b3")]);
  // What goes out of b3 goes on inside too: still a port.
  const more = applyOpsAt(p, ["b7"], [add("b8", "upscale"), wire("b3", "image", "b8", "image")]);
  assert.deepEqual([ports(more, "b7")[1], more.wires.length, checkPipeline(more)], [["b2.image", "b3.image", "b8.image"], p.wires.length, []]);
  const less = applyOpsAt(p, ["b7"], [{ op: "remove", ids: ["b3"] }]);
  assert.deepEqual([less.wires.length, checkPipeline(less)], [p.wires.length - 1, []]);
  // Words of its own in there take the place of those from outside.
  const words = applyOpsAt(p, ["b7"], [add("b8", "text"), wire("b8", "text", "b2", "prompt")]);
  assert.deepEqual([into(words)["b2/prompt"], checkPipeline(words)], [["b8/text"], []]);
  // Another picture in there comes after the one from outside.
  const pictures = applyOpsAt(p, ["b7"], [add("b8", "image-file"), wire("b8", "image", "b2", "references")]);
  assert.deepEqual([into(pictures)["b2/references"], checkPipeline(pictures)], [["b5/image", "b8/image"], []]);
  assert.throws(() => applyOpsAt(p, ["b7"], [add("b1", "text")]), /"b1" is taken/);
  assert.throws(() => applyOpsAt(p, ["b9"], []), /changed meanwhile/);
});

test("one embedded inside another keeps its wires to the outside", () => {
  const p = applyOpsAt(base(), [], [embed("b7", "Kit", "b2", "b3")]);
  for (const ids of [["b2"], ["b3"], ["b2", "b3"]]) {
    const two = applyOpsAt(p, ["b7"], [embed("b8", "Deep", ...ids)]);
    assert.deepEqual([checkPipeline(two), into(two)], [[], into(base())], ids.join());
    assert.deepEqual(again(two), two);
    const outside = outsideOf(two, ids.includes("b2") ? ["b7", "b8"] : ["b7"]).filter((e) => e.block === "b2").map((e) => `${e.side} ${e.port}`);
    assert.deepEqual([...new Set(outside)].sort(), ["in prompt", "in references", "out image"]);
    assert.equal(titleOf(block(flatten(two, none).pipeline, ids[0])).split(":")[0], "Kit, Deep");
    const deep = applyOpsAt(two, ["b7", "b8"], [add("b9", "text", 0, { text: "x" })]);
    assert.deepEqual([pipelineAt(deep, ["b7", "b8"])!.blocks.at(-1)!.id, checkPipeline(deep), highestId(deep)], ["b9", [], 9]);
  }
});

test("a copy of an embedded pipeline has ids of its own all through, and none of the choices", () => {
  const one = applyOpsAt(applyOps(base(), [{ op: "take", id: "b2", take: "t1", key: "k" }]), [], [embed("b7", "Kit", "b2", "b3")]);
  const p = applyOpsAt(one, ["b7"], [embed("b8", "Deep", "b2")]);
  const { ops, ids } = duplicateOps(p, ["b1", "b7"], 20);
  const twice = applyOps(p, ops);
  assert.deepEqual([ids, checkPipeline(twice), new Set(idsIn(twice)).size], [["b21", "b22"], [], idsIn(twice).length]);
  assert.deepEqual(twice.wires.at(-1), { from: { block: "b21", port: "text" }, to: { block: "b22", port: "b24.b25.prompt" } });
  assert.equal(JSON.stringify(twice.blocks.at(-1)).includes("take"), false);
  assert.equal(block(p, "b7").pipeline!.blocks.length, 2, "what is copied stays as it was");
  // Through the clipboard, into another folder.
  const file = applyOpsAt(p, ["b7"], [add("b9", "image-file", 0, { file: "a.png" })]);
  const clip = readClip(clipText(clipOf(file, ["b7"]), "C:/one"), "C:/two")!;
  const put = applyOps(newPipeline("x"), pasteOps(newPipeline("x"), clip, { x: 0, y: 0 }).ops);
  assert.deepEqual([checkPipeline(put), pipelineAt(put, ["b1"])!.blocks.find((b) => b.kind === "image-file")!.settings.file], [[], "C:/one/a.png"]);
});

test("what is wrong inside shows on its block, and an id used twice in the file does not open", () => {
  const p = applyOpsAt(base(), [], [embed("b7", "Kit", "b2", "b3")]);
  const wrong = applyOpsAt(p, ["b7"], [{ op: "set", id: "b2", key: "count", value: 2 }]);
  const text = serializePipeline(pipesOut(wrong, paths));
  const bad = pipesIn(parsePipeline(text.replace('"count": 2', '"count": 99')).pipeline!, paths);
  assert.match(checkPipeline(bad).map((x) => `${x.block} ${x.text}`).join(), /^b7 Inside it, Text to image/);
  assert.match(parsePipeline(text.replace('"id": "b3"', '"id": "b1"')).error!, /Two blocks have the id "b1"/);
});

test("a pipeline with an embedded one in it is a block like any other, and an embedded one can go on the Desk", () => {
  const was = process.env.LOCALAPPDATA;
  process.env.LOCALAPPDATA = fs.mkdtempSync(path.join(os.tmpdir(), "edgefactory-embedded-"));
  try {
    const p = applyOpsAt(base(), [], [embed("b7", "Kit", "b2", "b3")]);
    setPipelineKinds([pipelineKind(p, "/work/held.factory.json", "here", [])]);
    const outer = applyOps(newPipeline("top"), [add("b1", "pipeline:/work/held.factory.json")]);
    const flat = flatten(outer, (k) => (k === "pipeline:/work/held.factory.json" ? p : undefined));
    assert.deepEqual(flat.spots.get("b1-b2"), { path: ["b1", "b7", "b2"], scope: [], id: "b1", inside: "b2" });
    // Kit and b4 as a pipeline of their own: b6 still takes from both, b4 from Kit.
    const ids = ["b7", "b4"];
    const { file, renamed } = putOnDesk("Own", clipText(clipOf(p, ids), ""), sharedPorts(p, ids));
    const made = pipesIn(parsePipeline(fs.readFileSync(file, "utf8")).pipeline!, paths);
    setPipelineKinds([pipelineKind(made, "/work/own.factory.json", "here", [])]);
    const { ops, moved } = replaceOps(p, ids, "pipeline:/work/own.factory.json", renamed, 20);
    const now = applyOpsAt(p, [], ops, moved);
    assert.deepEqual([checkPipeline(now), flatten(now, () => made).pipeline.wires.length], [[], flatten(p, none).pipeline.wires.length]);
    // The same inside an embedded one, with a wire from there to the outside.
    const own = putOnDesk("Deep", clipText(clipOf(pipelineAt(p, ["b7"])!, ["b2", "b3"]), ""), sharedPorts(pipelineAt(p, ["b7"])!, ["b2", "b3"]));
    const held = pipesIn(parsePipeline(fs.readFileSync(own.file, "utf8")).pipeline!, paths);
    setPipelineKinds([pipelineKind(held, "/work/deep.factory.json", "here", [])]);
    const r = replaceOps(pipelineAt(p, ["b7"])!, ["b2", "b3"], "pipeline:/work/deep.factory.json", own.renamed, 20);
    const inside = applyOpsAt(p, ["b7"], r.ops, r.moved);
    assert.deepEqual([checkPipeline(inside), inside.wires.length, ports(inside, "b7")[1]], [[], p.wires.length, ["b21.b1.image", "b21.b2.image"]]);
  } finally {
    process.env.LOCALAPPDATA = was;
    setPipelineKinds([]);
  }
});
