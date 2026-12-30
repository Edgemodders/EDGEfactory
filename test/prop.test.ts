// Make a prop and Add to project (run/prop.ts), with EDGEfab's own core and a stand-in for REDbridge: what is made and
// where, whose it is, and that nothing in a project is replaced without a word.
import { test } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { PNG } from "pngjs";
import { Op, applyOps } from "../src/core/ops";
import { newPipeline } from "../src/core/pipeline";
import { World } from "../src/core/state";
import { newMaterial } from "../src/run/material";
import { addToProject, makeProp } from "../src/run/prop";
import { Runner } from "../src/run/runner";
import { Store } from "../src/run/store";

/** A box as a GLB, 1.6 m wide, 1 m high and deep, in one colour from a picture. With more names, its sides are shared out among them. */
function box(...names: string[]): Buffer {
  if (!names.length) names = ["paint"];
  const sides = 6 / names.length;
  const image = PNG.sync.write(Object.assign(new PNG({ width: 1, height: 1 }), { data: Buffer.from([200, 60, 40, 255]) }));
  const [places, uvs, corners]: number[][] = [[], [], []];
  [[2, 1], [0, 1], [1, 1], [2, -1], [0, -1], [1, -1]].forEach(([axis, way], side) => {
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = [0, 0, 0];
      p[axis] = way; p[(axis + 1) % 3] = a * way; p[(axis + 2) % 3] = b;
      places.push(p[0] * 0.8, p[1] * 0.5, p[2] * 0.5);
      uvs.push(0.5, 0.5);
    }
    corners.push(...[0, 1, 2, 0, 2, 3].map((n) => side * 4 + n));
  });
  const parts = [Buffer.from(new Float32Array(places).buffer), Buffer.from(new Float32Array(uvs).buffer), Buffer.from(new Uint16Array(corners).buffer), image];
  let at = 0;
  const bufferViews = parts.map((p) => { const v = { buffer: 0, byteOffset: at, byteLength: p.length }; at += Math.ceil(p.length / 4) * 4; return v; });
  const bin = Buffer.alloc(at);
  parts.forEach((p, i) => p.copy(bin, bufferViews[i].byteOffset));
  let json = JSON.stringify({
    asset: { version: "2.0" }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: names.map((_, i) => ({ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2 + i, material: i })) }],
    materials: names.map((name) => ({ name, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0 } })), textures: [{ source: 0 }], images: [{ bufferView: 3, mimeType: "image/png" }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 24, type: "VEC3", min: [-0.8, -0.5, -0.5], max: [0.8, 0.5, 0.5] }, { bufferView: 1, componentType: 5126, count: 24, type: "VEC2" }, ...names.map((_, i) => ({ bufferView: 2, byteOffset: i * sides * 12, componentType: 5123, count: sides * 6, type: "SCALAR" }))],
    bufferViews, buffers: [{ byteLength: at }],
  });
  json = json.padEnd(Math.ceil(json.length / 4) * 4);
  const words = (...n: number[]) => Buffer.from(new Uint32Array(n).buffer);
  return Buffer.concat([words(0x46546c67, 2, 28 + json.length + bin.length, json.length, 0x4e4f534a), Buffer.from(json), words(bin.length, 0x004e4942), bin]);
}

/** As little of a mesh as EDGEfab's core asks for; its physics is in the template, which only the game has. */
const mesh = () => ({
  Data: {
    RootChunk: {
      $type: "CMesh", appearances: [], parameters: [], materialEntries: [], boundingBox: { Min: { X: -1, Y: -1, Z: 0 }, Max: { X: 1, Y: 1, Z: 1 } },
      localMaterialBuffer: { materials: [{ $type: "CMaterialInstance", baseMaterial: {}, values: [] }] }, preloadLocalMaterialInstances: [],
    },
  },
});

async function bench(c: { after(f: () => void): void }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "edgefactory-prop-"));
  c.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  process.env.EDGEFAB_DATA = path.join(dir, "edgefab");
  fs.writeFileSync(path.join(dir, "Old Radio.glb"), box());
  fs.writeFileSync(path.join(dir, "Lamp.glb"), box("shade", "foot"));
  for (const [name, colour] of [["cloth", [30, 60, 160]], ["brass", [180, 140, 60]]] as const) {
    const png = new PNG({ width: 32, height: 32 });
    for (let i = 0; i < 1024; i++) png.data.set([...colour.map((c) => c + (i % 4) * 8), 255], i * 4);
    fs.writeFileSync(path.join(dir, `${name}.png`), PNG.sync.write(png));
  }
  const project = path.join(dir, "My Mod");
  for (const d of ["archive", "raw"]) fs.mkdirSync(path.join(project, "source", d), { recursive: true });
  fs.writeFileSync(path.join(project, "My Mod.cpmodproj"), "<project/>");

  const bridge = { calls: [] as string[], fails: "", none: "", before: async () => {} };
  /** Keeps the JSON it is given in place of the game's own kind of file. */
  const call = async (method: string, params: any): Promise<any> => {
    bridge.calls.push(method);
    await bridge.before();
    if (bridge.fails) throw new Error(bridge.fails);
    const write = (file: string, text: string) => (fs.mkdirSync(path.dirname(file), { recursive: true }), fs.writeFileSync(file, text));
    if (method === "cr2w.fileToJson") return { json: fs.readFileSync(params.file, "utf8") };
    if (method === "texture.fileToPng") return assert.ok(fs.existsSync(params.file)), fs.writeFileSync(params.outFile, PNG.sync.write(new PNG({ width: 4, height: 4 }))), { file: params.outFile };
    if (method === "cr2w.fromJson") return write(params.outFile, params.json), { file: params.outFile };
    if (method === "archive.extract") return write(params.outFile, "a texture"), { file: params.outFile };
    assert.equal(method, "project.import");
    const to = path.join(params.archiveDir, path.relative(params.rawDir, params.file));
    if (/\.glb$/.test(to)) return write(to.replace(/glb$/, "mesh"), JSON.stringify(mesh())), { ok: true, mesh: {} };
    return write(to.replace(/\.\w+$/, ".xbm"), "a texture"), { ok: true };
  };

  const add = (id: string, kind: string, settings = {}): Op => ({ op: "add", id, kind, x: 0, y: 0, settings });
  const wire = (a: string, ap: string, b: string, bp: string): Op => ({ op: "connect", from: { block: a, port: ap }, to: { block: b, port: bp } });
  let p = applyOps(newPipeline("Street things"), [
    add("m", "model-file", { file: "Old Radio.glb" }), add("mp", "edgefab-make-prop"), wire("m", "model", "mp", "model"),
    add("pr", "project", { folder: "My Mod" }), add("ad", "add-to-project", { collision: "box" }), wire("mp", "prop", "ad", "prop"), wire("pr", "project", "ad", "project"),
    // A model made in the pipeline, on a free plan.
    add("im", "image-file", { file: "x.png" }), add("v", "image-to-views"), wire("im", "image", "v", "image"), add("t", "image-to-3d"), wire("v", "views", "t", "image"), add("mt", "edgefab-make-prop"), wire("t", "model", "mt", "model"),
    // The lamp in the same project, with a material on its second part and then one on all of it.
    add("lm", "model-file", { file: "Lamp.glb" }), add("lp", "edgefab-make-prop"), wire("lm", "model", "lp", "model"),
    add("la", "add-to-project", { collision: "box" }), wire("lp", "prop", "la", "prop"), wire("pr", "project", "la", "project"),
    add("i1", "image-file", { file: "brass.png" }), add("n1", "edgemat-new-material", { part: "01" }), wire("i1", "image", "n1", "source"), wire("la", "gameobject", "n1", "gameobject"),
    add("i2", "image-file", { file: "cloth.png" }), add("n2", "edgemat-new-material", { name: "Blue cloth" }), wire("i2", "image", "n2", "source"), wire("n1", "gameobject", "n2", "gameobject"),
  ]);
  const told: string[] = [];
  const asked: string[] = [];
  const box_ = { replace: true };
  const open = () => {
    const store = new Store(path.join(dir, "s.factory"));
    const world: World = { takes: (b) => store.takes(b), hash: (t) => t, file: (f) => ({ full: path.join(dir, f), stamp: "1" }) };
    const workers: Record<string, any> = {
      "edgefab-make-prop": makeProp("1.2.3"),
      "add-to-project": addToProject({ bridge: async () => { if (bridge.none) throw new Error(bridge.none); return call; }, replace: async (name, of) => (asked.push(`${name} in ${of}`), box_.replace) }),
      "edgemat-new-material": newMaterial({ bridge: async () => call, replace: async (name, of) => (asked.push(`${name} in ${of}`), box_.replace) }),
      "image-to-views": { run: async ({ keep }: any) => keep({ outputs: { views: { type: "views", bytes: PNG.sync.write(new PNG({ width: 2, height: 2 })), ending: "png" } } }) },
      "image-to-3d": { run: async ({ keep }: any) => keep({ outputs: { model: { type: "model", bytes: box(), ending: "glb" } }, plan: "free" }) },
    };
    const runner = new Runner({ pipeline: () => p, world, store, worker: (k) => workers[k], allow: async () => true, key: async () => "k", atOnce: () => 2, changed: () => {}, agree: async () => true, failed: (e) => told.push(...e.map((x) => x.why)), newest: async () => {} });
    const run = async (...ids: string[]) => {
      await runner.start(ids);
      for (let i = 0; i < 4000 && runner.busy; i++) await new Promise((r) => setTimeout(r, 5));
      assert.ok(!runner.busy, "it did not end in 20 s");
    };
    return { store, runner, run, seen: (id: string) => runner.see().get(id)! };
  };
  const first = open();
  const set = (id: string, key: string, value: unknown) => { p = applyOps(p, [{ op: "set", id, key, value } as Op]); first.runner.pipelineChanged(); };
  return { dir, project, bridge, told, asked, box: box_, open, set, ...first, last: (id: string) => first.store.takes(id).at(-1)! };
}
/** A model as it lies on EDGEfab's Desk. */
function copied(dir: string): string {
  const file = path.join("desk", "wooden_mug.prop.asset", "source", "raw", "wooden_mug", "original.glb");
  fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true });
  fs.writeFileSync(path.join(dir, file), box());
  return file;
}
/** EDGEmat's core finds a project's own files by the game's paths, with their \\, so only on Windows. GitHub's check runs on Linux. */
const WINDOWS = { skip: process.platform !== "win32" && "Windows only" };
const json = (...at: string[]) => JSON.parse(fs.readFileSync(path.join(...at), "utf8"));

test("a model becomes a prop in the results: its size, its name, and a model to look at", async (c) => {
  const t = await bench(c);
  t.set("mp", "height", 2);
  await t.run("mp");
  assert.deepEqual(t.told, []);
  const take = t.last("mp");
  const { file, view } = take.outputs.prop;
  assert.match(take.note!, /^2 m high, 3\.2 m wide, 2 m deep, in 1 part\./);
  assert.equal(json(file!, "asset.json").name, "Old Radio");
  assert.ok(file!.startsWith(path.join(t.dir, "s.factory", "mp")) && fs.existsSync(view!), "it is in the pipeline's own results");
  assert.deepEqual(t.open().store.takes("mp")[0].outputs, take.outputs, "it is read back as it was");
  t.set("mp", "size", "own");
  t.set("mp", "name", "Big box");
  await t.run("mp");
  assert.match(t.last("mp").note!, /^1 m high, 1\.6 m wide/);
  assert.equal(json(t.last("mp").outputs.prop.file!, "asset.json").name, "Big box");
  t.set("mp", "name", "");
  t.set("m", "file", copied(t.dir));
  await t.run("mp");
  assert.equal(json(t.last("mp").outputs.prop.file!, "asset.json").name, "wooden_mug", "a prop's own model on EDGEfab's Desk");
  t.set("mp", "name", "!!");
  await t.run("mp");
  assert.deepEqual([t.store.takes("mp").length, t.told], [3, ["Its name needs a letter from A to Z or a digit"]]);
});

test("one made in the pipeline has the pipeline's name, and says whose it is all the way", async (c) => {
  const t = await bench(c);
  await t.run("mt");
  assert.deepEqual(t.told, []);
  const { outputs, plan } = t.last("mt");
  const asset = json(outputs.prop.file!, "asset.json");
  assert.deepEqual([asset.name, asset.license.source, asset.license.plan, plan, outputs.prop.plan], ["Street things", "tripo", "free", "free", "free"]);
  assert.equal(t.open().store.takes("mt")[0].outputs.prop.plan, "free");
});

test("a prop stopped half way leaves nothing", async (c) => {
  const t = await bench(c);
  await t.runner.start(["mp"]);
  while (!t.seen("mp").says) await new Promise((r) => setTimeout(r, 1));
  t.runner.stop();
  for (let i = 0; i < 2000 && t.runner.busy; i++) await new Promise((r) => setTimeout(r, 5));
  assert.deepEqual([t.store.takes("mp").length, t.told], [0, []]);
  const at = path.join(t.dir, "s.factory", "mp");
  const left = fs.existsSync(at) ? fs.readdirSync(at, { recursive: true }).filter((f) => fs.statSync(path.join(at, String(f))).isFile()) : [];
  assert.deepEqual(left, []);
});

test("a prop goes into its own folder of a project, and again in its own place, unasked", WINDOWS, async (c) => {
  const t = await bench(c);
  await t.run("ad");
  assert.deepEqual(t.told, []);
  const at = path.join(t.project, "source", "archive", "my_mod", "props", "old_radio");
  for (const f of ["old_radio.mesh", "old_radio.ent"]) assert.ok(fs.existsSync(path.join(at, f)), f);
  const take = t.last("ad");
  const object = json(take.outputs.gameobject.file!);
  assert.deepEqual([object.name, object.entity, object.project, object.size.height], ["old_radio", "my_mod\\props\\old_radio\\old_radio.ent", t.project, 1]);
  assert.match(take.note!, /^Added in My Mod: my_mod\\props\\old_radio\\old_radio\.ent\./);
  assert.ok(fs.existsSync(take.outputs.gameobject.view!));
  assert.deepEqual(fs.readdirSync(path.join(t.project, "source", "archive", "my_mod")), ["props"]);

  t.set("mp", "height", 2);
  await t.run("ad");
  assert.deepEqual([t.told, t.asked], [[], []], "it put the first there itself");
  assert.match(t.last("ad").note!, /^Replaced in My Mod/);
  assert.equal(json(t.last("ad").outputs.gameobject.file!).size.height, 2);
});

test("a prop from elsewhere is replaced only after a yes", WINDOWS, async (c) => {
  const t = await bench(c);
  const mesh = path.join(t.project, "source", "archive", "my_mod", "props", "old_radio", "old_radio.mesh");
  fs.mkdirSync(path.dirname(mesh), { recursive: true });
  fs.writeFileSync(mesh, "somebody's own");
  t.box.replace = false;
  await t.run("ad");
  assert.deepEqual([t.asked, t.bridge.calls, fs.readFileSync(mesh, "utf8")], [["old_radio in My Mod"], [], "somebody's own"]);
  assert.match(t.told[0], /My Mod already has a prop named old_radio, and it was left as it is/);
  t.set("ad", "name", "Radio 2");
  await t.run("ad");
  assert.deepEqual([t.asked.length, json(t.last("ad").outputs.gameobject.file!).name], [1, "radio_2"]);
  t.set("ad", "name", "");
  t.box.replace = true;
  await t.run("ad");
  assert.deepEqual([t.asked.length, fs.readFileSync(mesh, "utf8") === "somebody's own"], [2, false]);
});

test("what goes wrong is said on the block", async (c) => {
  const t = await bench(c);
  t.bridge.none = "It needs REDcode";
  await t.run("ad");
  t.bridge.none = "";
  t.bridge.fails = "The file is in use";
  await t.run("ad");
  t.bridge.fails = "";
  fs.rmSync(path.join(t.project, "My Mod.cpmodproj"));
  fs.rmSync(path.join(t.project, "source"), { recursive: true });
  await t.run("ad");
  assert.deepEqual(t.told.slice(0, 2), ["It needs REDcode", "The file is in use"]);
  assert.match(t.told[2], /is not a WolvenKit project/);
  assert.equal(t.store.takes("ad").length, 0);
});

test("an add that is stopped goes on to its end", WINDOWS, async (c) => {
  const t = await bench(c);
  let going = () => {};
  const begun = new Promise<void>((r) => (going = r));
  t.bridge.before = async () => { going(); await new Promise((r) => setTimeout(r, 20)); };
  const run = t.run("ad");
  await begun;
  t.runner.stop();
  await run;
  const at = path.join(t.project, "source", "archive", "my_mod", "props", "old_radio", "old_radio.ent");
  for (let i = 0; i < 400 && !fs.existsSync(at); i++) await new Promise((r) => setTimeout(r, 10));
  assert.ok(fs.existsSync(at), "no half prop is left in the project");
});

/** What each part of the lamp wears in the project: the new material's folder, or its own. */
const wears = (t: { project: string }) => {
  const root = json(t.project, "source", "archive", "my_mod", "props", "lamp", "lamp.mesh").Data.RootChunk;
  const text = (v: any) => String(v?.$value ?? v?.DepotPath?.$value ?? v?.DepotPath ?? v);
  return Object.fromEntries(root.materialEntries.map((e: any) => [
    text(e.name), text(e.isLocalInstance ? root.localMaterialBuffer.materials[e.index].baseMaterial : root.externalMaterials[e.index]),
  ]).map(([part, mi]: string[]) => [part, mi.startsWith("edgemat\\") ? mi.split("\\").at(-2) : /^my_mod\\props\\lamp\\/.test(mi) ? "its own" : mi]));
};

test("a new material goes on one part of a prop, and the next on all of it", WINDOWS, async (c) => {
  const t = await bench(c);
  await t.run("n1");
  assert.deepEqual(t.told, []);
  assert.match(t.last("la").note!, /lamp\.ent, with the parts 00 and 01\./);
  assert.match(t.last("n1").note!, /^lamp 01 is on 01 of lamp\. In My Mod: edgemat\\materials\\lamp_01\.$/);
  const { gameobject } = t.last("n1").outputs;
  const o = json(gameobject.file!);
  assert.deepEqual(Object.keys(o.wears), ["lamp_01"]);
  assert.deepEqual(wears(t), { lamp_00: "its own", lamp_01: "lamp_01" });
  const at = path.join(t.project, "source", "archive");
  assert.ok(o.also.length >= 4 && o.also.every((f: string) => f.startsWith("edgemat\\materials\\lamp_01\\") && fs.existsSync(path.join(at, f))), "its files, for the Shadow Box");
  const glb = fs.readFileSync(gameobject.view!);
  const looks = JSON.parse(glb.toString("utf8", 20, 20 + glb.readUInt32LE(12)));
  const has = (name: string) => looks.materials.find((m: any) => m.name === name).pbrMetallicRoughness.baseColorTexture.extensions?.KHR_texture_transform?.scale;
  assert.deepEqual([has("lamp_01"), has("lamp_00"), glb.readUInt32LE(8)], [[4, 4], undefined, glb.length], "the model to look at wears it too");

  await t.run("n2");
  assert.deepEqual([t.told, Object.keys(json(t.last("n2").outputs.gameobject.file!).wears).sort()], [[], ["lamp_00", "lamp_01"]]);
  assert.match(t.last("n2").note!, /^Blue cloth is on all of lamp: 00 and 01\./);
  assert.deepEqual(wears(t), { lamp_00: "blue_cloth", lamp_01: "blue_cloth" });

  // On the first part alone, by its whole name: the other gets back what the block before it put there.
  t.set("n2", "part", "lamp_00");
  await t.run("n2");
  assert.deepEqual(wears(t), { lamp_00: "blue_cloth", lamp_01: "lamp_01" });
  // And off the other, which nothing covers then: the model's own again.
  t.set("n1", "part", "00");
  await t.run("n1");
  assert.deepEqual(wears(t), { lamp_00: "lamp_00", lamp_01: "its own" });
  assert.deepEqual([t.told, t.asked], [[], []]);
});

test("a part it does not have, a material from elsewhere, and what a change leaves behind", WINDOWS, async (c) => {
  const t = await bench(c);
  t.set("n1", "part", "handle");
  await t.run("n1");
  assert.deepEqual(t.told, ["lamp has no part named handle. Its parts: 00 and 01"]);
  t.set("n1", "part", "01");
  await t.run("n1");
  const folder = path.join(t.project, "source", "archive", "edgemat", "materials", "lamp_01");
  const four = fs.readdirSync(folder);
  t.set("n1", "repeat", 8);
  await t.run("n1");
  assert.equal(fs.readdirSync(folder).length, four.length, "nothing of the four repeats stays");
  assert.deepEqual(t.asked, [], "its own");

  const record = path.join(t.project, "source", "raw", "edgemat", "materials", "lamp_01", "lamp_01.edgemat.json");
  fs.writeFileSync(record, JSON.stringify({ ...json(record), made: "2020-01-01T00:00:00.000Z" }));
  t.box.replace = false;
  t.set("n1", "repeat", 2);
  await t.run("n1");
  assert.deepEqual([t.asked, t.told.at(-1)], [["lamp 01 in My Mod"], "My Mod already has a material named lamp 01, and it was left as it is. Give this one another Name in its settings"]);
});
