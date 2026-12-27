import { test } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { PNG } from "pngjs";
import { Op, applyOps } from "../src/core/ops";
import { newPipeline, outputType } from "../src/core/pipeline";
import { runOn } from "../src/core/runOn";
import { World } from "../src/core/state";
import { waitsFor } from "../src/core/waits";
import { textToImage } from "../src/run/images";
import { judge } from "../src/run/judge";
import { Estimate, Runner } from "../src/run/runner";
import { Store } from "../src/run/store";
import { yesNo } from "../src/run/yesno";

const add = (id: string, kind: string, settings = {}): Op => ({ op: "add", id, kind, x: 0, y: 0, settings });
const wire = (a: string, ap: string, b: string, bp: string): Op => ({ op: "connect", from: { block: a, port: ap }, to: { block: b, port: bp } });
const flat = (size: number, red: number): Buffer => {
  const p = new PNG({ width: size, height: size });
  for (let i = 0; i < p.data.length; i += 4) p.data.set([red, 0, 0, 255], i);
  return PNG.sync.write(p);
};
const until = async (done: () => boolean) => {
  for (let i = 0; i < 400 && !done(); i++) await new Promise((r) => setTimeout(r, 5));
  assert.ok(done(), "it did not come in 2 s");
};

async function bench(c: { after(f: () => void): void }, ops: Op[]) {
  const says = { answer: "yes", why: "It has four wheels.", choice: 1 };
  const calls: { url: string; body: any }[] = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d)).on("end", () => {
      const url = req.url!;
      calls.push({ url, body: body.startsWith("{") ? JSON.parse(body) : {} });
      const answer = url.startsWith("/v1/images") ? { data: [{ b64_json: flat(16, calls.length * 20).toString("base64") }] }
        : { status: "completed", model: "m", output: [{ type: "message", content: [{ type: "output_text", text: JSON.stringify(says) }] }], usage: { input_tokens: 3000, output_tokens: 400 } };
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify(answer));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  c.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "edgefactory-yesno-"));
  c.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  for (const [name, red] of [["one.png", 10], ["two.png", 200]] as const) fs.writeFileSync(path.join(dir, name), flat(40, red));
  let p = applyOps(newPipeline("t"), ops);
  const store = new Store(path.join(dir, "t.factory"));
  const world: World = { takes: (b) => store.takes(b), hash: (t) => t, file: (f) => (fs.existsSync(path.join(dir, f)) ? { full: path.join(dir, f), stamp: String(fs.statSync(path.join(dir, f)).size) } : undefined) };
  /** What each stand-in for a block on this PC was given, by the block. */
  const given: Record<string, string[]> = {};
  const local = { run: async ({ block, inputs, keep }: any) => {
    given[block] = Object.values(inputs).flat().map((v: any) => v.text ?? path.basename(v.file));
    await keep({ outputs: { image: { type: "image", bytes: flat(8, 1), ext: "png" } } });
  } };
  const workers: Record<string, any> = { "yes-or-no": yesNo(base), judge: judge(base), "text-to-image": textToImage(base), upscale: local };
  const told: string[] = [];
  const asked: Estimate[][] = [];
  const runner = new Runner({
    pipeline: () => p, world, store, worker: (k) => workers[k], allow: async () => true, key: async () => "k", changed: () => {}, atOnce: () => 2,
    agree: async (costs) => (asked.push(costs.map((x) => x.estimate)), true), failed: (e) => told.push(...e.map((x) => `${x.block}: ${x.why}`)),
    newest: async (id) => change({ op: "take", id }),
  });
  const change = (...o: Op[]) => {
    p = applyOps(p, o);
    runner.pipelineChanged();
  };
  const seen = (id: string) => runner.see().get(id)!;
  const run = async (what: string[] | "all" = "all") => {
    await runner.start(what);
    await until(() => !runner.busy || !!runner.progress(runner.see())?.picking); // over, or it waits for an answer
  };
  const how = () => Object.fromEntries([...runner.see()].map(([id, s]) => [id, s.status]));
  return { says, calls, told, asked, given, seen, how, change, run, runner, store, p: () => p };
}

/** A picture, the question, Upscale on each way, and a Pick where they meet with one more Upscale after it. */
const FORK = [
  add("b1", "image-file", { file: "one.png" }), add("b2", "yes-or-no", { prompt: "Is there a car?" }), wire("b1", "image", "b2", "in"),
  add("b3", "upscale"), wire("b2", "yes", "b3", "image"), add("b4", "upscale"), wire("b2", "no", "b4", "image"),
];
const MEET = [add("b5", "pick"), wire("b3", "image", "b5", "in"), wire("b4", "image", "b5", "in"), add("b6", "upscale"), wire("b5", "out", "b6", "image")];

test("what came in goes on through the answer's way, the other way is skipped, and where they meet the flow goes on", async (c) => {
  const t = await bench(c, [...FORK, ...MEET]);
  assert.deepEqual(["yes", "no"].map((port) => outputType(t.p(), { block: "b2", port })), ["image", "image"]);
  await t.run();
  assert.deepEqual(t.told, []);
  assert.deepEqual(t.how(), { b1: "done", b2: "done", b3: "done", b4: "skipped", b5: "done", b6: "done" });
  assert.deepEqual([t.given.b3, t.given.b4], [["one.png"], undefined]);
  assert.deepEqual(t.seen("b4").skipped, { by: "b2", said: "yes" });
  const [{ body }] = t.calls;
  assert.deepEqual(body.input[0].content.map((x: any) => x.text ?? x.type), ["Image 1:", "input_image", "The question: Is there a car?"]);
  assert.deepEqual(body.text.format.schema.properties.answer.enum, ["yes", "no", "not sure"]);
  assert.deepEqual([t.asked.length, t.asked[0].length, t.asked[0][0].calls, t.asked[0][0].judges], [1, 1, 1, 1]);
  assert.equal(t.runner.progress(t.runner.see()), undefined, "nothing is left to do");

  // The person says No: the other way opens, and what was made on Yes is kept for when it is taken again.
  const { key } = t.seen("b2");
  t.change({ op: "take", id: "b2", take: "no", key });
  assert.deepEqual([t.how().b2, t.how().b3, t.how().b4], ["done", "skipped", "idle"]);
  assert.deepEqual([t.seen("b2").asked!.byHand, t.seen("b2").asked!.model], [true, "yes"]);
  await t.run();
  assert.deepEqual([t.how().b4, t.how().b6, t.given.b4, t.calls.length], ["done", "done", ["one.png"], 1]);
  t.change({ op: "take", id: "b2" });
  assert.deepEqual([t.how().b3, t.how().b4], ["done", "skipped"]);

  // Another picture: the answer was for the one before, so it is asked again.
  t.says.answer = "no";
  t.change({ op: "set", id: "b1", key: "file", value: "two.png" });
  assert.deepEqual([t.how().b2, t.seen("b2").asked!.old, t.how().b3], ["stale", true, "stale"]);
  await t.run();
  assert.deepEqual([t.calls.length, t.how().b3, t.how().b4, t.given.b4], [2, "skipped", "done", ["two.png"]]);
});

test("not sure: the run waits for the person, and their answer takes it on without asking the model again", async (c) => {
  const t = await bench(c, FORK);
  t.says.answer = "not sure";
  await t.run();
  assert.deepEqual(t.how(), { b1: "done", b2: "pick", b3: "waiting", b4: "waiting" });
  assert.deepEqual(waitsFor(t.p(), "b3", t.runner.see()), { block: "b2", choice: true });
  assert.deepEqual(t.runner.progress(t.runner.see()), { done: 0, total: 3, going: false, picking: true });
  t.change({ op: "take", id: "b2", take: "yes", key: t.seen("b2").key });
  await until(() => t.how().b3 === "done");
  assert.deepEqual([t.how().b4, t.calls.length, t.runner.progress(t.runner.see())], ["skipped", 1, undefined]);

  // Not answered, and all of it run again later: it still waits, and nothing is paid twice.
  t.change({ op: "take", id: "b2" });
  t.runner.stop();
  assert.equal(t.how().b2, "pick");
  await t.run();
  assert.deepEqual([t.how().b3 === "done", t.how().b2, t.how().b4, t.calls.length], [false, "pick", "waiting", 1]);
  // Named, the model is asked again, and what waits goes on.
  t.says.answer = "no";
  await t.run(["b2"]);
  await until(() => t.how().b4 === "done");
  assert.deepEqual([t.calls.length, t.how().b2, t.how().b3], [2, "done", "skipped"]);
});

test("a question changed while it waits is not asked again by itself", async (c) => {
  const t = await bench(c, FORK);
  t.says.answer = "not sure";
  await t.run();
  t.change({ op: "set", id: "b2", key: "prompt", value: "Is it red?" });
  assert.deepEqual([t.how().b2, t.how().b3, t.seen("b2").halted, t.calls.length, t.runner.busy], ["stale", "idle", true, 1, false]);
  t.says.answer = "yes";
  await t.runner.resume();
  await until(() => t.how().b3 === "done");
  assert.equal(t.calls.length, 2);
});

test("the question before a run counts what is after a Yes or No as the most it can be", async (c) => {
  const t = await bench(c, [
    add("b1", "text", { text: "a mug" }), add("b2", "yes-or-no", { prompt: "Is it a thing to drink from?" }), wire("b1", "text", "b2", "in"),
    add("b3", "text-to-image", { count: 2 }), wire("b2", "yes", "b3", "prompt"), add("b4", "text-to-image"), wire("b2", "no", "b4", "prompt"),
  ]);
  await t.run();
  assert.deepEqual(t.told, []);
  assert.deepEqual(t.asked[0].map((e) => [e.calls, !!e.maybe]), [[1, false], [2, true], [1, true]]);
  assert.equal(t.calls[0].body.input[0].content[0].text, "Text 1:\na mug");
  assert.deepEqual([t.calls.length, t.how().b3, t.how().b4, t.store.takes("b3").length], [3, "done", "skipped", 2], "the way not taken costs nothing");
  assert.equal(t.calls[1].body.prompt, "a mug", "what goes through is what came in");
  // The answer is there: what runs after it is no longer a maybe.
  await t.run(["b3"]);
  assert.deepEqual([t.asked[1].map((e) => [e.calls, !!e.maybe]), t.calls.length], [[[2, false]], 5]);
});

test("several go in together and come out together: in order into a block that takes many, and refused by one that takes one", async (c) => {
  const two = [
    add("b1", "image-file", { file: "one.png" }), add("b2", "image-file", { file: "two.png" }), add("b3", "yes-or-no", { prompt: "Do they match?" }),
    wire("b1", "image", "b3", "in"), wire("b2", "image", "b3", "in"),
  ];
  const t = await bench(c, [...two, add("b4", "text", { text: "both" }), add("b5", "text-to-image"), wire("b4", "text", "b5", "prompt"), wire("b3", "yes", "b5", "references"), add("b6", "judge", { prompt: "the redder" }), wire("b3", "yes", "b6", "in")]);
  await t.run();
  assert.deepEqual(t.told, []);
  assert.deepEqual(t.store.takes("b5")[0].inputs.references.map((x) => path.basename(x)), ["one.png", "two.png"], "both, in their order");
  assert.deepEqual(t.calls.flatMap((x) => (x.body.input ? [x.body.input[0].content.filter((y: any) => y.type === "input_image").length] : [])), [2, 2]);
  assert.deepEqual(t.asked[0].map((e) => e.judges), [2, undefined, 2]);
  assert.deepEqual([t.how().b6, path.basename(t.seen("b6").outputs.out.file!)], ["done", "one.png"]);

  const u = await bench(c, [...two, add("b4", "upscale"), wire("b3", "yes", "b4", "image")]);
  await u.run();
  assert.match(u.seen("b4").missing!, /takes one thing, and 2 come through Yes or No/);
});

test("one after another: a question on a way not taken is not asked", async (c) => {
  const t = await bench(c, [...FORK.slice(0, 3), add("b3", "yes-or-no", { prompt: "Is it red?" }), wire("b2", "yes", "b3", "in"), add("b4", "upscale"), wire("b3", "yes", "b4", "image")]);
  t.says.answer = "no";
  await t.run();
  assert.deepEqual([t.calls.length, t.how()], [1, { b1: "done", b2: "done", b3: "skipped", b4: "skipped" }]);
  assert.deepEqual(runOn(t.p(), "b2", Object.fromEntries(t.runner.see()), () => true), [], "nothing after it is left to run");
  t.says.answer = "yes";
  await t.run(["b2"]);
  assert.deepEqual([t.calls.length, t.how().b3], [2, "idle"], "the way is open again, and only what was named ran");
  await t.run();
  assert.deepEqual([t.calls.length, t.given.b4], [3, ["one.png"]]);
});

test("no question, an answer that is neither, and a failure", async (c) => {
  const t = await bench(c, FORK);
  t.says.answer = "maybe";
  await t.run();
  assert.match(t.told[0], /^b2: The model answered "maybe", not yes or no/);
  assert.deepEqual(t.how(), { b1: "done", b2: "failed", b3: "idle", b4: "idle" });
  t.change({ op: "set", id: "b2", key: "prompt", value: " " });
  await t.run();
  assert.match(t.told.at(-1)!, /It has no question/);
  assert.equal(t.calls.length, 1);
});
