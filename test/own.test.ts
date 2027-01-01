import { test } from "node:test";
import * as assert from "node:assert/strict";
import { ChildProcess, spawn } from "node:child_process";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { PNG } from "pngjs";
import { BlockFiles, codeHash } from "../src/blocks/files";
import { BLOCK_KINDS, GROUPS, MY_BLOCKS, blockKind } from "../src/core/blocks";
import { NO_LAYOUT, addGroup, groupOf, groupsOf, nameIn, nameProblem, place, readLayout, removeGroup, renameGroup, showOnly } from "../src/core/groups";
import { fillPrompt, newKind, readOwn } from "../src/core/own";
import { ownWorker } from "../src/run/own";
import { Work, Worker } from "../src/run/runner";
import { Made } from "../src/run/store";

const kind = (k: string) => BLOCK_KINDS.find((b) => b.kind === k)!;
const fresh = () => fs.mkdtempSync(path.join(os.tmpdir(), "edgefactory-blocks-"));
const NAMES = {
  title: "Name ideas", description: "Names for a prop.",
  inputs: [{ id: "prompt", title: "About", accepts: ["text"] }], outputs: [{ id: "names", title: "Names", type: "text" }],
  settings: { how: { type: "string", title: "How", enum: ["plain", "loud"], default: "plain" } },
};
const CODE = 'export default async ({ settings, inputs }) => ({ names: (settings.how === "loud" ? inputs.prompt.text.toUpperCase() : inputs.prompt.text) + " one" });';
const LOOK = { title: "Poster", description: "", inputs: [{ id: "about", title: "About", accepts: ["text"] }, { id: "like", title: "Like", accepts: ["image"], optional: true }], outputs: [{ id: "poster", title: "Poster", type: "image" }], settings: { era: { type: "string", title: "Era", default: "2077" } }, prompt: "A poster of {{about}}, {{era}}" };

test("a tool's name is not said again in its own group, and is in any other", () => {
  assert.deepEqual(BLOCK_KINDS.filter((k) => k.group.startsWith("EDGE")).map((k) => nameIn(k.group, k.title)), ["Make a prop", "Game materials", "Material picture", "New material", "Effect design", "Animate effect", "Effect picture", "Effect", "Change effect", "Play in the game"]);
  assert.equal(nameIn("Mine", kind("edgemat-new-material").title), "EDGEmat: New material");
  assert.equal(nameIn("Text", "Text to image"), "Text to image");
});

test("groups: made, filled from any group, renamed, hidden and removed, with every block somewhere", () => {
  const [a, b] = [kind("text"), kind("upscale")];
  let l = place(addGroup(NO_LAYOUT, " Mine "), [b, a], "Mine");
  const mine = () => groupsOf(l, BLOCK_KINDS).find((g) => g.own)!;
  assert.deepEqual(mine().kinds.map((k) => k.kind), ["upscale", "text"]);
  assert.equal(groupsOf(l, BLOCK_KINDS)[0].name, "Mine");
  assert.match(nameProblem(l, "mine")!, /already/);
  assert.match(nameProblem(l, "images")!, /already/);
  assert.equal(nameProblem(l, "MINE", "Mine"), undefined);
  l = renameGroup(l, "Mine", "Crates");
  assert.equal(groupOf(l, a), "Crates");
  l = showOnly(l, groupsOf(l, BLOCK_KINDS).map((g) => g.name), ["Crates", "Images"]);
  assert.deepEqual(groupsOf(l, BLOCK_KINDS).filter((g) => !g.hidden).map((g) => g.name), ["Crates", "Images"]);
  assert.deepEqual(readLayout(JSON.parse(JSON.stringify(l))), l);
  assert.equal(groupsOf(l, BLOCK_KINDS).flatMap((g) => g.kinds).length, BLOCK_KINDS.length);
  l = place(l, [a], a.group);
  assert.equal(groupOf(l, a), a.group);
  l = removeGroup(l, "Crates");
  assert.equal(groupOf(l, b), b.group);
  assert.deepEqual(groupsOf(NO_LAYOUT, BLOCK_KINDS).map((g) => g.name), GROUPS);
  assert.deepEqual(readLayout({ groups: ["Images", 3, "A", "A"], placed: { text: 4 }, hidden: "x" }), { groups: ["A"], hidden: [], placed: {} });
});

test("a definition is checked, and says everything that is wrong", () => {
  assert.ok(readOwn(NAMES).block);
  assert.ok(readOwn(LOOK).block);
  const wrong = readOwn({ title: "", inputs: [{ id: "A b", title: "x", accepts: ["text"] }], outputs: [{ id: "o", title: "O", type: "gameobject" }], settings: { s: { type: "string", title: "S", default: 3 } } });
  assert.equal(wrong.block, undefined);
  assert.equal(wrong.problems.length, 4, wrong.problems.join("\n"));
  assert.match(readOwn({ ...LOOK, prompt: "{{nothing}}" }).problems[0], /nothing/);
  assert.match(readOwn({ ...LOOK, outputs: NAMES.outputs }).problems[0], /one output, an image/);
  assert.equal(newKind("Name Ideas!", (k) => k === "own-name-ideas"), "own-name-ideas-2");
  assert.equal(fillPrompt("{{a}} in {{b}} {{constructor}}", { a: ["x", "y"] }, { b: 3 }), "x\ny in 3");
});

test("own blocks and what is changed about EDGEfactory's are kept in files", () => {
  const files = new BlockFiles(fresh());
  const k = files.create(NAMES, CODE, "# Names");
  files.load();
  assert.equal(k, "own-name-ideas");
  assert.deepEqual([blockKind(k)!.group, blockKind(k)!.own, blockKind(k)!.guide, files.page(k)], [MY_BLOCKS, true, true, "# Names"]);
  const version = blockKind(k)!.version;
  files.setAbout(k, { title: "Naming", description: "Other words" });
  files.load();
  assert.deepEqual([blockKind(k)!.title, blockKind(k)!.version], ["Naming", version]); // a new name puts nothing out of date
  for (let n = 1; n <= 22; n++) files.update(k, NAMES, CODE.replace("one", `n${n}`), "");
  files.load();
  assert.notEqual(blockKind(k)!.version, version);
  const earlier = fs.readdirSync(path.join(files.folder, k, "earlier")).map(Number).sort((a, b) => a - b);
  assert.deepEqual([earlier.length, earlier.at(-1)], [20, 22]);
  assert.throws(() => files.create(NAMES, undefined, ""), /one of the two/);
  assert.throws(() => files.create(NAMES, "const a = 1", ""), /export default/);
  assert.throws(() => files.setPage("../x", "y"), /no block/);

  files.setAbout("text", { title: "Words", description: kind("text").description });
  files.setPage("text", "How to use it");
  files.load();
  assert.deepEqual([blockKind("text")!.title, blockKind("text")!.guide], ["Words", true]);
  files.setAbout("text", kind("text"));
  assert.ok(!fs.existsSync(path.join(files.folder, "text", "block.json")));
  files.setAbout("text", { ...kind("text"), inline: false });
  files.load();
  assert.deepEqual([blockKind("text")!.inline, blockKind("note")!.inline], [false, true]);

  fs.writeFileSync(path.join(files.folder, k, "block.json"), "{");
  files.load();
  assert.equal(blockKind(k), undefined);
  assert.match(files.problems[0], /not valid JSON/);
});

/** Runs an own block once, and gives what it kept. */
async function once(raw: object, code: string | undefined, w: Partial<Work> = {}, pictures?: Worker, allowed = true): Promise<Made[]> {
  const files = new BlockFiles(fresh());
  const k = files.create(raw, code, "");
  files.load();
  const kept: Made[] = [];
  const worker = ownWorker(blockKind(k)!, files.behaviours.get(k)!, pictures!, (h) => allowed && h === codeHash(code!));
  await worker.run({ settings: {}, inputs: {}, signal: new AbortController().signal, progress: () => {}, keep: async (m: Made) => void kept.push(m), ...w } as Work);
  return kept;
}

test("a script gives text, pictures and several results, and only when it is allowed", async () => {
  const inputs = { prompt: [{ type: "text" as const, text: "a crate" }] };
  assert.deepEqual((await once(NAMES, CODE, { inputs, settings: { how: "loud" } }))[0].outputs, { names: { type: "text", text: "A CRATE one" } });
  await assert.rejects(once(NAMES, CODE, { inputs }, undefined, false), /allowed/);
  const png = PNG.sync.write(new PNG({ width: 1, height: 1 })).toString("base64");
  const picture = { ...NAMES, inputs: [], settings: {}, outputs: [{ id: "image", title: "Image", type: "image" }] };
  const two = await once(picture, `import * as fs from "node:fs"; export default ({ folder }) => { fs.writeFileSync(folder + "/a.png", Buffer.from("${png}", "base64")); return [{ image: "a.png" }, { image: { file: folder + "/a.png" } }]; }`);
  assert.deepEqual(two.map((m) => (m.outputs.image as { ending: string }).ending), ["png", "png"]);
  await assert.rejects(once(picture, 'export default () => ({ image: "none.png" })'), /not there/);
});

test("a script's error, its silence and a stop are said, and it sees no keys", async () => {
  await assert.rejects(once({ ...NAMES, inputs: [] }, 'export default () => { throw new Error("no luck"); }'), /no luck/);
  await assert.rejects(once({ ...NAMES, inputs: [] }, "export default () => ({})"), /no text for "Names"/);
  await assert.rejects(once({ ...NAMES, inputs: [] }, "export default () => { console.log('bye'); process.exit(0); }"), /without an answer: bye/);
  process.env.SOME_API_KEY = "secret";
  const [made] = await once({ ...NAMES, inputs: [] }, "export default () => ({ names: String(process.env.SOME_API_KEY) })");
  delete process.env.SOME_API_KEY;
  assert.deepEqual(made.outputs.names, { type: "text", text: "undefined" });
  const stop = new AbortController();
  setTimeout(() => stop.abort(), 300);
  await assert.rejects(once({ ...NAMES, inputs: [] }, "export default () => new Promise((r) => setTimeout(r, 60000))", { signal: stop.signal }), /Stopped/);
});

test("a prompt goes to the image service with its words filled in", async () => {
  const asked: Work[] = [];
  const pictures: Worker = { estimate: () => ({ service: "openai", calls: 1, usd: 1 }), run: async (w) => (asked.push(w), w.keep({ outputs: { image: { type: "image", bytes: Buffer.from("x"), ending: "png" } } })) };
  const like = { type: "image" as const, file: "C:/a.png" };
  const [made] = await once(LOOK, undefined, { settings: { era: "2020", size: "1024x1024" }, inputs: { about: [{ type: "text", text: "a crate" }], like: [like] } }, pictures);
  assert.deepEqual([asked[0].inputs, asked[0].settings.provider], [{ prompt: [{ type: "text", text: "A poster of a crate, 2020" }], references: [like] }, "openai"]);
  assert.deepEqual(Object.keys(made.outputs), ["poster"]);
});

/** The server as an assistant's client talks to it. */
function client(folder: string) {
  const child: ChildProcess = spawn(process.execPath, [path.join(__dirname, "edgefactory-mcp.cjs")], { env: { ...process.env, EDGEFACTORY_BLOCKS: folder }, stdio: ["pipe", "pipe", "ignore"] });
  const waiting = new Map<number, (m: any) => void>();
  let text = "";
  let n = 0;
  child.stdout!.on("data", (d) => {
    const lines = (text += d).split("\n");
    text = lines.pop()!;
    for (const l of lines) {
      const m = JSON.parse(l);
      waiting.get(m.id)?.(m);
    }
  });
  const send = (o: object) => child.stdin!.write(`${JSON.stringify({ jsonrpc: "2.0", ...o })}\n`);
  const ask = (method: string, params: object) => new Promise<any>((done) => {
    waiting.set(++n, (m) => done(m.result ?? m));
    send({ id: n, method, params });
  });
  const call = async (name: string, args: object) => {
    const r = await ask("tools/call", { name, arguments: args });
    const said = r.content[0].text as string;
    return r.isError ? { error: said } : JSON.parse(said);
  };
  return { ask, call, send, stop: () => child.kill() };
}

test("an assistant makes a block, reads it back and changes it, over MCP", async () => {
  const folder = fresh();
  const files = new BlockFiles(folder);
  const c = client(folder);
  try {
    await c.ask("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
    c.send({ method: "notifications/initialized" });
    assert.deepEqual((await c.ask("tools/list", {})).tools.map((t: any) => t.name), ["factory_blocks", "factory_block_create", "factory_block_update", "factory_read", "factory_edit", "factory_run", "factory_pick"]);
    const made = await c.call("factory_block_create", { ...NAMES, code: CODE, page: "# Names", group: "Words" });
    assert.deepEqual([made.kind, made.group], ["own-name-ideas", "Words"]);
    assert.match(made.note, /allow/);
    const listed = await c.call("factory_blocks", { words: "name ideas" });
    assert.deepEqual([listed.blocks[0].kind, listed.groups[0]], [made.kind, { name: "Words", blocks: 1 }]);
    await c.call("factory_block_update", { kind: made.kind, title: "Loud names" });
    let whole = await c.call("factory_blocks", { kind: made.kind });
    assert.deepEqual([whole.title, whole.code, whole.page, whole.settings], ["Loud names", CODE, "# Names", NAMES.settings]);
    assert.match((await c.call("factory_block_update", { kind: made.kind, code: "export default ({ => 1" })).error, /does not parse/);
    assert.match((await c.call("factory_block_update", { kind: made.kind, outputs: [] })).error, /needs an output/);
    assert.match((await c.call("factory_block_update", { kind: "text", title: "x" })).error, /EDGEfactory's own/);
    assert.match((await c.call("factory_blocks", { kind: "own-../x" })).error, /not a block/);
    await c.call("factory_block_update", { kind: made.kind, outputs: LOOK.outputs, inputs: LOOK.inputs, settings: LOOK.settings, prompt: LOOK.prompt });
    whole = await c.call("factory_blocks", { kind: made.kind });
    assert.deepEqual([whole.prompt, whole.code], [LOOK.prompt, undefined]);
    files.load();
    assert.deepEqual([files.problems, files.behaviours.get(made.kind)], [[], { prompt: LOOK.prompt }]);
    assert.equal((await c.call("factory_blocks", { kind: "text-to-image" })).title, "Text to image");
  } finally {
    c.stop();
  }
});
