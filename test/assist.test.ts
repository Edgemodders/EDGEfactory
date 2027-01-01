import { test } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as net from "node:net";
import * as os from "node:os";
import * as path from "node:path";
import { described, layOut, plan } from "../src/core/assist";
import { applyOps, applyOpsAt } from "../src/core/ops";
import { Pipeline, checkPipeline, newPipeline } from "../src/core/pipeline";
import { knowEmbedded } from "../src/core/embedded";
import { shadowBox } from "../src/run/box";
import { effectWorkers } from "../src/run/effects";
import { newMaterial } from "../src/run/material";
import { packProjects } from "../src/run/pack";
import { addToProject } from "../src/run/prop";
import { NOT_OPEN, askWindow, isNamed, openDoor } from "../src/door";

const EXAMPLE = {
  add: [
    { as: "words", kind: "text", settings: { text: "a rusty oil drum" } },
    { as: "picture", kind: "text-to-image", settings: { count: 2 } },
    { as: "views", kind: "image-to-views" },
    { as: "model", kind: "image-to-3d" },
    { as: "prop", kind: "edgefab-make-prop" },
    { as: "mod", kind: "project" },
    { as: "into", kind: "add-to-project" },
  ],
  connect: ["words.text -> picture.prompt", "picture.image -> views.image", "views.views -> model.image", "model.model -> prop.model", "prop.prop -> into.prop", "mod.project -> into.project"],
};
const after = (p: Pipeline, r: Parameters<typeof plan>[1], highest = 0) => {
  const made = plan(p, r, highest);
  return { ...made, now: applyOpsAt(p, r.inside ?? [], made.ops) };
};

test("an assistant's request becomes one batch: blocks by name, wires, and places in the order of the wires", () => {
  const { now, added } = after(newPipeline("drum"), EXAMPLE, 4);
  assert.deepEqual(added.slice(0, 2), [{ as: "words", id: "b5" }, { as: "picture", id: "b6" }], "above every id used before");
  assert.deepEqual([now.blocks.length, now.wires.length, checkPipeline(now)], [7, 6, []]);
  const x = Object.fromEntries(added.map((a) => [a.as, now.blocks.find((b) => b.id === a.id)!]));
  assert.deepEqual(["words", "picture", "views", "model", "prop", "into"].map((n) => x[n].x), [0, 320, 640, 960, 1280, 1600]);
  assert.equal(x.mod.x, x.prop.x, "the project just before what it feeds");
  assert.ok(x.mod.y > x.prop.y, "and not on the prop");
  assert.equal(new Set(["words", "picture", "views", "model", "prop", "into"].map((n) => x[n].y)).size, 1, "a row is a straight one");
});

test("new blocks go beside what they are wired to, and never on a block that is there", () => {
  const { now } = after(newPipeline("drum"), EXAMPLE);
  const more = after(now, { add: [{ as: "up", kind: "upscale" }, { as: "far", kind: "note" }], connect: ["b2.image -> up.image"] });
  const [up, far] = more.added.map((a) => more.now.blocks.find((b) => b.id === a.id)!);
  assert.equal(up.x, now.blocks[1].x + 320);
  assert.ok(up.y > now.blocks[2].y + 200, "under Image to views, which has that place");
  assert.ok(far.y > Math.max(...now.blocks.map((b) => b.y)) + 200);
  assert.deepEqual(layOut(now, []), new Map());
  const between = after(now, { add: [{ as: "up", kind: "upscale" }], connect: ["b2.image -> up.image", "up.image -> b3.image"] });
  assert.deepEqual(between.now.blocks.map((b) => b.x), [0, 320, 960, 1280, 1600, 1600, 1920, 640], "one between two moves what comes after it aside");
  assert.equal(between.now.blocks[7].y, now.blocks[1].y);
});

test("a batch is made whole or not at all, and says what cannot be done", () => {
  const { now } = after(newPipeline("drum"), EXAMPLE);
  const no = (r: Parameters<typeof plan>[1], why: RegExp) => assert.throws(() => plan(now, r), why);
  no({ add: [{ kind: "text" }], connect: ["b1.words -> b2.prompt"] }, /b1\.words -> b2\.prompt: Text has no output "words"\. The outputs of Text: text\. Nothing was changed/);
  no({ connect: ["b1.text -> b2.promt"] }, /The inputs of Text to image: prompt, references/);
  no({ connect: ["b1.text -> b4.image"] }, /Image to 3D takes .* not/);
  no({ connect: ["b1.text b2.prompt"] }, /is not a wire/);
  no({ connect: ["b1 -> b2.prompt"] }, /is not a block and its port/);
  no({ add: [{ kind: "text-to-picture" }] }, /no block kind "text-to-picture": factory_blocks/);
  no({ add: [{ kind: "text", as: "b1" }] }, /Two blocks would be called "b1"/);
  no({ set: [{ block: "b2", settings: { cuont: 2 } }] }, /"cuont" is not a setting of Text to image\. Its settings: .*count/);
  no({ set: [{ block: "b2", settings: { count: 9 } }] }, /Pictures per run must be 4 or less\. Nothing was changed/);
  no({ remove: ["b99"] }, /There is no block "b99"/);
  no({ inside: ["b1"], remove: ["b2"] }, /no embedded pipeline at b1/);
  no({ add: [{ kind: "edgefx-play", settings: { live: true } }] }, /only the person can turn it on/);
});

test("settings, single wires, order, places and removal", () => {
  const p = applyOps(newPipeline("x"), plan(newPipeline("x"), { add: [{ kind: "text" }, { kind: "text" }, { kind: "text-to-image", x: 640, y: 100 }, { kind: "image-file" }, { kind: "image-file" }], connect: ["b1.text -> b3.prompt", "b4.image -> b3.references", "b5.image -> b3.references"] }).ops);
  assert.deepEqual([p.blocks[2].x, p.blocks[2].y], [640, 96], "a place given is kept, on the grid");
  const made = plan(p, { set: [{ block: "b4", settings: { file: "C:/work/a.png" } }], connect: ["b2.text -> b3.prompt"], order: [{ into: "b3.references", from: ["b5.image", "b4.image"] }], move: [{ block: "b2", x: 10, y: 500 }] }, 0, (f) => f.replace("C:/work/", ""));
  const now = applyOps(p, made.ops);
  assert.deepEqual(now.wires.map((w) => `${w.from.block}>${w.to.port}`).sort(), ["b2>prompt", "b4>references", "b5>references"]);
  assert.deepEqual(now.wires.filter((w) => w.to.port === "references").map((w) => w.from.block), ["b5", "b4"]);
  assert.deepEqual([now.blocks[3].settings, now.blocks[1].x, now.blocks[1].y], [{ file: "a.png" }, 16, 496]);
  const less = applyOps(now, plan(now, { remove: ["b3"], set: [{ block: "b4", settings: { file: null } }] }).ops);
  assert.deepEqual([less.wires, less.blocks.length, less.blocks[2].settings], [[], 4, {}]);
  assert.deepEqual(plan(now, {}).ops, []);
});

test("a pipeline as an assistant reads it: what is set, wired, lacking and wrong, those inside blocks too", () => {
  const p = knowEmbedded({ ...newPipeline("x"), blocks: [
    { id: "b1", kind: "text", x: 0, y: 0, settings: { text: "hi" } }, { id: "b2", kind: "text-to-image", x: 320, y: 0, settings: {} }, { id: "b3", kind: "gone", x: 0, y: 320, settings: {} },
    { id: "b4", kind: "pipeline", x: 640, y: 0, settings: { name: "Kit" }, pipeline: { ...newPipeline("Kit"), blocks: [{ id: "b5", kind: "upscale", x: 0, y: 0, settings: {} }] } },
  ], wires: [{ from: { block: "b2", port: "image" }, to: { block: "b4", port: "b5.image" } }] });
  const said = described(p, (b) => (b.id === "b1" ? { state: "done" } : {})) as any;
  assert.deepEqual(said.wires, ["b2.image -> b4.b5.image"]);
  assert.deepEqual(said.blocks[0], { id: "b1", kind: "text", title: "Text", at: [0, 0], settings: { text: "hi" }, state: "done" });
  assert.deepEqual([said.blocks[1].notWired, said.blocks[1].settings], [["prompt"], undefined]);
  assert.match(said.blocks[2].problems[0], /no block "gone"/);
  assert.deepEqual([said.blocks[3].title, said.blocks[3].holds.blocks[0].id], ["Kit", "b5"]);
  const inner = after(p, { inside: ["b4"], add: [{ kind: "upscale" }], connect: ["b5.image -> b6.image"] });
  assert.equal(inner.now.blocks[3].pipeline!.blocks.length, 2);
});

test("a request goes to the window that has the pipeline open, else the one last in front, and only with its token", async () => {
  const folder = fs.mkdtempSync(path.join(os.tmpdir(), "edgefactory-doors-"));
  const window = (name: string, used: number, open: string[]) => openDoor({
    hello: () => ({ used, open: open.map((o) => ({ name: o, file: path.join(folder, `${o}.factory.json`) })) }),
    read: (a: { pipeline?: string }) => ({ from: name, asked: a.pipeline }),
    fail: () => { throw new Error("It said no"); },
  }, folder);
  await assert.rejects(askWindow("read", {}, 1000, folder), { message: NOT_OPEN });
  // One left by a window that crashed: no process has this number.
  const left = path.join(folder, "999999999-ab.json");
  fs.writeFileSync(left, JSON.stringify({ pipe: "x", token: "x", pid: 999999999 }));
  await assert.rejects(askWindow("read", {}, 1000, folder), { message: NOT_OPEN });
  const close = [await window("old", 1, ["crate"]), await window("new", 2, ["drum"])];
  try {
    assert.ok(!fs.existsSync(left), "it is taken away when a window opens");
    assert.deepEqual(await askWindow("read", {}, 5000, folder), { from: "new" });
    assert.deepEqual(await askWindow("read", { pipeline: "Crate" }, 5000, folder), { from: "old", asked: "Crate" });
    assert.deepEqual(await askWindow("read", { pipeline: "other" }, 5000, folder), { from: "new", asked: "other" });
    await assert.rejects(askWindow("fail", {}, 5000, folder), /It said no/);
    await assert.rejects(askWindow("toString", {}, 5000, folder), /does not know "toString"/);
    const { pipe } = JSON.parse(fs.readFileSync(path.join(folder, fs.readdirSync(folder)[0]), "utf8"));
    const raw = (line: string) => new Promise<string>((done) => { let t = ""; const s = net.connect(pipe, () => s.write(`${line}\n`)); s.on("data", (d) => (t += d)).on("close", () => done(t)).on("error", () => undefined); });
    for (const token of [undefined, "", "x".repeat(64), 7]) assert.deepEqual(JSON.parse(await raw(JSON.stringify({ token, call: "read" }))), { ok: false, error: "Not allowed" });
    assert.equal(JSON.parse(await raw("not json")).ok, false);
  } finally {
    close.forEach((c) => c());
  }
  assert.deepEqual(fs.readdirSync(folder), [], "a window that closes takes its file along");
  fs.rmdirSync(folder);
  const p = { name: "crate", file: path.join("C:", "a", "crate.factory.json") };
  assert.deepEqual(["crate", " CRATE ", "c:/a/crate.factory.json".replace(/\//g, path.sep), "crates"].map((s) => isNamed(p, s)), [true, true, true, false]);
});

test("each block that writes into a project or the game says what, and where as far as it is known", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "edgefactory-"));
  const object = path.join(dir, "gameobject.json");
  fs.writeFileSync(object, JSON.stringify({ name: "crate", project: "C:\\Mods\\Street" }));
  const none = {} as never;
  const add = addToProject(none).writes!;
  assert.deepEqual(add({ name: "crate" }, { project: [{ type: "project", file: "C:\\Mods\\Street" }] }), { says: "puts the prop crate in the project Street (C:\\Mods\\Street)", where: "C:\\Mods\\Street" });
  assert.deepEqual(add({ name: "" }, {}), { says: "puts the prop in the project that comes in" });
  const material = newMaterial(none).writes!;
  assert.deepEqual(material({}, { gameobject: [{ type: "gameobject", file: object }] }), { says: "makes a material and puts it on crate, in the project Street (C:\\Mods\\Street)", where: "C:\\Mods\\Street" });
  assert.match(material({}, { gameobject: [undefined] }).says, /on the object that comes in/);
  assert.match(packProjects(none).writes!({ folder: "C:\\Mods\\Street" }, {}).says, /^packs the project Street into a mod, in this pipeline's results$/);
  assert.match(shadowBox(none).writes!({}, {}).says, /^puts edgefactory_preview\.archive in the game's archive\\pc\\mod folder/);
  assert.match(effectWorkers(none)["edgefx-play"].writes!({}, {}).says, /in the running game$/);
});
