import { test } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as path from "node:path";
import { BLOCK_KINDS, GROUPS, blockKind, findKinds } from "../src/core/blocks";
import { Pipeline, checkPipeline, newPipeline, nextId, outputType, parsePipeline, serializePipeline, wireProblem, withEnding } from "../src/core/pipeline";
import { Op, applyOps, clipOf, clipText, connectOps, duplicateOps, pasteOps, readClip } from "../src/core/ops";
import { schemaProblems } from "../src/core/settings";
import { PORT_TYPES } from "../src/core/types";
import { clearOf, fitView, toPaper, touches, zoomAt } from "../src/webview/geometry";

const add = (id: string, kind: string, x = 0, y = 0): Op => ({ op: "add", id, kind, x, y });
const wire = (a: string, ap: string, b: string, bp: string): Op => ({ op: "connect", from: { block: a, port: ap }, to: { block: b, port: bp } });
const texts = (p: Pipeline) => checkPipeline(p).map((x) => x.text).join("\n");

/** The owner's example, as the F1 hand test lays it out. */
const example = () => applyOps(newPipeline("Crate from words"), [
  add("b1", "text"), add("b2", "text-to-image", 320), add("b3", "image-to-views", 640), add("b4", "image-to-3d", 960),
  add("b5", "edgefab-make-prop", 1280), add("b6", "edgefab-game-materials", 1600), add("b7", "project", 1600, 240),
  add("b8", "add-to-project", 1920), add("b9", "shadow-box", 2240),
  wire("b1", "text", "b2", "prompt"), wire("b2", "image", "b3", "image"), wire("b3", "views", "b4", "image"), wire("b4", "model", "b5", "model"),
  wire("b5", "prop", "b6", "prop"), wire("b6", "prop", "b8", "prop"), wire("b7", "project", "b8", "project"), wire("b8", "gameobject", "b9", "gameobject"),
  { op: "set", id: "b1", key: "text", value: "a worn military crate" },
]);

test("the core has no VS Code in it", () => {
  const dir = path.resolve(__dirname, "..", "src", "core");
  for (const f of fs.readdirSync(dir)) assert.doesNotMatch(fs.readFileSync(path.join(dir, f), "utf8"), /from "vscode"/, f);
});

test("every block kind is whole", () => {
  assert.equal(new Set(BLOCK_KINDS.map((k) => k.kind)).size, BLOCK_KINDS.length);
  for (const k of BLOCK_KINDS) {
    assert.ok(GROUPS.includes(k.group), k.kind);
    assert.deepEqual(schemaProblems(k.settings), [], k.kind);
    for (const ports of [k.inputs, k.outputs]) assert.equal(new Set(ports.map((p) => p.id)).size, ports.length, k.kind);
    for (const t of [...k.inputs.flatMap((i) => i.accepts), ...k.outputs.map((o) => o.type)]) assert.ok(t === "any" || PORT_TYPES.includes(t), `${k.kind}: ${t}`);
    for (const o of k.outputs) if (o.follows) assert.ok(k.inputs.some((i) => i.id === o.follows), k.kind);
    if (k.shows) assert.ok(k.settings.properties[k.shows], k.kind);
  }
});

test("a schema that is wrong is told", () => {
  assert.equal(schemaProblems({ type: "object", properties: { a: { type: "integer", title: "A", default: 1.5 }, b: { type: "string", title: "", enum: [] } } }).length, 3);
});

test("the palette's search finds by every word, titles first", () => {
  assert.equal(findKinds("").length, BLOCK_KINDS.length);
  assert.equal(findKinds("text")[0].kind, "text");
  assert.deepEqual(findKinds("edgefab prop").map((k) => k.kind).slice(0, 1), ["edgefab-make-prop"]);
  assert.deepEqual(findKinds("nothing at all"), []);
});

test("the owner's example has nothing wrong and comes back the same", () => {
  const p = example();
  assert.equal(texts(p), "");
  const text = serializePipeline(p);
  assert.deepEqual(parsePipeline(text), { pipeline: p });
  assert.equal(serializePipeline(parsePipeline(text).pipeline!), text);
  assert.ok(text.endsWith("}\n") && !text.includes("\r"));
});

test("what EDGEfactory does not know is kept, and flagged when it is a setting", () => {
  const text = JSON.stringify({
    later: 1, name: "N", format: 1, view: { x: 1, y: 2, zoom: 1 },
    blocks: [{ take: "t3", settings: { text: "a", odd: [1] }, y: 0, x: 0, kind: "text", id: "b1" }], wires: [],
  });
  const p = parsePipeline(text).pipeline!;
  assert.equal(texts(p), '"odd" is not a setting of Text');
  const out = JSON.parse(serializePipeline(applyOps(p, [{ op: "set", id: "b1", key: "text", value: "b" }])));
  assert.deepEqual(out, { ...JSON.parse(text), blocks: [{ id: "b1", kind: "text", x: 0, y: 0, settings: { text: "b", odd: [1] }, take: "t3" }] });
  assert.deepEqual(Object.keys(out), ["format", "name", "blocks", "wires", "view", "later"]);
  assert.deepEqual(applyOps(p, [{ op: "set", id: "b1", key: "odd" }]).blocks[0].settings, { text: "a" });
});

test("files that cannot open say why", () => {
  const error = (v: unknown) => parsePipeline(typeof v === "string" ? v : JSON.stringify(v)).error ?? "";
  assert.match(error("{"), /not valid JSON/);
  assert.match(error([]), /does not hold a pipeline/);
  assert.match(error({}), /no "format"/);
  assert.match(error({ format: 2 }), /format 2/);
  assert.match(error({ format: 1, blocks: [{ kind: "text" }] }), /no "id"/);
  assert.match(error({ format: 1, blocks: [{ id: "a", kind: "text" }, { id: "a", kind: "text" }] }), /Two blocks/);
  assert.match(error({ format: 1, blocks: [{ id: "a", kind: "text", x: "1" }] }), /must be numbers/);
  assert.match(error({ format: 1, wires: [{ from: {} }] }), /Wire 1/);
  assert.match(error({ format: 1, view: { x: 0, y: 0, zoom: 0 } }), /"view"/);
  assert.equal(parsePipeline("", "Crate").pipeline?.name, "Crate");
});

test("a file that breaks a rule opens, with each problem told", () => {
  const blocks = ["text", "text", "text-to-image", "image-to-3d", "warp"].map((kind, i) => ({ id: `b${i + 1}`, kind, settings: {} }));
  const w = (a: string, ap: string, b: string, bp: string) => ({ from: { block: a, port: ap }, to: { block: b, port: bp } });
  const p = parsePipeline(JSON.stringify({
    format: 1, blocks, wires: [w("b1", "text", "b3", "prompt"), w("b2", "text", "b3", "prompt"), w("b1", "text", "b4", "image"), w("b9", "x", "b3", "prompt"), w("b1", "nope", "b3", "references")],
  })).pipeline!;
  const all = checkPipeline(p);
  for (const [i, say] of [[1, /takes one wire/], [2, /not text/], [3, /not there/], [4, /no output "nope"/]] as const) {
    assert.match(all.filter((x) => x.wire === i).map((x) => x.text).join("\n"), say);
  }
  assert.ok(all.some((x) => x.block === "b5" && /no block "warp"/.test(x.text)));
  assert.ok(!all.some((x) => x.wire === 0));
  const bad = parsePipeline(JSON.stringify({ format: 1, blocks: [{ id: "b1", kind: "text-to-image", settings: { count: 9, provider: "x" } }] })).pipeline!;
  assert.equal(checkPipeline(bad).length, 2);
});

test("a loop is refused, and told in a file", () => {
  const p = applyOps(newPipeline("L"), [add("b1", "upscale"), add("b2", "upscale"), wire("b1", "image", "b2", "image")]);
  assert.match(wireProblem(p, { block: "b2", port: "image" }, { block: "b1", port: "image" })!, /loop/);
  assert.match(wireProblem(p, { block: "b1", port: "image" }, { block: "b1", port: "image" })!, /feed itself/);
  const looped = { ...p, wires: [...p.wires, { from: { block: "b2", port: "image" }, to: { block: "b1", port: "image" } }] };
  assert.equal(checkPipeline(looped).filter((x) => /loop/.test(x.text)).length, 2);
});

test("types: what fits, what does not, and what follows its input", () => {
  const p = applyOps(newPipeline("T"), [add("b1", "text"), add("b2", "image-to-3d"), add("b3", "image-to-views"), add("b4", "upscale"), add("b5", "pick"), add("b6", "text-to-image")]);
  const at = (block: string, port: string) => ({ block, port });
  assert.match(wireProblem(p, at("b1", "text"), at("b2", "image"))!, /takes a views picture.*not text/);
  assert.match(wireProblem(p, at("b6", "image"), at("b2", "image"))!, /takes a views picture.*not an image.*Image to views block between/);
  const views = applyOps(p, [wire("b3", "views", "b4", "image"), wire("b4", "image", "b5", "in")]);
  assert.equal(outputType(views, at("b4", "image")), "views");
  assert.equal(outputType(views, at("b5", "out")), "views");
  assert.equal(outputType(p, at("b5", "out")), "any");
  // An effect picture is one still when it is made larger, and goes wherever a picture does.
  const fx = applyOps(newPipeline("F"), [add("b1", "text"), add("b2", "edgefx-effect-picture"), add("b3", "upscale"), add("b4", "edgefx-effect"), add("b5", "text-to-image"), add("b6", "edgefx-play"), add("b7", "edgefx-play"),
    wire("b1", "text", "b2", "words"), wire("b2", "sheet", "b3", "image"), wire("b3", "image", "b4", "picture"), wire("b2", "sheet", "b5", "references"), wire("b4", "effect", "b6", "effect")]);
  assert.equal(texts(fx), "");
  assert.equal(outputType(fx, at("b3", "image")), "sheet");
  assert.match(wireProblem(fx, at("b5", "image"), at("b7", "effect"))!, /takes an effect at .*not an image/);
  assert.match(wireProblem(applyOps(fx, [{ op: "disconnect", from: at("b3", "image"), to: at("b4", "picture") }]), at("b1", "text"), at("b4", "picture"))!, /Put an EDGEfx: Effect picture block between/);
  // A Pick that already feeds an image input refuses words: they would arrive there.
  const picked = applyOps(p, [wire("b5", "out", "b4", "image")]);
  assert.match(wireProblem(picked, at("b1", "text"), at("b5", "in"))!, /not text/);
  assert.equal(wireProblem(picked, at("b6", "image"), at("b5", "in")), undefined);
});

test("changes: a batch is whole or nothing, and never touches what it was given", () => {
  const p = example();
  const before = serializePipeline(p);
  assert.throws(() => applyOps(p, [{ op: "remove", ids: ["b1"] }, { op: "remove", ids: ["b1"] }]), /no block "b1"/);
  assert.throws(() => applyOps(p, [wire("b2", "image", "b3", "image")]), /twice/);
  assert.throws(() => applyOps(p, [{ op: "set", id: "b2", key: "count", value: 7 }]), /4 or less/);
  assert.throws(() => applyOps(p, [add("b1", "text")]), /taken/);
  assert.throws(() => applyOps(p, [{ op: "disconnect", from: { block: "b1", port: "text" }, to: { block: "b9", port: "gameobject" } }]), /not there/);
  const gone = applyOps(p, [{ op: "remove", ids: ["b3"] }]);
  assert.equal(gone.wires.length, p.wires.length - 2);
  const moved = applyOps(p, [{ op: "move", moves: [{ id: "b1", x: 21, y: -7 }] }]).blocks[0];
  assert.deepEqual([moved.x, moved.y], [16, 0]);
  assert.equal(serializePipeline(p), before);
});

test("a new file has the ending once", () => {
  for (const f of ["/w/crate", "/w/crate.json", "/w/crate.factory", "/w/crate.factory.json", "/w/crate.factory.json.factory.json"]) assert.equal(withEnding(f), "/w/crate.factory.json");
  assert.equal(withEnding("/w.json/a.b"), "/w.json/a.b.factory.json");
});

test("ids are above every one used before", () => {
  const p = applyOps(newPipeline("I"), [add("b4", "text"), add("other", "text")]);
  assert.equal(nextId(p), "b5");
  assert.equal(nextId(p, 9), "b10");
  assert.equal(nextId(newPipeline("I")), "b1");
});

test("a wire onto an input that has one takes its place", () => {
  const p = applyOps(example(), [add("b10", "text")]);
  const { ops, replaces } = connectOps(p, { block: "b10", port: "text" }, { block: "b2", port: "prompt" });
  assert.equal(replaces?.from.block, "b1");
  assert.equal(applyOps(p, ops).wires.filter((w) => w.to.block === "b2").length, 1);
  assert.deepEqual(connectOps(p, { block: "b1", port: "text" }, { block: "b2", port: "prompt" }).ops, []);
});

test("a copy keeps the wires between the copied blocks and shares no settings", () => {
  const p = example();
  const { ops, ids } = duplicateOps(p, ["b1", "b2"], 20);
  assert.deepEqual(ids, ["b21", "b22"]);
  const made = applyOps(p, ops);
  assert.equal(made.wires.length, p.wires.length + 1);
  assert.equal(made.blocks.find((b) => b.id === "b21")!.settings.text, "a worn military crate");
  assert.equal(texts(made), "");
});

test("zooming keeps the place under the pointer, and Fit shows every block", () => {
  const at = { x: 300, y: 200 };
  const v = zoomAt({ x: 40, y: 10, zoom: 1 }, at, 1.7);
  const [a, b] = [toPaper({ x: 40, y: 10, zoom: 1 }, at), toPaper(v, at)];
  assert.ok(Math.abs(a.x - b.x) < 1e-9 && Math.abs(a.y - b.y) < 1e-9);
  assert.equal(zoomAt(v, at, 50).zoom, 2);
  const fit = fitView([{ x: 0, y: 0, w: 240, h: 100 }, { x: 2000, y: 400, w: 240, h: 100 }], { x: 200, y: 0, w: 1000, h: 600 });
  const [l, r] = [fit.x, fit.x + 2240 * fit.zoom];
  assert.ok(l >= 200 && r <= 1200);
  assert.ok(touches({ x: 0, y: 0, w: 2, h: 2 }, { x: 1, y: 1, w: 9, h: 9 }));
});

test("blockKind finds a kind by its name only", () => {
  assert.equal(blockKind("text")?.title, "Text");
  assert.equal(blockKind("toString"), undefined);
});

test("blocks copied as text go into another pipeline with their wires, and their files are named in full from another folder", () => {
  const p = applyOps(example(), [add("b10", "image-file"), { op: "set", id: "b10", key: "file", value: "in/a.png" }, wire("b10", "image", "b2", "references")]);
  const text = clipText(clipOf(p, ["b2", "b10"]), "C:/one");
  assert.deepEqual(readClip(text, "C:/one"), clipOf(p, ["b2", "b10"]));
  const clip = readClip(text, "D:/two")!;
  assert.equal(clip.blocks.find((b) => b.kind === "image-file")!.settings.file, "C:/one/in/a.png");
  const { ops, ids } = pasteOps(newPipeline("other"), clip, { x: 16, y: 32 }, 4);
  const made = applyOps(newPipeline("other"), ops);
  assert.deepEqual(ids, ["b5", "b6"]);
  assert.deepEqual(made.blocks.map((b) => [b.id, b.kind, b.x, b.y]), [["b5", "text-to-image", 336, 32], ["b6", "image-file", 16, 32]]);
  assert.deepEqual(made.wires, [{ from: { block: "b6", port: "image" }, to: { block: "b5", port: "references" } }]);
  for (const other of ["", "some words", '{"edgefactory": 1}', serializePipeline(p)]) assert.equal(readClip(other, "C:/one"), undefined);
});

test("the canvas makes room for a block's settings only when they would cover it", () => {
  const area = { x: 260, y: 0, w: 700, h: 800 };
  const v = { x: 0, y: 40, zoom: 1 };
  assert.equal(clearOf(v, { x: 400, y: 0, w: 240, h: 300 }, area), v);
  const to = clearOf(v, { x: 900, y: 0, w: 240, h: 300 }, area);
  assert.deepEqual(to, { x: 960 - 16 - 1140, y: 40, zoom: 1 });
  // Clear of them once, it stays where it is.
  assert.equal(clearOf(to, { x: 900, y: 0, w: 240, h: 300 }, area), to);
  // Zoomed in, a block wider than the room there is has its right edge in sight.
  const near = clearOf({ x: 0, y: 0, zoom: 3 }, { x: 0, y: 0, w: 240, h: 300 }, { ...area, w: 400 });
  assert.equal(near.x + 240 * 3, 660 - 16);
});
