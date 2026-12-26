import { test } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { Op, applyOps } from "../src/core/ops";
import { newPipeline } from "../src/core/pipeline";
import { World } from "../src/core/state";
import { EffectsApi, effectWorkers } from "../src/run/effects";
import { Runner } from "../src/run/runner";
import { Store } from "../src/run/store";

const add = (id: string, kind: string, settings = {}): Op => ({ op: "add", id, kind, x: 0, y: 0, settings });
const wire = (a: string, ap: string, b: string, bp: string): Op => ({ op: "connect", from: { block: a, port: ap }, to: { block: b, port: bp } });
const until = async (done: () => boolean) => {
  for (let i = 0; i < 400 && !done(); i++) await new Promise((r) => setTimeout(r, 5));
  assert.ok(done(), "it did not come in 2 s");
};

/** A runner on a folder of its own, with a stand-in for EDGEfx that notes what it is asked and lays its files out as EDGEfx does. */
function bench(ops: Op[], more: Partial<EffectsApi> = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "edgefactory-fx-"));
  fs.writeFileSync(path.join(dir, "mine.JPG"), "a picture");
  let p = applyOps(newPipeline("t"), ops);
  const store = new Store(path.join(dir, "t.factory"));
  const world: World = { takes: (b) => store.takes(b), hash: (t) => t, file: (f) => (fs.existsSync(path.join(dir, f)) ? { full: path.join(dir, f), stamp: "1" } : undefined) };
  const asked: any[] = [];
  let [now, most] = [0, 0];
  const make = async (into: string, name: string) => {
    most = Math.max(most, ++now);
    const file = path.join(into, `${name}.effect.asset`, "source", "archive", "edgefx", `${name}.effect`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, name);
    await new Promise((r) => setTimeout(r, 5));
    now--;
    return file;
  };
  const api: EffectsApi = {
    async create(a) {
      asked.push({ create: a });
      return { file: await make(a.into, a.name || a.start) };
    },
    async change(file, changes, into) {
      asked.push({ change: file, changes });
      return { file: await make(into, "changed"), said: "twice the size" };
    },
    async play(file, where) {
      asked.push({ play: file, where });
      return "It plays 4 m in front of V, until stop.";
    },
    async stop() {
      asked.push({ stop: true });
      return true;
    },
    ...more,
  };
  const workers = effectWorkers(async () => api);
  const runner = new Runner({
    pipeline: () => p, world, store, worker: (kind) => workers[kind as keyof typeof workers], allow: async () => true, agree: async () => true, key: async () => undefined,
    newest: async () => {}, failed: () => {}, changed: () => {}, atOnce: () => 2,
  });
  const seen = (id: string) => runner.see().get(id)!;
  return { dir, store, runner, asked, seen, most: () => most, change: (...o: Op[]) => void (p = applyOps(p, o), runner.pipelineChanged()) };
}

test("an effect is made, changed and played by EDGEfx, each result in a folder of its own that reads back", async () => {
  const t = bench([
    add("b1", "image-file", { file: "mine.JPG" }), add("b2", "edgefx-effect", { name: "Green Smoke", colour: "green", seconds: 3, columns: 4, rows: 2 }), wire("b1", "image", "b2", "picture"),
    add("b3", "edgefx-change-effect", { size: 2, life: 0.5, colour: "red" }), wire("b2", "effect", "b3", "effect"),
    add("b4", "edgefx-play", { where: "look" }), wire("b3", "effect", "b4", "effect"),
  ]);
  await t.runner.start(["b4"]);
  await until(() => t.seen("b4").status === "done" && !t.runner.busy);
  const into = path.join(t.store.folder!, "b2", "t1-files");
  assert.deepEqual(t.asked[0].create, { name: "Green Smoke", start: "once", into, colour: "green", metres: 1.5, seconds: 3, picture: { file: path.join(t.dir, "mine.JPG"), columns: 4, rows: 2 } });
  const [made, changed] = [t.seen("b2").outputs.effect, t.seen("b3").outputs.effect];
  assert.equal(fs.readFileSync(made.file!, "utf8"), "Green Smoke");
  assert.deepEqual(made.look, { columns: 4, rows: 2, seconds: 3, colour: "green", file: path.join(into, "picture.jpg") });
  assert.deepEqual([t.asked[1].change, t.asked[1].changes], [made.file, [{ what: "size", times: 2 }, { what: "life", times: 0.5 }, { what: "colour", colour: "red" }]]);
  assert.deepEqual([changed.look!.seconds, changed.look!.colour, path.basename(path.dirname(changed.look!.file))], [1.5, "red", "t1-files"], "its picture plays as it was changed");
  assert.deepEqual(t.asked[2], { play: changed.file, where: { where: "look" } });

  // Playing leaves nothing on the disk, and is not there to come back to; the effects are.
  assert.equal(t.seen("b4").take!.note, "It plays 4 m in front of V, until stop.");
  assert.ok(!fs.existsSync(path.join(t.store.folder!, "b4")));
  const again = new Store(t.store.folder);
  assert.deepEqual([again.takes("b2"), again.takes("b3"), again.takes("b4")], [t.store.takes("b2"), t.store.takes("b3"), []]);
  t.store.forget("b4");
  t.store.forget("b2");
  assert.deepEqual([t.seen("b4").status, t.seen("b2").status], ["idle", "done"]);

  // Live is how to run it, not what it plays; another place is.
  await t.runner.start(["b4"]);
  await until(() => t.seen("b4").status === "done");
  t.change({ op: "set", id: "b4", key: "live", value: true });
  assert.equal(t.seen("b4").status, "done");
  t.change({ op: "set", id: "b4", key: "where", value: "ahead" });
  assert.equal(t.seen("b4").status, "stale");

  // A result file that leads out of its block's folder is not read.
  const json = path.join(t.store.folder!, "b2", "t1.json");
  const text = fs.readFileSync(json, "utf8");
  for (const file of ["../../mine.JPG", "t1-files/../../../mine.JPG", path.join(t.dir, "mine.JPG"), "t1-files\\\\..\\\\..\\\\..\\\\mine.JPG", "t1-files//picture.jpg", "t1-files"]) {
    const raw = JSON.parse(text);
    raw.outputs.effect.look.file = file;
    fs.writeFileSync(json, JSON.stringify(raw));
    const look = new Store(t.store.folder).takes("b2")[0].outputs.effect.look;
    if (file === "t1-files") continue; // a folder shows nothing, and leads nowhere
    assert.equal(look, undefined, file);
    raw.outputs.effect = { type: "effect", file };
    fs.writeFileSync(json, JSON.stringify(raw));
    assert.deepEqual(new Store(t.store.folder).takes("b2"), [], file);
  }
});

test("what EDGEfx cannot do is said on the block, and leaves no folder behind", async () => {
  const t = bench([
    add("b1", "image-file", { file: "mine.JPG" }), add("b2", "edgefx-effect", { start: "fire" }), wire("b1", "image", "b2", "picture"),
    add("b3", "edgefx-effect", { name: "煙" }), add("b4", "edgefx-effect", { start: "fire", colour: "blue" }), add("b5", "edgefx-change-effect"), wire("b4", "effect", "b5", "effect"),
  ], { change: async (_f, _c, into) => ({ file: path.join(into, "x"), said: "nothing", note: "Nothing could be changed: it has no size" }) });
  await t.runner.start("all");
  await until(() => !t.runner.busy);
  assert.match(t.seen("b2").failure!, /pictures of its own/);
  assert.match(t.seen("b3").failure!, /a letter from A to Z or a digit/, "EDGEfx looks for a free name for ever, for one with none");
  assert.match(t.seen("b5").failure!, /Nothing is set to change/);
  assert.equal(t.seen("b4").status, "done", "it has been made since, and the one after it still says what is wrong with its settings");
  assert.deepEqual(t.asked.at(-1).create, { name: "", start: "fire", colour: "blue", into: path.join(t.store.folder!, "b4", "t1-files") }, "a copy of the game's takes no size or time");
  assert.equal(t.seen("b4").outputs.effect.look, undefined);
  t.change({ op: "set", id: "b5", key: "size", value: 2 });
  await t.runner.start(["b5"]);
  await until(() => t.seen("b5").status === "failed");
  assert.match(t.seen("b5").failure!, /Nothing could be changed/);
  assert.deepEqual(fs.readdirSync(path.join(t.store.folder!, "b5")), [], "the folder it was given is gone");
});

test("EDGEfx is asked for one thing at a time, and a stop is answered at once", async () => {
  const t = bench([add("b1", "edgefx-effect", { name: "a" }), add("b2", "edgefx-effect", { name: "b" }), add("b3", "edgefx-effect", { name: "c" })]);
  await t.runner.start("all");
  await until(() => !t.runner.busy);
  assert.deepEqual([t.most(), t.asked.length], [1, 3]);

  let free = () => {};
  const slow = bench([add("b1", "edgefx-effect"), add("b2", "edgefx-play"), wire("b1", "effect", "b2", "effect")], {
    play: () => new Promise((r) => (free = () => r("It plays"))),
    stop: async () => (slow.asked.push("stopped"), true),
  });
  await slow.runner.start(["b2"]);
  await until(() => slow.asked.length === 1 && slow.seen("b2").status === "running");
  await new Promise((r) => setTimeout(r, 20));
  slow.runner.stop();
  await until(() => !slow.runner.busy);
  assert.equal(slow.seen("b2").status, "idle");
  free();
  await until(() => slow.asked.at(-1) === "stopped");
});
