// Project: Pack (run/pack.ts, run/trees.ts) with a stand-in for REDcode's pack: which projects go in and in what order,
// that it is packed again only when one of them changes, and the block's two actions.
import { test } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { BLOCK_KINDS, actionsOf, blockKind } from "../src/core/blocks";
import { Op, applyOps } from "../src/core/ops";
import { newPipeline } from "../src/core/pipeline";
import { World } from "../src/core/state";
import { packProjects } from "../src/run/pack";
import { Runner } from "../src/run/runner";
import { Store } from "../src/run/store";
import { Trees } from "../src/run/trees";

const add = (id: string, kind: string, settings = {}): Op => ({ op: "add", id, kind, x: 0, y: 0, settings });
const wire = (a: string, ap: string, b: string, bp: string): Op => ({ op: "connect", from: { block: a, port: ap }, to: { block: b, port: bp } });

async function bench(c: { after(f: () => void): void }, ops: Op[]) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "edgefactory-pack-"));
  c.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 }));
  const put = (file: string, text = file) => (fs.mkdirSync(path.dirname(path.join(dir, file)), { recursive: true }), fs.writeFileSync(path.join(dir, file), text));
  for (const p of ["A", "B", "C"]) put(`${p}/source/archive/${p.toLowerCase()}.mesh`);
  const redcode = { asked: [] as { project: string; add: string[] }[], fails: "", open: undefined as string | undefined, empty: false, during: async () => {} };
  let p = applyOps(newPipeline("t"), ops);
  const told: string[] = [];
  const at = (x: string) => path.relative(dir, x);
  const open = () => {
    const store = new Store(path.join(dir, "t.factory"));
    const trees = new Trees(() => {});
    const world: World = { takes: (b) => store.takes(b), hash: (t) => t, project: (f) => trees.stamp(f), file: (f) => (fs.existsSync(path.resolve(dir, f)) ? { full: path.resolve(dir, f), stamp: "folder" } : undefined) };
    const pack = packProjects({
      stamp: (f) => trees.look(f),
      open: async () => redcode.open && path.join(dir, redcode.open),
      async pack({ project, add, into }) {
        assert.ok(!fs.existsSync(into));
        redcode.asked.push({ project: at(project), add: add.map(at) });
        fs.mkdirSync(into, { recursive: true });
        await redcode.during();
        if (redcode.fails) throw new Error(redcode.fails);
        if (redcode.empty) return { packedDir: into, archiveFiles: 0 };
        const archive = path.join(into, "archive", "pc", "mod", `${path.basename(project).toLowerCase()}_mod.archive`);
        fs.mkdirSync(path.dirname(archive), { recursive: true });
        fs.writeFileSync(archive, "an archive");
        fs.writeFileSync(`${archive}.xl`, "beside it");
        return { packedDir: into, archive, archiveFiles: 1 + add.length, shared: add.length ? [{ path: "base\\x.mesh", projects: ["a_mod", "b_mod"] }] : [], warnings: ["A capital in base\\X.mesh"] };
      },
    });
    const runner = new Runner({ pipeline: () => p, world, store, worker: (k) => ({ "project-pack": pack })[k], allow: async () => true, key: async () => "", atOnce: () => 1, changed: () => {}, agree: async () => true, failed: (e) => told.push(...e.map((x) => x.why)), newest: async () => {} });
    const run = async (what: string[] | "all") => {
      await trees.refresh();
      await runner.start(what);
      for (let i = 0; i < 1000 && runner.busy; i++) await new Promise((r) => setTimeout(r, 2));
    };
    return { store, trees, runner, run, seen: (id: string) => runner.see().get(id)! };
  };
  const first = open();
  const mod = (id: string) => JSON.parse(fs.readFileSync(first.store.takes(id).at(-1)!.outputs.mod.file!, "utf8"));
  return { dir, put, redcode, told, open, mod, at, ...first, change: (...o: Op[]) => { p = applyOps(p, o); first.runner.pipelineChanged(); } };
}

test("a project packs into the results, and says what is in it", async (c) => {
  const t = await bench(c, [add("a", "project-pack", { folder: "A" })]);
  await t.run("all");
  assert.deepEqual([t.told, t.redcode.asked], [[], [{ project: "A", add: [] }]]);
  assert.equal(t.store.takes("a")[0].note, "a_mod: an archive with 1 file and 1 more file, from A.\nA capital in base\\X.mesh.");
  const { name, folder, archive, projects } = t.mod("a");
  assert.deepEqual([name, projects.map(t.at)], ["a_mod", ["A"]]);
  assert.ok(fs.existsSync(path.join(path.dirname(t.store.takes("a")[0].outputs.mod.file!), folder, archive)));
  assert.deepEqual(fs.readdirSync(path.join(t.dir, "A")), ["source"], "nothing is written into the project");
});

test("several projects into one mod: in the order of the wires, each once, the block's own last", async (c) => {
  const t = await bench(c, [
    add("a", "project-pack", { folder: "A" }), add("b", "project", { folder: "B" }), add("again", "project", { folder: "A" }), add("m", "project-pack", { folder: "C" }),
    wire("b", "project", "m", "in"), wire("a", "mod", "m", "in"),
  ]);
  await t.run("all");
  assert.deepEqual(t.redcode.asked.at(-1), { project: "C", add: ["B", "A"] });
  assert.match(t.store.takes("m")[0].note!, /from B, A and C\.\nIn more than one project: base\\x\.mesh \(b_mod's is used\)\./);
  t.change({ op: "order", to: { block: "m", port: "in" }, from: [{ block: "a", port: "mod" }, { block: "b", port: "project" }] });
  assert.equal(t.seen("m").status, "stale", "another order is another mod");
  t.change({ op: "set", id: "m", key: "folder" });
  await t.run("all");
  assert.deepEqual(t.redcode.asked.at(-1), { project: "B", add: ["A"] }, "with no folder of its own, the last one names it");
  t.change(add("top", "project-pack", { folder: "C" }), wire("m", "mod", "top", "in"), wire("again", "project", "top", "in"));
  await t.run("all");
  assert.deepEqual(t.redcode.asked.at(-1), { project: "C", add: ["B", "A"] }, "a mod of several brings them all, and one that comes twice counts where it comes last");
});

test("only what changed is packed again, also after a restart", async (c) => {
  const t = await bench(c, [add("a", "project-pack", { folder: "A" }), add("b", "project-pack", { folder: "B" }), add("m", "project-pack", { folder: "C" }), wire("a", "mod", "m", "in"), wire("b", "mod", "m", "in")]);
  await t.run("all");
  assert.equal(t.redcode.asked.length, 3);
  await t.run("all");
  t.put("A/source/raw/a.glb");
  await t.trees.refresh();
  await t.run("all");
  assert.equal(t.redcode.asked.length, 3, "nothing changed that is packed");
  t.put("A/source/resources/a.archive.xl");
  await t.trees.refresh();
  assert.deepEqual(["a", "b", "m"].map((x) => t.seen(x).status), ["stale", "done", "stale"]);
  await t.run("all");
  assert.deepEqual(t.redcode.asked.slice(3).map((x) => x.project), ["A", "C"]);
  assert.deepEqual([t.store.takes("a").map((x) => x.id), fs.readdirSync(path.join(t.dir, "t.factory", "a")).sort()], [["t2"], ["t2-files", "t2.json"]], "the one before went");
  const later = t.open();
  later.seen("m");
  await later.run("all");
  assert.equal(later.seen("m").status, "done");
  t.put("B/source/archive/b.mesh", "another");
  await later.run("all");
  assert.deepEqual(t.redcode.asked.slice(5).map((x) => x.project), ["B", "C"]);
});

test("the project open in REDcode is packed when none is given; what is wrong is said", async (c) => {
  const t = await bench(c, [add("a", "project-pack")]);
  await t.run("all");
  t.redcode.open = "B";
  await t.run("all");
  assert.equal(t.redcode.asked.at(-1)!.project, "B");
  t.change({ op: "set", id: "a", key: "folder", value: "Gone" });
  await t.run("all");
  t.change({ op: "set", id: "a", key: "folder", value: "A" });
  t.redcode.fails = "A is in use";
  await t.run("all");
  t.redcode.fails = "";
  t.redcode.empty = true;
  await t.run("all");
  assert.match(t.told[0], /There is no project to pack/);
  assert.match(t.told[1], /"Gone" is not there/);
  assert.equal(t.told[2], "A is in use");
  assert.match(t.told[3], /There is nothing to pack in A/);
  assert.deepEqual(t.store.takes("a").map((x) => x.id.length > 0), [true], "the last good one stays");
});

test("a pack that is stopped leaves no files", async (c) => {
  const t = await bench(c, [add("a", "project-pack", { folder: "A" })]);
  let go = () => {};
  t.redcode.during = () => new Promise((r) => (go = r));
  await t.runner.start("all");
  for (let i = 0; i < 1000 && !t.redcode.asked.length; i++) await new Promise((r) => setTimeout(r, 2));
  t.runner.stop();
  go();
  for (let i = 0; i < 1000 && t.runner.busy; i++) await new Promise((r) => setTimeout(r, 2));
  assert.deepEqual([t.store.takes("a").length, fs.readdirSync(path.join(t.dir, "t.factory", "a", "t1-files"))], [0, []]);
});

test("Project's action: its ports follow, and only the wires that no longer fit go", () => {
  assert.deepEqual(actionsOf(blockKind("project")!).map((k) => k.kind), ["project", "project-pack"]);
  assert.deepEqual(actionsOf(blockKind("text")!), []);
  for (const k of BLOCK_KINDS) if (k.family) assert.ok(k.action, k.kind);
  let p = applyOps(newPipeline("t"), [add("a", "project", { folder: "A" }), add("m", "project-pack", { folder: "C" }), add("b", "project", { folder: "B" }), add("g", "add-to-project"), wire("a", "project", "m", "in"), wire("b", "project", "m", "in"), wire("a", "project", "g", "project")]);
  p = applyOps(p, [{ op: "become", id: "a", kind: "project-pack" }]);
  assert.deepEqual([p.blocks[0].kind, p.blocks[0].settings, p.wires.map((w) => w.from.block)], ["project-pack", { folder: "A" }, ["b"]]);
  p = applyOps(p, [wire("a", "mod", "m", "in"), { op: "become", id: "m", kind: "project" }]);
  assert.deepEqual([p.blocks[1].settings, p.wires], [{ folder: "C" }, []]);
  assert.throws(() => applyOps(p, [{ op: "become", id: "g", kind: "project" }]), /cannot be made/);
});
