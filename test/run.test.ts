import { test } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { PNG } from "pngjs";
import { BLOCK_KINDS, blockKind, setKinds, setPipelineKinds } from "../src/core/blocks";
import { Op, applyOps, applyOpsAt } from "../src/core/ops";
import { Pipeline, newPipeline, parsePipeline, serializePipeline } from "../src/core/pipeline";
import { flatten, insideOf, pipelineKind, withFullPaths } from "../src/core/pipes";
import { Value, World, evaluate } from "../src/core/state";
import { upscale } from "../src/run/local";
import { editImage, effectPicture, imageToViews, textToImage } from "../src/run/images";
import { pictureOf } from "../src/run/pictures";
import { enlarge } from "../src/run/resize";
import { Runner, Worker } from "../src/run/runner";
import { sizeLike } from "../src/run/service";
import { onBlack, readySheet } from "../src/run/sheet";
import { Store, resultsFolder } from "../src/run/store";

const add = (id: string, kind: string, settings = {}): Op => ({ op: "add", id, kind, x: 0, y: 0, settings });
const wire = (a: string, ap: string, b: string, bp: string): Op => ({ op: "connect", from: { block: a, port: ap }, to: { block: b, port: bp } });
const png = (side = 2, colour = [200, 100, 50, 255]) => {
  const p = new PNG({ width: side, height: side });
  for (let i = 0; i < p.data.length; i++) p.data[i] = colour[i % 4];
  return PNG.sync.write(p);
};
const until = async (done: () => boolean) => {
  for (let i = 0; i < 400 && !done(); i++) await new Promise((r) => setTimeout(r, 5));
  assert.ok(done(), "it did not come in 2 s");
};

/** A runner on a folder of its own, with a stand-in for each worker that says what it was given. */
function bench(ops: Op[], workers: Record<string, Partial<Worker>> = {}, inside: (kind: string) => Pipeline | undefined = () => undefined) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "edgefactory-"));
  let p: Pipeline = applyOps(newPipeline("t"), ops);
  const store = new Store(resultsFolder(path.join(dir, "t.factory.json")));
  const world: World = {
    takes: (b) => store.takes(b), hash: (t) => t,
    file: (f) => (fs.existsSync(path.join(dir, f)) ? { full: path.join(dir, f), stamp: String(fs.statSync(path.join(dir, f)).size) } : undefined),
  };
  const ran: string[] = [];
  const asked: number[] = [];
  const told: string[] = [];
  const box = { yes: true, key: "k" as string | undefined, atOnce: 2, allow: true, write: true };
  const wrote: string[][] = [];
  const stand = (kind: string): Worker => ({
    async run(w) {
      ran.push(kind);
      await w.keep({ outputs: { image: { type: "image", bytes: png(), ending: "png" } } });
    },
    ...(kind === "text-to-image" ? { estimate: (s) => ({ service: "openai", calls: Number(s.count), usd: Number(s.count) }) } : {}),
    ...workers[kind],
  });
  const change = (...o: Op[]) => {
    p = applyOps(p, o);
    runner.pipelineChanged();
  };
  const runner: Runner = new Runner({
    pipeline: () => flatten(p, inside).pipeline, world, store, worker: (kind) => (kind in workers || ["text-to-image", "upscale"].includes(kind) ? stand(kind) : undefined), allow: async () => box.allow,
    agree: async (c) => {
      asked.push(c.reduce((n, x) => n + x.estimate.usd, 0));
      return box.yes;
    },
    write: async (what) => (wrote.push(what.map((w) => `${w.title}: ${w.says}`)), box.write),
    key: async () => box.key,
    newest: async (id) => {
      const { scope, id: block, inside: inner } = flatten(p, inside).spots.get(id)!;
      p = applyOpsAt(p, scope, [{ op: "take", id: block, inside: inner }]);
      runner.pipelineChanged();
    },
    failed: (errors) => told.push(...errors.map((e) => `${e.block} ${e.title}: ${e.why}`)),
    changed: () => {}, atOnce: () => box.atOnce,
  });
  const status = (id: string) => runner.see().get(id)!.status;
  const edit = (scope: string[], ...o: Op[]) => {
    p = applyOpsAt(p, scope, o);
    runner.pipelineChanged();
  };
  return { dir, store, runner, ran, asked, told, wrote, box, change, edit, status, world, get p() { return p; } };
}

const chain = [add("b1", "text", { text: "a crate" }), add("b2", "text-to-image"), add("b3", "upscale"), wire("b1", "text", "b2", "prompt"), wire("b2", "image", "b3", "image")];

test("Run All runs in order, asks once, and a second time has nothing to do", async () => {
  const t = bench(chain);
  await t.runner.start("all");
  await until(() => t.status("b3") === "done");
  assert.deepEqual([t.ran, t.asked], [["text-to-image", "upscale"], [1]]);
  await t.runner.start("all");
  assert.equal(t.ran.length, 2);
});

test("a change puts the block and those after it out of date; undoing it brings them back", async () => {
  const t = bench(chain);
  await t.runner.start("all");
  await until(() => t.status("b3") === "done");
  t.change({ op: "set", id: "b1", key: "text", value: "a barrel" });
  assert.deepEqual([t.status("b2"), t.status("b3")], ["stale", "stale"]);
  t.change({ op: "set", id: "b1", key: "text", value: "a crate" });
  t.change({ op: "set", id: "b2", key: "count", value: 3 });
  assert.deepEqual([t.status("b2"), t.status("b3")], ["done", "done"]);
});

test("running a block runs what it needs before it, and running it again adds a take", async () => {
  const t = bench(chain);
  await t.runner.start(["b3"]);
  await until(() => t.status("b3") === "done");
  await t.runner.start(["b2"]);
  await until(() => t.store.takes("b2").length === 2 && !t.runner.busy);
  assert.equal(t.status("b3"), "stale");
  // Both chosen: the later one waits for the earlier one's new result, asked for once.
  await t.runner.start(["b3", "b2"]);
  await until(() => t.store.takes("b2").length === 3 && t.status("b3") === "done");
  assert.equal(t.asked.length, 3);
});

test("a take chosen goes on, and running again goes on from the newest", async () => {
  const t = bench(chain);
  await t.runner.start(["b2"]);
  await until(() => t.status("b2") === "done");
  await t.runner.start(["b2"]);
  await until(() => t.store.takes("b2").length === 2 && !t.runner.busy);
  t.change({ op: "take", id: "b2", take: "t1", key: t.runner.see().get("b2")!.key });
  assert.equal(t.runner.see().get("b2")!.take!.id, "t1");
  assert.equal(t.status("b2"), "done");
  assert.deepEqual(parsePipeline(serializePipeline(t.p), "t").pipeline, t.p);
  await t.runner.start(["b3", "b2"]);
  await until(() => t.status("b3") === "done");
  assert.deepEqual(t.store.takes("b3")[0].inputs, { image: ["b2/t3"] });
});

test("nothing runs without a yes, or without a key", async () => {
  const t = bench(chain);
  t.box.yes = false;
  await t.runner.start("all");
  t.box.yes = true;
  t.box.key = undefined;
  await t.runner.start("all");
  assert.deepEqual([t.ran, t.runner.busy], [[], false]);
});

test("a block that would cost more than was agreed by the time it starts does not", async () => {
  let go = () => {};
  const t = bench([...chain, add("b4", "text-to-image"), wire("b1", "text", "b4", "prompt")], { "text-to-image": { run: (w) => new Promise((r) => (go = () => void w.keep({ outputs: { image: { type: "image", bytes: png(), ending: "png" } } }).then(r))) } });
  t.box.atOnce = 1;
  await t.runner.start("all");
  assert.deepEqual([t.status("b2"), t.status("b4")], ["running", "waiting"]);
  t.change({ op: "set", id: "b4", key: "count", value: 4 });
  go();
  await until(() => t.status("b4") === "failed");
  assert.match(t.runner.see().get("b4")!.failure!, /agreed/);
});

test("a failure stops only its branch, and says why", async () => {
  const t = bench([...chain, add("b4", "image-file", { file: "in.png" }), add("b5", "upscale", { factor: 3 }), wire("b4", "image", "b5", "image")], { "text-to-image": { run: async () => { throw new Error("no credit"); } } });
  assert.equal(t.status("b4"), "idle");
  fs.writeFileSync(path.join(t.dir, "in.png"), png());
  await t.runner.start("all");
  await until(() => t.status("b2") === "failed" && t.status("b5") === "done" && !t.runner.busy);
  assert.equal(t.runner.see().get("b2")!.failure, "no credit");
  assert.equal(t.status("b3"), "idle");
});

test("a run stopped by an error goes on once it is put right, from the block or the whole, and says how far it is", async () => {
  let bad = true;
  const t = bench([...chain, add("b4", "text-to-image"), wire("b1", "text", "b4", "prompt")], { upscale: { run: async (w) => {
    if (bad) throw new Error("disk full");
    await w.keep({ outputs: { image: { type: "image", bytes: png(), ending: "png" } } });
  } } });
  const far = () => {
    const p = t.runner.progress(t.runner.see());
    return p && [p.done, p.total, p.going];
  };
  const halted = () => [...t.runner.see()].filter(([, s]) => s.halted).map(([id]) => id);
  t.change({ op: "set", id: "b1", key: "text", value: "" });
  await t.runner.start("all");
  assert.deepEqual([t.told, halted(), far()], [["b1 Text: It is empty. Write some text in it"], ["b1", "b2", "b3", "b4"], [0, 3, false]]);
  // Words in it take the error away by themselves, and the run can go on from there.
  t.change({ op: "set", id: "b1", key: "text", value: "a crate" });
  assert.deepEqual([t.runner.see().get("b1")!.failure, halted().length], [undefined, 4]);
  await t.runner.resume(["b1"]);
  assert.deepEqual(far(), [0, 3, true]);
  await until(() => t.status("b3") === "failed" && t.status("b4") === "done" && !t.runner.busy);
  assert.deepEqual([halted(), far(), t.told.at(-1)], [["b3"], [2, 3, false], "b3 Upscale: disk full"]);
  bad = false;
  const made = t.ran.length;
  t.runner.clear();
  assert.deepEqual([t.status("b3"), halted()], ["idle", ["b3"]]);
  await t.runner.resume();
  await until(() => t.status("b3") === "done" && !t.runner.busy);
  assert.deepEqual([t.ran.length, far(), halted()], [made, undefined, []]); // what was done did not run again
  assert.equal(await t.runner.start("all"), false);
});

test("a block done before that fails when run again: Resume tries it again, and clearing it goes back to its older result", async () => {
  let bad = false;
  const t = bench(chain, { upscale: { run: async (w) => {
    if (bad) throw new Error("disk full");
    await w.keep({ outputs: { image: { type: "image", bytes: png(), ending: "png" } } });
  } } });
  const fails = async (go: Promise<boolean>) => {
    await go;
    await until(() => t.status("b3") === "failed" && !t.runner.busy);
  };
  await t.runner.start("all");
  await until(() => t.status("b3") === "done" && !t.runner.busy);
  bad = true;
  await fails(t.runner.start(["b3"]));
  t.runner.clear(["b3"]);
  assert.deepEqual([t.status("b3"), t.runner.see().get("b3")!.halted, await t.runner.resume()], ["done", undefined, false]);
  await fails(t.runner.start(["b3"]));
  bad = false;
  assert.equal(await t.runner.resume(), true);
  await until(() => t.status("b3") === "done" && !t.runner.busy);
  assert.equal(t.runner.see().get("b3")!.takes.length, 2);
});

test("the wires into a list input can be put in another order, and that is the order they are sent in", async () => {
  const sent: string[][] = [];
  const t = bench([...chain.slice(0, 2), chain[3], ...["b5", "b6", "b7"].flatMap((id) => [add(id, "image-file", { file: `${id}.png` }), wire(id, "image", "b2", "references")])], { "text-to-image": { run: async (w) => {
    sent.push(w.inputs.references.map((v) => path.basename(v.file!, ".png")));
    await w.keep({ outputs: { image: { type: "image", bytes: png(), ending: "png" } } });
  } } });
  for (const id of ["b5", "b6", "b7"]) fs.writeFileSync(path.join(t.dir, `${id}.png`), png());
  await t.runner.start("all");
  await until(() => t.status("b2") === "done");
  const from = ["b7", "b5", "b6"].map((block) => ({ block, port: "image" }));
  const to = { block: "b2", port: "references" };
  t.change({ op: "order", to, from });
  assert.equal(t.status("b2"), "stale");
  assert.deepEqual(parsePipeline(serializePipeline(t.p), "t").pipeline, t.p);
  await t.runner.start("all");
  await until(() => t.status("b2") === "done");
  assert.deepEqual(sent, [["b5", "b6", "b7"], ["b7", "b5", "b6"]]);
  assert.throws(() => t.change({ op: "order", to, from: from.slice(1) }), /changed meanwhile/);
  assert.throws(() => t.change({ op: "order", to, from: [from[0], from[0], from[1]] }), /changed meanwhile/);
});

test("branches run side by side, no more than allowed at once", async () => {
  let now = 0;
  let most = 0;
  const run: Worker["run"] = async (w) => {
    most = Math.max(most, ++now);
    await new Promise((r) => setTimeout(r, 20));
    now--;
    await w.keep({ outputs: { image: { type: "image", bytes: png(), ending: "png" } } });
  };
  const ids = ["b2", "b3", "b4", "b5"];
  const t = bench([add("b1", "text", { text: "x" }), ...ids.flatMap((id) => [add(id, "text-to-image"), wire("b1", "text", id, "prompt")])], { "text-to-image": { run } });
  await t.runner.start("all");
  await until(() => ids.every((id) => t.status(id) === "done"));
  assert.equal(most, 2);
});

test("a Pick waits for a choice, then the run goes on; a changed prompt asks again", async () => {
  const t = bench([...chain.slice(0, 2), add("b3", "pick"), add("b4", "upscale"), wire("b1", "text", "b2", "prompt"), wire("b2", "image", "b3", "in"), wire("b3", "out", "b4", "image")]);
  await t.runner.start("all");
  await until(() => t.status("b3") === "pick");
  assert.equal(t.status("b4"), "waiting");
  t.change({ op: "take", id: "b3", take: "b2/t1", key: t.runner.see().get("b3")!.key });
  await until(() => t.status("b4") === "done");
  t.change({ op: "set", id: "b1", key: "text", value: "other" });
  assert.notEqual(t.status("b4"), "done");
  await t.runner.start("all");
  await until(() => t.store.takes("b2").length === 2 && t.status("b3") === "pick");
  assert.deepEqual(t.ran.filter((x) => x === "upscale"), ["upscale"]);
});

test("from a block on: it runs again with all after it, asked once, and nothing beside it; a Pick on the way asks again", async () => {
  const t = bench([...chain.slice(0, 2), add("b3", "pick"), add("b4", "upscale"), wire("b1", "text", "b2", "prompt"), wire("b2", "image", "b3", "in"), wire("b3", "out", "b4", "image"),
    add("b5", "text-to-image"), wire("b4", "image", "b5", "references"), wire("b1", "text", "b5", "prompt"), add("b6", "text-to-image"), wire("b1", "text", "b6", "prompt")]);
  const pick = (take: string) => t.change({ op: "take", id: "b3", take: `b2/${take}`, key: t.runner.see().get("b3")!.key });
  const from = (id: string) => t.runner.start([...t.runner.onward([id])]);
  await from("b2");
  assert.deepEqual(t.asked, [2], "both paid pictures in one question");
  await until(() => t.status("b3") === "pick" && t.status("b4") === "waiting");
  pick("t1");
  await until(() => t.status("b5") === "done" && !t.runner.busy);
  assert.equal(t.status("b6"), "idle", "the branch beside it did not run");

  // Again, with everything done: what was picked is not used for the new run.
  t.box.yes = false;
  await from("b2");
  assert.equal(t.status("b5"), "done", "a no changes nothing, what was picked neither");
  t.box.yes = true;
  await from("b2");
  await until(() => t.store.takes("b2").length === 2 && t.status("b3") === "pick");
  assert.deepEqual([t.store.takes("b4").length, t.store.takes("b5").length], [1, 1], "nothing after the Pick ran on the old choice");
  pick("t2");
  await until(() => t.store.takes("b5").length === 2 && !t.runner.busy);
  assert.equal(t.store.takes("b4").length, 2);

  // One that cannot run in this version stays red whatever comes into it, until it is cleared.
  t.change(add("b7", "image-to-views"), wire("b2", "image", "b7", "image"));
  t.box.yes = false;
  await from("b7");
  assert.equal(t.status("b7"), "failed");
  t.change({ op: "set", id: "b1", key: "text", value: "a barrel" });
  assert.equal(t.status("b7"), "failed");
  t.change({ op: "set", id: "b1", key: "text", value: "a crate" });
  t.runner.clear(["b7"]);
  assert.equal(t.status("b7"), "idle");
  t.change({ op: "remove", ids: ["b7"] });
  t.box.yes = true;

  // From after the Pick: its choice stays.
  await from("b4");
  await until(() => t.store.takes("b5").length === 3 && !t.runner.busy);
  assert.deepEqual([t.store.takes("b2").length, t.p.blocks.find((b) => b.id === "b3")!.take], [2, "b2/t2"]);
});

test("a Pick stops waiting when what it chooses among fails", async () => {
  let bad = false;
  const t = bench([...chain.slice(0, 2), add("b3", "pick"), chain[3], wire("b2", "image", "b3", "in")], { "text-to-image": { run: async (w) => {
    if (bad) throw new Error("no credit");
    await w.keep({ outputs: { image: { type: "image", bytes: png(), ending: "png" } } });
  } } });
  await t.runner.start("all");
  await until(() => t.status("b2") === "done" && !t.runner.busy);
  bad = true;
  t.change({ op: "set", id: "b1", key: "text", value: "a barrel" });
  t.change(add("b4", "upscale"), wire("b3", "out", "b4", "image"));
  await t.runner.start("all");
  await until(() => t.status("b2") === "failed" && !t.runner.busy);
  const far = t.runner.progress(t.runner.see())!;
  assert.deepEqual([far.going, far.picking, t.runner.see().get("b4")!.halted], [false, false, true]);
});

test("Stop ends what runs and drops what waits; a result that still comes is kept", async () => {
  let late = () => {};
  const t = bench(chain, { "text-to-image": { run: (w) => new Promise((_, no) => {
    late = () => void w.keep({ outputs: { image: { type: "image", bytes: png(), ending: "png" } } });
    w.signal.addEventListener("abort", () => no(new Error("aborted")));
  }) } });
  await t.runner.start("all");
  t.runner.stop();
  await until(() => !t.runner.busy);
  assert.deepEqual([t.status("b2"), t.ran], ["idle", []]);
  late();
  await until(() => t.store.takes("b2").length === 1);
});

test("what cannot run is said: a missing wire, no words, a kind that comes later", async () => {
  const t = bench([add("b1", "text"), add("b2", "text-to-image"), wire("b1", "text", "b2", "prompt"), add("b3", "upscale"), add("b4", "image-to-views")]);
  await t.runner.start("all");
  assert.equal(t.runner.busy, false);
  // Each error is on the block it comes from, once: the Text, not the block after it.
  assert.deepEqual([t.status("b1"), t.status("b2"), t.status("b3"), t.status("b4")], ["failed", "idle", "failed", "failed"]);
  assert.equal(t.told.length, 3);
  assert.match(t.told.join("\n"), /b1 Text: It is empty[^]*b3 Upscale: .*needs a wire/);
  t.runner.clear(["b3"]);
  assert.deepEqual([t.status("b3"), t.status("b1")], ["idle", "failed"]);
  t.runner.clear();
  assert.ok([...t.runner.see().values()].every((s) => !s.failure));
});

test("the results folder: read again, never written over, and no way out of it", async () => {
  const t = bench(chain);
  await t.runner.start(["b2"]);
  await until(() => t.status("b2") === "done");
  const again = new Store(t.store.folder);
  assert.deepEqual(again.takes("b2"), t.store.takes("b2"));
  assert.equal(again.highestBlock(), 2);
  const dir = path.join(t.store.folder!, "b2");
  const take = JSON.parse(fs.readFileSync(path.join(dir, "t1.json"), "utf8"));
  fs.writeFileSync(path.join(t.dir, "secret.png"), png());
  fs.writeFileSync(path.join(dir, "t2.json"), JSON.stringify({ ...take, id: "t2", outputs: { image: { type: "image", file: "../../secret.png" } } }));
  fs.writeFileSync(path.join(dir, "t7-image.png"), "half a take");
  const third = new Store(t.store.folder);
  assert.deepEqual(third.takes("b2").map((x) => x.id), ["t1"]);
  const about = { kind: "upscale", key: "", date: "", seconds: 0, settings: {}, inputs: {} };
  const made = { outputs: { image: { type: "image" as const, bytes: png(), ending: "png" } } };
  const both = await Promise.all([third.save(made, { ...about, block: "b2" }), third.save(made, { ...about, block: "b2" })]);
  assert.deepEqual(both.map((x) => x.id), ["t8", "t9"]);
  for (const block of ["../x", "a/b", "CON", ".."]) {
    assert.deepEqual(third.takes(block), []);
    await assert.rejects(third.save(made, { ...about, block }));
  }
});

test("a loop ends in words, not in a hang", () => {
  const { pipeline } = parsePipeline(JSON.stringify({ format: 1, name: "t", blocks: ["b1", "b2"].map((id) => ({ id, kind: "upscale", x: 0, y: 0, settings: {} })), wires: [["b1", "b2"], ["b2", "b1"]].map(([a, b]) => ({ from: { block: a, port: "image" }, to: { block: b, port: "image" } })) }), "t");
  const states = evaluate(pipeline!, { takes: () => [], file: () => undefined, hash: (x) => x });
  assert.ok(states.get("b1")!.missing);
});

test("a larger picture: flat colour stays, see-through edges keep their colour, and it is a PNG", async () => {
  const flat = enlarge({ width: 3, height: 2, data: new Uint8Array(24).map((_, i) => [10, 20, 30, 255][i % 4]) }, 3);
  assert.deepEqual([flat.width, flat.height], [9, 6]);
  assert.ok(flat.data.every((v, i) => v === [10, 20, 30, 255][i % 4]));
  // White and solid beside black and see-through: no grey comes in.
  const edge = enlarge({ width: 2, height: 1, data: new Uint8Array([255, 255, 255, 255, 0, 0, 0, 0]) }, 4);
  for (let i = 0; i < edge.data.length; i += 4) if (edge.data[i + 3]) assert.equal(edge.data[i], 255);

  const t = bench([add("b1", "image-file", { file: "in.png" }), add("b2", "upscale", { factor: 4 }), wire("b1", "image", "b2", "image")], { upscale });
  fs.writeFileSync(path.join(t.dir, "in.png"), png(16));
  await t.runner.start("all");
  await until(() => !t.runner.busy);
  assert.equal(t.runner.see().get("b2")!.failure, undefined);
  const out = fs.readFileSync(t.store.takes("b2")[0].outputs.image.file!);
  assert.deepEqual(pictureOf(out), { type: "png", width: 64, height: 64 });
  fs.writeFileSync(path.join(t.dir, "in.png"), "not a picture, whatever its name says");
  await t.runner.start("all");
  await until(() => !t.runner.busy);
  assert.match(t.runner.see().get("b2")!.failure!, /not a PNG or a JPEG/);
});

test("text to image through Gemini: its own settings, the pictures sent along in order, the last picture kept, and refusals in words", async (c) => {
  const calls: { url: string; key: string; body: any }[] = [];
  const b64 = (side: number) => png(side).toString("base64");
  const made = (side: number) => ({ status: "completed", steps: [{ type: "thought", summary: [{ type: "image", data: b64(9) }] }, { type: "model_output", content: [{ type: "text", text: "Here:" }, { type: "image", data: b64(side), mime_type: "image/png" }] }], usage: { total_input_tokens: 1000, total_thought_tokens: 200, output_tokens_by_modality: [{ modality: "image", tokens: 1680 }, { modality: "text", tokens: 0 }] } });
  let answer: [number, object] = [200, made(3)];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d)).on("end", () => {
      calls.push({ url: req.url!, key: String(req.headers["x-goog-api-key"]), body: JSON.parse(body) });
      res.writeHead(answer[0], { "Content-Type": "application/json" }).end(JSON.stringify(answer[1]));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  c.after(() => server.close());
  const worker = textToImage(`http://127.0.0.1:${(server.address() as { port: number }).port}`);
  const t = bench([
    add("b1", "text", { text: "put Image 2 on Image 1" }), add("b2", "text-to-image", { provider: "gemini", resolution: "2K", size: "1536x1024", quality: "max" }), wire("b1", "text", "b2", "prompt"),
    add("b3", "image-file", { file: "one.png" }), add("b4", "image-file", { file: "two.png" }), wire("b3", "image", "b2", "references"), wire("b4", "image", "b2", "references"),
  ], { "text-to-image": worker });
  fs.writeFileSync(path.join(t.dir, "one.png"), png(4));
  fs.writeFileSync(path.join(t.dir, "two.png"), png(5));
  await t.runner.start("all");
  await until(() => t.status("b2") === "done" && !t.runner.busy);
  assert.deepEqual(t.asked, [0.0504]);
  assert.deepEqual([calls[0].url, calls[0].key], ["/v1beta/interactions", "k"]);
  assert.deepEqual(calls[0].body, {
    model: "gemini-nano-banana-3", store: false,
    input: [{ type: "text", text: "put Image 2 on Image 1" }, { type: "image", mime_type: "image/png", data: b64(4) }, { type: "image", mime_type: "image/png", data: b64(5) }],
    response_format: { type: "image", mime_type: "image/png", aspect_ratio: "3:2", image_size: "2K" },
  });
  const [take] = t.store.takes("b2");
  assert.equal(pictureOf(fs.readFileSync(take.outputs.image.file!))!.width, 3, "the finished picture, not a draft");
  assert.deepEqual([take.service, take.model, take.usd], ["gemini", "gemini-nano-banana-3", 0.0534]);
  assert.deepEqual(Object.keys(take.settings), ["provider", "size", "resolution", "count"], "OpenAI's own setting is not said to have made it");
  t.change({ op: "set", id: "b2", key: "quality", value: "low" });
  assert.equal(t.status("b2"), "done", "nor does changing it put the picture out of date");

  for (const [status, body, says] of [
    [400, { error: { code: "image_safety", message: "Unsafe." } }, /will not draw that: Unsafe/],
    [401, { error: { code: "authentication", message: "The API key AIza-1 is invalid." } }, /refused the key\. Set another/],
    [400, { error: { code: "failed_precondition", message: "Billing is disabled." } }, /no pictures on its free tier/],
    [429, { error: { code: "quota_exceeded", message: "Check your plan and billing details." } }, /too many requests, or its limit/],
    [200, { status: "failed", steps: [], errors: [{ code: "image_prohibited_content", message: "Not allowed." }] }, /will not draw that: Not allowed/],
    [200, { status: "completed", steps: [{ type: "model_output", content: [{ type: "text", text: "Which crate?" }] }] }, /answered in words, not with a picture: Which crate/],
  ] as [number, object, RegExp][]) {
    answer = [status, body];
    await t.runner.start(["b2"]);
    await until(() => t.status("b2") === "failed" && !t.runner.busy);
    assert.match(t.runner.see().get("b2")!.failure!, says);
    assert.doesNotMatch(t.runner.see().get("b2")!.failure!, /AIza/);
  }
});

test("a picture changed by words, and its four views: what is asked, how large, and what it costs before and after the picture is there", async (c) => {
  const calls: { url: string; body: string }[] = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.setEncoding("latin1").on("data", (d) => (body += d)).on("end", () => {
      calls.push({ url: req.url!, body });
      const data = png(2048).toString("base64");
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(req.url!.startsWith("/v1beta")
        ? { status: "completed", steps: [{ type: "model_output", content: [{ type: "image", data }] }] } : { data: [{ b64_json: data }] }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  c.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const sent = (n: number, field: string) => new RegExp(`name="${field}"\r\n\r\n([^\r]*)`).exec(calls[n].body)?.[1];
  const t = bench([
    add("b1", "image-file", { file: "crate.png" }), add("b2", "image-to-views"), wire("b1", "image", "b2", "image"),
    add("b3", "text", { text: "the handles are red." }), add("b4", "edit-image"), wire("b2", "views", "b4", "image"), wire("b3", "text", "b4", "edit"),
    add("b5", "edit-image", { quality: "medium" }), wire("b1", "image", "b5", "image"), wire("b3", "text", "b5", "edit"),
  ], { "image-to-views": imageToViews(base), "edit-image": editImage(base) });
  fs.writeFileSync(path.join(t.dir, "crate.png"), png(1024));

  await t.runner.start(["b4"]);
  await until(() => t.status("b4") === "done" && !t.runner.busy);
  assert.equal(t.asked[0].toFixed(3), "0.214", "two pictures of 2048 by 2048");
  assert.deepEqual(calls.map((x) => x.url), ["/v1/images/edits", "/v1/images/edits"]);
  assert.deepEqual([sent(0, "size"), sent(0, "quality"), sent(1, "size")], ["2048x2048", "high", "2048x2048"]);
  assert.match(sent(0, "prompt")!, /Draw that same object from four sides, as a 2 by 2 grid.*top right from its left side/);
  assert.doesNotMatch(sent(0, "prompt")!, /About it/, "no notes, nothing about them");
  assert.match(sent(1, "prompt")!, /Change the object: the handles are red\. .*same way in every view/);
  assert.equal(t.store.takes("b2")[0].outputs.views.type, "views");
  assert.equal(t.store.takes("b4")[0].outputs.image.type, "views", "a views picture changed is still one");

  await t.runner.start(["b5"]);
  await until(() => t.status("b5") === "done" && !t.runner.busy);
  assert.deepEqual([sent(2, "size"), sent(2, "prompt")], ["1024x1024", "Change the picture: the handles are red. What these words do not name stays exactly as it is."]);
  assert.equal(t.asked[1].toFixed(5), "0.04347", "its size is known, so its price is");
  assert.equal(t.store.takes("b5")[0].outputs.image.type, "image");

  t.change({ op: "set", id: "b5", key: "provider", value: "gemini" });
  await t.runner.start(["b5"]);
  await until(() => t.status("b5") === "done" && !t.runner.busy);
  assert.deepEqual(JSON.parse(calls[3].body).response_format, { type: "image", mime_type: "image/png", aspect_ratio: "1:1", image_size: "1K" });

  // While the picture is still to be made, the most it can cost is what is asked.
  const estimate = (image: Value | undefined) => editImage(base).estimate!({ provider: "openai", quality: "high", count: 1 }, { image: [image] });
  assert.equal(estimate(undefined).upTo, true);
  assert.ok(estimate(undefined).usd >= estimate({ type: "image", file: path.join(t.dir, "crate.png") }).usd);

  fs.writeFileSync(path.join(t.dir, "crate.png"), "not a picture");
  await t.runner.start(["b5"]);
  await until(() => t.status("b5") === "failed" && !t.runner.busy);
  assert.match(t.runner.see().get("b5")!.failure!, /^The picture is not a PNG or a JPEG/);
});

test("an effect picture: what is asked, the sheet made of what comes back, and what is sent on to change it", async (c) => {
  // 64 cells of 8 by 8, a grey spot in the middle of each, lighter from cell to cell; or nothing but black.
  let black = false;
  const drawn = () => {
    const p = new PNG({ width: 64, height: 64 });
    for (let i = 0; i < 64 * 64; i++) {
      const [x, y] = [i % 64, Math.floor(i / 64)];
      const spot = !black && [3, 4].includes(x % 8) && [3, 4].includes(y % 8);
      const v = spot ? 64 + 3 * (Math.floor(x / 8) + 8 * Math.floor(y / 8)) : 0;
      p.data.set([v, v, v, 255], i * 4);
    }
    return PNG.sync.write(p);
  };
  const bodies: string[] = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.setEncoding("latin1").on("data", (d) => (body += d)).on("end", () => {
      bodies.push(body);
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ data: [{ b64_json: drawn().toString("base64") }] }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  c.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const t = bench([
    add("b1", "text", { text: "a burst of magic," }), add("b2", "edgefx-effect-picture"), wire("b1", "text", "b2", "words"),
    add("b3", "text", { text: "more sparks" }), add("b4", "edit-image"), wire("b2", "sheet", "b4", "image"), wire("b3", "text", "b4", "edit"),
    add("b5", "upscale"), wire("b4", "image", "b5", "image"),
  ], { "edgefx-effect-picture": effectPicture(base), "edit-image": editImage(base), upscale });
  await t.runner.start(["b5"]);
  await until(() => t.status("b5") === "done" && !t.runner.busy);
  assert.equal(t.asked[0].toFixed(3), "0.214", "two pictures of 2048 by 2048");
  assert.match(bodies[0], /Each cell shows a burst of magic, always the same one/);
  assert.match(bodies[0], /"size":"2048x2048"/);
  assert.doesNotMatch(bodies[0], /The picture sent/, "none was");
  assert.match(bodies[1], /Change what the animation shows: more sparks\..*8 by 8|8 by 8.*Change what the animation shows: more sparks\./s);
  const [sheet, changed, large] = [t.store.takes("b2")[0].outputs.sheet, t.store.takes("b4")[0].outputs.image, t.store.takes("b5")[0].outputs.image];
  assert.deepEqual([sheet.type, changed.type, large.type], ["sheet", "sheet", "sheet"]);
  for (const v of [sheet, changed, large]) assert.match(path.basename(v.file!), /8x8\.png$/, "EDGEfx reads the grid from the name");
  const at = (p: PNG, x: number, y: number) => [...p.data.subarray((y * p.width + x) * 4, (y * p.width + x) * 4 + 4)];
  const made = PNG.sync.read(fs.readFileSync(sheet.file!));
  assert.deepEqual(at(made, 0, 0), [0, 0, 0, 0], "the black is clear");
  assert.deepEqual(at(made, 60, 60), [255, 255, 255, 255], "the brightest is white");
  assert.ok(at(made, 4, 4)[3] > 0 && at(made, 4, 4)[3] < 128, "a darker one is see-through");
  // What was sent to be changed: the sheet on black, nothing clear.
  const from = bodies[1].indexOf("\x89PNG");
  const sent = PNG.sync.read(Buffer.from(bodies[1].slice(from, bodies[1].indexOf("IEND", from) + 8), "latin1"));
  assert.ok(sent.data.every((v, i) => i % 4 !== 3 || v === 255));
  assert.deepEqual(at(sent, 60, 60), [255, 255, 255, 255]);

  // One that cannot be made a sheet is kept as it came, as it was paid for, and the block says so.
  black = true;
  await t.runner.start(["b2"]);
  await until(() => t.status("b2") === "failed" && !t.runner.busy);
  assert.match(t.runner.see().get("b2")!.failure!, /empty.*other words/);
  assert.equal(t.store.takes("b2").length, 2);
  assert.match(path.basename(t.store.takes("b2")[1].outputs.sheet.file!), /^t2-sheet\.png$/);
  assert.equal(readySheet({ width: 8, height: 8, data: new Uint8Array(256) }), undefined);
  assert.deepEqual([...onBlack({ width: 1, height: 1, data: new Uint8Array([200, 100, 0, 128]) }).data], [100, 50, 0, 255]);
});

test("the size asked for is like the picture given, within what the services take", () => {
  for (const [given, is] of [[[1024, 1024], [1024, 1024]], [[1536, 1024], [1536, 1024]], [[2048, 2048], [2048, 2048]], [[4096, 4096], [2048, 2048]], [[128, 128], [1024, 1024]]]) {
    assert.deepEqual(Object.values(sizeLike({ width: given[0], height: given[1] })), is);
  }
  for (const [width, height] of [[5000, 200], [200, 5000], [1920, 1080], [333, 777], [8000, 6000]]) {
    const s = sizeLike({ width, height });
    assert.ok(s.width % 16 === 0 && s.height % 16 === 0 && Math.max(s.width, s.height) <= 3840, `${width}x${height}`);
    assert.ok(Math.max(s.width, s.height) / Math.min(s.width, s.height) <= 3 && s.width * s.height >= 655360 && s.width * s.height <= 8294400, `${width}x${height}`);
  }
});

test("a picture made through OpenAI before Gemini came is still up to date", () => {
  const t = bench(chain);
  assert.match(t.runner.see().get("b2")!.key, /^\["text-to-image",\[\["provider","openai"\],\["size","1024x1024"\],\["quality","medium"\]\],/);
});

test("text to image: each picture a call, kept as it comes, with its cost; and OpenAI's refusals in words", async (c) => {
  const calls: { url: string; auth: string; body: string }[] = [];
  let answer = (n: number): [number, object] => [200, { data: [{ b64_json: png().toString("base64") }], usage: { output_tokens: 1000 + n, input_tokens: 100 } }];
  const server = http.createServer((req, res) => {
    let body = "";
    req.setEncoding("latin1").on("data", (d) => (body += d)).on("end", () => {
      calls.push({ url: req.url!, auth: req.headers.authorization!, body });
      const [status, json] = answer(calls.length);
      res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(json));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  c.after(() => server.close());
  const worker = textToImage(`http://127.0.0.1:${(server.address() as { port: number }).port}`);
  const t = bench([add("b1", "text", { text: "a crate" }), add("b2", "text-to-image", { count: 3 }), wire("b1", "text", "b2", "prompt"), add("b3", "image-file", { file: "in.png" })], { "text-to-image": worker });
  fs.writeFileSync(path.join(t.dir, "in.png"), png());
  assert.equal(worker.estimate!({ provider: "openai", count: 3, quality: "medium", size: "1024x1024" }, {}).usd.toFixed(4), "0.1304");
  await t.runner.start("all");
  await until(() => !t.runner.busy);
  assert.equal(t.store.takes("b2").length, 3);
  assert.deepEqual(calls.map((x) => [x.url, x.auth]), Array(3).fill(["/v1/images/generations", "Bearer k"]));
  assert.deepEqual(JSON.parse(calls[0].body), { model: "gpt-image-2.6-sunburst", prompt: "a crate", size: "1024x1024", quality: "medium", output_format: "png", n: 1 });
  assert.ok(Math.abs(t.store.takes("b2")[0].usd! - 0.0305) < 0.0002);
  // No key in anything kept.
  assert.doesNotMatch(fs.readFileSync(path.join(t.store.folder!, "b2", "t1.json"), "utf8"), /Bearer|"k"/);

  t.change(wire("b3", "image", "b2", "references"), { op: "set", id: "b2", key: "count", value: 1 });
  await t.runner.start("all");
  await until(() => !t.runner.busy);
  assert.equal(calls[3].url, "/v1/images/edits");
  assert.match(calls[3].body, /name="image\[\]"; filename="reference-1.png"\r\nContent-Type: image\/png/);

  const good = answer;
  t.change({ op: "set", id: "b2", key: "count", value: 2 });
  answer = (n) => (n % 2 ? good(n) : [400, { error: { message: "rejected by the safety system" } }]);
  await t.runner.start(["b2"]);
  await until(() => !t.runner.busy);
  assert.match(t.runner.see().get("b2")!.failure!, /^1 of 2 pictures failed\. OpenAI will not draw that/);
  assert.equal(t.store.takes("b2").length, 5);
  answer = () => [401, { error: { message: "Incorrect API key provided: sk-abc" } }];
  await t.runner.start(["b2"]);
  await until(() => !t.runner.busy);
  assert.match(t.runner.see().get("b2")!.failure!, /refused the key/);
  assert.doesNotMatch(t.runner.see().get("b2")!.failure!, /sk-/);
});

test("an own block gives text on, is asked about before the cost, and a new version puts it out of date", async () => {
  const own = { ...blockKind("upscale")!, kind: "own-names", inputs: [], outputs: [{ id: "names", title: "Names", type: "text" as const }], settings: { type: "object" as const, properties: {} }, own: true, version: "1" };
  setKinds([...BLOCK_KINDS, own]);
  try {
    const t = bench([add("b1", "own-names"), add("b2", "text-to-image"), wire("b1", "names", "b2", "prompt")], {
      "own-names": { run: async (w) => void (await w.keep({ outputs: { names: { type: "text", text: "Max" } } })) },
      "text-to-image": { run: async (w) => {
        assert.equal(w.inputs.prompt[0].text, "Max");
        await w.keep({ outputs: { image: { type: "image", bytes: png(), ending: "png" } } });
      } },
    });
    t.box.allow = false;
    await t.runner.start("all");
    assert.deepEqual([t.status("b1"), t.asked], ["idle", []]);
    t.box.allow = true;
    await t.runner.start("all");
    await until(() => t.status("b2") === "done");
    setKinds([...BLOCK_KINDS, { ...own, version: "2" }]);
    t.runner.pipelineChanged();
    assert.deepEqual([t.status("b1"), t.status("b2")], ["stale", "stale"]);
  } finally {
    setKinds(BLOCK_KINDS);
  }
});

/** Words to a picture, a Pick and a larger one; and one that holds it, and makes that larger again. */
function held() {
  const pick = applyOps(newPipeline("Crate"), [...chain.slice(0, 2), add("b3", "pick"), add("b4", "upscale"), chain[3], wire("b2", "image", "b3", "in"), wire("b3", "out", "b4", "image")]);
  setPipelineKinds([pipelineKind(pick, "/crate", "here", [])]);
  const twice = applyOps(newPipeline("Twice"), [add("b1", "pipeline:/crate"), add("b2", "upscale"), wire("b1", "b4.image", "b2", "image")]);
  setPipelineKinds([blockKind("pipeline:/crate")!, pipelineKind(twice, "/twice", "here", ["/crate"])]);
  return (kind: string) => ({ "pipeline:/crate": pick, "pipeline:/twice": twice })[kind];
}

test("a pipeline block runs as the blocks in it, waits for its Pick, and its results are the outer pipeline's", async () => {
  const inside = held();
  const t = bench([add("b1", "pipeline:/crate"), add("b2", "upscale"), add("b3", "pipeline:/crate"), wire("b1", "b4.image", "b2", "image")], {}, inside);
  await t.runner.start(["b2"]);
  await until(() => t.status("b1-b3") === "pick");
  const far = t.runner.progress(t.runner.see())!;
  assert.deepEqual([far.done, far.total, far.going, far.picking], [1, 4, false, true], "it waits for the person, and does not say it runs");
  assert.deepEqual(t.asked, [1], "the cost question counts the block inside");
  assert.deepEqual([t.status("b1-b2"), t.status("b1-b4"), t.status("b2")], ["done", "waiting", "waiting"]);
  const s = t.runner.see().get("b1-b3")!;
  t.change({ op: "take", id: "b1", inside: "b3", take: `${s.picksFrom}/t1`, key: s.key });
  await until(() => t.status("b2") === "done" && !t.runner.busy);
  assert.deepEqual(insideOf(t.p.blocks[0]), { b3: { take: "b1-b2/t1", key: s.key } });
  assert.deepEqual(parsePipeline(serializePipeline(t.p), "t").pipeline, t.p, "the choice is in the outer pipeline's file");
  assert.deepEqual(fs.readdirSync(path.join(t.dir, "t.factory")).sort(), ["b1-b2", "b1-b4", "b2"]);
  assert.equal(t.store.highestBlock(), 2);
  assert.equal(t.status("b3-b2"), "idle", "the same pipeline used twice has results of its own each time");
  // Read again from the folder, as after the canvas is closed and opened.
  assert.equal(new Store(resultsFolder(path.join(t.dir, "t.factory.json"))).takes("b1-b2").length, 1);
  t.change({ op: "take", id: "b1", inside: "b3" });
  assert.equal("inside" in t.p.blocks[0], false);
});

test("a pipeline inside a pipeline inside a pipeline: its ports lead to the blocks that have them, and an error names the way to it", async () => {
  const inside = held();
  const ref = { block: "b1", port: "b1.b2.references" };
  assert.deepEqual(blockKind("pipeline:/twice")!.inputs.map((i) => i.id), ["b1.b2.references"]);
  const t = bench([add("b1", "pipeline:/twice"), add("b2", "image-file", { file: "a.png" }), { op: "connect", from: { block: "b2", port: "image" }, to: ref }], { "text-to-image": { run: async () => { throw new Error("no credit"); } } }, inside);
  fs.writeFileSync(path.join(t.dir, "a.png"), png());
  const flat = flatten(t.p, inside);
  assert.deepEqual(flat.end(ref), { block: "b1-b1-b2", port: "references" });
  assert.deepEqual(flat.spots.get("b1-b1-b2"), { path: ["b1", "b1", "b2"], scope: [], id: "b1", inside: "b1-b2" });
  assert.deepEqual([flat.at(["b1", "b1", "b2"]), flat.at(["b1", "b1"]), flat.under(["b1", "b1"])], ["b1-b1-b2", undefined, ["b1-b1-b1", "b1-b1-b2", "b1-b1-b3", "b1-b1-b4"]]);
  await t.runner.start("all");
  await until(() => t.status("b1-b1-b2") === "failed" && !t.runner.busy);
  assert.deepEqual(t.told, ["b1-b1-b2 Twice, Crate: Text to image: no credit"]);
  t.runner.clear(["b1-b1-b2"]);
  assert.equal(t.status("b1-b1-b2"), "idle");
});

test("blocks put inside an embedded pipeline keep their results, and choices made there are on them", async () => {
  const t = bench([...chain, add("b4", "pick"), wire("b3", "image", "b4", "in"), add("b5", "upscale"), wire("b4", "out", "b5", "image")]);
  await t.runner.start(["b3"]);
  await until(() => t.status("b3") === "done" && !t.runner.busy);
  t.change({ op: "take", id: "b2", take: "t1", key: t.runner.see().get("b2")!.key });
  const before = t.runner.see();
  t.change({ op: "embed", id: "b6", name: "Kit", ids: ["b2", "b3", "b4"] });
  for (const id of ["b2", "b3"]) assert.deepEqual([t.status(id), t.runner.see().get(id)!.key], ["done", before.get(id)!.key]);
  t.edit(["b6"], { op: "take", id: "b4", take: "b3/t1", key: t.runner.see().get("b4")!.key });
  assert.equal(t.status("b4"), "done");
  await t.runner.start("all");
  await until(() => t.status("b5") === "done" && !t.runner.busy);
  assert.deepEqual([t.ran, fs.readdirSync(path.join(t.dir, "t.factory")).sort()], [["text-to-image", "upscale", "upscale"], ["b2", "b3", "b5"]]);
  await t.runner.start(["b2"]);
  await until(() => t.store.takes("b2").length === 2 && !t.runner.busy);
  assert.equal(t.p.blocks.find((b) => b.id === "b6")!.pipeline!.blocks[0].take, undefined, "running again goes on from the newest");
});

test("a pipeline's files are named in full when it runs in one in another folder", () => {
  const p = applyOps(newPipeline("x"), [add("b1", "image-file", { file: "a.png" }), add("b2", "image-file"), add("b3", "text", { text: "a.png" })]);
  assert.deepEqual(withFullPaths(p, { full: (f) => `/there/${f}`, relative: (f) => f }).blocks.map((b) => b.settings), [{ file: "/there/a.png" }, {}, { text: "a.png" }]);
});

test("an assistant's run asks before it writes into a project or the game, once, with all it would write", async () => {
  const writes: Worker["writes"] = ({ factor }, coming) => ({ says: `puts ${factor} of ${coming.image?.[0] ? "it" : "one to come"}`, where: "the game" });
  const no: string[] = [];
  const by = { no: (why: string) => void no.push(why) };
  const t = bench(chain, { upscale: { writes } });
  t.box.write = false;
  await t.runner.start("all", true, by);
  assert.deepEqual([t.wrote, t.ran, t.asked], [[["Upscale: puts 2 of one to come"]], [], []], "nothing runs on a no, and nothing is spent");
  assert.match(no.join(), /^The person said no to what it would write/);
  t.box.write = true;
  t.box.yes = false;
  await t.runner.start("all", true, by);
  assert.match(no[1], /did not agree to what it costs/);
  t.box.yes = true;
  await t.runner.start("all", true, by);
  await until(() => t.status("b3") === "done");
  assert.equal(no.length, 2);
  await t.runner.start(["b3"]);
  await until(() => t.store.takes("b3").length === 2);
  assert.equal(t.wrote.length, 3, "the person's own run is not asked about");
  await t.runner.start(["b3"], true, by);
  await until(() => t.store.takes("b3").length === 3);
  assert.deepEqual(t.wrote[3], ["Upscale: puts 2 of it"], "each run of the assistant's is");
});

test("what an assistant's run may write is what the person said yes to: changed meanwhile, it is not written", async () => {
  const writes: Worker["writes"] = ({ factor }) => ({ says: `puts ${factor}` });
  let go = () => {};
  const t = bench(chain, { upscale: { writes }, "text-to-image": { run: async (w) => { await new Promise<void>((r) => (go = r)); await w.keep({ outputs: { image: { type: "image", bytes: png(), ending: "png" } } }); } } });
  await t.runner.start("all", true, { no: () => {} });
  const before = t.runner.waitsToWrite();
  assert.deepEqual([...before.keys()], ["b3"]);
  const moved = applyOps(t.p, [{ op: "set", id: "b3", key: "factor", value: 4 }]);
  assert.notEqual(t.runner.waitsToWrite(moved).get("b3"), before.get("b3"));
  assert.equal(t.runner.waitsToWrite(applyOps(t.p, [{ op: "move", moves: [{ id: "b3", x: 5, y: 5 }] }])).get("b3"), before.get("b3"));
  t.change({ op: "set", id: "b3", key: "factor", value: 4 });
  await until(() => t.status("b2") === "running");
  go();
  await until(() => t.status("b3") === "failed");
  assert.match(t.told.join(), /changed after you agreed to what it writes/);
  assert.deepEqual(t.ran, []);
});

test("an assistant's choice in a run of the person's lets nothing be written before they say so", async () => {
  const writes: Worker["writes"] = () => ({ says: "puts it there" });
  const t = bench([add("b1", "text", { text: "a crate" }), add("b2", "text-to-image"), add("b3", "pick"), add("b4", "upscale"), wire("b1", "text", "b2", "prompt"), wire("b2", "image", "b3", "in"), wire("b3", "out", "b4", "image")], { upscale: { writes } });
  await t.runner.start("all");
  await until(() => t.status("b3") === "pick" && t.status("b2") === "done");
  const no: string[] = [];
  const by = { no: (why: string) => void no.push(why) };
  t.box.write = false;
  assert.equal(await t.runner.letOn("b3", by), false);
  assert.equal(no.length, 1);
  t.box.write = true;
  assert.equal(await t.runner.letOn("b3", by), true);
  assert.equal(await t.runner.letOn("b3", by), true);
  assert.equal(t.wrote.length, 2, "once it is a yes, it is not asked again for this run");
  t.change({ op: "take", id: "b3", take: "b2/t1", key: t.runner.see().get("b3")!.key });
  await until(() => t.status("b4") === "done");
  assert.deepEqual(t.ran, ["text-to-image", "upscale"]);
});
