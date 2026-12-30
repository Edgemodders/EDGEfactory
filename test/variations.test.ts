import { test } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { PNG } from "pngjs";
import { Op, applyOps } from "../src/core/ops";
import { newPipeline, outputType, wireProblem } from "../src/core/pipeline";
import { World } from "../src/core/state";
import { animateEffect, editImage, effectDesign, materialPicture } from "../src/run/images";
import { upscale } from "../src/run/local";
import { Runner } from "../src/run/runner";
import { Store } from "../src/run/store";

const add = (id: string, kind: string, settings = {}): Op => ({ op: "add", id, kind, x: 0, y: 0, settings });
const wire = (a: string, ap: string, b: string, bp: string): Op => ({ op: "connect", from: { block: a, port: ap }, to: { block: b, port: bp } });
const end = (block: string, port: string) => ({ block, port });
const until = async (done: () => boolean) => {
  for (let i = 0; i < 330 && !done(); i++) await new Promise((r) => setTimeout(r, 5));
  assert.ok(done(), "it did not come in 5 s");
};

async function bench(c: { after(f: () => void): void }, ops: Op[]) {
  const spot = new PNG({ width: 64, height: 64 });
  for (let i = 0; i < 64 * 64; i++) spot.data.set((i % 8) > 2 && (i % 8) < 6 && (i >> 6) % 8 > 2 && (i >> 6) % 8 < 6 ? [255, 200, 90, 255] : [0, 0, 0, 255], i * 4);
  const drawn = PNG.sync.write(spot);
  const bodies: string[] = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.setEncoding("latin1").on("data", (d) => (body += d)).on("end", () => {
      bodies.push(body);
      res.writeHead(200, { "Content-Type": "application/json" }).end(JSON.stringify({ data: [{ b64_json: drawn.toString("base64") }] }));
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  c.after(() => server.close());
  const base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "edgefactory-var-"));
  fs.writeFileSync(path.join(dir, "mine.png"), drawn);
  let p = applyOps(newPipeline("t"), ops);
  const store = new Store(path.join(dir, "t.factory"));
  const world: World = { takes: (b) => store.takes(b), hash: (t) => t, file: (f) => (fs.existsSync(path.join(dir, f)) ? { full: path.join(dir, f), stamp: "1" } : undefined) };
  const workers: Record<string, any> = { "edgefx-design": effectDesign(base), "edgefx-animate": animateEffect(base), "edgemat-material-picture": materialPicture(base), "edit-image": editImage(base), upscale };
  const told: string[] = [];
  const asked: number[] = [];
  const runner = new Runner({
    pipeline: () => p, world, store, worker: (k) => workers[k], allow: async () => true, key: async () => "k", changed: () => {}, atOnce: () => 2,
    agree: async (costs) => (asked.push(costs.reduce((n, x) => n + x.estimate.usd, 0)), true), failed: (e) => told.push(...e.map((x) => `${x.block}: ${x.why}`)),
    newest: async (id) => change({ op: "take", id }),
  });
  const change = (...o: Op[]) => {
    p = applyOps(p, o);
    runner.pipelineChanged();
  };
  const seen = (id: string) => runner.see().get(id)!;
  return { store, runner, bodies, told, asked, seen, change, pick: (id: string, take: string) => change({ op: "take", id, take, key: seen(id).key }), p: () => p };
}

test("a design moved in two ways, side by side: what is asked, one Pick among both, and a third asks again", async (c) => {
  const t = await bench(c, [
    add("b1", "text", { text: "a ring of lightning." }), add("b2", "edgefx-design"), wire("b1", "text", "b2", "words"),
    add("b3", "edgefx-animate", { motion: "it spins once" }), add("b4", "edgefx-animate"), wire("b2", "design", "b3", "design"), wire("b2", "design", "b4", "design"),
    add("b5", "pick"), wire("b3", "sheet", "b5", "in"), wire("b4", "sheet", "b5", "in"), add("b6", "upscale"), wire("b5", "out", "b6", "image"),
  ]);
  assert.equal(outputType(t.p(), end("b5", "out")), "sheet");
  // One of two cannot run: it says why, and the other is there to be picked.
  await t.runner.start("all");
  await until(() => t.seen("b5").status === "pick" && t.runner.progress(t.runner.see())?.picking === true);
  assert.deepEqual(t.told, ["b4: It does not say how to move. Write that in the block"]);
  assert.equal(t.asked[0].toFixed(2), "0.16", "a small picture and a large one");
  assert.match(t.bodies[0], /Game particle texture: a ring of lightning\. It is centred/);
  assert.match(t.bodies[0], /"size":"1024x1024"/);
  assert.match(t.bodies[1], /This is how it moves, from the first cell to the last: it spins once\./);
  assert.match(t.bodies[1], /2048x2048/);
  const design = t.seen("b2").outputs.design;
  assert.deepEqual([design.type, path.basename(design.file!)], ["design", "t1-design.1x1.png"]);
  assert.equal(PNG.sync.read(fs.readFileSync(design.file!)).data[3], 0, "clear where it was black");
  const from = t.bodies[1].indexOf("\x89PNG");
  const sent = PNG.sync.read(Buffer.from(t.bodies[1].slice(from, t.bodies[1].indexOf("IEND", from) + 8), "latin1"));
  assert.ok(sent.data.every((v, i) => i % 4 !== 3 || v === 255), "sent on black");
  t.pick("b5", "b3/t1");
  await until(() => t.seen("b6").status === "done" && !t.runner.busy);
  assert.deepEqual(t.store.takes("b6")[0].inputs, { image: ["b3/t1"] });

  // The other one put right is another to choose from, so the Pick asks again, and what is after it waits.
  t.change({ op: "set", id: "b4", key: "motion", value: "it closes on itself" });
  assert.equal(t.seen("b5").status, "pick");
  await t.runner.start("all");
  await until(() => t.seen("b4").status === "done" && t.runner.progress(t.runner.see())?.picking === true);
  assert.equal(t.seen("b5").status, "pick");
  assert.equal(t.store.takes("b6").length, 1);
  assert.deepEqual(t.seen("b5").takes.map((x) => `${x.block}/${x.id}`), ["b3/t1", "b4/t1"], "takes of the same number are told apart");
  t.pick("b5", "b4/t1");
  await until(() => t.seen("b6").status === "done" && !t.runner.busy);
  assert.deepEqual(t.store.takes("b6")[1].inputs, { image: ["b4/t1"] });
  // From one of them on, the Pick asks again, though the other is not made again.
  await t.runner.start([...t.runner.onward(["b3"])]);
  await until(() => t.seen("b5").status === "pick" && t.store.takes("b3").length === 2 && t.runner.progress(t.runner.see())?.picking === true);
  assert.equal(t.store.takes("b4").length, 1);
});

test("a design changed or made larger is still one; a Pick among files and results; what fits where", async (c) => {
  const t = await bench(c, [
    add("b1", "text", { text: "a spark" }), add("b2", "edgefx-design"), wire("b1", "text", "b2", "words"), add("b3", "text", { text: "thinner" }),
    add("b4", "edit-image"), wire("b2", "design", "b4", "image"), wire("b3", "text", "b4", "edit"), add("b5", "upscale"), wire("b4", "image", "b5", "image"),
    add("b6", "image-file", { file: "mine.png" }), add("b7", "pick"), wire("b5", "image", "b7", "in"), wire("b6", "image", "b7", "in"), add("b8", "upscale"), wire("b7", "out", "b8", "image"),
    add("b9", "edgefx-animate"), add("b10", "edgefx-effect"),
  ]);
  assert.equal(outputType(t.p(), end("b7", "out")), "image", "a design and a picture are pictures");
  await t.runner.start(["b8"]);
  await until(() => t.runner.progress(t.runner.see())?.picking === true);
  assert.match(t.bodies[1], /particle texture\. Change it: thinner\./);
  for (const [id, port] of [["b4", "image"], ["b5", "image"]]) assert.match(path.basename(t.seen(id).outputs[port].file!), /1x1\.png$/);
  t.pick("b7", "b6/t0");
  await until(() => t.seen("b8").status === "done" && !t.runner.busy);
  assert.equal(t.store.takes("b8")[0].outputs.image.type, "image");
  assert.match(wireProblem(t.p(), end("b1", "text"), end("b9", "design"))!, /Effect design block between them, and write the motion in the block/);
  assert.equal(wireProblem(t.p(), end("b2", "design"), end("b10", "picture")), undefined, "a design can be an effect as it is");
});

test("a material picture asks for a flat picture that repeats, as near as it is told", async (c) => {
  const t = await bench(c, [
    add("b1", "text", { text: " rusty steel plate " }), add("b2", "edgemat-material-picture", { detail: "fine" }), wire("b1", "text", "b2", "words"),
  ]);
  await t.runner.start("all");
  await until(() => !t.runner.busy);
  assert.deepEqual([t.told, t.seen("b2").outputs.image.type, t.bodies.length], [[], "image", 1]);
  assert.match(t.bodies[0], /A seamless, tileable texture of rusty steel plate, seen straight on.*no shadows.*about 30 cm away/);
  assert.match(t.bodies[0], /"size":"1024x1024"/);
});
