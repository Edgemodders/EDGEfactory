// Image to 3D (run/tripo.ts) with a stand-in for Tripo: what is asked for, what it costs, and that a model paid for is
// never paid for twice.
import { test } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { PNG } from "pngjs";
import { Op, applyOps } from "../src/core/ops";
import { newPipeline } from "../src/core/pipeline";
import { World } from "../src/core/state";
import { Estimate, Runner } from "../src/run/runner";
import { Store } from "../src/run/store";
import { imageTo3D, tripoCreditsLeft } from "../src/run/tripo";

/** Four quarters, each of a colour of its own: front, left, back, right. */
const REDS = [10, 80, 150, 220];
const views = (): Buffer => {
  const p = new PNG({ width: 64, height: 64 });
  for (let i = 0; i < 64 * 64; i++) p.data.set([REDS[(i % 64 >= 32 ? 1 : 0) + (i >= 64 * 32 ? 2 : 0)], 0, 0, 255], i * 4);
  return PNG.sync.write(p);
};
const until = async (done: () => boolean) => {
  for (let i = 0; i < 1000 && !done(); i++) await new Promise((r) => setTimeout(r, 5));
  assert.ok(done(), "it did not come in 5 s");
};

async function bench(c: { after(f: () => void): void }, settings: Record<string, unknown> = {}) {
  const tripo = { credits: 500, status: "success", refuse: "", model: "glTF and the rest", plan: "paid" as "paid" | "free" | undefined, calls: [] as string[], bodies: [] as any[], sent: [] as number[], keys: new Set<string>() };
  let base = "";
  let made = 0;
  const server = http.createServer((req, res) => {
    const parts: Buffer[] = [];
    req.on("data", (d) => parts.push(d)).on("end", () => {
      const [url, body] = [req.url!, Buffer.concat(parts)];
      const json = (data: unknown, status = 200) => res.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(data));
      if (url.startsWith("/v3/")) tripo.keys.add(String(req.headers.authorization));
      if (url === "/v3/account/balance") return json({ code: 0, data: { balance: tripo.credits, frozen: 0 } });
      if (url === "/v3/files/presign") return json({ code: 0, data: { presigned_url: `${base}/put`, file_token: `file${tripo.sent.length}` } });
      if (url === "/put") return tripo.sent.push(PNG.sync.read(body).data[0]), res.writeHead(200).end();
      if (req.method === "POST") {
        tripo.calls.push(url);
        tripo.bodies.push(JSON.parse(body.toString()));
        if (tripo.refuse) return json({ code: 2010, message: tripo.refuse }, 403);
        return json({ code: 0, data: { task_id: `task${++made}` } });
      }
      if (url.startsWith("/v3/tasks/")) {
        const id = url.split("/").pop();
        return json({ code: 0, data: { task_id: id, status: tripo.status, progress: 40, ...(tripo.status === "success" ? { credits_consumed: 30, output: { model_url: `${base}/${id}.glb`, rendered_image_url: `${base}/${id}.png` } } : {}) } });
      }
      if (url.endsWith(".glb")) return tripo.calls.push(url), res.writeHead(tripo.model ? 200 : 500).end(tripo.model);
      return res.writeHead(200).end(views());
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  c.after(() => (server.closeAllConnections(), server.close()));
  base = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "edgefactory-tripo-"));
  c.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  process.env.EDGEFAB_DATA = path.join(dir, "edgefab");
  fs.writeFileSync(path.join(dir, "views.png"), views());
  const add = (id: string, kind: string, settings = {}): Op => ({ op: "add", id, kind, x: 0, y: 0, settings });
  const wire = (a: string, ap: string, b: string, bp: string): Op => ({ op: "connect", from: { block: a, port: ap }, to: { block: b, port: bp } });
  let p = applyOps(newPipeline("t"), [add("b0", "image-file", { file: "views.png" }), add("b1", "image-to-views"), wire("b0", "image", "b1", "image"), add("b2", "image-to-3d", settings), wire("b1", "views", "b2", "image")]);
  const asked: Estimate[][] = [];
  const told: string[] = [];
  const box = { yes: true };
  /** The pipeline as an editor opens it: its results read from the disk. */
  const open = () => {
    const store = new Store(path.join(dir, "t.factory"));
    const world: World = { takes: (b) => store.takes(b), hash: (t) => t, file: (f) => ({ full: path.join(dir, f), stamp: "1" }) };
    const four = { run: async ({ keep }: any) => keep({ outputs: { views: { type: "views", bytes: views(), ending: "png" } } }) };
    const workers: Record<string, any> = { "image-to-3d": imageTo3D(() => tripo.plan, base), "image-to-views": four };
    const says: string[] = [];
    const runner: Runner = new Runner({
      pipeline: () => p, world, store, worker: (k) => workers[k], allow: async () => true, key: async () => "k", atOnce: () => 2,
      changed: () => { const s = runner?.see().get("b2")?.says; if (s && says.at(-1) !== s) says.push(s); },
      agree: async (costs) => (asked.push(costs.map((x) => x.estimate)), box.yes), failed: (e) => told.push(...e.map((x) => x.why)), newest: async () => {},
    });
    const run = async () => { await runner.start(["b2"]); await until(() => !runner.busy); };
    return { store, runner, says, run, seen: () => runner.see().get("b2")!, takes: () => store.takes("b2") };
  };
  const first = open();
  await first.runner.start(["b1"]);
  await until(() => !first.runner.busy);
  return { tripo, asked, told, box, dir, base, open, ...first, change: (...o: Op[]) => { p = applyOps(p, o); first.runner.pipelineChanged(); } };
}
const begun = (dir: string) => fs.existsSync(path.join(dir, "t.factory", "b2", "begun.json"));

test("a model in parts: the four sides, the shape, its texture, and what is kept", async (c) => {
  const t = await bench(c);
  await t.run();
  assert.deepEqual(t.told, []);
  assert.deepEqual(t.asked.at(-1)!.map((e) => [e.service, e.calls, e.credits, e.usd, e.makes]), [["tripo", 1, 60, 0, "1 model"]]);
  assert.deepEqual(t.tripo.sent, REDS, "each side is its own quarter, in Tripo's order");
  assert.deepEqual([...t.tripo.keys], ["Bearer k"]);
  const [shape, texture] = t.tripo.bodies;
  assert.deepEqual(t.tripo.calls, ["/v3/generation/multiview-to-model", "/v3/models/texture", "/task2.glb"]);
  assert.deepEqual([shape.inputs.map((x: object) => Object.keys(x)[0]), shape.generate_parts, shape.face_limit, shape.geometry_quality], [["front", "left", "back", "right"], true, 20000, undefined]);
  assert.deepEqual([texture.input, texture.texture_quality], ["task1", "detailed"]);
  const [take] = t.takes();
  assert.deepEqual([take.service, take.credits, take.plan, take.outputs.model.type], ["tripo", 60, "paid", "model"]);
  assert.equal(fs.readFileSync(take.outputs.model.file!, "latin1"), "glTF and the rest");
  assert.ok(fs.existsSync(take.outputs.model.picture!));
  assert.ok(t.says.some((s) => /four sides/.test(s)) && t.says.includes("Fetching it"), t.says.join());
  assert.equal(t.seen().status, "done");
  assert.ok(!begun(t.dir), "nothing is left to fetch");
  const again = t.open().takes()[0];
  assert.deepEqual([again.credits, again.plan, again.outputs.model.picture], [60, "paid", take.outputs.model.picture], "it is read back as it was");
  assert.equal(await tripoCreditsLeft("k", t.base), 500);
});

test("what each choice costs, and a no spends nothing", async (c) => {
  const t = await bench(c, { detail: "high" });
  t.box.yes = false;
  const cost = async (settings: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(settings)) t.change({ op: "set", id: "b2", key, value } as Op);
    await t.run();
    return t.asked.at(-1)![0].credits;
  };
  assert.deepEqual([await cost({}), await cost({ parts: false }), await cost({ detail: "standard" })], [80, 60, 40]);
  assert.deepEqual([t.tripo.calls, t.tripo.sent], [[], []]);
  t.box.yes = true;
  await t.run();
  assert.deepEqual(t.tripo.calls, ["/v3/generation/multiview-to-model", "/task1.glb"], "in one piece it is one call");
  assert.deepEqual([t.tripo.bodies[0].texture, t.tripo.bodies[0].generate_parts], [true, undefined]);
});

test("one that was stopped is fetched by the next run, after the editor was closed too, and not paid for again", async (c) => {
  const t = await bench(c);
  t.tripo.status = "running";
  await t.runner.start(["b2"]);
  await until(() => t.says.some((s) => /Making the shape: 40%/.test(s)));
  t.runner.stop();
  await until(() => !t.runner.busy);
  assert.ok(begun(t.dir) && t.seen().begun && t.seen().status !== "done");
  t.tripo.status = "success";
  t.tripo.plan = "free";
  const later = t.open();
  assert.ok(later.seen().begun);
  await later.run();
  assert.deepEqual(t.asked.at(-1)!.map((e) => [e.credits, e.makes]), [[20, "the texture of the model already begun"]]);
  assert.deepEqual(t.tripo.calls, ["/v3/generation/multiview-to-model", "/v3/models/texture", "/task2.glb"]);
  assert.equal(later.takes()[0].plan, "paid", "the plan is the one it was begun on");
  assert.ok(!begun(t.dir) && !later.seen().begun);
});

test("a model that could not be fetched is fetched later with no question; other settings begin a new one", async (c) => {
  const t = await bench(c);
  t.tripo.model = "";
  await t.run();
  assert.match(t.told[0], /could not be fetched.*costs nothing new/);
  t.tripo.model = "glTF";
  const questions = t.asked.length;
  await t.run();
  assert.equal(t.asked.length, questions, "it costs nothing, so nothing is asked");
  assert.equal(t.tripo.calls.filter((u) => /generation|models/.test(u)).length, 2);
  assert.equal(t.takes().length, 1);
  // Run again when it is done: a new model, at the full price.
  await t.run();
  assert.equal(t.asked.at(-1)![0].credits, 60);
  assert.equal(t.takes().length, 2);
});

test("a task Tripo gave up on is forgotten, and a refusal is said in its words", async (c) => {
  const t = await bench(c);
  t.tripo.status = "failed";
  await t.run();
  assert.match(t.told[0], /Tripo could not finish it: .*failed/);
  assert.ok(!begun(t.dir) && !t.seen().begun);
  t.tripo.status = "success";
  t.tripo.refuse = "You have no credits";
  await t.run();
  assert.match(t.told[1], /no credits/);
  assert.ok(!begun(t.dir));
  assert.equal(t.takes().length, 0);
});
