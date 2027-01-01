// The Shadow Box block (run/box.ts) with EDGEfab's own client file and a stand-in for the game on this PC: what is
// packed and shown, and what is said when it cannot be. The game itself is never looked for.
import { test } from "node:test";
import * as assert from "node:assert/strict";
import * as fs from "node:fs";
import * as http from "node:http";
import * as os from "node:os";
import * as path from "node:path";
import { shadowBox } from "../src/run/box";
import { filesIn } from "../src/run/pack";

async function bench(c: { after(f: () => void): void }, { there = true } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "edgefactory-boxtest-"));
  const game = { asked: [] as any[], state: { status: 200, body: { ok: true, result: { open: false, note: "" } } as any }, show: { status: 200, body: { ok: true, result: { open: true, takes: true, note: "" } } as any }, after: { open: true, note: "" } as any, slow: 0 };
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (d) => (body += d)).on("end", () => {
      const a = JSON.parse(body);
      const shown = game.asked.some((x) => x.call === "show");
      game.asked.push({ ...a, bytes: a.call === "show" ? fs.readFileSync(a.args[1].files[0], "utf8") : undefined });
      const { status, body: says } = a.call === "show" ? game.show : shown ? { status: 200, body: { ok: true, result: game.after } } : game.state;
      setTimeout(() => res.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(says)), game.slow);
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const editor = path.join(dir, "editor.json");
  if (there) fs.writeFileSync(editor, JSON.stringify({ port: (server.address() as { port: number }).port, token: "a", pid: process.pid }));
  const before = process.env.EDGE_REDNODE_EDITOR;
  process.env.EDGE_REDNODE_EDITOR = editor;
  c.after(() => {
    if (before === undefined) delete process.env.EDGE_REDNODE_EDITOR; else process.env.EDGE_REDNODE_EDITOR = before;
    server.closeAllConnections();
    server.close();
    fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5 });
  });
  const own = path.join(dir, "Mod", "source", "archive", "mod", "props");
  for (const f of ["crate/crate.ent", "crate/crate.mesh", "crate/textures/crate_d.xbm", "lamp/lamp.ent"]) {
    fs.mkdirSync(path.dirname(path.join(own, f)), { recursive: true });
    fs.writeFileSync(path.join(own, f), f);
  }
  const file = path.join(dir, "gameobject.json");
  fs.writeFileSync(file, JSON.stringify({ format: 1, name: "Crate", project: path.join(dir, "Mod"), entity: "mod\\props\\crate\\crate.ent", mesh: "mod\\props\\crate\\crate.mesh", appearance: "default", size: { height: 1, width: 1.6, depth: 2 }, prop: "p_1", also: ["edgemat\\materials\\cloth\\cloth.mi", "edgemat\\materials\\cloth\\gone.mi"] }));
  const cloth = path.join(dir, "Mod", "source", "archive", "edgemat", "materials", "cloth");
  fs.mkdirSync(cloth, { recursive: true });
  for (const f of ["cloth.mi", "other.mi"]) fs.writeFileSync(path.join(cloth, f), "a material");
  const packs: any[] = [];
  const stop = new AbortController();
  const run = async (settings = {}) => {
    let note = "";
    const bridge = async () => async (method: string, a: any) => {
      packs.push({ method, name: a.modName, files: filesIn(a.dir).map((f) => f.replaceAll("\\", "/")).sort(), at: a.dir });
      fs.mkdirSync(a.outDir, { recursive: true });
      fs.writeFileSync(path.join(a.outDir, `${a.modName}.archive`), "an archive");
      return {};
    };
    await shadowBox(bridge as any, 5).run({ settings: { title: "", time: "stopped", ...settings }, inputs: { gameobject: [{ type: "gameobject", file }] }, signal: stop.signal, say: () => {}, keep: async (m: any) => (note = m.note) } as any);
    return note;
  };
  return { dir, own, game, packs, run, stop };
}

test("the object's own files and its new material's go into one archive, and the box shows it; nothing is left behind", async (c) => {
  const t = await bench(c);
  assert.equal(await t.run({ title: "For the street" }), "Crate is in the Shadow Box, in the game. Drag to turn it; Esc leaves.");
  assert.deepEqual(t.packs.map(({ at, ...p }) => p), [{ method: "project.pack", name: "edgefactory_preview", files: ["edgemat/materials/cloth/cloth.mi", "mod/props/crate/crate.ent", "mod/props/crate/crate.mesh", "mod/props/crate/textures/crate_d.xbm"] }]);
  const show = t.game.asked.find((a) => a.call === "show");
  assert.deepEqual([show.editor, show.package, show.bytes], ["EDGEfactory", "shadow-box", "an archive"]);
  assert.deepEqual(show.args[0], [{ entity: "mod\\props\\crate\\crate.ent", title: "Crate", key: "edgefactory:p_1", appearance: "default", size: { height: 1, width: 2 } }]);
  assert.deepEqual([path.basename(show.args[1].files[0]), show.args[1].time, show.args[1].title], ["edgefactory_preview.archive", "stopped", "For the street"]);
  assert.ok(!fs.existsSync(t.packs[0].at) && !fs.existsSync(show.args[1].files[0]), "what it packed from and into is gone");
  assert.ok(fs.existsSync(path.join(t.own, "crate", "crate.ent")), "the project is as it was");
  t.game.show.body.result.takes = false;
  assert.match(await t.run({ time: "running" }), /in the game\. Press F10 for the mouse, then drag to turn it; F10 again leaves\.$/);
  // Its own words when it may not take the mouse (EDGEfab's box.mjs, NoMouse).
  t.game.after.note = "The Shadow Box couldn't take the mouse: allow Solo for it in REDnode's Mod Manager (F10). Press F10 once meanwhile.";
  assert.match(await t.run(), /then drag to turn it; F10 again leaves\. To do without F10, allow Solo for the Shadow Box in REDnode's Mod Manager, in the game\.$/);
  t.game.after.mouse = true;
  assert.match(await t.run(), /in the game\. Drag to turn it; F10 leaves\. To do without F10/);
});

test("with no game nothing is packed, and it says what to do", async (c) => {
  const none = await bench(c, { there: false });
  await assert.rejects(none.run(), /Start the game with REDnode and load a save/);
  assert.deepEqual([none.packs, none.game.asked], [[], []]);
});

test("the player's no, a box that closes again, and an object that is no longer in its project", async (c) => {
  const t = await bench(c);
  t.game.state.status = 403;
  await assert.rejects(t.run(), /EDGEfactory wasn't allowed to use the Shadow Box/);
  assert.deepEqual(t.packs, []);
  t.game.state.status = 200;
  t.game.after = { open: false, note: "The game's menu came up." };
  await assert.rejects(t.run(), /The Shadow Box closed again\. The game's menu came up\./);
  t.game.after = { open: false, note: "" };
  t.game.asked.length = 0;
  assert.match(await t.run(), /is in the Shadow Box/, "closed by the player at once: it was shown");
  fs.rmSync(path.join(t.own, "crate", "crate.ent"));
  await assert.rejects(t.run(), /Crate is no longer in Mod\. Run Add to project again/);
});

test("a stop is answered at once while the game waits for the player", async (c) => {
  const t = await bench(c);
  t.game.slow = 5000;
  setTimeout(() => t.stop.abort(new Error("Stopped")), 50);
  const from = Date.now();
  await assert.rejects(t.run(), /Stopped/);
  assert.ok(Date.now() - from < 2000);
  assert.deepEqual(t.packs, []);
});
