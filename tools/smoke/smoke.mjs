// EDGEfactory's smoke test: installs the packaged extension into a VS Code of its own, with a scratch
// profile and the REDnode HUD theme, and lays out the owner's example with the mouse and the keyboard: a
// pipeline is made, blocks are dropped and wired, a wire that does not fit is refused, a setting is typed,
// blocks are moved, removed and brought back, and the file is saved, closed and opened again. Then a second
// pipeline is run, with a stand-in for the image service (no key, no cost, nothing leaves this PC). The
// second part, `blocks`, makes a group, drags a block into it, hides one, writes a block's page, and has an
// assistant make a block over MCP, which is then allowed and run. The third, `pipes`, drops a pipeline onto another as a
// block, changes it, and puts pipelines in a group. The fifth, `judge`, has a model choose between pictures;
// `models` makes a 3D model with a stand-in for Tripo and turns models in their blocks, `props` puts one in a
// project, in `assist` an assistant builds a pipeline over MCP, and
// in `runs` it runs one, looks at the results and picks. Never the installed VS Code, and never this
// user's own blocks. From EDGEfx's tools/smoke/smoke.mjs.
//
//   npm run package && npm run smoke              every part
//   node tools/smoke/smoke.mjs blocks             one of them (canvas, blocks, pipes, quick, embedded, judge, models, props, assist, runs), each about a minute or less
//
// Environment: EFT_CODE (a Code.exe that is not the one in use; default the newest build in .vscode-test/
// here or in the EDGEdeck repo beside this one). Everything it writes is in .vscode-test/smoke
// (git-ignored), a folder for each part, with pictures of the window.
import { execFileSync, spawn } from 'node:child_process';
import * as fs from 'node:fs';
import * as path from 'node:path';
import * as http from 'node:http';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const pkg = JSON.parse(fs.readFileSync(path.join(repo, 'package.json'), 'utf8'));
const builds = (dir) => (fs.existsSync(dir) ? fs.readdirSync(dir) : [])
  .filter((d) => d.startsWith('vscode-')).sort((a, b) => b.localeCompare(a, 'en', { numeric: true }))
  .map((d) => path.join(dir, d, 'Code.exe')).filter((f) => fs.existsSync(f));
const CODE = process.env.EFT_CODE ?? [...builds(path.join(repo, '.vscode-test')), ...builds(path.join(repo, '..', 'EDGEdeck', '.vscode-test'))][0];
if (!CODE) throw new Error('No VS Code of its own to run: set EFT_CODE to a Code.exe that is not the one in use.');
const vsix = path.join(repo, `${pkg.name}-${pkg.version}.vsix`);
if (!fs.existsSync(vsix)) throw new Error(`${path.basename(vsix)} is missing: run npm run package first.`);

const PART = process.argv[2];
if (!['canvas', 'blocks', 'pipes', 'quick', 'embedded', 'judge', 'models', 'props', 'assist', 'runs'].includes(PART)) throw new Error('Which part: canvas, blocks, pipes, quick, embedded, judge, models, props, assist or runs? npm run smoke runs them all.');
const T = path.join(repo, '.vscode-test', 'smoke', PART);
// Only a folder an earlier run made is cleared: it has this mark in it.
const MARK = path.join(T, 'made-by-edgefactory-smoke');
if (fs.existsSync(T) && !fs.existsSync(MARK)) throw new Error(`${T} is there and this test did not make it. Look at what is in it, and move it away.`);
fs.rmSync(T, { recursive: true, force: true });
fs.mkdirSync(T, { recursive: true });
fs.writeFileSync(MARK, '');
const work = path.join(T, 'work');
fs.mkdirSync(path.join(T, 'ud', 'User'), { recursive: true });
fs.mkdirSync(work, { recursive: true });
fs.writeFileSync(path.join(T, 'ud', 'User', 'settings.json'), JSON.stringify({
  'security.workspace.trust.enabled': false, 'workbench.startupEditor': 'none', 'telemetry.telemetryLevel': 'off', 'update.mode': 'none',
  'window.dialogStyle': 'custom', 'files.simpleDialog.enable': true, 'extensions.autoUpdate': false, 'extensions.autoCheckUpdates': false,
  'chat.disableAIFeatures': true, 'workbench.secondarySideBar.defaultVisibility': 'hidden', 'git.enabled': false, 'workbench.tips.enabled': false,
  'window.commandCenter': false, 'window.menuStyle': 'custom', 'workbench.layoutControl.enabled': false, 'workbench.colorTheme': 'REDnode HUD',
}));
const log = (...a) => console.log('[smoke]', ...a);
let failed = 0;
const check = (ok, what) => { log(ok ? 'ok  ' : 'FAIL', what); if (!ok) failed++; };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
// Started from a VS Code terminal, these would attach it to that VS Code, or run it as Node.
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^(VSCODE_|ELECTRON_)|_API_KEY$/.test(k)));
// The stand-in for the image service: a flat picture of another colour each time.
const picture = (side, n) => { const p = new PNG({ width: side, height: side }); for (let i = 0; i < p.data.length; i += 4) p.data.set([(n * 90) % 256, 140, 220 - ((n * 60) % 200), 255], i); return PNG.sync.write(p); };
/** Four quarters, for a views picture. */
const quarters = (side) => { const p = new PNG({ width: side, height: side }); for (let i = 0; i < p.data.length; i += 4) { const n = i / 4; p.data.set([[90, 150, 60, 190][(n % side >= side / 2) + 2 * (n >= side * side / 2)], 150, 170, 255], i); } return PNG.sync.write(p); };
const VIEWS = quarters(2048);
/** An effect picture as a service draws it: 64 frames on black, a spot that grows. */
const FRAMES = (() => { const p = new PNG({ width: 2048, height: 2048 }); for (let i = 0; i < p.data.length; i += 4) { const [x, y] = [(i / 4) % 2048, Math.floor(i / 8192)]; const n = Math.floor(x / 256) + 8 * Math.floor(y / 256); const v = Math.hypot((x % 256) - 128, (y % 256) - 128) < 8 + n ? 230 : 0; p.data.set([v, v, v, 255], i); } return PNG.sync.write(p); })();
const service = { calls: [], wait: 1500, refuse: '', choice: 2, answer: 'yes' };
/** A box as a GLB, wider than it is high, with its own texture: another colour on each side; or with no colours at all. */
const glb = (painted) => {
  const colours = [[230, 40, 40], [40, 200, 60], [50, 80, 230], [230, 210, 40], [200, 60, 210], [60, 210, 220]];
  const paint = new PNG({ width: 6, height: 1 });
  colours.forEach((c, i) => paint.data.set([...c, 255], i * 4));
  const image = PNG.sync.write(paint);
  const [places, uvs, corners] = [[], [], []];
  [[2, 1], [0, 1], [1, 1], [2, -1], [0, -1], [1, -1]].forEach(([axis, way], side) => {
    for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
      const p = [0, 0, 0];
      p[axis] = way; p[(axis + 1) % 3] = a * way; p[(axis + 2) % 3] = b;
      places.push(p[0] * 0.8, p[1] * 0.5, p[2] * 0.5);
      uvs.push((side + 0.5) / 6, 0.5);
    }
    corners.push(...[0, 1, 2, 0, 2, 3].map((n) => side * 4 + n));
  });
  const parts = [Buffer.from(new Float32Array(places).buffer), Buffer.from(new Float32Array(uvs).buffer), Buffer.from(new Uint16Array(corners).buffer), image];
  let at = 0;
  const bufferViews = parts.map((p) => { const v = { buffer: 0, byteOffset: at, byteLength: p.length }; at += p.length + ((4 - (p.length % 4)) % 4); return v; });
  const bin = Buffer.alloc(at);
  parts.forEach((p, i) => p.copy(bin, bufferViews[i].byteOffset));
  let json = JSON.stringify({
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }], meshes: [{ primitives: [{ attributes: { POSITION: 0, TEXCOORD_0: 1 }, indices: 2, material: 0 }] }],
    materials: [!painted ? { name: 'plain' } : { doubleSided: true, pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicFactor: 0 } }], textures: [{ source: 0, sampler: 0 }], samplers: [{ magFilter: 9728, minFilter: 9728 }], images: [{ bufferView: 3, mimeType: 'image/png' }],
    accessors: [{ bufferView: 0, componentType: 5126, count: 24, type: 'VEC3', min: [-0.8, -0.5, -0.5], max: [0.8, 0.5, 0.5] }, { bufferView: 1, componentType: 5126, count: 24, type: 'VEC2' }, { bufferView: 2, componentType: 5123, count: 36, type: 'SCALAR' }],
    bufferViews, buffers: [{ byteLength: at }],
  });
  json += ' '.repeat((4 - (json.length % 4)) % 4);
  const words = (...n) => Buffer.from(new Uint32Array(n).buffer);
  return Buffer.concat([words(0x46546c67, 2, 28 + json.length + bin.length, json.length, 0x4e4f534a), Buffer.from(json), words(bin.length, 0x004e4942), bin]);
};
const GLB = glb(true);
/** A model file that becomes a prop in the project Mod. */
const propPipeline = (name) => ({
  format: 1, name, blocks: [['b1', 'model-file', 0, 0, { file: 'crate.glb' }], ['b2', 'edgefab-make-prop', 320, 0, {}], ['b3', 'project', 320, 480, { folder: 'Mod' }], ['b4', 'add-to-project', 640, 0, { collision: 'box' }]].map(([id, kind, x, y, settings]) => ({ id, kind, x, y, settings })),
  wires: [['b1', 'model', 'b2', 'model'], ['b2', 'prop', 'b4', 'prop'], ['b3', 'project', 'b4', 'project']].map(([a, from, b, to]) => ({ from: { block: a, port: from }, to: { block: b, port: to } })),
});
/** Tripo's: a task is done when it is asked after for the second time, or when `ready` says so. */
const tripo = { calls: [], ready: true, credits: 500 };
const tripoAnswers = (req, body) => {
  const base = `http://127.0.0.1:${standIn.address().port}`;
  const data = (d) => [200, 'application/json', JSON.stringify({ code: 0, data: d })];
  if (req.method === 'POST' && !/presign/.test(req.url)) tripo.calls.push({ url: req.url, body: JSON.parse(body) });
  if (req.url === '/v3/account/balance') return data({ balance: tripo.credits, frozen: 0 });
  if (req.url === '/v3/files/presign') return data({ presigned_url: `${base}/tripo/put`, file_token: 'token' });
  if (req.method === 'POST') return data({ task_id: `task${tripo.calls.length}` });
  if (req.url.startsWith('/v3/tasks/')) return data(tripo.ready ? { status: 'success', progress: 100, credits_consumed: 30, output: { model_url: `${base}/tripo/model.glb`, rendered_image_url: `${base}/tripo/look.png` } } : { status: 'running', progress: 40 });
  if (req.url === '/tripo/model.glb') return [200, 'model/gltf-binary', GLB];
  return [200, 'image/png', req.url === '/tripo/look.png' ? picture(256, 2) : ''];
};
const standIn = http.createServer((req, res) => {
  let body = '';
  req.on('data', (d) => (body += d)).on('end', () => {
    if (/^\/(v3|tripo)\//.test(req.url)) { const [status, type, what] = tripoAnswers(req, body); return res.writeHead(status, { 'Content-Type': type }).end(what); }
    const google = req.url === '/v1beta/interactions';
    const n = service.calls.push({ key: req.headers.authorization ?? req.headers['x-goog-api-key'], body, url: req.url });
    const judged = { status: 'completed', output: [{ type: 'message', content: [{ type: 'output_text', text: JSON.stringify({ why: 'Its edges are cleaner and it shows more detail.', choice: service.choice, answer: service.answer }) }] }], usage: { input_tokens: 3000, output_tokens: 400 } };
    const answer = req.url === '/v1/responses' ? [200, judged] : service.refuse ? [400, { error: { message: service.refuse } }] : google ? [200, { status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'image', data: picture(128, n).toString('base64') }] }] }]
      : [200, { data: [{ b64_json: (/sprite sheet|particle texture/.test(body) ? FRAMES : /2 by 2 grid/.test(body) ? VIEWS : picture(128, n)).toString('base64') }], usage: { output_tokens: 1449, input_tokens: 20 } }];
    setTimeout(() => res.writeHead(answer[0], { 'Content-Type': 'application/json' }).end(JSON.stringify(answer[1])), service.wait);
  });
});
await new Promise((r) => standIn.listen(0, '127.0.0.1', r));
// The blocks folder and the MCP server's fixed place are under it: not this user's.
env.LOCALAPPDATA = path.join(T, 'local');
// The game's own address is never looked for, whatever runs on this PC: a part with a stand-in for it writes this file.
env.EDGE_REDNODE_EDITOR = path.join(T, 'editor.json');
// Connect an Assistant looks for the assistants' settings here, never in this user's own. Of its rows only
// Connect Cursor is pressed, which writes a file there: Claude Code's and Codex's run their real commands.
env.EDGEFACTORY_CONNECT_HOME = path.join(T, 'home');
env.EDGEFACTORY_IMAGES = `http://127.0.0.1:${standIn.address().port}`;
const dirs = ['--user-data-dir', path.join(T, 'ud'), '--extensions-dir', path.join(T, 'ex')];

// A VS Code started from another folder registers itself as the vscode:// link handler of this Windows
// user. It is kept here and put back when the test ends, however it ends (as EDGEfx's smoke test).
const KEY = 'HKCU\\Software\\Classes\\vscode\\shell\\open\\command';
const handler = () => {
  try { return /REG_(?:EXPAND_)?SZ\s+(.*)$/m.exec(execFileSync('reg', ['query', KEY, '/ve'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }))?.[1].trim() ?? null; } catch { return null; }
};
// A test copy is one unpacked from an archive, wherever: another repo's test may run at the same time.
const isTest = (h) => !!h && /[\\/]\.vscode-test[\\/]|vscode-win32-[^\\/]*archive/i.test(h);
const KEPT = path.join(repo, '.vscode-test', 'vscode-link-handler.txt');
const putBack = (value, why) => {
  try { execFileSync('reg', ['add', KEY, '/ve', '/t', 'REG_SZ', '/d', value, '/f'], { stdio: 'ignore' }); log(`note the vscode:// link handler was put back${why}`); } catch (err) { log('FAIL', `the vscode:// link handler could not be put back (${err.message}): open the installed VS Code once`); }
};
let before = handler();
if (isTest(before)) {
  const kept = fs.existsSync(KEPT) ? fs.readFileSync(KEPT, 'utf8').trim() : '';
  if (kept && !isTest(kept)) { putBack(kept, ', which a test copy had kept'); before = kept; } else before = null;
} else if (before) fs.writeFileSync(KEPT, `${before}\n`);
process.on('exit', () => { if (before && handler() !== before) putBack(before, ''); });
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) process.on(signal, () => process.exit(130));

log('VS Code', CODE);
const cli = fs.globSync(path.join(path.dirname(CODE), '**', 'out', 'cli.js').replaceAll('\\', '/'))[0];
const install = (what) => execFileSync(CODE, [cli, ...dirs, '--install-extension', what, '--do-not-include-pack-dependencies'], { env: { ...env, ELECTRON_RUN_AS_NODE: '1' }, stdio: 'ignore' });
const installed = (id) => fs.readdirSync(path.join(T, 'ex')).some((d) => d.startsWith(id));
install(vsix);
check(installed(`edgemodders.edgefactory-${pkg.version}`), `the .vsix installs (${path.basename(vsix)})`);
try { install('edgemodders.rednode-hud-theme'); } catch { /* checked below */ }
check(installed('edgemodders.rednode-hud-theme-'), 'the REDnode HUD theme installs, for the pictures');

/** Installs an extension in another tool's place: its name, with only what `main` does. */
function standInFor(name, main) {
  const at = path.join(T, name);
  fs.mkdirSync(at);
  fs.writeFileSync(path.join(at, 'package.json'), JSON.stringify({ name, publisher: 'edgemodders', version: '0.0.1', description: 'A stand-in', engines: { vscode: '^1.90.0' }, main: './main.js', activationEvents: [], contributes: {} }));
  fs.writeFileSync(path.join(at, 'main.js'), main);
  const its = path.join(T, `${name}.vsix`);
  execFileSync(process.execPath, [path.join(repo, 'node_modules', '@vscode', 'vsce', 'vsce'), 'package', '--no-dependencies', '--allow-missing-repository', '--skip-license', '--out', its], { cwd: at, stdio: 'ignore' });
  install(its);
  check(installed(`edgemodders.${name}-0.0.1`), `the stand-in for ${name} installs`);
}

// EDGEfx's stand-in: an extension of its name with the calls the blocks make (EDGEfx's docs/api.md), which notes each
// in a file and never looks for the game. In one part only: another checks what is said without EDGEfx.
const FX_LOG = path.join(T, 'edgefx.jsonl');
const fxAsked = () => (fs.existsSync(FX_LOG) ? fs.readFileSync(FX_LOG, 'utf8').trim().split('\n').filter(Boolean).map((l) => JSON.parse(l)) : []);
if (PART === 'embedded' || PART === 'runs') {
  standInFor('edgefx', `const fs = require('fs'), path = require('path');
const note = (x) => fs.appendFileSync(${JSON.stringify(FX_LOG)}, JSON.stringify(x) + '\\n');
const put = (into, name) => { const f = path.join(into, name + '.effect.asset', 'source', 'archive', 'edgefx', name + '.effect'); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, name); return f; };
exports.activate = () => ({ apiVersion: 1, version: '0.0.1',
  async create(a) { note({ create: a }); return { file: put(a.into, 'burst'), gamePath: 'edgefx/burst.effect' }; },
  async change(file, changes, into) { note({ change: file, changes }); return { file: put(into, 'burst_changed'), gamePath: 'x', said: 'size: 2 times' }; },
  async play(file, where) { note({ play: file, where }); return 'It plays 4 m in front of V, until stop.'; },
  async stop() { note({ stop: true }); return true; } });`);
}
// REDcode's: its REDbridge keeps the JSON it is given in place of the game's own kind of file, and is there a moment late.
if (PART === 'props') standInFor('redcode-cyberpunk', `const fs = require('fs'), path = require('path');
const write = (file, text) => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file, text); };
const mesh = { Data: { RootChunk: { $type: 'CMesh', appearances: [], parameters: [], materialEntries: [], preloadLocalMaterialInstances: [], boundingBox: { Min: { X: -1, Y: -1, Z: 0 }, Max: { X: 1, Y: 1, Z: 1 } }, localMaterialBuffer: { materials: [{ $type: 'CMaterialInstance', baseMaterial: {}, values: [] }] } } } };
const client = { async call(method, a) {
  if (method === 'cr2w.fileToJson') return { json: fs.readFileSync(a.file, 'utf8') };
  if (method === 'texture.fileToPng') return write(a.outFile, Buffer.from('${picture(8, 1).toString('base64')}', 'base64')), {};
  if (method === 'cr2w.fromJson') return write(a.outFile, a.json), {};
  if (method === 'archive.extract') return write(a.outFile, 'a texture'), {};
  if (method === 'project.pack') return write(path.join(a.outDir, a.modName + '.archive'), files(a.dir).join('\\n')), {};
  if (method !== 'project.import') throw new Error('not in the stand-in: ' + method);
  const to = path.join(a.archiveDir, path.relative(a.rawDir, a.file));
  if (/glb$/.test(to)) write(to.replace(/glb$/, 'mesh'), JSON.stringify(mesh)); else write(to.replace(/\\.\\w+$/, '.xbm'), 'a texture');
  return { ok: true, mesh: {} };
} };
let asked = 0;
const files = (d) => fs.existsSync(d) ? fs.readdirSync(d, { recursive: true }).map(String).filter((f) => fs.statSync(path.join(d, f)).isFile()) : [];
const pack = async ({ project, add, into }) => {
  const name = path.basename(project).toLowerCase();
  const all = [...add, project].flatMap((p) => files(path.join(p, 'source', 'archive')));
  const archive = path.join(into, 'archive', 'pc', 'mod', name + '.archive');
  write(archive, all.join('\\n'));
  return { packedDir: into, archive, archiveFiles: all.length, shared: [], warnings: [] };
};
exports.activate = () => ({ apiVersion: 1, packsAnyProject: true, pack, project: () => undefined, bridge: () => (++asked > 3 ? client : undefined) });`);

const PORT = { canvas: 9341, blocks: 9343, pipes: 9345, embedded: 9347, judge: 9349, models: 9351, props: 9353, assist: 9355, quick: 9357, runs: 9359 }[PART]; // one each: two parts may run side by side
const code = spawn(CODE, [work, '--new-window', ...dirs, `--remote-debugging-port=${PORT}`, '--skip-welcome', '--skip-release-notes', '--disable-workspace-trust',
  '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'], { env, stdio: 'ignore' });

/** One target of the window's debugger. */
async function connect(url, heard) {
  const socket = new WebSocket(url);
  await new Promise((ok, no) => { socket.onopen = ok; socket.onerror = () => no(new Error('no connection')); });
  let n = 0;
  const waiting = new Map();
  socket.onmessage = (m) => { const a = JSON.parse(m.data); if (a.id) { waiting.get(a.id)?.(a); waiting.delete(a.id); } else heard?.(a); };
  const send = (method, params = {}) => new Promise((ok) => { const id = ++n; waiting.set(id, ok); socket.send(JSON.stringify({ id, method, params })); });
  const run = async (expression) => {
    const r = (await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true })).result;
    if (r?.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description ?? 'a script failed');
    return r?.result?.value;
  };
  return { socket, send, run };
}
const targets = () => fetch(`http://127.0.0.1:${PORT}/json`).then((r) => r.json()).catch(() => []);
const until = async (ask, tries = 40, every = 250) => { for (let i = 0; i < tries; i++) { const v = await Promise.resolve().then(ask).catch(() => null); if (v) return v; await wait(every); } return null; };

// A step that waits for an answer that does not come must not leave the window open: the parts take under a
// minute each. The exit puts the link handler back.
setTimeout(async () => {
  check(false, `it did not end in 100 s`);
  code.kill();
  await wait(1500);
  process.exit(1);
}, 100_000).unref();

let win;
let dragged;
const frames = [];
let page;
const errors = [];
try {
  const target = await until(async () => (await targets()).find((t) => t.type === 'page' && /workbench/.test(t.url)), 120);
  if (!target) throw new Error('VS Code did not open a window in 30 s');
  win = await connect(target.webSocketDebuggerUrl, (m) => {
    if (m.method === 'Input.dragIntercepted') dragged = m.params.data;
    if (m.method === 'Page.screencastFrame') { frames.push(m.params.data); void win.send('Page.screencastFrameAck', { sessionId: m.params.sessionId }); }
  });
  await win.send('Emulation.setDeviceMetricsOverride', { width: 1600, height: 950, deviceScaleFactor: 1, mobile: false });

  const mouse = (type, x, y, more = {}) => win.send('Input.dispatchMouseEvent', { type, x, y, button: type === 'mouseMoved' && !more.buttons ? 'none' : 'left', clickCount: type === 'mouseMoved' ? 0 : 1, ...more });
  const click = async (x, y, more = {}) => { await mouse('mouseMoved', x, y); await mouse('mousePressed', x, y, more); await mouse('mouseReleased', x, y, more); await wait(80); };
  const double = async (x, y) => { await click(x, y); await mouse('mousePressed', x, y, { clickCount: 2 }); await mouse('mouseReleased', x, y, { clickCount: 2 }); await wait(150); };
  const drag = async (a, b, more = {}) => {
    await mouse('mouseMoved', a.x, a.y);
    await mouse('mousePressed', a.x, a.y, more);
    for (let i = 1; i <= 6; i++) await mouse('mouseMoved', a.x + ((b.x - a.x) * i) / 6, a.y + ((b.y - a.y) * i) / 6, { ...more, buttons: 1 });
  };
  const drop = async (b, more = {}) => { await mouse('mouseReleased', b.x, b.y, more); await wait(150); };
  const CODES = { Enter: 13, Escape: 27, Delete: 46, ArrowRight: 39, ArrowDown: 40, z: 90, y: 89, s: 83, d: 68, a: 65, n: 78, w: 87, c: 67, x: 88, v: 86 };
  const key = async (name, mods = 0, to = win) => {
    for (const type of ['rawKeyDown', 'keyUp']) await to.send('Input.dispatchKeyEvent', { type, key: name, code: name.length === 1 ? `Key${name.toUpperCase()}` : name, windowsVirtualKeyCode: CODES[name], modifiers: mods });
    await wait(120);
  };
  const boxOf = (find) => win.run(`(() => { const e = ${find}; const r = e?.getBoundingClientRect(); return r?.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })()`);
  /**
   * Presses what `find` finds. What it is after may move between the look and the press (views settle, rows come
   * in): a press that did not reach it did nothing, so it is looked for and pressed again, and told.
   */
  const surely = async (run, find, at, more) => {
    for (let i = 0; i < 4; i++) {
      const p = await at();
      if (!p) return false;
      const listens = await run(`(() => { const e = ${find}; if (!e) return false; const w = e.ownerDocument.defaultView; w.reached = false; e.addEventListener('pointerdown', () => (w.reached = true), { capture: true, once: true }); return true; })()`).catch(() => false);
      await click(p.x, p.y, more);
      // What a press takes away (a menu, a page) cannot be asked any more: it was reached.
      if (!listens || (await run(`(() => { const e = ${find}; return !e || e.ownerDocument.defaultView.reached !== false; })()`).catch(() => true))) return true;
      log('note', `a press missed, and is made again: ${find.slice(-70)}`);
      await wait(250);
    }
    return false;
  };
  const press = (find) => surely(win.run, find, () => until(() => boxOf(find)));
  const shoot = async (name) => {
    const shot = (await win.send('Page.captureScreenshot', { format: 'png' })).result?.data;
    if (shot) { fs.writeFileSync(path.join(T, name), Buffer.from(shot, 'base64')); log('picture', path.join(T, name)); }
  };

  /** The pages to be seen, the largest first: a canvas behind another tab keeps its page, out of sight. */
  const framesShown = () => win.run("[...document.querySelectorAll('iframe.webview')].map((f) => { const r = f.getBoundingClientRect(); return { name: f.name, x: r.x, y: r.y, w: r.width, h: r.height, seen: getComputedStyle(f).visibility !== 'hidden' }; }).filter((r) => r.seen && r.w > 200 && r.h > 50).sort((a, b) => b.w * b.h - a.w * a.h)");
  /** Finds the canvas's page, and gives its document as `d` to what is asked of it. */
  const openPage = async (has = 'paper') => {
    page?.socket.close();
    page = undefined;
    page = await until(async () => {
      const all = (await targets()).filter((x) => /^vscode-webview:/.test(x.url));
      for (const t of (await framesShown()).flatMap((f) => all.find((x) => x.url.includes(f.name)) ?? [])) {
        const c = await connect(t.webSocketDebuggerUrl, (m) => {
          if (m.method === 'Runtime.exceptionThrown') errors.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
          if (m.method === 'Log.entryAdded' && m.params.entry.level === 'error') errors.push(m.params.entry.text);
        });
        if (await c.run("!!document.getElementById('active-frame')?.contentDocument?.getElementById('" + has + "')")) { await c.send('Runtime.enable'); await c.send('Log.enable'); return c; }
        c.socket.close();
      }
      return null;
    });
    return !!page;
  };
  const ask = (expression) => page.run(`(() => { const d = document.getElementById('active-frame').contentDocument; return ${expression}; })()`);
  /** The middle of an element of the page, in the window. */
  const at = async (find, dx = 0.5, dy = 0.5) => {
    // The page in use is the largest: an editor tab's, else the side bar's Properties view.
    const o = (await framesShown())[0];
    const p = await ask(`(() => { const r = (${find})?.getBoundingClientRect(); return r?.width ? { x: r.x + r.width * ${dx}, y: r.y + r.height * ${dy} } : null; })()`);
    if (!o || !p) throw new Error(`not on the page: ${find}`);
    return { x: o.x + p.x, y: o.y + p.y };
  };
  const q = (s) => `d.querySelector(${JSON.stringify(s)})`;
  const block = (id, more = '') => q(`[data-id="${id}"] ${more}`.trim());
  const port = (id, side, name) => block(id, `[data-side="${side}"][data-port="${name}"] i`);
  const count = (s) => ask(`d.querySelectorAll(${JSON.stringify(s)}).length`);
  const file = path.join(work, 'crate.factory.json');
  const saved = () => JSON.parse(fs.readFileSync(file, 'utf8'));
  const ends = (s) => { const [b, p] = s.split('.'); return { block: b, port: p }; };
  const endsIn = (s) => { const [b, ...p] = s.split('.'); return { block: b, port: p.join('.') }; };
  const inBar = (words) => `[...d.querySelectorAll('#bar button')].find((b) => b.innerText === '${words}')`;
  const pressIn = (find, more) => surely(ask, find, () => at(find), more);
  const state = (id) => ask(`${block(id, '.made')}?.dataset.status`);
  const dialog = () => win.run("document.querySelector('.monaco-dialog-box')?.innerText ?? ''");
  const answer = (words) => press(`[...document.querySelectorAll('.monaco-dialog-box .monaco-button')].find((b) => b.innerText === '${words}')`);
  const goes = async (words) => { await until(dialog); const said = await dialog(); await answer(words); await until(async () => !(await dialog())); return said; };
  const dirty = () => win.run("!!document.querySelector('.tab.active.dirty')");

  check(await press("[...document.querySelectorAll('.activitybar .action-label')].find((x) => /^EDGEfactory/.test(x.getAttribute('aria-label') ?? ''))"), 'the activity bar has the EDGEfactory icon');
  const names = "[...document.querySelectorAll('.sidebar .monaco-list-row .label-name')].map((e) => e.innerText)";
  check(await until(() => win.run(`${names}.includes('Text to image')`)), 'the Blocks view lists the blocks');
  const pane = "[...document.querySelectorAll('.sidebar .pane')].find((p) => /^blocks$/i.test(p.querySelector('.pane-header .title')?.innerText ?? ''))";
  const collapse = `${pane}.querySelector('.action-label[aria-label^="Collapse All"]')`;
  // The views move while VS Code starts: the header is pointed at until its buttons show.
  await until(async () => { const h = await boxOf(`${pane}.querySelector('.pane-header')`); await mouse('mouseMoved', h.x, h.y); await wait(300); return boxOf(collapse); });
  await shoot('sidebar.png');
  const blockRows = () => win.run(`[...${pane}.querySelectorAll('.monaco-list-row .label-name')].map((e) => e.innerText).join(', ')`);
  // The side bar may still move, and take the header from under the pointer before the press: then it is pointed at again.
  await win.run("(() => { window.heard = 0; window.addEventListener('click', (e) => { if (e.target.closest?.('[aria-label^=\"Collapse All\"]')) window.heard++; }, true); return 1; })()");
  for (let i = 0; i < 8 && !(await win.run('window.heard')); i++) {
    const h = await boxOf(`${pane}.querySelector('.pane-header')`);
    await mouse('mouseMoved', h.x, h.y);
    await wait(200);
    const b = await boxOf(collapse);
    if (b) await click(b.x, b.y);
  }
  check(await until(async () => (await blockRows()) === 'Inputs, Images, 3D, EDGEfab, EDGEmat, EDGEfx, Game, Flow'), `Collapse All leaves the groups: ${await blockRows()}`);
  await press(`${pane}.querySelector('.action-label[aria-label^="Expand All"]')`);
  check(await until(async () => /^Inputs, Text, .*Image to 3D/.test(await blockRows())), 'Expand All opens every group');
  /** Asks the MCP server the extension put in its place, as an assistant's client does. */
  const serverAt = path.join(env.LOCALAPPDATA, 'EDGEfactory', 'server', 'edgefactory-mcp.cjs');
  const tell = async (name, args) => JSON.parse((await answerOf(name, args))[0].text);
  /** All of its answer: words, and pictures after them. */
  const answerOf = (name, args) => new Promise((ok, no) => {
    const child = spawn(process.execPath, [serverAt], { env, stdio: ['pipe', 'pipe', 'ignore'] });
    let text = '';
    child.stdout.on('data', (d) => { for (const l of (text += d).split('\n').slice(0, -1)) { const m = JSON.parse(l); if (m.id === 2) { child.kill(); (m.result?.isError ? no : ok)(m.result?.isError ? new Error(m.result.content[0].text) : m.result.content); } } });
    for (const m of [{ id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'smoke', version: '1' } } }, { method: 'notifications/initialized' }, { id: 2, method: 'tools/call', params: { name, arguments: args } }]) child.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', ...m })}\n`);
  });
  if (PART === 'canvas') {
  check(await press("[...document.querySelectorAll('.sidebar .monaco-button')].find((b) => /New Pipeline/.test(b.innerText))"), 'New Pipeline...');
  await until(() => win.run("!!document.activeElement?.closest('.quick-input-widget')"));
  await win.run('document.activeElement.select()');
  await win.send('Input.insertText', { text: file });
  await wait(500);
  await key('Enter');
  check(await openPage(), 'a canvas opens on a new pipeline');
  check(await until(() => win.run(`${names}.includes('crate')`)), 'and the Pipelines view lists it');
  await wait(500);

  check(await until(() => ask(`!${q('#empty')}.hidden`)), 'the empty paper says how to begin');

  // The drawer of blocks: its button, its groups, Collapse All and Expand All.
  const openGroups = () => ask("[...d.querySelectorAll('#palette .group')].filter((g) => g.getAttribute('aria-expanded') === 'true').map((g) => g.textContent).join(', ')");
  const drawerX = () => ask(`${q('#palette')}.getBoundingClientRect().right`);
  const every = await openGroups();
  check(/^Inputs, Images, .*Flow$/.test(every), `the drawer is out, every group open: ${every}`);
  const named = await ask("[...d.querySelectorAll('#palette .group')].filter((g) => /^EDGE/.test(g.textContent)).map((g) => `${g.textContent}: ${[...g.closest('h3').nextElementSibling.children].map((k) => k.textContent).join(', ')}`).join('; ')");
  check(named === 'EDGEfab: Make a prop, Game materials; EDGEmat: Material picture, New material; EDGEfx: Effect design, Animate effect, Effect picture, Effect, Change effect, Play in the game', `a tool's own group does not say its name again on each block: ${named}`);
  await pressIn(q('#palette [aria-label="Collapse All"]'));
  check((await openGroups()) === '' && (await ask(`${q('#palette [data-kind]')}.getBoundingClientRect().height`)) === 0, 'Collapse All closes the groups in the drawer');
  await pressIn("[...d.querySelectorAll('#palette .group')].find((g) => g.innerText === 'Images')");
  check((await openGroups()) === 'Images', 'a click on a group opens it');
  const pageOpen = () => ask(`${q('#page')}.classList.contains('open') && ${q('#page')}.getBoundingClientRect().left >= ${q('#palette')}.getBoundingClientRect().right - 1`);
  await pressIn(q('#palette [data-kind="upscale"]'));
  check(await until(async () => (await pageOpen()) && /^Upscale/.test(await ask(`${q('#page')}.innerText`)) && /no page yet/.test(await ask(`${q('#page')}.innerText`))), "a click on a block in the drawer slides its page out beside it");
  await shoot('page.png');
  await pressIn(q('#palette [data-kind="upscale"]'));
  check(await until(async () => !(await ask(`${q('#page')}.classList.contains('open')`))), 'a second click takes it away');
  await shoot('drawer.png');
  // This click was lost in one run, and the cause is not known: what the page heard is told when it happens again.
  await ask("(() => { const w = d.defaultView; w.heard = []; for (const t of ['pointerdown', 'pointerup', 'pointercancel', 'click', 'blur', 'focus']) w.addEventListener(t, (e) => w.heard.push(`${t} ${e.target.closest?.('button, [id]')?.innerText?.slice(0, 12) ?? ''}`), true); return 1; })()");
  await pressIn(q('#rail button'));
  const away = await until(async () => (await drawerX()) <= 52);
  if (!away) log('note', `the page heard ${JSON.stringify(await ask('d.defaultView.heard'))}`);
  check(away, 'the Blocks button slides the drawer away');
  await shoot('drawer-in.png');
  await key('w', 2);
  await until(() => win.run("!document.querySelector('.tab')"));
  await press(`[...document.querySelectorAll('.sidebar .monaco-list-row')].find((e) => e.querySelector('.label-name')?.innerText === 'crate')`);
  await openPage();
  await until(() => ask("d.querySelectorAll('#palette .group').length > 0"));
  const left = [await drawerX(), await openGroups()];
  check(left[0] <= 52 && left[1] === 'Images', `a canvas opened later has the drawer as it was left: ${left.join(', ')}`);
  await pressIn(q('#rail button'));
  await until(async () => (await drawerX()) > 200);
  await pressIn(q('#palette [aria-label="Expand All"]'));
  check((await openGroups()) === every, 'and Expand All opens them all');

  // The owner's example, dropped block by block. The paper is zoomed out first, so that it fits the window.
  for (let i = 0; i < 3; i++) await click(...Object.values(await at("[...d.querySelectorAll('#bar button')].find((b) => b.title === 'Zoom out')")));
  const kinds = ['text', 'text-to-image', 'image-to-views', 'image-to-3d', 'edgefab-make-prop', 'edgefab-game-materials', 'add-to-project', 'shadow-box', 'project'];
  const paper = await at(q('#paper'), 0, 0);
  // A drop was lost in a few runs and the cause is not known: what the page's pointer did is kept, and told when it happens.
  await ask(`(() => { const w = d.defaultView; w.pointerLog = []; for (const t of ['pointerdown', 'pointerup', 'pointercancel', 'lostpointercapture', 'blur', 'focus']) w.addEventListener(t, (e) => { if (e.target === w || e.pointerId) w.pointerLog.push(t + ' ' + Math.round(e.clientX) + ',' + Math.round(e.clientY)); }, true); return true; })()`);
  const spots = [[330, 120], [520, 120], [710, 120], [900, 120], [330, 340], [520, 340], [710, 340], [900, 340], [520, 520]];
  for (const [i, k] of kinds.entries()) {
    const to = { x: paper.x + spots[i][0], y: paper.y + spots[i][1] };
    await ask(`${q(`#palette [data-kind="${k}"]`)}.scrollIntoView({ block: 'nearest' }) ?? 1`);
    await drag(await at(q(`#palette [data-kind="${k}"]`)), to);
    await drop(to);
  }
  const dropped = await ask("[...d.querySelectorAll('.block .title')].map((e) => e.innerText)");
  check(dropped.length === 9, `nine blocks dropped from the list: ${dropped.join(', ')}`);
  check(!(await ask(`${q('#page')}.classList.contains('open')`)), 'and no page opened by a drag');
  if (dropped.length !== 9) log('pointer', JSON.stringify(await ask('d.defaultView.pointerLog')));
  const wire = async (a, b) => { const to = await at(b); await drag(await at(a), to); return to; };
  const text = port('b1', 'out', 'text');
  const refused = await wire(text, port('b4', 'in', 'image'));
  await shoot('dragging.png');
  check((await count('.port.fit')) > 0 && (await count('.port.unfit')) > 0, 'while a wire is dragged, the ports it fits light up and the others dim');
  await drop(refused);
  const said = await ask(`${q('#note')}.innerText`);
  check(/not text/.test(said) && (await count('[data-wire]')) === 0, `Text into Image to 3D is refused: "${said}"`);
  await shoot('refused.png');
  for (const [a, b] of [
    [text, port('b2', 'in', 'prompt')], [port('b2', 'out', 'image'), port('b3', 'in', 'image')], [port('b3', 'out', 'views'), port('b4', 'in', 'image')],
    [port('b4', 'out', 'model'), port('b5', 'in', 'model')], [port('b5', 'out', 'prop'), port('b6', 'in', 'prop')], [port('b6', 'out', 'prop'), port('b7', 'in', 'prop')],
    [port('b9', 'out', 'project'), port('b7', 'in', 'project')], [port('b7', 'out', 'gameobject'), port('b8', 'in', 'gameobject')],
  ]) await drop(await wire(a, b));
  check((await count('[data-wire]')) === 8 && (await count('.block.wrong')) === 0, `the example is wired: ${await count('[data-wire]')} wires`);

  // Settings: typed words show in the block, and Ctrl+S straight after typing saves them.
  await double(...Object.values(await at(block('b1', '.title'))));
  check(await ask(`${q('#panel')}.classList.contains('open') && d.activeElement?.tagName === 'TEXTAREA'`), 'a double-click on a block opens its settings');
  await win.send('Input.insertText', { text: 'a worn military crate' });
  await key('s', 2);
  check(await until(async () => saved().blocks[0].settings.text === 'a worn military crate' && !(await dirty())), 'typed words and Ctrl+S at once: saved');
  check(await ask(`${block('b1', '.result')}.value === 'a worn military crate'`), 'and shown in the block');
  await click(...Object.values(await at(block('b2', '.gear'))));
  await wait(300);
  check(/Text to image/.test(await ask(`${q('#panel h2')}.innerText`)), 'the gear opens another block\'s settings');
  await ask(`(() => { const s = ${q('#set-size')}; s.value = '1536x1024'; s.dispatchEvent(new Event('input')); })()`);
  check(await until(dirty), 'a choice marks the file changed');
  await shoot('settings.png');
  const size = () => saved().blocks.find((b) => b.id === 'b2').settings.size;
  check(await until(async () => size() === '1536x1024' && !(await dirty())), 'and a moment later it is saved by itself');
  await key('z', 2);
  check(await until(() => ask(`${q('#set-size')}.value === '1024x1024'`)), 'Ctrl+Z takes it back, in the panel too');
  check(await until(async () => size() !== '1536x1024' && !(await dirty())), 'also after that save, and that is saved too');
  await key('y', 2);
  check(await until(() => ask(`${q('#set-size')}.value === '1536x1024'`)), 'Ctrl+Y brings it again');
  await key('Escape');
  check(!(await ask(`${q('#panel')}.classList.contains('open')`)), 'Esc closes the panel');

  // A save by itself while the person goes on: words being typed, and a block being dragged.
  const words = () => saved().blocks.find((b) => b.id === 'b1').settings.text;
  await click(...Object.values(await at(block('b1', '.result'))));
  await ask(`${block('b1', '.result')}.setSelectionRange(1e4, 1e4) ?? 1`);
  await win.send('Input.insertText', { text: ' with' });
  check(await until(() => words() === 'a worn military crate with', 40, 50), 'words typed in a block are saved by themselves');
  await win.send('Input.insertText', { text: ' stencils' });
  check((await ask(`d.activeElement === ${block('b1', '.result')} && d.activeElement.value`)) === 'a worn military crate with stencils', 'and the typing goes on where it was');
  await ask("(() => { d.defaultView.rows = [d.querySelector('#palette [data-kind]'), d.querySelector('[data-id=\"b2\"] header')]; return 1; })()");
  const grip = await at(block('b3', '.title'));
  await drag(grip, { x: grip.x, y: grip.y - 48 });
  const held = await ask(`${block('b3')}.style.top`);
  check(await until(() => words() === 'a worn military crate with stencils', 40, 100), 'a save comes while a block is dragged');
  await wait(700);
  check((await ask(`${block('b3')}.style.top`)) === held, 'and the block stays with the pointer');
  await drop({ x: grip.x, y: grip.y - 48 });
  check(await until(() => `${saved().blocks.find((b) => b.id === 'b3').y}px` === held), 'let go, it is saved there');
  await wait(700);
  check(await ask("d.defaultView.rows.every((r) => r.isConnected)"), 'the drawer and the other blocks were not drawn again by any of it');
  await key('z', 2);
  await key('z', 2);
  await key('z', 2);
  check(await until(async () => words() === 'a worn military crate' && !(await dirty())), 'and undo goes back past the saves');

  // Moving, selecting, removing, undo.
  const place = (id) => ask(`(() => { const s = ${block(id)}.style; return s.left + ' ' + s.top; })()`);
  const [was, wasTwo] = [await place('b1'), await place('b2')];
  const title = await at(block('b1', '.title'));
  await drag(title, { x: title.x - 40, y: title.y - 60 });
  await drop({ x: title.x - 40, y: title.y - 60 });
  const now = await place('b1');
  check(now !== was && now.match(/-?\d+/g).every((n) => Number(n) % 16 === 0), `a block is dragged, onto the grid: ${was} to ${now}`);
  await click(...Object.values(await at(block('b2', '.title'))), { modifiers: 8 });
  check((await count('.block.selected')) === 2, 'Shift+click adds to the selection');
  await key('ArrowRight');
  check((await place('b2')) !== wasTwo, 'an arrow key moves the selection');
  await key('d', 2);
  check((await count('.block')) === 11 && (await count('[data-wire]')) === 9, 'Ctrl+D copies them, with the wire between');
  await key('Delete');
  check((await count('.block')) === 9 && (await count('[data-wire]')) === 8, 'Delete removes the copies');
  const corner = { x: paper.x + 264, y: paper.y + 285 };
  const far = { x: paper.x + 1010, y: paper.y + 640 };
  await drag(corner, far, { modifiers: 8 });
  await drop(far, { modifiers: 8 });
  const boxed = await count('.block.selected');
  check(boxed === 5, `a box with Shift selects what it touches: ${boxed}`);
  await key('Delete');
  check((await count('.block')) === 4 && (await count('[data-wire]')) === 3, 'Delete takes their wires too');
  await key('z', 2);
  check(await until(async () => (await count('.block')) === 9 && (await count('[data-wire]')) === 8), 'one Ctrl+Z brings all of it back');

  // A wire picked up from its input and let go over the paper is gone; the search on the paper adds a block.
  const bare = { x: paper.x + 1000, y: paper.y + 60 };
  await drag(await at(port('b2', 'in', 'prompt')), bare);
  await drop(bare);
  check((await count('[data-wire]')) === 7, 'a wire pulled off its input is taken out');
  await key('z', 2);
  await until(async () => (await count('[data-wire]')) === 8);
  await double(bare.x, bare.y + 420);
  check(await ask(`!!${q('#search')}`), 'a double-click on the paper opens the search');
  await win.send('Input.insertText', { text: 'note' });
  await shoot('search.png');
  await key('Enter');
  check((await count('.block.note')) === 1, 'and Enter adds the block found');

  // From the side bar: the row's + button.
  const row = "[...document.querySelectorAll('.sidebar .monaco-list-row')].find((e) => e.querySelector('.label-name')?.innerText === 'Upscale')";
  const over = await boxOf(row);
  if (over) await mouse('mouseMoved', over.x, over.y);
  await wait(300);
  await press(`${row}?.querySelector('.action-label[aria-label^="Add to the Canvas"]')`);
  check(await until(async () => (await count('.block')) === 11), 'the + on a row of the Blocks view adds it');
  await key('z', 2, page);
  await until(async () => (await count('.block')) === 10);

  // Saved, closed, opened again.
  await click(...Object.values(await at("[...d.querySelectorAll('#bar button')].find((b) => b.innerText === 'Fit')")));
  await wait(600);
  await key('s', 2);
  check(await until(async () => !(await dirty())), 'Ctrl+S saves');
  await shoot('canvas.png');
  const shown = () => ask("JSON.stringify([d.getElementById('world').style.transform, [...d.querySelectorAll('.block')].map((b) => [b.dataset.id, b.style.left, b.style.top, (b.querySelector('.result, .made').value ?? b.querySelector('.result, .made').innerText)]), [...d.querySelectorAll('.wire:not(.loose)')].map((w) => w.getAttribute('d'))])");
  const first = await shown();
  const text1 = fs.readFileSync(file, 'utf8');
  await pressIn("[...d.querySelectorAll('#bar button')].find((b) => b.title === 'Zoom in')");
  const zoomed = JSON.parse(await shown())[0];
  check(!text1.includes('\r') && saved().blocks.length === 10 && saved().wires.length === 8, 'the file holds it, with LF line ends');
  await key('w', 2);
  check(await until(() => win.run("!document.querySelector('.tab') && !document.querySelector('.monaco-dialog-box')")), 'Ctrl+W, a key the canvas leaves to VS Code, closes the tab without asking to save');
  check(await press(`[...document.querySelectorAll('.sidebar .monaco-list-row')].find((e) => e.querySelector('.label-name')?.innerText === 'crate')`), 'and opens again from the Pipelines view');
  check(await openPage(), 'the canvas is back');
  await wait(600);
  const again = JSON.parse(await shown());
  check(JSON.stringify(again.slice(1)) === JSON.stringify(JSON.parse(first).slice(1)), 'everything as it was');
  await pressIn("[...d.querySelectorAll('#bar button')].find((b) => b.innerText === 'Fit')");
  await wait(300);
  check(again[0] !== zoomed && JSON.parse(await shown())[0] === again[0], `and the view fits every block, as Fit does: ${again[0]} then ${JSON.parse(await shown())[0]}`);
  check(!(await dirty()) && fs.readFileSync(file, 'utf8') === text1, 'and the file is not changed by it');

  // A file changed outside, with mistakes, still opens and says what is wrong; one that is not JSON says so.
  const odd = saved();
  odd.wires.push({ from: { block: 'b1', port: 'text' }, to: { block: 'b4', port: 'image' } });
  odd.blocks.push({ id: 'b40', kind: 'warp-drive', x: 0, y: 900, settings: {} });
  fs.writeFileSync(file, JSON.stringify(odd));
  check(await until(async () => (await count('.block.wrong')) === 2), 'mistakes made outside show on their blocks');
  await click(...Object.values(await at(q('.problem-count'))));
  await shoot('problems.png');
  fs.writeFileSync(file, '{ "format": 1, ');
  check(await until(() => ask(`!${q('#broken')}.hidden && /not valid JSON/.test(${q('#broken')}.innerText)`)), 'a file that is not JSON says so on the canvas');
  fs.writeFileSync(file, text1);
  check(await until(() => ask(`${q('#broken')}.hidden && d.querySelectorAll('.block').length === 10`)), 'and the canvas comes back when it is put right');
  // Running: words to two pictures, a pick, a larger one; beside them a picture from this PC made larger.
  await key('w', 2);
  await until(() => win.run("!document.querySelector('.tab')"));
  fs.writeFileSync(path.join(work, 'mine.png'), picture(64, 5));
  fs.writeFileSync(path.join(work, 'run.factory.json'), JSON.stringify({
    format: 1, name: 'run',
    blocks: [['b1', 'text', 0, 0, { text: 'a worn military crate' }], ['b2', 'text-to-image', 320, 0, { count: 2 }], ['b3', 'pick', 640, 0, {}], ['b4', 'upscale', 960, 0, {}], ['b5', 'image-file', 0, 320, { file: 'mine.png' }], ['b6', 'upscale', 320, 480, { factor: 3 }]].map(([id, kind, x, y, settings]) => ({ id, kind, x, y, settings })),
    wires: [['b1.text', 'b2.prompt'], ['b2.image', 'b3.in'], ['b3.out', 'b4.image'], ['b5.image', 'b6.image']].map(([a, b]) => ({ from: ends(a), to: ends(b) })),
  }));
  check(await press(`[...document.querySelectorAll('.sidebar .monaco-list-row')].find((e) => e.querySelector('.label-name')?.innerText === 'run')`) && await openPage(), 'a pipeline to run opens');
  const wide = (id, s = 'img') => ask(`(() => { const i = ${block(id, s)}; return i?.complete ? i.naturalWidth : 0; })()`);
  check(await until(async () => (await wide('b5')) === 64), 'an Image file block shows its picture');
  await pressIn(inBar('Run All'));
  await until(dialog);
  await shoot('cost.png');
  const said1 = await goes('Cancel');
  check(/2 calls to OpenAI, about \$0\.09/.test(said1), `before a paid call the cost is asked: ${said1.match(/\d+ calls.*/)?.[0] ?? said1}`);
  await wait(400);
  check(service.calls.length === 0 && (await state('b6')) === 'idle', 'and after Cancel nothing runs');
  await pressIn(inBar('Run All'));
  await goes('Make 2 Pictures');
  check(await until(async () => (await state('b2')) === 'running', 20, 50), 'after a yes the pictures are being made');
  await shoot('running.png');
  check(await until(async () => (await state('b6')) === 'done' && (await wide('b6')) === 192), 'the other branch does not wait: three times larger');
  check(await until(async () => (await state('b3')) === 'pick' && (await ask(`[...${block('b3')}.querySelectorAll('img')].filter((i) => i.naturalWidth === 128).length`)) === 2), 'Pick shows both pictures and waits');
  check((await state('b4')) === 'waiting' && service.calls.every((c) => c.key === 'Bearer stand-in'), 'the block after it waits; the stand-in was given no real key');
  const waitWords = await ask(`${block('b4')}.querySelector('.line .words')?.textContent`);
  check(waitWords === 'Waiting for you to choose in Pick', `and says what for: ${waitWords}`);
  await shoot('pick.png');
  await pressIn(block('b3', '[data-take="t1"]'));
  check(await until(async () => (await state('b4')) === 'done' && (await wide('b4')) === 256), 'a click picks one, and the run goes on by itself');
  await shoot('ran.png');
  const counted = () => ask(`${block('b2', '.count')}?.innerText`);
  await pressIn(block('b2', 'button[title="Previous Result"]'));
  check(await until(async () => (await counted()) === '1 of 2'), 'the arrow goes to the result before');
  await key('z', 2);
  check(await until(async () => (await counted()) === '2 of 2'), 'and Ctrl+Z takes that back');
  await double(...Object.values(await at(block('b1', '.title'))));
  check(await until(() => ask("d.activeElement?.tagName === 'TEXTAREA'")), 'its words can be written at once');
  await win.send('Input.insertText', { text: 'rusty, ' });
  await key('Escape');
  check(await until(async () => (await state('b2')) === 'stale' && (await state('b4')) !== 'done' && (await state('b6')) === 'done'), 'other words put the blocks after them out of date, and no others');
  await shoot('stale.png');
  service.wait = 20000;
  const before2 = service.calls.length;
  await pressIn(block('b2', '.go'));
  await goes('Make 2 Pictures');
  await until(() => service.calls.length === before2 + 2);
  await pressIn(inBar('Stop'));
  check(await until(async () => (await state('b2')) === 'stale' && (await ask(`${inBar('Stop')}.hidden`))), 'Stop ends it');
  service.wait = 50;
  service.refuse = 'rejected by the safety system';
  await pressIn(block('b2', '.go'));
  await goes('Make 2 Pictures');
  check(await until(async () => (await state('b2')) === 'failed' && /will not draw that/.test(await ask(`${block('b2', '.why')}?.innerText`))), 'a refusal is told under the block');
  await key('s', 2);
  await until(async () => !(await dirty()));
  await key('w', 2);
  await until(() => win.run("!document.querySelector('.tab')"));
  await press(`[...document.querySelectorAll('.sidebar .monaco-list-row')].find((e) => e.querySelector('.label-name')?.innerText === 'run')`);
  check(await openPage() && await until(async () => (await wide('b2')) === 128 && (await wide('b6')) === 192), 'closed and opened again, the results are there');
  await double(...Object.values(await at(block('b6', '.picture'))));
  check(await until(() => win.run("[...document.querySelectorAll('.tab')].some((t) => /\\.png/.test(t.innerText))")), 'a double-click on a picture opens it in a tab');
  // The docs open in the editor's own browser, not outside it: the canvas tab's own book, then the Pipelines view's.
  await press("[...document.querySelectorAll('.tab')].find((t) => /^run/.test(t.innerText))");
  await wait(300);
  const before = await win.run("document.querySelectorAll('.tab').length");
  const pressed = await press("[...document.querySelectorAll(\".editor-actions .action-label[aria-label^='Open This Editor in the Docs']\")].find((a) => a.getBoundingClientRect().width > 0)");
  const opened = await until(() => win.run(`document.querySelectorAll('.tab').length > ${before}`));
  if (!opened) log('note', `pressed ${pressed}, tabs: ${await win.run("[...document.querySelectorAll('.tab')].map((t) => t.innerText).join(' | ')")}`);
  check(pressed && opened, "the canvas tab's book opens the docs in a tab");
  const firstPane = await boxOf("[...document.querySelectorAll('.sidebar .pane-header')][0]");
  await mouse('mouseMoved', firstPane.x, firstPane.y);
  await wait(300);
  const tabs = await win.run("document.querySelectorAll('.tab').length");
  await press("[...document.querySelectorAll('.sidebar .pane')][0].querySelector('.action-label[aria-label^=\"Open the Pipelines View in the Docs\"]')");
  check(await until(() => win.run(`document.querySelectorAll('.tab').length > ${tabs}`)), "the Pipelines view's book opens a tab in the editor");
  await wait(1000);
  await shoot('docs.png');

  // A pipeline saved outside the open folder is listed too, with its folder.
  const outside = path.join(T, 'outside');
  fs.mkdirSync(outside);
  const pipes = await boxOf("[...document.querySelectorAll('.sidebar .pane-header')][0]");
  await mouse('mouseMoved', pipes.x, pipes.y);
  await wait(300);
  await press("[...document.querySelectorAll('.sidebar .pane')][0].querySelector('.action-label[aria-label^=\"New Pipeline\"]')");
  await until(() => win.run("!!document.activeElement?.closest('.quick-input-widget')"));
  await win.run('document.activeElement.select()');
  await win.send('Input.insertText', { text: path.join(outside, 'far.factory.json') });
  await wait(500);
  await key('Enter');
  check(await until(() => win.run(`${names}.includes('far') && ${names}.includes('crate')`)), 'a pipeline made outside the open folder is in the Pipelines view too');
  await shoot('outside.png');
  }
  if (PART === 'blocks') {
  // The person's own groups.
  const rowOf = (name) => `[...${pane}.querySelectorAll('.monaco-list-row')].find((e) => e.querySelector('.label-name')?.innerText === '${name}')`;
  const hover = async (find) => { const p = await until(() => boxOf(find)); if (p) await mouse('mouseMoved', p.x, p.y); await wait(300); };
  const inHeader = async (label) => { await hover(`${pane}.querySelector('.pane-header')`); return press(`${pane}.querySelector('.pane-header .action-label[aria-label*="${label}"]')`); };
  const quick = "document.querySelector('.quick-input-widget:not([style*=\"display: none\"])')";
  await inHeader('New Group');
  await until(() => win.run("!!document.activeElement?.closest('.quick-input-widget')"));
  await win.send('Input.insertText', { text: 'images' });
  await wait(300);
  check(/already/.test(await win.run(`${quick}?.innerText ?? ''`)), 'New Group... refuses a name that is there');
  await win.run('document.activeElement.select()');
  await win.send('Input.insertText', { text: 'Crates' });
  await wait(300);
  await key('Enter');
  check(await until(async () => /^Crates, Inputs/.test(await blockRows())), 'and makes a group, on top of the list');
  await shoot('group.png');
  const [from, to] = [await boxOf(rowOf('Image file')), await boxOf(rowOf('Crates'))];
  await win.send('Input.setInterceptDrags', { enabled: true });
  dragged = undefined;
  await drag(from, { x: from.x + 5, y: from.y - 15 });
  const data = await until(() => dragged);
  for (const type of ['dragEnter', 'dragOver', 'dragOver', 'drop']) { await win.send('Input.dispatchDragEvent', { type, ...to, data }); await wait(150); }
  await drop(to);
  await win.send('Input.setInterceptDrags', { enabled: false });
  check(await until(async () => /^Crates, Image file, Inputs, Text, /.test(await blockRows())), `a block is dragged into it: ${(await blockRows()).slice(0, 60)}`);
  await inHeader('More Actions');
  const menuItem = (words) => `[document, ...[...document.querySelectorAll('.shadow-root-host')].map((h) => h.shadowRoot)].flatMap((r) => [...(r?.querySelectorAll('.monaco-menu .action-label') ?? [])]).find((e) => e.innerText.startsWith('${words}'))`;
  await until(() => boxOf(menuItem('Show Groups')));
  check(!!(await boxOf(menuItem('Connect an Assistant'))), 'the ... menu has Show Groups... and Connect an Assistant (MCP)...');
  await shoot('menu.png');
  fs.mkdirSync(path.join(env.EDGEFACTORY_CONNECT_HOME, '.codex'), { recursive: true });
  fs.writeFileSync(path.join(env.EDGEFACTORY_CONNECT_HOME, '.claude.json'), JSON.stringify({ mcpServers: { edgefactory: {} } }));
  const cursorFile = path.join(env.EDGEFACTORY_CONNECT_HOME, '.cursor', 'mcp.json');
  fs.mkdirSync(path.dirname(cursorFile), { recursive: true });
  fs.writeFileSync(cursorFile, JSON.stringify({ mcpServers: { mine: { command: 'x' } } }));
  await press(menuItem('Connect an Assistant'));
  const offers = () => win.run("[...document.querySelectorAll('.quick-input-widget .monaco-list-row')].map((e) => [e.querySelector('.label-name')?.innerText.trim(), e.querySelector('.label-description')?.innerText.trim()].filter(Boolean).join(': ')).join('; ')");
  check(await until(async () => /^Connect Claude Code: connected; Connect Codex.*; Connect Cursor; Copy the Claude Code command: .*; Copy the Codex command: .*; Copy the Cursor entry: .*; Copy a JSON entry: .*; Reveal the server file: /.test(await offers()), 60), `Connect an Assistant has a row for each assistant found, and says how each is connected: ${(await offers()).slice(0, 260)}`);
  await shoot('connect.png');
  // Pressed only when the row says that it writes in this test's own folder.
  const cursorRow = "[...document.querySelectorAll('.quick-input-widget .monaco-list-row')].find((e) => e.innerText.trim().startsWith('Connect Cursor'))";
  const says = await win.run(`${cursorRow}?.innerText ?? ''`);
  const ours = says.includes(cursorFile);
  check(ours, `Connect Cursor says which file it writes: ${says.replace(/\s+/g, ' ').slice(0, 200)}`);
  if (ours) {
    await press(cursorRow);
    const servers = await until(() => { try { const s = JSON.parse(fs.readFileSync(cursorFile, 'utf8')).mcpServers; return s.edgefactory && s; } catch { return undefined; } });
    check(servers?.mine && fs.existsSync(servers.edgefactory.args[0]), 'pressed, EDGEfactory is in it beside what was there, with a server file that is there');
    check(fs.readdirSync(path.dirname(cursorFile)).some((f) => /^mcp\.json\.\d{14}\.edgefactory-backup$/.test(f)), 'and the file as it was is kept');
    await shoot('connected.png');
  } else await key('Escape');
  await inHeader('More Actions');
  await until(() => boxOf(menuItem('Show Groups')));
  await press(menuItem('Show Groups'));
  const entry = (name) => `[...document.querySelectorAll('.quick-input-widget .monaco-list-row')].find((e) => e.innerText.trim().startsWith('${name}'))`;
  await press(entry('Game'));
  check(await until(async () => !/, Game,/.test(await blockRows())), 'a tick taken off hides the group at once');
  await shoot('checklist.png');
  await key('Escape');

  // A block's properties.
  await hover(rowOf('Upscale'));
  await shoot('hover.png');
  check(await press(`${rowOf('Upscale')}?.querySelector('.action-label[aria-label^="Properties"]')`) && await openPage('preview'), 'the gear on a row opens the block\'s properties');
  await until(() => ask(`${q('#name')}.value === 'Upscale'`));
  const fill = async (s, words) => { await pressIn(q(s)); await ask(`${q(s)}.select()`); await win.send('Input.insertText', { text: words }); };
  await fill('#name', 'Make larger');
  await fill('#text', '# Make larger\n\nTurns a **small** picture into a large one.\n\n<script>window.bad = 1</script><img src=x onerror="window.bad = 1">\n\n| Setting | What it does |\n|---|---|\n| Factor | How many times larger |\n');
  check(await until(() => ask(`${q('#preview strong')}?.innerText === 'small' && !!${q('#preview td')} && !d.querySelector('#preview script, #preview img') && !d.defaultView.bad`)), 'the page\'s preview follows the typing, and runs nothing in it');
  await ask(`(() => { const t = ${q('#text')}; const i = t.value.indexOf('large one'); t.setSelectionRange(i, i + 5); })()`);
  await pressIn("[...d.querySelectorAll('.tools button')].find((b) => b.innerText === 'B')");
  check(await until(() => ask(`/\\*\\*large\\*\\* one/.test(${q('#text')}.value) && d.querySelectorAll('#preview strong').length === 2`)), 'the B button makes the chosen words bold');
  check(await until(async () => /Make larger/.test(await blockRows())), 'the new name shows in the list');
  await ask(`(() => { const g = ${q('#category')}; g.value = 'Crates'; g.dispatchEvent(new Event('change')); })()`);
  check(await until(async () => /^Crates, Image file, Make larger, /.test(await blockRows())), 'another category moves it');
  await wait(500);
  await shoot('properties.png');
  await key('w', 2);
  await until(() => win.run("!document.querySelector('.tab')"));

  // The Properties view: the block chosen in the Blocks view, without its page.
  await press(rowOf('Make larger'));
  check(await openPage('name') && await until(() => ask(`${q('#name')}.value === 'Make larger' && !d.getElementById('text') && !${q('.about')}.hidden`)), 'the Properties view shows the block chosen in the Blocks view, without its page');
  await pressIn(q('#description'));
  await key('a', 2);
  await win.send('Input.insertText', { text: 'Four times larger, on this PC.' });
  check(await until(() => ask(`${q('.state')}.innerText === 'Saved'`)), 'what is typed there is kept');
  await press(rowOf('Text'));
  check(await until(() => ask(`${q('#name')}.value === 'Text' && ${q('#inline')}.checked && ${q('.state')}.innerText === ''`)), 'another block chosen shows its own');
  await press(rowOf('Make larger'));
  check(await until(() => ask(`${q('#description')}.value === 'Four times larger, on this PC.'`)), 'and the first again, with its new words');
  await shoot('properties-view.png');
  const editPage = "[...d.querySelectorAll('button')].find((b) => b.innerText === 'Edit the Page...')";
  await ask(`${editPage}.scrollIntoView()`);
  await wait(400);
  await pressIn(editPage);
  check(await until(() => win.run("/Make larger \\(block\\)/.test(document.querySelector('.tab.active')?.innerText ?? '')")), 'Edit the Page... opens its tab');
  await key('w', 2);
  await until(() => win.run("!document.querySelector('.tab')"));

  // An assistant makes a block, over MCP, with the server the extension put in its place.
  const script = (word) => `export default async ({ inputs }) => ({ names: "${word} " + inputs.about.text });`;
  const { kind } = await tell('factory_block_create', { title: 'Name ideas', description: 'Names for a prop, from a few words about it.', group: 'Words', inputs: [{ id: 'about', title: 'About', accepts: ['text'] }], outputs: [{ id: 'names', title: 'Names', type: 'text' }], code: script('The First'), page: '# Name ideas\n\nGives a name.' });
  check(await until(async () => /Words, Name ideas/.test(await blockRows())), 'a block an assistant makes over MCP shows in the list by itself, in its new group');
  fs.writeFileSync(path.join(work, 'own.factory.json'), JSON.stringify({ format: 1, name: 'own', blocks: [{ id: 'b1', kind: 'text', x: 0, y: 0, settings: { text: 'crate' } }, { id: 'b2', kind, x: 320, y: 0, settings: {} }], wires: [{ from: ends('b1.text'), to: ends('b2.about') }] }));
  await press(`[...document.querySelectorAll('.sidebar .monaco-list-row')].find((e) => e.querySelector('.label-name')?.innerText === 'own')`);
  check(await openPage() && await until(async () => (await count('.block.wrong')) === 0 && (await count('.block')) === 2), 'a pipeline with it opens');
  const heads = await ask("[...d.querySelectorAll('#palette .group')].map((e) => e.innerText).join(', ')");
  // The list is drawn again when the pipelines come in: a press just then lands on a row that is new.
  await until(async () => { await ask(`(d.defaultView.row = ${q('#palette [data-kind="upscale"]')})`); await wait(500); return ask(`d.defaultView.row === ${q('#palette [data-kind="upscale"]')}`); });
  await pressIn(q('#palette [data-kind="upscale"]'));
  check(await until(() => ask(`${q('#page')}.classList.contains('open') && ${q('#page strong')}?.innerText === 'small' && !!${q('#page table')} && !${q('#page script')} && !${q('#page img')} && !d.defaultView.bad`)), 'the page of a block with one shows it drawn, safely, beside the drawer');
  await shoot('page-drawn.png');
  await key('Escape');
  check(await until(async () => !(await ask(`${q('#page')}.classList.contains('open')`))), 'Esc takes it away');
  log('note', `the canvas's own list: ${heads.replaceAll('\n', ' ').slice(0, 200)}`);
  await pressIn(inBar('Run All'));
  await until(dialog);
  await shoot('allow.png');
  await goes('Read the Script');
  check(await until(() => win.run("/run\\.mjs/.test(document.querySelector('.tab.active')?.innerText ?? '') && /The First/.test(document.querySelector('.editor-instance .view-lines')?.innerText.replaceAll('\u00a0', ' ') ?? '')")), 'Read the Script opens it, and nothing runs');
  await key('w', 2);
  await openPage();
  check(await until(async () => ['idle', 'done', 'running'].includes(await state('b2'))) && (await state('b2')) === 'idle', 'the block has not run');
  await pressIn(inBar('Run All'));
  const first2 = await goes('Allow and Run');
  check(/Name ideas/.test(first2), `a script asks before its first run: ${first2.split('\n')[0]}`);
  const saysNow = () => ask(`${block('b2', '.made')}?.innerText ?? ''`);
  check(await until(async () => (await state('b2')) === 'done' && /The First crate/.test(await saysNow())), 'and its words show in the block');
  await shoot('own.png');
  await pressIn(block('b2', '.go'));
  check(await until(async () => /2 of 2/.test(await ask(`${block('b2')}.innerText`))) && !(await dialog()), 'the same script is not asked about again');
  await tell('factory_block_update', { kind, code: script('The Second') });
  check(await until(async () => (await state('b2')) === 'stale'), 'a block changed over MCP is out of date');
  await pressIn(inBar('Run All'));
  await goes('Allow and Run');
  check(await until(async () => /The Second crate/.test(await saysNow())), 'and its new script is asked about, then runs');
  await double(...Object.values(await at(block('b2', '.title'))));
  await pressIn("[...d.querySelectorAll('#panel button')].find((b) => b.innerText === 'Guide')");
  check(await openPage('preview') && await until(() => ask(`/Gives a name/.test(${q('#preview')}.innerText)`)), 'Guide in its settings opens its page');
  await key('w', 2);
  await key('w', 2);
  await until(() => win.run("!document.querySelector('.tab')"));

  // A block of EDGEfx's in an editor without EDGEfx says so.
  fs.writeFileSync(path.join(work, 'nofx.factory.json'), JSON.stringify({ format: 1, name: 'nofx', blocks: [{ id: 'b1', kind: 'edgefx-effect', x: 0, y: 0, settings: {} }], wires: [] }));
  await until(() => win.run("[...document.querySelectorAll('.sidebar .monaco-list-row .label-name')].some((e) => e.innerText === 'nofx')"));
  await press(`[...document.querySelectorAll('.sidebar .monaco-list-row')].find((e) => e.querySelector('.label-name')?.innerText === 'nofx')`);
  await openPage();
  await until(async () => (await count('.block')) === 1);
  await pressIn(inBar('Run All'));
  check(await until(async () => /made by EDGEfx, which is not in this editor/.test(await ask(`${block('b1', '.why')}?.innerText ?? ''`))), 'without EDGEfx, its block says what to install');
  await key('w', 2);
  await until(() => win.run("!document.querySelector('.tab')"));

  // A run with nothing written in Text: the error is on the block, a toast goes to it, and the run goes on from it.
  for (const n of [1, 2]) fs.writeFileSync(path.join(work, `ref${n}.png`), picture(64, n));
  fs.writeFileSync(path.join(work, 'err.factory.json'), JSON.stringify({
    format: 1, name: 'err',
    blocks: [['b1', 'text', 0, 0, {}], ['b2', 'text-to-image', 320, 0, {}], ['b3', 'upscale', 640, 0, {}], ['b4', 'image-file', 0, 240, { file: 'ref1.png' }], ['b5', 'image-file', 0, 560, { file: 'ref2.png' }]].map(([id, kind, x, y, settings]) => ({ id, kind, x, y, settings })),
    wires: [['b1.text', 'b2.prompt'], ['b2.image', 'b3.image'], ['b4.image', 'b2.references'], ['b5.image', 'b2.references']].map(([a, b]) => ({ from: ends(a), to: ends(b) })),
  }));
  await press(`[...document.querySelectorAll('.sidebar .monaco-list-row')].find((e) => e.querySelector('.label-name')?.innerText === 'err')`);
  await openPage();
  await until(async () => (await count('.block')) === 5);
  const toast = "document.querySelector('.notifications-toasts')";
  await pressIn(inBar('Run All'));
  check(await until(async () => (await state('b2')) === 'idle' && /It is empty/.test(await ask(`${block('b1', '.why')}?.innerText ?? ''`)) && (await count('.block.failed')) === 1), 'Run All with an empty Text: the Text block says so in red, and no other');
  check(await until(() => win.run(`/Text: It is empty/.test(${toast}?.innerText ?? '')`)), 'a toast says it too');
  check(await ask(`!${inBar('1 error')}.hidden && !${inBar('Clear Errors')}.hidden && !${inBar('Resume')}.hidden && /0 of 2 done/.test(${q('#bar')}.innerText)`), 'the bar has the error, Clear Errors, Resume and how far the run is');
  await shoot('error.png');
  await drag(await at(q('#paper'), 0.7, 0.8), await at(q('#paper'), 0.95, 0.1));
  await drop(await at(q('#paper'), 0.95, 0.1));
  const placed = () => ask(`(() => { const r = ${block('b1')}.getBoundingClientRect(); return Math.abs(r.x + r.width / 2 - 130 - d.defaultView.innerWidth / 2) < 20; })()`);
  await press(`[...${toast}.querySelectorAll('.monaco-button')].find((b) => b.innerText === 'Show Block')`);
  check(await until(async () => (await placed()) && (await ask(`${block('b1')}.classList.contains('selected')`))), 'Show Block goes to it');
  await pressIn(block('b1', '.edit'));
  await win.send('Input.insertText', { text: 'put the second image on the first' });
  check(await until(async () => (await count('.block.failed')) === 0 && (await ask(`d.activeElement === ${block('b1', '.edit')} && ${inBar('Clear Errors')}.hidden && !!${block('b1', '.resume')}`))), 'words typed in the block itself take the error away, the caret stays, and the block can resume');
  await shoot('fixed.png');

  // The references, in the order they are sent.
  await pressIn(inBar('Fit'));
  await wait(300);
  await click(...Object.values(await at(block('b2', '.gear'))));
  const listed = () => ask("[...d.querySelectorAll('.sources li')].map((r) => r.querySelector('.number').innerText + ' ' + r.querySelector('small').innerText).join(', ')");
  check(await until(async () => (await listed()) === 'Image 1 ref1.png, Image 2 ref2.png'), 'the settings of Text to image number its references');
  await wait(300);
  const second = await at(q('.sources li:nth-child(2)'));
  const above = await at(q('.sources li:nth-child(1)'), 0.5, 0.1);
  await drag(second, above);
  await shoot('order.png');
  await drop(above);
  check(await until(async () => (await listed()) === 'Image 1 ref2.png, Image 2 ref1.png'), 'and one dragged up is sent first');
  await key('z', 2);
  check(await until(async () => (await listed()) === 'Image 1 ref1.png, Image 2 ref2.png'), 'Ctrl+Z takes that back');
  await key('Escape');

  service.wait = 1500;
  await pressIn(block('b1', '.resume'));
  await goes('Make It');
  check(await until(async () => (await count('.working')) === 1 && (await ask(`!${q('#progress')}.hidden && ${q('#progress')}.classList.contains('going') && /Running: 0 of 2 done, 0%/.test(${q('#bar')}.innerText)`)), 40, 50), 'Resume on the block goes on; the block and the canvas show they work');
  check(await ask(`d.defaultView.getComputedStyle(${q('.working')}, '::after').animationName === 'working' && d.defaultView.getComputedStyle(${q('#progress')}, '::after').animationName === 'working'`), 'and both lines move, with the animations of Windows off too');
  await shoot('working.png');
  check(await until(async () => (await state('b3')) === 'done' && (await ask(`${q('#progress')}.hidden && ${inBar('Resume')}.hidden`))), 'to the end, and then the bar is quiet');
  const sent = service.calls.at(-1).body;
  check(/reference-1\.png[^]*reference-2\.png/.test(sent), 'the references went along');
  service.wait = 50;
  service.refuse = 'rejected by the safety system';
  await pressIn(block('b2', '.go'));
  await goes('Make It');
  check(await until(() => win.run(`/Text to image: OpenAI will not draw that/.test(${toast}?.innerText ?? '')`)) && (await count('.block.failed')) === 1, 'a refusal while running is a toast and a red block too');
  await shoot('refusal.png');
  await pressIn(block('b2', '.clear'));
  check(await until(async () => (await count('.block.failed')) === 0 && (await ask(`${inBar('Clear Errors')}.hidden && ${inBar('Resume')}.hidden`))) && (await state('b2')) === 'done', 'its ✕ takes the error away; its older result holds');
  service.refuse = '';
  }
  const pipesPane = "[...document.querySelectorAll('.sidebar .pane')].find((p) => /^pipelines$/i.test(p.querySelector('.pane-header .title')?.innerText ?? ''))";
  const pipeRow = (name) => `[...${pipesPane}.querySelectorAll('.monaco-list-row')].find((e) => e.querySelector('.label-name')?.innerText === '${name}')`;
  // What the parts pipes and quick both start from: two pipelines, and a group in the Pipelines view with one of them.
  const innerFile = path.join(work, 'inner.factory.json');
  const innerOf = (extra = []) => JSON.stringify({ format: 1, name: 'inner', blocks: [['b1', 'text', 0, 0, { text: 'a crate' }], ['b2', 'text-to-image', 320, 0, {}], ['b3', 'upscale', 640, 0, {}], ...extra].map(([id, kind, x, y, settings]) => ({ id, kind, x, y, settings })), wires: [['b1.text', 'b2.prompt'], ['b2.image', 'b3.image']].map(([a, b]) => ({ from: ends(a), to: ends(b) })) });
  const outerFile = path.join(work, 'outer.factory.json');
  const twoFiles = () => { fs.writeFileSync(innerFile, innerOf()); fs.writeFileSync(outerFile, JSON.stringify({ format: 1, name: 'outer', blocks: [], wires: [] })); };
  const hover = async (find) => { const p = await until(() => boxOf(find)); if (p) await mouse('mouseMoved', p.x, p.y); await wait(300); };
  const inMenu = (words) => `[document, ...[...document.querySelectorAll('.shadow-root-host')].map((h) => h.shadowRoot)].flatMap((r) => [...(r?.querySelectorAll('.monaco-menu .action-label') ?? [])]).find((e) => e.innerText.trim() === '${words}')`;
  const fromMenu = async (at, words) => { await mouse('mouseMoved', at.x, at.y); for (const t of ['mousePressed', 'mouseReleased']) await mouse(t, at.x, at.y, { button: 'right' }); await until(() => boxOf(inMenu(words))); await wait(400); return press(inMenu(words)); }; // a menu takes no press while it opens
  const tab = (name) => press(`[...document.querySelectorAll('.tab')].find((t) => t.innerText.startsWith('${name}'))`);
  const pipeRows = () => win.run(`[...${pipesPane}.querySelectorAll('.monaco-list-row .label-name')].map((e) => e.innerText).join(', ')`);
  const kits = async () => {
    await hover(`${pipesPane}.querySelector('.pane-header')`);
    await press(`${pipesPane}.querySelector('.pane-header .action-label[aria-label*="New Group"]')`);
    await until(() => win.run("!!document.activeElement?.closest('.quick-input-widget')"));
    await win.send('Input.insertText', { text: 'Kits' });
    await wait(300);
    await key('Enter');
    check(await until(async () => /^Kits, /.test(await pipeRows())), `New Group... on the Pipelines view makes a group: ${await pipeRows()}`);
    const inKits = () => win.run(`${pipeRow('inner')}?.getAttribute('aria-level') === '2' && ${pipeRow('outer')}?.getAttribute('aria-level') === '1'`);
    check(!(await inKits()), 'before the drag, every pipeline is in no group');
    const [pFrom, pTo] = [await boxOf(pipeRow('inner')), await boxOf(pipeRow('Kits'))];
    await win.send('Input.setInterceptDrags', { enabled: true });
    dragged = undefined;
    await drag(pFrom, { x: pFrom.x + 5, y: pFrom.y - 15 });
    const pData = await until(() => dragged);
    for (const type of ['dragEnter', 'dragOver', 'dragOver', 'drop']) { await win.send('Input.dispatchDragEvent', { type, ...pTo, data: pData }); await wait(150); }
    await drop(pTo);
    await win.send('Input.setInterceptDrags', { enabled: false });
    check(await until(async () => /^Kits, inner, /.test(await pipeRows()) && (await inKits())), `a pipeline is dragged into it: ${await pipeRows()}`);
  };
  if (PART === 'pipes') {
  twoFiles();
  // A pipeline as a block: the Pipelines drawer, its ports, and the file it is written as.
  // The first canvas of a window, from the press on: how long it is empty.
  await until(() => boxOf(pipeRow('inner')));
  await win.run(`(() => { window.lines = 0; const p = ${pipesPane}; const go = () => { if (p.querySelector('.monaco-progress-container.active')) window.lines++; requestAnimationFrame(go); }; go(); return 1; })()`);
  frames.length = 0;
  await win.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
  const pressed = Date.now();
  await press(pipeRow('inner'));
  const pageAt = (await openPage()) && Date.now() - pressed;
  await until(() => ask("d.querySelectorAll('.block').length > 0"), 400, 20);
  const blocksAt = Date.now() - pressed;
  check((await until(() => ask('!d.getElementById("opening")'))) && (await count('.block')) > 0, 'the line that says it opens is gone once the blocks are there');
  const opens = await ask(`(() => { const o = d.createElement('div'); o.id = 'opening'; d.body.append(o); const s = d.defaultView.getComputedStyle(o, '::after'); const is = [s.backgroundColor, ...d.getAnimations().filter((a) => a.effect.target === o).map((a) => Object.keys(a.effect.getKeyframes()[0]).find((k) => ['transform', 'opacity', 'left'].includes(k)))].join(' '); o.remove(); return is; })()`);
  check(/^rgb\(252, 238, 10\)/.test(opens) && /transform/.test(opens) && !/left/.test(opens), `while it opens a yellow line moves, by what goes on while the page is busy: ${opens}`);
  await win.send('Page.stopScreencast');
  frames.forEach((f, i) => fs.writeFileSync(path.join(T, `first-${String(i).padStart(2, '0')}.png`), Buffer.from(f, 'base64')));
  check((await win.run('window.lines')) > 0, `the Pipelines view's line moved while it opened (${await win.run('window.lines')} frames)`);
  log('note', `the first canvas: its page after ${pageAt} ms, its blocks after ${blocksAt} ms`);
  await key('w', 2);
  await until(() => win.run("!document.querySelector('.tab')"));
  check(await until(() => boxOf(pipeRow('outer'))) && await press(pipeRow('outer')) && await openPage() && await until(() => ask("d.querySelectorAll('#rail button').length === 2 && d.querySelectorAll('#palette .group').length > 0")), 'a canvas has a Pipelines button below Blocks');
  await wait(300);
  await pressIn("[...d.querySelectorAll('#rail button')].find((b) => b.innerText === 'Pipelines')");
  const drawerKinds = () => ask("[...d.querySelectorAll('#palette [data-kind]')].map((k) => k.innerText).join(', ')");
  check(await until(async () => /\binner\b/.test(await drawerKinds()) && !/\bouter\b/.test(await drawerKinds()) && (await ask(`${q('#palette h2')}.innerText`)) === 'Pipelines'), `the Pipelines drawer has the other pipelines, not this one: ${await drawerKinds()}`);
  const innerRow = "[...d.querySelectorAll('#palette [data-kind]')].find((k) => k.innerText === 'inner')";
  const onPaper = await at(q('#paper'), 0.6, 0.4);
  await drag(await at(innerRow), onPaper);
  await drop(onPaper);
  const portsOf = (side) => ask(`[...d.querySelectorAll('.block [data-side="${side}"]')].map((p) => p.innerText.trim()).join(', ')`);
  check(await until(async () => (await count('.block')) === 1 && (await portsOf('in')) === 'Text to image: References' && (await portsOf('out')) === 'Upscale: Image'), `dropped, it is one block with the pipeline's loose ends as ports: ${await portsOf('in')} / ${await portsOf('out')}`);
  // A wire into one of its ports, from a block of the Blocks drawer.
  await pressIn("[...d.querySelectorAll('#rail button')].find((b) => b.innerText === 'Blocks')");
  await until(() => ask(`!!${q('#palette [data-kind="image-file"]')}`));
  const left = await at(q('#paper'), 0.25, 0.4);
  await drag(await at(q('#palette [data-kind="image-file"]')), left);
  await drop(left);
  await until(async () => (await count('.block')) === 2);
  // A click in an Image file block asks for its file; a double-click on its picture opens that, and asks for nothing.
  fs.writeFileSync(path.join(work, 'mine.png'), picture(64, 5));
  const asks = () => win.run("(() => { const w = document.querySelector('.quick-input-widget'); return !!w && w.style.display !== 'none' && /Image file/.test(w.innerText); })()");
  await pressIn("[...d.querySelectorAll('.result.choose')].find((e) => /Click to choose a file/.test(e.innerText))");
  check(await until(asks), 'a click in an empty Image file block asks for its file');
  await wait(400);
  await key('a', 2);
  await win.send('Input.insertText', { text: path.join(work, 'mine.png') });
  await wait(500);
  await key('Enter');
  check(await until(() => ask(`${q('.picture.choose img')}?.naturalWidth === 64`)), 'and shows the one chosen');
  await double(...Object.values(await at(q('.picture.choose'))));
  check(await until(() => win.run("/mine\\.png/.test(document.querySelector('.tab.active')?.innerText ?? '')")) && !(await wait(600)) && !(await asks()), 'a double-click on the picture opens it and asks for nothing');
  await key('w', 2);
  await openPage();
  await until(() => ask(`${q('.picture.choose img')}?.naturalWidth === 64`));
  await pressIn(q('.picture.choose'));
  check(await until(asks), 'a click on the picture asks for another');
  await key('Escape');
  await until(async () => !(await asks()));
  const pipeId = await ask("[...d.querySelectorAll('.block')].find((b) => b.querySelector('.title')?.innerText === 'inner').dataset.id");
  const fileId = await ask("[...d.querySelectorAll('.block')].find((b) => b.querySelector('.title')?.innerText === 'Image file').dataset.id");
  const into = await at(q(`[data-id="${pipeId}"] [data-side="in"][data-port="b2.references"] i`));
  await drag(await at(q(`[data-id="${fileId}"] [data-side="out"][data-port="image"] i`)), into);
  await drop(into);
  const wireEnd = () => ask(`(() => { const p = d.querySelector('.wire:not(.loose)'); const port = d.querySelector('[data-id="${pipeId}"] [data-side="in"][data-port="b2.references"] i').getBoundingClientRect(); if (!p) return null; const e = p.getPointAtLength(p.getTotalLength()); const m = p.getScreenCTM(); const x = e.x * m.a + m.e, y = e.y * m.d + m.f; return Math.abs(x - (port.x + port.width / 2)) < 6 && Math.abs(y - (port.y + port.height / 2)) < 6; })()`);
  check(await until(async () => (await count('.wire:not(.loose)')) === 1 && (await wireEnd())), "a wire goes into one of its ports, and ends on that port's row");
  await pressIn("[...d.querySelectorAll('#rail button')].find((b) => b.innerText === 'Pipelines')");
  await shoot('pipeline-block.png');
  await key('s', 2);
  await until(async () => !(await dirty()));
  const outer = JSON.parse(fs.readFileSync(outerFile, 'utf8'));
  const held = outer.blocks.find((b) => b.kind === 'pipeline');
  check(held?.settings.file === 'inner.factory.json' && outer.wires[0]?.to.port === 'b2.references', `the file names the pipeline, relative to it: ${JSON.stringify(held?.settings)}`);
  fs.writeFileSync(innerFile, innerOf([['b4', 'upscale', 640, 300, {}]]));
  const pipeOuts = () => ask(`[...d.querySelectorAll('[data-id="${pipeId}"] [data-side="out"]')].map((p) => p.innerText.trim()).join(', ')`);
  check(await until(async () => (await pipeOuts()) === 'Upscale (b3): Image, Upscale (b4): Image' && (await wireEnd()), 40), `a change to the pipeline gives the block its new ports, and its wire stays on its port: ${await pipeOuts()}`);
  await double(...Object.values(await at(q(`[data-id="${pipeId}"] .title`))));
  check(await until(() => win.run("/^inner/.test(document.querySelector('.tab.active')?.innerText ?? '')")), 'a double-click on it opens the pipeline');
  await key('w', 2);
  // Groups of pipelines in the Pipelines view, and in the drawer.
  await kits();
  // The canvas is in front again.
  await openPage();
  const drawerGroups = () => ask("[...d.querySelectorAll('#palette .group')].map((g) => g.textContent).join(', ')");
  check(await until(async () => (await drawerGroups()) === 'Kits' && (await drawerKinds()) === 'inner'), `and the drawer shows the same groups, without this pipeline: ${await drawerGroups()}`);
  await shoot('pipeline-groups.png');

  // It runs, with a Pick in it whose pictures show on the block.
  fs.writeFileSync(innerFile, JSON.stringify({ format: 1, name: 'inner', blocks: [['b1', 'text', { text: 'a crate' }], ['b2', 'text-to-image', { count: 2 }], ['b5', 'pick', {}], ['b3', 'upscale', { factor: 3 }]].map(([id, kind, settings], i) => ({ id, kind, x: i * 320, y: 0, settings })), wires: [['b1.text', 'b2.prompt'], ['b2.image', 'b5.in'], ['b5.out', 'b3.image']].map(([a, b]) => ({ from: ends(a), to: ends(b) })) }));
  check(await until(async () => (await pipeOuts()) === 'Upscale: Image' && (await state(pipeId)) === 'idle'), 'a pipeline block can run');
  service.wait = 600;
  await pressIn(block(pipeId, '.go'));
  const cost = await goes('Make 2 Pictures');
  check(/inner: Text to image: 2 pictures/.test(cost), `the cost question names the block in it: ${cost.replaceAll('\n', ' ').slice(0, 160)}`);
  check(await until(async () => (await state(pipeId)) === 'running' && (await count('.working')) === 1), 'the block shows it works');
  const takesIn = () => ask(`[...${block(pipeId)}.querySelectorAll('.take img')].filter((i) => i.naturalWidth === 128).length`);
  check(await until(async () => (await state(pipeId)) === 'pick' && (await takesIn()) === 2 && /Waiting for your pick/.test(await ask(`${q('#bar')}.innerText`))), "the pictures of the Pick in it show on the block, and the run waits for the choice");
  check(/reference-1\.png/.test(service.calls.at(-1).body), 'the picture wired into its port was sent');
  await shoot('pipeline-pick.png');
  await pressIn(block(pipeId, '.take[data-take="t1"]'));
  const resultIn = () => ask(`${block(pipeId, '.picture img')}?.naturalWidth`);
  check(await until(async () => (await state(pipeId)) === 'done' && (await resultIn()) === 384), 'one picked goes on, and what comes out shows on the block');
  await shoot('pipeline-done.png');
  // Opened from its block, the pipeline shows what the block made; a choice there is the outer pipeline's.
  await double(...Object.values(await at(block(pipeId, '.title'))));
  await until(() => win.run("/^inner/.test(document.querySelector('.tab.active')?.innerText ?? '')"));
  await openPage();
  const loaded = (id, wide) => ask(`${block(id, '.picture img')}?.naturalWidth === ${wide}`);
  check(await until(async () => (await state('b2')) === 'done' && (await state('b3')) === 'done' && (await loaded('b2', 128)) && (await loaded('b3', 384))), 'opened from its block, the blocks inside show their results');
  check(/Results from outer/.test(await ask(`${q('#look')}.innerText`)), 'and a strip says whose they are');
  await shoot('pipeline-inside.png');
  await pressIn(block('b5', '.take[data-take="t2"]'));
  check(await until(async () => (await ask(`${block('b5', '.take.on')}?.dataset.take`)) === 't2' && (await state('b3')) === 'stale'), 'a pick made there counts');
  await pressIn(block('b5', '.take[data-take="t1"]'));
  await until(async () => (await state('b3')) === 'done');
  await pressIn("[...d.querySelectorAll('#look button')][0]");
  check(await until(async () => (await state('b3')) === 'idle' && (await ask(`${q('#look')}.hidden`))), 'Show Its Own shows that it has none of its own');
  await key('w', 2);
  await openPage();
  await until(async () => (await state(pipeId)) === 'done');
  await key('s', 2);
  await until(async () => !(await dirty()));
  // The same with the pipeline's own canvas open before the one that holds it.
  await key('w', 2);
  await until(() => win.run("!document.querySelector('.tab')"));
  for (const name of ['inner', 'outer']) {
    await press(pipeRow(name));
    await until(() => win.run(`/^${name}/.test(document.querySelector('.tab.active')?.innerText ?? '')`));
    await openPage();
    await until(async () => (await count('.block')) > 1);
    await wait(600);
  }
  await double(...Object.values(await at(block(pipeId, '.title'))));
  await until(() => win.run("/^inner/.test(document.querySelector('.tab.active')?.innerText ?? '')"));
  const again = await until(async () => { await openPage(); return (await loaded('b2', 128)) && (await loaded('b3', 384)) && (await ask(`!${q('#look')}.hidden`)); }, 12, 400);
  check(again, 'and so does a canvas of it that was open already');
  await pressIn(block('b3', '.go'));
  check(await until(async () => /2 of 2/.test(await ask(`${block('b3')}.innerText`))) && fs.existsSync(path.join(work, 'outer.factory', `${pipeId}-b3`, 't2.json')), 'a block run there runs in the outer pipeline');
  await key('w', 2);
  await openPage();
  await until(async () => (await state(pipeId)) === 'done');
  const kept = JSON.parse(fs.readFileSync(outerFile, 'utf8')).blocks.find((b) => b.kind === 'pipeline');
  check(kept.inside?.b5?.take === `${pipeId}-b2/t1` && fs.existsSync(path.join(work, 'outer.factory', `${pipeId}-b2`, 't2.json')) && !fs.existsSync(path.join(work, 'inner.factory')), 'the choice and the results are the outer pipeline\'s');
  service.refuse = 'rejected by the safety system';
  fs.writeFileSync(innerFile, fs.readFileSync(innerFile, 'utf8').replace('a crate', 'a barrel'));
  check(await until(async () => (await state(pipeId)) === 'stale'), 'a change inside puts it out of date');
  await pressIn(block(pipeId, '.go'));
  await goes('Make 2 Pictures');
  const toasts = "document.querySelector('.notifications-toasts')";
  check(await until(async () => (await count('.block.failed')) === 1 && /^Text to image: OpenAI will not draw that/.test(await ask(`${block(pipeId, '.why')}?.innerText ?? ''`))) && await until(() => win.run(`/inner: Text to image: OpenAI will not draw that/.test(${toasts}?.innerText ?? '')`)), 'an error in it is on the block, and the message says where');
  check(/Stopped: /.test(await ask(`${q('#bar')}.innerText`)), 'and the bar says the run stopped');
  await shoot('pipeline-error.png');
  service.refuse = '';
  await pressIn(block(pipeId, '.resume'));
  await goes('Make 2 Pictures');
  check(await until(async () => (await state(pipeId)) === 'pick' && (await takesIn()) === 4), 'Resume on the block goes on from there');
  await pressIn(block(pipeId, '.take[data-take="t4"]'));
  check(await until(async () => (await state(pipeId)) === 'done'), 'to the end');
  // The block is drawn again as its run ends: a double-click then may fall between two drawings.
  const openedResult = await until(async () => {
    await double(...Object.values(await at(block(pipeId, '.picture'))));
    return until(() => win.run("/t\\d-image\\.png/.test(document.querySelector('.tab.active')?.innerText ?? '')"), 8);
  }, 3);
  check(openedResult, 'a double-click on what came out opens it');

  // Cut, copy and paste: VS Code's own menu on a right-click, and its keys. (It uses the clipboard of the desktop it runs on.)
  await key('w', 2);
  await openPage();
  await until(async () => (await count('.block')) === 2);
  const titles = () => ask("[...d.querySelectorAll('.block .title')].map((e) => e.innerText).sort().join(', ')");
  await fromMenu(await at(block(fileId, '.title')), 'Copy');
  await wait(300);
  const there = await at(q('#paper'), 0.88, 0.12);
  await fromMenu(there, 'Paste');
  check(await until(async () => (await titles()) === 'Image file, Image file, inner'), `Copy on a block and Paste on the paper, from the right-click menu: ${await titles()}`);
  const pasted = await at(q('.block.selected header'), 0, 0);
  check(Math.abs(pasted.x - there.x) < 20 && Math.abs(pasted.y - there.y) < 20 && (await until(async () => (await ask(`${q('.block.selected .picture img')}?.naturalWidth`)) === 64)), 'the copy is where the menu was, with its picture');
  await shoot('pasted.png');
  await key('z', 2);
  check(await until(async () => (await count('.block')) === 2), 'Ctrl+Z takes it back');
  const asked = () => win.run("document.querySelector('.quick-input-widget')?.innerText ?? ''");
  /** Chooses the nth thing the blocks become, and gives it a name. */
  const makes = async (nth, name) => {
    await until(async () => /Embed it in this pipeline/.test(await asked()) && /use it here/.test(await asked()) && /keep the blocks/.test(await asked()));
    await wait(300);
    if (!(await win.run("!!document.activeElement?.closest('.quick-input-widget')"))) { log('note', 'the list did not have the focus'); await press("document.querySelector('.quick-input-widget input[type=text], .quick-input-widget input')"); }
    for (let i = 1; i < nth; i++) await key('ArrowDown');
    if (nth === 3) await shoot('make-pipeline.png');
    await key('Enter');
    const named = await until(async () => /2 of 2/.test(await asked()));
    await win.send('Input.insertText', { text: name });
    await wait(300);
    await key('Enter');
    return named;
  };
  // Embedded: only in this file, with the results.
  const calls = service.calls.length;
  const desk = () => (fs.existsSync(path.join(env.LOCALAPPDATA, 'EDGEfactory', 'desk')) ? fs.readdirSync(path.join(env.LOCALAPPDATA, 'EDGEfactory', 'desk')).length : 0);
  const onDesk = desk();
  await until(async () => (await state(pipeId)) === 'done');
  await fromMenu(await at("[...d.querySelectorAll('.block header')].find((h) => /inner/.test(h.innerText))", 0.2, 0.5), 'Make Pipeline...');
  await makes(1, 'Case');
  const caseId = await until(() => ask("[...d.querySelectorAll('.block')].find((b) => b.querySelector('.title')?.innerText === 'Case')?.dataset.id"));
  check(await until(async () => (await titles()) === 'Case, Image file' && (await count('.wire:not(.loose)')) === 1 && (await count('.block.wrong')) === 0 && (await state(caseId)) === 'done' && (await ask(`${block(caseId, '.picture img')}?.naturalWidth`)) === 384), 'embedded, one block is in their place with the wire, and it has their results');
  await shoot('embedded.png');
  await double(...Object.values(await at(block(caseId, '.title'))));
  const way = () => ask(`${q('#way')}.hidden ? '' : ${q('#way')}.innerText.replace(/\\s+/g, ' ')`);
  check(await until(async () => /outer › Case/.test(await way()) && (await titles()) === 'inner' && (await state(pipeId)) === 'done' && (await loaded(pipeId, 384))) && (await win.run("/^outer/.test(document.querySelector('.tab.active')?.innerText ?? '')")), `a double-click opens it in the same tab, its blocks with their results, and the way to it above: ${await way()}`);
  check(await ask(`${block(pipeId, '[data-side="in"]')}.classList.contains('wired') && /outside Case/.test(${block(pipeId, '[data-side="in"]')}.title)`), 'a port with its wire outside shows as wired, and says so');
  await shoot('embedded-inside.png');
  await click(...Object.values(await at(block(pipeId, '.title'))));
  await key('d', 2);
  check(await until(async () => (await titles()) === 'inner, inner'), 'a change there');
  await key('s', 2);
  await until(async () => !(await dirty()));
  const inCase = JSON.parse(fs.readFileSync(outerFile, 'utf8')).blocks.find((b) => b.id === caseId);
  check(inCase?.settings.name === 'Case' && inCase.pipeline.blocks.length === 2 && inCase.pipeline.blocks[0].settings.file === 'inner.factory.json' && !!inCase.pipeline.blocks[0].inside?.b5, 'is in this file, inside its block');
  await double(...Object.values(await at(block(pipeId, '.title'))));
  await until(() => win.run("/^inner/.test(document.querySelector('.tab.active')?.innerText ?? '')"));
  check(await until(async () => { await openPage(); return (await loaded('b3', 384)) && /Results from outer › Case/.test(await ask(`${q('#look')}.innerText`)); }, 12, 400), 'a pipeline from a file in it opens in a tab of its own, with its results there');
  await key('w', 2);
  await openPage();
  await until(async () => (await titles()) === 'inner, inner');
  await click(...Object.values(await at(q('#paper'), 0.35, 0.2)));
  await key('Escape');
  check(await until(async () => (await titles()) === 'Case, Image file' && (await way()) === '' && (await ask(`${block(caseId)}.classList.contains('selected')`))), 'Esc goes back, with its block selected');
  check(service.calls.length === calls && desk() === onDesk, 'nothing was asked of the service, and nothing went on the Desk');
  await key('z', 2);
  await key('z', 2);
  check(await until(async () => (await titles()) === 'Image file, inner' && (await state(pipeId)) === 'done'), 'Ctrl+Z takes the blocks out again');
  await click(...Object.values(await at(block(fileId, '.title'))));
  await click(...Object.values(await at(block(pipeId, '.title'))), { modifiers: 8 });
  await key('x', 2);
  check(await until(async () => (await count('.block')) === 0), 'Ctrl+X cuts the blocks selected');
  await key('v', 2);
  check(await until(async () => (await titles()) === 'Image file, inner' && (await count('.wire:not(.loose)')) === 1), 'and Ctrl+V puts them back in, with the wire between them');
  // Both are selected: a pipeline of them, on the Desk.
  const chosen = await fromMenu(await at("[...d.querySelectorAll('.block.selected .title')].find((t) => t.innerText === 'Image file')"), 'Make Pipeline...');
  check(chosen && await until(() => win.run("(() => { const w = document.querySelector('.quick-input-widget'); return !!w && w.style.display !== 'none' && /Make Pipeline/.test(w.innerText); })()")), 'Make Pipeline... is in the menu');
  check(await makes(3, 'Kit'), 'it asks what the blocks become, and for a name');
  check(await until(async () => /^Desk, Kit, Kits, inner, outer/.test(await pipeRows())), `Make Pipeline... asks for a name and puts it on the Desk, in the Pipelines view: ${await pipeRows()}`);
  const kit = JSON.parse(fs.readFileSync(path.join(env.LOCALAPPDATA, 'EDGEfactory', 'desk', 'Kit.factory.json'), 'utf8'));
  const same = (a, b) => a.toLowerCase() === b.toLowerCase(); // the drive's letter
  const [picked, used] = ['image-file', 'pipeline'].map((k) => kit.blocks.find((b) => b.kind === k)?.settings.file);
  check(kit.name === 'Kit' && kit.wires.length === 1 && same(path.resolve(picked), path.join(work, 'mine.png')) && same(path.resolve(env.LOCALAPPDATA, 'EDGEfactory', 'desk', used), innerFile) && (await count('.block')) === 2, 'with the wire, its picture and the pipeline in it named from there, and the blocks here as they were');
  check(await until(async () => (await drawerGroups()) === 'Desk, Kits'), `and the drawer has it: ${await drawerGroups()}`);
  await shoot('desk.png');
  // Again, and this time in their place: the pipeline block alone, so that the picture's wire goes to the new one.
  await pressIn(inBar('Fit'));
  await wait(300);
  await click(...Object.values(await at(q('#paper'), 0.35, 0.2)));
  const innerAt = await at("[...d.querySelectorAll('.block header')].find((h) => /inner/.test(h.innerText))", 0.2, 0.5);
  await fromMenu(innerAt, 'Make Pipeline...');
  await makes(2, 'Second');
  check(await until(async () => (await titles()) === 'Image file, Second' && (await count('.wire:not(.loose)')) === 1 && (await count('.block.wrong')) === 0), `replaced, the new pipeline is in their place with the wire: ${await titles()}`);
  await shoot('replaced.png');
  await click(...Object.values(await at(q('#paper'), 0.35, 0.2)));
  await key('z', 2);
  check(await until(async () => (await titles()) === 'Image file, inner' && (await count('.wire:not(.loose)')) === 1), 'and Ctrl+Z brings them back');
  // What the window draws while a canvas comes back: no block or wire may be red on the way, nor say it has not run.
  await key('s', 2);
  await until(async () => !(await dirty()));
  await pressIn(inBar('Fit'));
  const film = async (what, act) => {
    frames.length = 0;
    await win.send('Page.startScreencast', { format: 'png', everyNthFrame: 1 });
    await act();
    await wait(1800);
    await win.send('Page.stopScreencast');
    const seen = frames.map((f) => {
      const p = PNG.sync.read(Buffer.from(f, 'base64'));
      let red = 0;
      const k = p.width / 1600;
      for (let y = Math.round(100 * k); y < 660 * k; y++) for (let x = Math.round(620 * k); x < 1590 * k; x++) { const i = (y * p.width + x) * 4; if (p.data[i] > 200 && p.data[i + 1] < 90 && p.data[i + 2] < 120) red++; }
      return red;
    });
    const worst = seen.indexOf(Math.max(...seen));
    fs.writeFileSync(path.join(T, `film-${what}.png`), Buffer.from(frames[worst], 'base64'));
    log('note', `${what}: ${frames.length} pictures of the window, red in each: ${seen.join(' ')}`);
    return seen.every((n) => n < 5);
  };
  await ask('d.defaultView.stays = 1');
  await press(pipeRow('inner'));
  await until(() => win.run("/^inner/.test(document.querySelector('.tab.active')?.innerText ?? '')"));
  await wait(1200);
  check(await film('switch', () => tab('outer')), 'switching back to a canvas shows no red on the way');
  await openPage();
  check((await ask('d.defaultView.stays')) === 1, 'and its page is the one that was left');
  await key('w', 2);
  await wait(500);
  check(await film('open', () => press(pipeRow('outer'))), 'nor does opening one');

  }
  if (PART === 'quick') {
  twoFiles();
  fs.mkdirSync(path.join(env.LOCALAPPDATA, 'EDGEfactory', 'desk'), { recursive: true }); // a file dialog takes no folder that is not there
  await until(() => boxOf(pipeRow('outer')));
  await kits();
  // The other image service: its own settings show in place of OpenAI's, and it is the one asked.
  fs.writeFileSync(path.join(work, 'google.factory.json'), JSON.stringify({ format: 1, name: 'google', blocks: [{ id: 'b1', kind: 'text', x: 0, y: 0, settings: { text: 'a crate' } }, { id: 'b2', kind: 'text-to-image', x: 320, y: 0, settings: {} }], wires: [{ from: ends('b1.text'), to: ends('b2.prompt') }] }));
  await until(() => boxOf(pipeRow('google')));
  await press(pipeRow('google'));
  await openPage();
  await until(async () => (await count('.block')) === 2);
  await pressIn(block('b2', '.gear'));
  const fieldsShown = () => ask("[...d.querySelectorAll('#panel .field:not([hidden]) > label')].map((l) => l.innerText).join(', ')");
  check(await until(async () => (await fieldsShown()) === 'Provider, Shape, Quality, Pictures per run'), `Text to image's settings for OpenAI: ${await fieldsShown()}`);
  await ask(`(() => { const s = ${q('#set-provider')}; s.value = 'gemini'; for (const t of ['input', 'change']) s.dispatchEvent(new Event(t)); })()`);
  check(await until(async () => (await fieldsShown()) === 'Provider, Shape, Resolution, Pictures per run'), `and for Google Gemini: ${await fieldsShown()}`);
  await shoot('gemini.png');
  await pressIn(inBar('Run All')); // the panel is over the block's own button
  const google = await goes('Make It');
  check(/1 call to Google Gemini, about \$0\.03/.test(google) && /thinks/.test(google), `the cost question names it: ${google.replaceAll('\n', ' ').slice(0, 200)}`);
  check(await until(async () => (await state('b2')) === 'done') && service.calls.at(-1).url === '/v1beta/interactions' && service.calls.at(-1).key === 'stand-in', 'and it makes the picture');

  // Quick access: what is dragged under the drawers' buttons stays there, and is dragged onto the paper from there.
  const tools = () => ask("[...d.querySelectorAll('#quick [data-kind]')].map((e) => e.getAttribute('aria-label')).join(', ')");
  const tool = (name) => `[...d.querySelectorAll('#quick [data-kind]')].find((e) => e.getAttribute('aria-label') === '${name}')`;
  const row = (name) => `[...d.querySelectorAll('#palette [data-kind]')].find((e) => e.innerText === '${name}')`;
  const show = async (name) => { const b = `[...d.querySelectorAll('#rail button')].find((b) => b.innerText === '${name}')`; if (!(await ask(`${b}.classList.contains('on')`))) await pressIn(b); await wait(250); };
  await show('Blocks');
  check(await ask("[...d.querySelectorAll('#palette [data-kind]')].every((e) => e.querySelector('svg.tool-icon path'))") && (await ask(q('#quick') + '.innerText')) === 'Drag here', 'every block in the drawer has its icon, and the empty place says what it is for');
  let to = await at(q('#quick'), 0.5, 0.5);
  await drag(await at(row('Text to image')), to);
  check(await ask(`${q('#rail')}.matches('.takes.over')`), 'the place lights up under a block dragged over it');
  await shoot('quick-drag.png');
  await drop(to);
  to = await at(tool('Text to image'), 0.5, 0.1);
  await ask(`${row('Note')}.scrollIntoView({ block: 'nearest' }) ?? 1`); // the last of the list, below its edge
  await drag(await at(row('Note')), to);
  await drop(to);
  await show('Pipelines');
  for (const name of ['inner', 'outer']) { to = await at(q('#quick'), 0.5, 0.9); await drag(await at(row(name)), to); await drop(to); }
  check((await tools()) === 'Note, Text to image, inner, outer', `blocks and pipelines go where they are dropped: ${await tools()}`);
  check(/^Text to image\nMakes a picture/.test(await ask(`${tool('Text to image')}.title`)) && (await ask(`${tool('inner')}.innerText`)) === '' && (await count('.block')) === 2, 'each is an icon with its name in the tooltip, and nothing went onto the paper');
  to = await at(tool('Note'), 0.5, 0.1);
  await drag(await at(tool('inner')), to);
  await drop(to);
  check((await tools()) === 'inner, Note, Text to image, outer', `dragged among themselves, they change places: ${await tools()}`);
  const free = await at(q('#paper'), 0.5, 0.22);
  await drag(await at(tool('Text to image')), free);
  await drop(free);
  check(await until(async () => (await count('.block')) === 3) && (await ask(`${q('.block.selected .title')}.innerText`)) === 'Text to image' && Math.abs((await at(q('.block.selected header'))).x - free.x) < 30, 'dragged onto the paper, one is added where it is dropped');
  await key('z', 2);
  await until(async () => (await count('.block')) === 2);
  const page$ = () => ask(`(() => { const p = ${q('#page')}; return p.classList.contains('open') ? p.querySelector('h2').innerText + ' ' + Math.round(p.getBoundingClientRect().left) : ''; })()`);
  await pressIn(tool('Note'));
  check(await until(async () => (await page$()) === 'Note 260') && (await ask(`${tool('Note')}.classList.contains('on')`)), `a click on one shows its page, beside the drawer: ${await page$()}`);
  await pressIn(tool('Note'));
  check(await until(async () => (await page$()) === ''), 'and a second one takes it away');
  await pressIn("[...d.querySelectorAll('#rail button')].find((b) => b.innerText === 'Pipelines')");
  await wait(250);
  await pressIn(tool('inner'));
  check(await until(async () => (await page$()) === 'inner 52'), `with no drawer out, beside the toolbar: ${await page$()}`);
  await wait(250);
  await shoot('quick-page.png');
  await pressIn("[...d.querySelectorAll('#page header button')].find((b) => b.innerText === 'Open')");
  check(await until(() => win.run("/^inner/.test(document.querySelector('.tab.active')?.innerText ?? '')")), 'Open, at the top of the page of a pipeline, opens it in its tab');
  await tab('google');
  await until(() => win.run("/^google/.test(document.querySelector('.tab.active')?.innerText ?? '')"));
  await openPage();
  await key('Escape');
  await until(async () => (await page$()) === '');
  await double(...Object.values(await at(tool('Note'))));
  await key('Escape');
  check((await count('.block')) === 2, 'clicks and double clicks add nothing');
  await show('Pipelines');
  await shoot('quick.png');
  await fromMenu(await at(tool('Note')), 'Remove from Quick Access');
  check(await until(async () => (await tools()) === 'inner, Text to image, outer'), `Remove from Quick Access, in the right-click menu: ${await tools()}`);
  await key('s', 2);
  await until(async () => !(await dirty()));
  await double(...Object.values(await at(tool('outer'))));
  await until(() => win.run("/^outer/.test(document.querySelector('.tab.active')?.innerText ?? '')"));
  await openPage();
  check(await until(async () => (await tools()) === 'inner, Text to image, outer'), 'a double click on a pipeline opens it in a tab, which has the same tools');
  const had = await count('.block');
  const dropAt = await at(q('#paper'), 0.6, 0.7);
  await drag(await at(tool('outer')), dropAt);
  await drop(dropAt);
  check((await ask(`${tool('outer')}.getAttribute('aria-disabled')`)) === 'true' && /cannot hold itself/.test(await ask(`${q('#note')}.innerText`)) && (await count('.block')) === had, `a pipeline that cannot be in this one is dim, and a drop says why: ${await ask(`${q('#note')}.innerText`)}`);
  await shoot('quick-other.png');
  // A pipeline file that comes while something is dragged: the lists are drawn again after the drop, not under it.
  await drag(await at(tool('Text to image')), dropAt);
  fs.writeFileSync(path.join(work, 'late.factory.json'), JSON.stringify({ format: 1, name: 'late', blocks: [], wires: [] }));
  await until(() => boxOf(pipeRow('late')));
  await wait(800);
  await drop(dropAt);
  check(await until(async () => (await count('.block')) === had + 1), 'a drag goes on when the lists change under it');
  await show('Pipelines');
  check(await until(async () => !!(await ask(`!!${row('late')}`))), 'and they are drawn again after it');

  // New Pipeline...: in the list at once, wherever it is made.
  const listed = async (name, group) => { const from = Date.now(); const there = await until(() => boxOf(pipeRow(name)), 60, 50); log('note', `${name} (${group}): ${there ? `listed after ${Date.now() - from} ms` : 'not listed after 3 s'}`); return !!there; };
  const inQuick = () => until(() => win.run("!!document.activeElement?.matches('.quick-input-widget input')"));
  for (const [name, folder] of [['here', work], ['desked', path.join(env.LOCALAPPDATA, 'EDGEfactory', 'desk')]]) {
    await hover(`${pipesPane}.querySelector('.pane-header')`);
    await press(`${pipesPane}.querySelector('.action-label[aria-label^="New Pipeline"]')`);
    await inQuick();
    await win.run('document.activeElement.select()');
    await win.send('Input.insertText', { text: path.join(folder, `${name}.factory.json`) });
    await wait(500);
    await key('Enter');
    check(await listed(name, 'New Pipeline...'), `New Pipeline... lists ${name} at once`);
  }
  // The + of a group: its name is all it asks for.
  const plus = async (group, name) => {
    await hover(pipeRow(group));
    await press(`${pipeRow(group)}.querySelector('.action-label[aria-label^="New Pipeline in This Group"]')`);
    await inQuick();
    const said = await until(() => win.run("(() => { const w = document.querySelector('.quick-input-widget').innerText; return /Its name/.test(w) && w; })()"));
    await win.send('Input.insertText', { text: name });
    await wait(200);
    if (group === 'Kits') await shoot('group-plus.png');
    await key('Enter');
    return said;
  };
  const under = (name) => win.run(`(() => { const all = [...${pipesPane}.querySelectorAll('.monaco-list-row')]; let i = all.indexOf(${pipeRow(name)}); while (i > 0 && all[i].getAttribute('aria-level') !== '1') i--; return all[i]?.querySelector('.label-name')?.innerText; })()`);
  await press(pipeRow('Kits')); // folded
  await until(async () => !(await boxOf(pipeRow('inner'))));
  const plusSaid = await plus('Kits', 'grouped');
  check(await listed('grouped', 'the + of Kits') && (await until(async () => (await under('grouped')) === 'Kits')) && fs.existsSync(path.join(work, 'grouped.factory.json')), `the + of a group makes one in it, beside the others, and opens the group: ${plusSaid.replaceAll('\n', ' ').slice(0, 160)}`);
  check(await until(() => win.run("/^grouped/.test(document.querySelector('.tab.active')?.innerText ?? '')")), 'and its canvas opens');
  await openPage(); // it takes the focus when it is there, and a box open by then would close
  await plus('Kits', 'grouped');
  check(/in that folder already/.test(await win.run("document.querySelector('.quick-input-widget').innerText")), 'a name that is taken is refused there');
  await key('Escape');
  await key('Escape');
  await plus('Desk', 'on desk');
  check(await listed('on desk', 'the + of the Desk') && (await under('on desk')) === 'Desk', 'and the + of the Desk makes one there');
  // More pipelines than the view has room for, and a new one outside the open folder whose row is below them.
  for (let i = 0; i < 20; i++) fs.writeFileSync(path.join(work, `many${i}.factory.json`), JSON.stringify({ format: 1, name: `many${i}`, blocks: [], wires: [] }));
  await until(() => boxOf(pipeRow('many2')));
  await openPage();
  check(!(await boxOf(pipeRow('outer'))), 'the list is longer than its view');
  const elsewhere = path.join(T, 'elsewhere');
  fs.mkdirSync(elsewhere, { recursive: true });
  await hover(`${pipesPane}.querySelector('.pane-header')`);
  await press(`${pipesPane}.querySelector('.action-label[aria-label^="New Pipeline"]')`);
  await inQuick();
  await win.run('document.activeElement.select()');
  await win.send('Input.insertText', { text: path.join(elsewhere, 'zz.factory.json') });
  await wait(500);
  await key('Enter');
  const inSight = `(() => { const r = ${pipeRow('zz')}?.getBoundingClientRect(), p = ${pipesPane}.querySelector('.pane-body').getBoundingClientRect(); return !!r && r.top >= p.top - 1 && r.bottom <= p.bottom + 1 && ${pipeRow('zz')}.classList.contains('selected'); })()`;
  check(await until(() => win.run(inSight), 60, 50), 'a new pipeline whose row is below those that fit is scrolled to, and selected');
  await shoot('new-far.png');
  }
  if (PART === 'judge') {
  // A model chooses between the two results of one block and a file; only the one it chose goes on, and a click overrules it.
  service.wait = 50;
  fs.writeFileSync(path.join(work, 'mine.png'), picture(64, 5));
  fs.writeFileSync(path.join(work, 'best.factory.json'), JSON.stringify({ format: 1, name: 'best', blocks: [['b1', 'text', 0, 0, { text: 'a mug' }], ['b2', 'text-to-image', 320, 0, { count: 2 }], ['b3', 'image-file', 320, 420, { file: 'mine.png' }], ['b4', 'judge', 640, 0, {}], ['b5', 'upscale', 960, 0, {}]].map(([id, kind, x, y, settings]) => ({ id, kind, x, y, settings })), wires: [['b1.text', 'b2.prompt'], ['b2.image', 'b4.in'], ['b3.image', 'b4.in'], ['b4.out', 'b5.image']].map(([from, to]) => ({ from: ends(from), to: ends(to) })) }));
  await until(() => boxOf(pipeRow('best')));
  await press(pipeRow('best'));
  await openPage();
  await until(async () => (await count('.block')) === 5);
  const numbers = () => ask(`[...${block('b4')}.querySelectorAll('.take')].map((t) => t.querySelector('.number').innerText + ' ' + t.dataset.take + (t.classList.contains('on') ? '*' : '')).join(', ')`);
  const verdict = () => ask(`${block('b4', '.verdict')}?.innerText ?? ''`);
  check((await count('#wires .wrong')) === 0, 'pictures of a block and a file are wired into a Judge, and it on to Upscale');
  await pressIn(inBar('Run All'));
  await goes('Make 2 Pictures').catch(() => undefined);
  check(await until(async () => (await state('b2')) === 'done' && /does not say what to go by/.test(await ask(`${block('b4', '.why')}?.innerText ?? ''`))) && (await numbers()) === '1 b2/t1, 2 b2/t2, 3 b3/t0', `with no words in it, it says so, and shows what it will look at, numbered: ${await numbers()}`);
  await pressIn(block('b4', '.edit'));
  await win.send('Input.insertText', { text: 'the more detailed one' });
  await until(async () => (await count('.block.failed')) === 0);
  await key('s', 2);
  await pressIn(inBar('Run All'));
  const cost = await goes('Ask It');
  check(/1 call to OpenAI, less than \$0\.01/.test(cost) && /Judge: looks at 3, less than/.test(cost) && /long thinking/.test(cost), `the question says how many it looks at and what that costs: ${cost.replaceAll('\n', ' ').slice(0, 260)}`);
  check(await until(async () => (await state('b4')) === 'done' && (await state('b5')) === 'done') && (await numbers()) === '1 b2/t1, 2 b2/t2*, 3 b3/t0', `the one it chose is framed, and goes on: ${await numbers()}`);
  check((await verdict()) === 'Image 2: Its edges are cleaner and it shows more detail.', `and why: ${await verdict()}`);
  check(/What to go by: the more detailed one/.test(service.calls.at(-1).body) && service.calls.at(-1).key === 'Bearer stand-in' && JSON.parse(fs.readFileSync(path.join(work, 'best.factory', 'b5', 't1.json'), 'utf8')).inputs.image[0] === 'b2/t2', 'what is written in it was asked, and Upscale took the second');
  await shoot('judge.png');
  const asked2 = service.calls.length;
  await pressIn(block('b4', '.take:nth-child(3)'));
  check(await until(async () => (await numbers()) === '1 b2/t1, 2 b2/t2, 3 b3/t0*') && (await verdict()) === 'You chose Image 3. The model chose Image 2: Its edges are cleaner and it shows more detail.' && (await state('b5')) === 'stale', `a click on another overrules it: ${await verdict()}`);
  // Run On: from the choice to Upscale, without asking the model again; not on the block before, whose Judge is done.
  const goesOn = (id) => ask(`${block(id, '.run-on')}?.innerText ?? ''`);
  check((await goesOn('b4')) === 'Run On: Upscale' && !(await goesOn('b2')) && !(await goesOn('b3')) && !(await goesOn('b5')), `it offers to go on: ${await goesOn('b4')}`);
  await shoot('judge-overruled.png');
  await pressIn(block('b4', '.run-on'));
  check(await until(async () => (await state('b5')) === 'done' && !(await goesOn('b4'))) && service.calls.length === asked2 && JSON.parse(fs.readFileSync(path.join(work, 'best.factory', 'b5', 't2.json'), 'utf8')).inputs.image[0].startsWith('file:'), 'Run On runs only what comes after, then goes');
  await pressIn(block('b4', '.take:nth-child(2)'));
  check(await until(async () => (await verdict()).startsWith('Image 2:') && (await goesOn('b4')) === 'Run On: Upscale') && service.calls.length === asked2, "a click on the model's own takes that back, and nothing was asked again");
  await pressIn(block('b4', '.gear'));
  const inPanel = () => ask("[...d.querySelectorAll('#panel .field:not([hidden]) > label')].map((l) => l.innerText).join(', ') + ' | ' + [...d.querySelectorAll('.sources li')].map((r) => r.querySelector('.number').innerText).join() + ' | ' + d.querySelector('.sources .hint').innerText");
  check(await until(async () => /^In, in order, What to go by, Provider \| 1,2 \| Numbered in this order/.test(await inPanel())), `its settings: ${await inPanel()}`);
  await shoot('judge-settings.png');
  const drag2 = [await at(q('.sources li:nth-child(2)')), await at(q('.sources li:nth-child(1)'), 0.5, 0.1)];
  await drag(...drag2);
  await drop(drag2[1]);
  check(await until(async () => (await numbers()) === '1 b3/t0, 2 b2/t1, 3 b2/t2*' && (await state('b4')) === 'stale'), `another order numbers them anew, and it is to be asked again: ${await numbers()}`);
  // A model answers a question; the other way is skipped, a click overrules it, and one it is not sure of waits. The same in a pipeline block.
  fs.writeFileSync(path.join(work, 'fork.factory.json'), JSON.stringify({ format: 1, name: 'fork', blocks: [
    ...[['b1', 'image-file', 0, 0, { file: 'mine.png' }], ['b2', 'yes-or-no', 320, 0, {}], ['b3', 'upscale', 640, 0, {}], ['b4', 'upscale', 640, 380, {}]].map(([id, kind, x, y, settings]) => ({ id, kind, x, y, settings })),
    { id: 'b5', kind: 'pipeline', x: 960, y: 0, settings: { name: 'Check' }, pipeline: { blocks: [{ id: 'b6', kind: 'yes-or-no', x: 0, y: 0, settings: { prompt: 'Is it sharp?' } }, { id: 'b7', kind: 'upscale', x: 320, y: 0, settings: {} }], wires: [{ from: ends('b6.yes'), to: ends('b7.image') }] } },
  ], wires: [['b1.image', 'b2.in'], ['b2.yes', 'b3.image'], ['b2.no', 'b4.image'], ['b3.image', 'b5.b6.in']].map(([from, to]) => ({ from: ends(from), to: { block: to.split('.')[0], port: to.split('.').slice(1).join('.') } })) }));
  await until(() => boxOf(pipeRow('fork')));
  await press(pipeRow('fork'));
  await openPage();
  await until(async () => (await count('.block')) === 5);
  const how = async () => (await Promise.all(['b2', 'b3', 'b4', 'b5'].map(state))).join();
  const says = (id) => ask(`[...${block(id)}.querySelectorAll('.verdict, .made .line .words, .inner')].map((x) => x.innerText).join(' | ')`);
  const pressed = (id) => ask(`${block(id, '.ways [aria-pressed=true]')}?.innerText ?? ''`);
  const way = (id, name) => pressIn(block(id, `.ways [data-way=${name}]`));
  check((await count('#wires .wrong')) === 0 && await until(async () => (await ask(`!!${block('b2', '.made img')}`))) && /Not asked yet: run it, or click Yes or No/.test(await says('b2')), `a picture goes into a Yes or No, which shows it, and both its ways into Upscale: ${await says('b2')}`);
  await pressIn(block('b2', '.edit'));
  await win.send('Input.insertText', { text: 'is there a car?' });
  await key('s', 2);
  service.answer = 'yes';
  const asked3 = service.calls.length;
  await pressIn(inBar('Run All'));
  const ask2 = await goes('Ask 2 Times');
  check(/2 calls to OpenAI/.test(ask2) && /if a Yes or No sends it there/.test(ask2), `the question before it: ${ask2.replaceAll('\n', ' ').slice(0, 300)}`);
  check(await until(async () => (await how()) === 'done,done,skipped,done') && service.calls.length === asked3 + 2, `yes: that way runs, the other is skipped: ${await how()}`);
  check((await says('b4')) === 'Skipped: Yes or No said Yes' && (await pressed('b2')) === 'Yes' && /^Yes: Its edges/.test(await says('b2')) && !(await ask(`!!${block('b4', '.go')}`)), `it says why it is skipped: ${await says('b4')} / ${await says('b2')}`);
  check(/Yes or No \| Yes: Its edges/.test(await says('b5')) && (await pressed('b5')) === 'Yes', `the pipeline block shows the answer in it: ${await says('b5')}`);
  const faded = await ask(`(() => { const b = ${block('b4')}, v = d.defaultView, o = (e) => { let n = 1; for (; e; e = e.parentElement) n *= v.getComputedStyle(e).opacity; return n; }; return [o(b.querySelector('header')), o(b.querySelector('.line .words'))].join(); })()`);
  check(faded === '0.5,1', `a skipped block is dim, and why is plain to read: ${faded}`);
  await shoot('yesno.png');
  await way('b2', 'no');
  check(await until(async () => /^done,skipped,idle/.test(await how())) && /^You said No\. The model said Yes: Its edges/.test(await says('b2')) && (await ask(`${block('b2', '.run-on')}?.innerText ?? ''`)) === 'Run On: Upscale', `a click on No sends it the other way: ${await how()}, ${await says('b2')}`);
  check((await state('b5')) === 'skipped' && /^Skipped: /.test((await says('b5')).split(' | ').at(-1)), `and what is after the first way is skipped, a pipeline block too: ${await says('b5')}`);
  await pressIn(block('b2', '.run-on'));
  check(await until(async () => (await state('b4')) === 'done') && service.calls.length === asked3 + 2, 'Run On runs the way chosen, and the model is not asked again');
  await shoot('yesno-overruled.png');
  await way('b2', 'yes');
  await until(async () => (await how()) === 'done,done,skipped,done');
  service.answer = 'not sure';
  await pressIn(block('b5', '.go'));
  await goes('Ask It');
  check(await until(async () => /Yes or No: choose Yes or No/.test(await says('b5')) && /Not sure: /.test(await says('b5'))) && (await state('b5')) === 'pick', `in a pipeline block, one it is not sure of asks for you: ${await says('b5')}`);
  await shoot('yesno-unsure.png');
  await way('b5', 'yes');
  check(await until(async () => (await state('b5')) === 'done') && (await pressed('b5')) === 'Yes', `and goes on when you answer there: ${await says('b5')}`);
  await pressIn(block('b2', '.go'));
  await goes('Ask It');
  check(await until(async () => (await state('b2')) === 'pick') && /Choose Yes or No to go on/.test(await says('b2')) && !(await pressed('b2')), `and on the canvas: ${await says('b2')}`);
  await shoot('yesno-unsure-2.png');
  }
  if (PART === 'models') {
  service.wait = 50;
  fs.writeFileSync(path.join(work, 'mine.png'), picture(64, 5));
  // Four views become a model at Tripo: the plan is asked once, credits are said, a stopped one is fetched at no new cost.
  fs.writeFileSync(path.join(work, 'model.factory.json'), JSON.stringify({ format: 1, name: 'model', blocks: [['b1', 'image-file', 0, 0, { file: 'mine.png' }], ['b2', 'image-to-views', 320, 0, {}], ['b3', 'image-to-3d', 640, 0, {}]].map(([id, kind, x, y, settings]) => ({ id, kind, x, y, settings })), wires: [['b1.image', 'b2.image'], ['b2.views', 'b3.image']].map(([from, to]) => ({ from: ends(from), to: ends(to) })) }));
  await until(() => boxOf(pipeRow('model')));
  await press(pipeRow('model'));
  await openPage();
  await until(async () => (await count('.block')) === 3);
  tripo.ready = false;
  await pressIn(block('b2', '.onward'));
  const plans = () => win.run("[...document.querySelectorAll('.quick-input-widget:not([style*=\"display: none\"]) .monaco-list-row')].map((r) => r.innerText.replaceAll('\\n', ' ')).join(' | ')");
  check(await until(async () => /Paid plan.*Free plan.*Tripo keeps all rights.*terms/.test(await plans())), `the first model asks which plan the key is on: ${await plans()}`);
  await shoot('tripo-plan.png');
  await press("[...document.querySelectorAll('.quick-input-widget .monaco-list-row')].find((r) => /Free plan/.test(r.innerText))");
  const credits = await goes('Run Them');
  check(/2 calls to OpenAI and Tripo, about \$0\.11 and 60 Tripo credits/.test(credits) && /Image to 3D: 1 model, 60 credits/.test(credits) && /has 500 credits left/.test(credits), `the cost is in dollars and in Tripo's credits: ${credits.replaceAll('\n', ' ').slice(0, 260)}`);
  const line3 = () => ask(`${block('b3', '.made .line .words')}?.innerText ?? ''`);
  check(await until(async () => (await line3()) === 'Making the shape: 40%'), `it says how far it is: ${await line3()}`);
  await shoot('model-running.png');
  await pressIn(inBar('Stop'));
  check(await until(async () => /^Begun before and not fetched yet/.test(await line3())), `stopped, it says that it is begun: ${await line3()}`);
  tripo.ready = true;
  await pressIn(block('b3', '.go'));
  const rest = await goes('Make It');
  check(/20 Tripo credits/.test(rest) && /the texture of the model already begun/.test(rest), `the rest costs only the texture: ${rest.replaceAll('\n', ' ').slice(0, 200)}`);
  check(await until(async () => (await state('b3')) === 'done') && tripo.calls.map((c) => c.url.split('/').pop()).join() === 'multiview-to-model,texture', `and the shape is not made twice: ${tripo.calls.map((c) => c.url).join()}`);
  check(await until(() => ask(`${block('b3', '.made img')}?.naturalWidth === 256`)) && /rights are Tripo's/.test(await ask(`${block('b3', '.terms')}?.innerText ?? ''`)), "the block shows Tripo's picture of it, and that a free plan's model is Tripo's");
  const kept3 = JSON.parse(fs.readFileSync(path.join(work, 'model.factory', 'b3', 't1.json'), 'utf8'));
  check(kept3.plan === 'free' && kept3.credits === 60 && fs.existsSync(path.join(work, 'model.factory', 'b3', kept3.outputs.model.file)) && !fs.existsSync(path.join(work, 'model.factory', 'b3', 'begun.json')), `what is kept: ${JSON.stringify(kept3).slice(0, 260)}`);
  await shoot('model.png');
  // The model turns in its block once it is clicked, and is left as it was turned.
  const model = (id) => block(id, '.model');
  const turns = (id) => ask(`!!${block(id, '.model.turning canvas')}`);
  const still = (id) => ask(`${block(id, '.model img')}?.src ?? ''`);
  /** The colours in the middle of a model's picture, left and right of it. */
  const seen = (id) => page.run(`(async () => { const d = document.getElementById('active-frame').contentDocument; const i = ${block(id, '.model img')}; if (!i) return ''; await i.decode(); const c = d.createElement('canvas'); [c.width, c.height] = [i.naturalWidth, i.naturalHeight]; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return [0.35, 0.65].map((w) => { const [r, g, b, a] = x.getImageData(c.width * w, c.height / 2, 1, 1).data; return !a ? 'none' : r > 1.5 * g && r > 1.5 * b ? 'red' : g > 1.5 * r && g > 1.5 * b ? 'green' : b > 1.5 * r && b > 1.5 * g ? 'blue' : [r, g, b].join('/'); }).join(); })()`);
  const its = await still('b3');
  await pressIn(model('b3'));
  check(await until(() => turns('b3')), `a click on it brings the model itself: ${await ask(`${model('b3')}.innerText`)}`);
  await shoot('model-turning.png');
  await key('Escape');
  const first = await seen('b3');
  check(!(await turns('b3')) && /^data:image\/png/.test(await still('b3')) && (await still('b3')) !== its, `Esc leaves a picture of it as it was: ${first}`);
  await pressIn(model('b3'));
  await until(() => turns('b3'));
  const placed = () => ask(`${block('b3')}.style.left + ${q('#world')}.style.transform`);
  const was = await placed();
  const [mid, side] = [await at(model('b3')), await at(model('b3'), 0.05)];
  await drag(mid, side);
  await drop(side);
  await win.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: mid.x, y: mid.y, deltaX: 0, deltaY: -200 });
  await wait(200);
  await shoot('model-turned.png');
  check((await turns('b3')) && (await placed()) === was, 'a drag and the wheel are for the model: the block and the paper stay');
  await click((await at(q('#paper'), 0.6, 0.9)).x, (await at(q('#paper'), 0.6, 0.9)).y);
  const after = await seen('b3');
  check(!(await turns('b3')) && after !== first && /red|green|blue|\d/.test(after), `a click on the paper ends it, and its picture is as it was turned: ${first}, then ${after}`);
  await pressIn(model('b3'));
  await until(() => turns('b3'));
  await drag(mid, side);
  await drop(side);
  await double(mid.x, mid.y);
  await wait(200);
  await key('Escape');
  check((await seen('b3')) === first, `a double-click turns it back to how it was at first: ${await seen('b3')}`);
  const paperAt = () => ask(`${q('#world')}.style.transform`);
  const before = await paperAt();
  await pressIn(block('b3', '.gear'));
  const covered = () => ask(`${block('b3')}.getBoundingClientRect().right > ${q('#panel')}.getBoundingClientRect().left`);
  check(await until(async () => (await ask(`${q('#panel')}.classList.contains('open')`)) && !(await covered())) && (await paperAt()) !== before, "a block's settings do not lie over it: the canvas moves aside");
  await wait(300);
  await shoot('settings-aside.png');
  check(await until(async () => /By Tripo v3\.1.*, 60 credits/.test(await ask(`${q('#panel')}.innerText`))), 'its settings say what made it and for how much');
  await key('Escape');
  check(await until(async () => (await paperAt()) === before), 'closed, the canvas is where it was');
  // The settings open again, and the person moves the canvas: it stays where they put it.
  await pressIn(block('b3', '.gear'));
  await wait(300);
  const empty = await at(q('#paper'), 0.55, 0.9);
  await win.send('Input.dispatchMouseEvent', { type: 'mouseWheel', x: empty.x, y: empty.y, deltaX: 0, deltaY: 100 });
  await wait(100);
  const put = await paperAt();
  await key('Escape');
  await wait(300);
  check((await paperAt()) === put, 'moved meanwhile, it stays');
  tripo.credits = 10;
  await pressIn(block('b3', '.go'));
  check(await until(async () => /Nothing was run\. Your Tripo account has 10 credits left, and this run needs 60/.test(await win.run("document.querySelector('.notifications-toasts')?.innerText ?? ''"))) && tripo.calls.length === 2, 'too few credits: it says so, asks nothing again and spends nothing');
  // Model file: a picture of it drawn from the file, one that turns at a time, and what cannot be drawn says so.
  fs.mkdirSync(path.join(T, 'elsewhere'));
  fs.writeFileSync(path.join(T, 'elsewhere', 'box.glb'), GLB);
  fs.writeFileSync(path.join(work, 'broken.glb'), 'glTF and nothing more');
  fs.writeFileSync(path.join(work, 'files.factory.json'), JSON.stringify({ format: 1, name: 'files', blocks: [path.join(T, 'elsewhere', 'box.glb'), 'mine.glb', 'broken.glb', 'white.glb'].map((file, i) => ({ id: `b${i + 1}`, kind: 'model-file', x: 320 * i, y: 0, settings: { file } })), wires: [] }));
  fs.writeFileSync(path.join(work, 'mine.glb'), GLB);
  fs.writeFileSync(path.join(work, 'white.glb'), glb(false));
  await until(() => boxOf(pipeRow('files')));
  await press(pipeRow('files'));
  await openPage();
  await until(async () => (await count('.block')) === 4);
  check(await until(async () => (await seen('b1')) === 'red,red' || /^(red|green),(red|green)$/.test(await seen('b1'))) && (await until(() => still('b2'))), `Model file draws a picture of its file, wherever that is, with its texture: ${await seen('b1')}`);
  check(await until(async () => (await ask(`${model('b3')}.innerText`)) === 'This file cannot be read as a model (GLB)'), 'and one that is no model says so');
  const white = 'This model has no colours of its own';
  check(await until(async () => (await ask(`${model('b4')}.innerText`)) === white && !!(await still('b4'))) && !(await ask(`${model('b1')}.innerText`)), 'one with no colours is drawn, and says so');
  await shoot('model-files.png');
  await pressIn(model('b1'));
  await until(() => turns('b1'));
  await pressIn(model('b2'));
  check(await until(() => turns('b2')) && !(await turns('b1')) && (await count('.model canvas')) === 1 && !!(await still('b1')), 'a click on another turns that one, and the first is a picture again');
  for (let i = 0; i < 4; i++) await key('ArrowRight');
  check(await turns('b2') && (await ask(`${block('b2')}.style.left`)) === '320px', 'the arrow keys turn it and do not move its block');
  await key('Escape');
  // A pipeline in a folder that does not take one: it says so.
  const locked = path.join(work, 'locked');
  fs.mkdirSync(locked);
  execFileSync('icacls', [locked, '/deny', '*S-1-1-0:(WD)'], { stdio: 'ignore' });
  const head = await boxOf(`${pipesPane}.querySelector('.pane-header .title')`);
  await mouse('mouseMoved', head.x, head.y);
  await press(`${pipesPane}.querySelector('.action-label[aria-label^="New Pipeline"]')`);
  await until(() => win.run("!!document.activeElement?.closest('.quick-input-widget')"));
  await win.run('document.activeElement.select()');
  await win.send('Input.insertText', { text: path.join(locked, 'no.factory.json') });
  await wait(500);
  await key('Enter');
  const told = () => win.run("document.querySelector('.notifications-toasts')?.innerText ?? ''");
  check(await until(async () => /"no" was not made in .*locked: Windows does not let it be written there/.test(await told())), `a folder that cannot be written to: ${(await told()).slice(0, 200)}`);
  execFileSync('icacls', [locked, '/remove:d', '*S-1-1-0'], { stdio: 'ignore' });
  await key('Escape');
  // Without REDcode, Add to project says so on itself; the prop before it is made.
  fs.mkdirSync(path.join(work, 'Mod', 'source', 'archive'), { recursive: true });
  fs.writeFileSync(path.join(work, 'crate.glb'), GLB);
  fs.writeFileSync(path.join(work, 'alone.factory.json'), JSON.stringify(propPipeline('alone')));
  await until(() => boxOf(pipeRow('alone')));
  await press(pipeRow('alone'));
  await openPage();
  await until(async () => (await count('.block')) === 4);
  await pressIn(inBar('Run All'));
  check(await until(async () => (await state('b4')) === 'failed', 80) && (await state('b2')) === 'done' && /It needs REDcode, which is not in this editor/.test(await ask(`${block('b4')}.innerText`)), `Add to project without REDcode says what it needs: ${(await ask(`${block('b4')}.innerText`)).replaceAll('\n', ' ')}`);
  if (process.env.EFT_GLB) {
    // A model of one's own, to look at: its picture, then turned.
    fs.copyFileSync(process.env.EFT_GLB, path.join(work, 'mine.glb'));
    await press(pipeRow('model'));
    await wait(500);
    await press(pipeRow('files'));
    await openPage();
    const kept = await still('b2');
    const from = Date.now();
    await until(async () => (await still('b2')) && (await still('b2')) !== kept);
    log('note', `its picture took ${Date.now() - from} ms`);
    await pressIn(model('b2'));
    await until(() => turns('b2'));
    const [a, b] = [await at(model('b2')), await at(model('b2'), 0.2, 0.3)];
    await drag(a, b);
    await drop(b);
    await shoot('model-own.png');
    await key('Escape');
  }
  await pressIn(block('b1', '.line'));
  check(await until(() => win.run("/box|elsewhere/i.test(document.querySelector('.quick-input-widget:not([style*=\"display: none\"])')?.innerText ?? '') || !!document.querySelector('.quick-input-widget:not([style*=\"display: none\"]) input')")), 'a click on its name chooses another file');
  await key('Escape');
  }
  if (PART === 'props') {
  // A model becomes a prop, which shows it, and goes into a project; one there that is not this block's is asked about.
  const mod = path.join(work, 'Mod');
  const its = path.join(mod, 'source', 'archive', 'mod', 'props', 'crate');
  fs.mkdirSync(its, { recursive: true });
  fs.writeFileSync(path.join(its, 'crate.mesh'), 'another');
  fs.writeFileSync(path.join(mod, 'Mod.cpmodproj'), '<project/>');
  fs.writeFileSync(path.join(work, 'crate.glb'), GLB);
  fs.writeFileSync(path.join(work, 'street.factory.json'), JSON.stringify(propPipeline('street')));
  await until(() => boxOf(pipeRow('street')));
  await press(pipeRow('street'));
  await openPage();
  await until(async () => (await count('.block')) === 4);
  check((await count('#wires .wrong')) === 0 && !/later version/.test(await ask(q('#paper') + '.innerText')), 'a model, a prop, a project and Add to project are wired');
  await pressIn(inBar('Run All'));
  const words = await goes('Cancel').catch(() => '');
  check(/Mod already has a prop named crate\. Replace it\?/.test(words) && fs.readFileSync(path.join(its, 'crate.mesh'), 'utf8') === 'another', `a prop from elsewhere is asked about: ${words.replaceAll('\n', ' ').slice(0, 200)}`);
  check(await until(async () => (await state('b4')) === 'failed') && /it was left as it is/.test(await ask(`${block('b4')}.innerText`)), 'and after a no it is left, and the block says so');
  const drawn = (id) => ask(`${block(id, '.model img')}?.naturalWidth > 100`);
  check(await until(() => drawn('b2')) && /1 m high, 1\.6 m wide, 1 m deep, in 1 part/.test(await ask(`${block('b2')}.innerText`)), `the prop shows its model and its size: ${(await ask(`${block('b2')}.innerText`)).replaceAll('\n', ' ')}`);
  await shoot('prop.png');
  await pressIn(block('b4', '.go'));
  await goes('Replace It');
  check(await until(async () => (await state('b4')) === 'done', 80) && await until(() => drawn('b4')) && fs.existsSync(path.join(its, 'crate.ent')) && fs.readFileSync(path.join(its, 'crate.mesh'), 'utf8') !== 'another', `after a yes it is built into the project: ${(await ask(`${block('b4')}.innerText`)).replaceAll('\n', ' ')}`);
  await shoot('added.png');
  await pressIn(block('b4', '.go'));
  check(await until(() => fs.existsSync(path.join(work, 'street.factory', 'b4', 't2.json')), 80) && !(await dialog()), 'again, it replaces its own without a question');
  check(await until(async () => (await state('b4')) === 'done') && !/of 2/.test(await ask(`${block('b4')}.innerText`)), 'and there is no going back to the one before, which is no longer in the project');
  await pressIn(block('b4', '.gear'));
  await wait(400);
  await shoot('add-settings.png');
  await key('Escape');
  // Project's other action: its ports follow, a wire that no longer fits goes with a word, and Undo brings it back.
  await pressIn(block('b3', '.gear'));
  await until(() => ask(`!!${q('#set-action')}`));
  const becomes = (kind) => ask(`(() => { const s = ${q('#set-action')}; s.value = '${kind}'; s.dispatchEvent(new Event('change')); return 1; })()`);
  await becomes('project-pack');
  check(await until(async () => (await ask(`${block('b3', '.title')}.innerText`)) === 'Project: Pack' && (await count('#wires [data-wire]')) >= 0 && !!(await ask(`!!${port('b3', 'out', 'mod')}`)) && /A wire was taken off/.test(await ask(`${q('#note')}.innerText`))), `Project made to pack has other ports, and says that a wire went: ${await ask(`${q('#note')}.innerText`)}`);
  check(/Click to choose|Mod/.test(await ask(`${block('b3', '.choose')}.innerText`)) && (await ask(`${q('#set-action')}.value`)) === 'project-pack', 'it keeps its folder');
  await shoot('pack-action.png');
  await key('Escape');
  await key('z', 2);
  check(await until(async () => (await ask(`${block('b3', '.title')}.innerText`)) === 'Project' && (await state('b4')) === 'done'), 'Undo brings back the action and the wire');
  // Two projects in one mod, one of them with the prop just added.
  fs.mkdirSync(path.join(work, 'Base', 'source', 'archive'), { recursive: true });
  fs.writeFileSync(path.join(work, 'Base', 'source', 'archive', 'sign.mesh'), 'x');
  const packed = propPipeline('packed');
  packed.blocks.push({ id: 'b5', kind: 'project-pack', x: 960, y: 0, settings: { folder: 'Base' } });
  packed.wires.push({ from: ends('b4.gameobject'), to: ends('b5.in') });
  packed.blocks.find((b) => b.id === 'b4').settings.name = 'crate two';
  fs.writeFileSync(path.join(work, 'packed.factory.json'), JSON.stringify(packed));
  await until(() => boxOf(pipeRow('packed')));
  await press(pipeRow('packed'));
  await openPage();
  await until(async () => (await count('.block')) === 5);
  await pressIn(inBar('Run All'));
  check(await until(async () => (await state('b5')) === 'done', 80) && /base: an archive with \d+ files, from Mod and Base/.test(await ask(`${block('b5')}.innerText`)), `the prop's project and another are one mod: ${(await ask(`${block('b5')}.innerText`)).replaceAll('\n', ' ')}`);
  const inMod = fs.readFileSync(path.join(work, 'packed.factory', 'b5', 't1-files', 'mod', 'archive', 'pc', 'mod', 'base.archive'), 'utf8');
  check(/crate_two\.ent/.test(inMod) && /sign\.mesh/.test(inMod) && !!(await ask(`!!${block('b5', '.open-mod')}`)), 'with the files of both, and a button to its folder');
  await shoot('packed.png');
  fs.writeFileSync(path.join(work, 'Base', 'source', 'archive', 'lamp.mesh'), 'y');
  // Back in the window from another one: what changed on the disk meanwhile shows before anything is run.
  check((await state('b5')) === 'done', 'a file more in one project is not looked for while the window has the focus');
  const pages = async () => (await targets()).filter((t) => t.type === 'page' && /workbench/.test(t.url));
  const here = (await pages()).map((t) => t.id);
  await key('n', 10);
  const other = await until(async () => (await pages()).find((t) => !here.includes(t.id)));
  await until(async () => !(await win.run('document.hasFocus()')));
  if (other) await fetch(`http://127.0.0.1:${PORT}/json/close/${other.id}`);
  check(!!other && await until(async () => (await state('b5')) === 'stale') && (await state('b4')) === 'done', `back from another window, the block whose project changed is out of date, and no other: ${await state('b5')}, ${await state('b4')}`);
  await shoot('out-of-date.png');
  await pressIn(inBar('Run All'));
  check(await until(() => fs.existsSync(path.join(work, 'packed.factory', 'b5', 't2.json')), 80) && await until(() => !fs.existsSync(path.join(work, 'packed.factory', 'b5', 't1-files'))) && !fs.existsSync(path.join(work, 'packed.factory', 'b4', 't2.json')), 'a file more in one project packs again, and nothing else runs; the mod before goes');
  // A new material on the object, then the Shadow Box: first with no game, then with a stand-in for the game's address.
  const boxed = propPipeline('boxed');
  fs.writeFileSync(path.join(work, 'stone.png'), picture(64, 1));
  boxed.blocks.push({ id: 'b5', kind: 'shadow-box', x: 1280, y: 0, settings: { title: 'For the street' } }, { id: 'b6', kind: 'image-file', x: 640, y: 480, settings: { file: 'stone.png' } }, { id: 'b7', kind: 'edgemat-new-material', x: 960, y: 0, settings: { name: 'Stone' } });
  boxed.wires.push({ from: ends('b4.gameobject'), to: ends('b7.gameobject') }, { from: ends('b6.image'), to: ends('b7.source') }, { from: ends('b7.gameobject'), to: ends('b5.gameobject') });
  boxed.blocks.find((b) => b.id === 'b4').settings.name = 'crate three';
  fs.writeFileSync(path.join(work, 'boxed.factory.json'), JSON.stringify(boxed));
  await until(() => boxOf(pipeRow('boxed')));
  await press(pipeRow('boxed'));
  await openPage();
  await until(async () => (await count('.block')) === 7);
  await pressIn(inBar('Run All'));
  check(await until(async () => (await state('b7')) === 'done', 120) && /Stone is on crate_three\./.test(await ask(`${block('b7')}.innerText`)) && !!(await ask(`!!${block('b7', '.model')}`)), `a new material goes on the object, which shows with it: ${(await ask(`${block('b7')}.innerText`)).replaceAll('\n', ' ')}`);
  check(await until(async () => (await state('b5')) === 'failed', 80) && /Start the game with REDnode/.test(await ask(`${block('b5')}.innerText`)), 'the Shadow Box with no game says to start it');
  const box = { asked: [], packed: '' };
  const game = http.createServer((req, res) => {
    let body = '';
    req.on('data', (d) => (body += d)).on('end', () => {
      const a = JSON.parse(body);
      box.asked.push(a);
      if (a.call === 'show') box.packed = fs.readFileSync(a.args[1].files[0], 'utf8');
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ok: true, result: { open: box.packed !== '', takes: true, by: 'EDGEfactory', title: '', objects: [], time: 'stopped', note: '' } }));
    });
  });
  await new Promise((r) => game.listen(0, '127.0.0.1', r));
  fs.writeFileSync(env.EDGE_REDNODE_EDITOR, JSON.stringify({ port: game.address().port, token: 'a', pid: process.pid }));
  await pressIn(block('b5', '.go'));
  check(await until(async () => (await state('b5')) === 'done', 80) && /crate_three is in the Shadow Box, in the game\. Drag to turn it; Esc leaves/.test(await ask(`${block('b5')}.innerText`)), `with one it shows the object: ${(await ask(`${block('b5')}.innerText`)).replaceAll('\n', ' ')}`);
  const shown = box.asked.find((a) => a.call === 'show');
  check(shown?.editor === 'EDGEfactory' && /crate_three\.ent$/.test(shown.args[0][0].entity) && path.basename(shown.args[1].files[0]) === 'edgefactory_preview.archive' && /crate_three\.mesh/.test(box.packed) && /stone\.mi/.test(box.packed) && !/crate_two/.test(box.packed) && !fs.existsSync(shown.args[1].files[0]), 'its own files and its material\'s only, in the one archive, which is not left behind');
  await shoot('shadow-box.png');
  game.close();
  }
  // An assistant builds a pipeline and changes it, over MCP, on the canvas.
  if (PART === 'assist') {
  const mine = path.join(work, 'mine.factory.json');
  fs.writeFileSync(mine, JSON.stringify({ format: 1, name: 'mine', blocks: [{ id: 'b1', kind: 'text', x: 0, y: 0, settings: { text: 'a crate' } }], wires: [] }));
  const listed = await until(async () => { const r = await tell('factory_read', {}); return r.pipelines.some((p) => p.name === 'mine') && r; });
  check(listed && !listed.pipelines.some((p) => p.open), `an assistant sees the pipelines: ${JSON.stringify(listed?.pipelines)}`);
  const closed = await tell('factory_read', { pipeline: 'mine' });
  check(closed.open === false && closed.blocks[0].settings.text === 'a crate', 'and reads one that is not open');
  const mod = path.join(work, 'Mod');
  fs.mkdirSync(mod);
  const made = await tell('factory_edit', {
    new: { name: 'drum' },
    add: [{ as: 'words', kind: 'text', settings: { text: 'a rusty oil drum' } }, { as: 'picture', kind: 'text-to-image' }, { as: 'views', kind: 'image-to-views' }, { as: 'model', kind: 'image-to-3d' }, { as: 'prop', kind: 'edgefab-make-prop' }, { as: 'mod', kind: 'project', settings: { folder: mod } }, { as: 'into', kind: 'add-to-project' }],
    connect: ['words.text -> picture.prompt', 'picture.image -> views.image', 'views.views -> model.image', 'model.model -> prop.model', 'prop.prop -> into.prop', 'mod.project -> into.project'],
  });
  const onDesk = path.join(env.LOCALAPPDATA, 'EDGEfactory', 'desk', 'drum.factory.json');
  check(made.added.length === 7 && made.file.toLowerCase() === onDesk.toLowerCase() && made.blocks.every((b) => !b.problems && !b.notWired), `an assistant makes a pipeline from a description, on the Desk: ${made.file}`);
  check(await openPage() && await until(async () => (await count('.block')) === 7) && (await count('.block.wrong')) === 0, 'its canvas opens with the seven blocks, none wrong');
  const area = "(() => { const a = d.getElementById('paper').getBoundingClientRect(); const left = d.getElementById('palette').getBoundingClientRect().right; return [...d.querySelectorAll('.block')].every((b) => { const r = b.getBoundingClientRect(); return r.left >= left - 1 && r.right <= a.right + 1 && r.top >= a.top - 1 && r.bottom <= a.bottom + 1; }); })()";
  check(await until(() => ask(area)), 'every block is in view');
  const lie = () => ask("(() => { const all = [...d.querySelectorAll('.block')].map((b) => b.getBoundingClientRect()); return all.some((a, i) => all.some((b, j) => i < j && a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom)); })()");
  check(!(await lie()), 'and none lies on another');
  await shoot('built.png');
  await click(...Object.values(await at(q('#paper'), 0.6, 0.97)));
  await key('z', 2);
  check(await until(async () => (await count('.block')) === 0), 'one Ctrl+Z takes the whole batch away');
  await key('y', 2);
  check(await until(async () => (await count('.block')) === 7), 'and Ctrl+Y brings it back');
  check(await until(() => JSON.parse(fs.readFileSync(onDesk, 'utf8')).blocks.length === 7), 'it is saved');

  // The person runs the first two; the assistant reads how they stand, and goes on from there.
  const id = Object.fromEntries(made.added.map((a) => [a.as, a.id]));
  await pressIn(`[...${block(id.picture)}.querySelectorAll('header button')].find((b) => /^Run this block/.test(b.title))`);
  await goes('Make It');
  await until(async () => (await state(id.picture)) === 'done');
  const read = await tell('factory_read', { pipeline: 'drum' });
  const its = (r, name) => r.blocks.find((b) => b.id === id[name]);
  check(read.open && its(read, 'picture').state === 'done' && its(read, 'picture').results.length === 1 && its(read, 'views').state === 'idle', `it reads how each block stands: ${JSON.stringify(its(read, 'picture')).slice(0, 400)}`);
  const more = await tell('factory_edit', { pipeline: 'drum', set: [{ block: id.words, settings: { text: 'a blue oil drum' } }], add: [{ as: 'up', kind: 'upscale' }], connect: [`${id.picture}.image -> up.image`, `up.image -> ${id.views}.image`] });
  check(its(more, 'picture').state === 'stale' && more.wires.includes(`${more.added[0].id}.image -> ${id.views}.image`) && !more.wires.includes(`${id.picture}.image -> ${id.views}.image`), 'it changes words and puts a block between two: the picture is out of date');
  check(await until(async () => (await count('.block')) === 8 && /a blue oil drum/.test(await ask(`${block(id.words)}.querySelector('textarea')?.value ?? ${block(id.words)}.innerText`))) && !(await lie()), 'the canvas shows it');
  await shoot('changed.png');
  const no = await tell('factory_edit', { pipeline: 'drum', remove: [id.words], connect: [`${id.mod}.project -> ${id.picture}.prompt`] }).catch((e) => e.message);
  check(/Nothing was changed/.test(no) && (await count('.block')) === 8, `a batch with a wire that does not fit changes nothing: ${no}`);
  check(service.calls.length === 1, 'and nothing it did called a service');
  await tell('factory_edit', { pipeline: 'mine', add: [{ kind: listed.pipelines[0].kind.replace(/mine/, 'drum') }] }).then(() => check(false, 'a pipeline that is not there is refused'), (e) => check(/not a pipeline that can be a block/.test(e.message), 'a pipeline that is not there is refused'));
  const nested = await tell('factory_edit', { pipeline: 'mine', add: [{ kind: `pipeline:${onDesk}` }] });
  check(nested.blocks[1].title === 'drum' && !nested.blocks[1].problems, `a pipeline goes into another as a block, by the kind it was listed with: ${JSON.stringify(nested.blocks[1]).slice(0, 900)}`);
  const doors = path.join(env.LOCALAPPDATA, 'EDGEfactory', 'windows');
  check(fs.readdirSync(doors).length === 1, 'the window has one door');
  }
  // An assistant runs a pipeline over MCP. The questions are answered here, as the person does.
  if (PART === 'runs') {
  service.wait = 300;
  fs.writeFileSync(path.join(work, 'crate.glb'), GLB);
  fs.writeFileSync(path.join(work, 'worn.factory.json'), JSON.stringify({ format: 1, name: 'worn', blocks: [['b1', 'text', 0, 0, { text: 'a worn crate' }], ['b2', 'text-to-image', 320, 0, { count: 3 }], ['b3', 'pick', 640, 0, {}], ['b4', 'upscale', 960, 0, {}], ['b5', 'edgefx-effect', 1280, 0, { name: 'Burst' }], ['b6', 'edgefx-play', 1600, 0, {}], ['b7', 'model-file', 0, 420, { file: 'crate.glb' }]].map(([id, kind, x, y, settings]) => ({ id, kind, x, y, settings })), wires: [['b1.text', 'b2.prompt'], ['b2.image', 'b3.in'], ['b3.out', 'b4.image'], ['b4.image', 'b5.picture'], ['b5.effect', 'b6.effect']].map(([from, to]) => ({ from: ends(from), to: ends(to) })) }));
  await until(async () => (await tell('factory_read', {})).pipelines.some((p) => p.name === 'worn'));
  check((await tell('factory_run', { pipeline: 'worn', do: 'wait' })).state === 'ended', 'nothing of a pipeline that is not open runs');
  let run = tell('factory_run', { pipeline: 'worn' });
  const writes = await goes('Cancel');
  check(/Let an assistant's run write into your project or the game\?/.test(writes) && /EDGEfx: Play in the game: plays the effect in the running game/.test(writes) && /An assistant started this run/.test(writes), `a run of an assistant's asks before it changes something in the game: ${writes.replaceAll('\n', ' ').slice(0, 300)}`);
  const no = await run;
  check(no.state === 'not run' && /^The person said no to what it would write/.test(no.why), `after a no nothing runs, and it is told: ${JSON.stringify(no)}`);
  check(await openPage() && await until(async () => (await count('.block')) === 7), 'the pipeline is open on the canvas');
  run = tell('factory_run', { pipeline: 'worn' });
  await goes('Allow This Run');
  const price = await goes('Cancel');
  const dear = await run;
  check(/3 calls to OpenAI/.test(price) && /An assistant started this run/.test(price) && dear.state === 'not run' && /did not agree to what it costs/.test(dear.why) && !service.calls.length, `what it costs is asked as ever, and a no is told: ${dear.why}`);
  run = tell('factory_run', { pipeline: 'worn' });
  await goes('Allow This Run');
  await until(dialog);
  await shoot('asked.png');
  const asking = await run; // the person is away: the answer does not wait for them for ever
  check(asking.state === 'asking' && /Tell them/.test(asking.note), 'a question left open is told of');
  check(/still waits for the person/.test(await tell('factory_run', { pipeline: 'worn' }).catch((e) => e.message)), 'and no second run is begun over it');
  run = tell('factory_run', { pipeline: 'worn', do: 'wait' });
  await goes('Make 3 Pictures');
  const waits = await run;
  check(waits.state === 'waits for a choice' && /factory_pick: b3 \(Pick\)/.test(waits.note) && waits.blocks.map((b) => b.id).join() === 'b2,b3,b4,b5,b6' && service.calls.length === 3, `it goes on once they answer, and stops at the Pick: ${waits.note}; ${waits.done}`);
  const [words, ...seen] = await answerOf('factory_read', { pipeline: 'worn', block: 'b3' });
  const ids = JSON.parse(words.text).results.map((r) => r.id);
  const pictures = seen.filter((c) => c.type === 'image');
  const jpeg = (c) => c.mimeType === 'image/jpeg' && Buffer.from(c.data, 'base64').subarray(0, 2).toString('hex') === 'ffd8';
  check(ids.join() === 't1,t2,t3' && pictures.length === 3 && pictures.every(jpeg) && new Set(pictures.map((c) => c.data)).size === 3 && seen.filter((c) => c.type === 'text').map((c) => c.text).join(' ') === 't1: t2: t3:', `it looks at the three pictures: ${ids.join()}, ${pictures.map((c) => `${Math.round(c.data.length / 1024)} KB`).join()}`);
  const [, name, turned] = await answerOf('factory_read', { pipeline: 'worn', block: 'b7' });
  check(turned?.mimeType === 'image/png' && /3D model/.test(name.text) && turned.data.length > 2000, `and at a 3D model: ${name?.text}`);
  if (turned) fs.writeFileSync(path.join(T, 'model-seen.png'), Buffer.from(turned.data, 'base64'));
  const held = await tell('factory_edit', { pipeline: 'worn', set: [{ block: 'b6', settings: { where: 'look' } }] }).catch((e) => e.message);
  check(/Play in the game waits in a run/.test(held), `what waits to go into the game cannot be changed by it: ${held}`);
  check(/has no result "t9". It has t1, t2, t3/.test(await tell('factory_pick', { pipeline: 'worn', block: 'b3', result: 't9' }).catch((e) => e.message)), 'a result that is not there is not picked');
  const picked = await tell('factory_pick', { pipeline: 'worn', block: 'b3', result: 't2' });
  check(picked.state === 'ended' && picked.picked === 't2' && picked.blocks.find((b) => b.id === 'b3').goesOn === 't2' && picked.blocks.every((b) => b.state === 'done') && !(await dialog()) && /burst\.effect$/.test(fxAsked().at(-1)?.play ?? '') && service.calls.length === 3, `its pick goes on, and the rest runs with no more questions: ${picked.blocks.map((b) => `${b.id} ${b.state}`).join(', ')}`);
  check(JSON.parse(await until(() => { const t = fs.readFileSync(path.join(work, 'worn.factory.json'), 'utf8'); return /b2\/t2/.test(t) && t; })).blocks[2].take === 'b2/t2', 'the pick is in the file');
  await shoot('picked.png');
  const nothing = await tell('factory_run', { pipeline: 'worn', do: 'run-on', blocks: ['b3'] });
  check(nothing.state === 'not run' && /Nothing after it is left to run/.test(nothing.why), 'with all done, there is nothing to go on to');
  // Another pick, in no run: what comes after is out of date, and goes on when it is asked to.
  const other = await tell('factory_pick', { pipeline: 'worn', block: 'b3', result: 't3' });
  check(other.blocks.find((b) => b.id === 'b4').state === 'stale', 'another pick puts what comes after out of date, and runs nothing');
  run = tell('factory_run', { pipeline: 'worn', do: 'run-on', blocks: ['b3'] });
  await goes('Allow This Run');
  const on = await run;
  check(on.state === 'ended' && on.blocks.find((b) => b.id === 'b4').results.length === 2 && service.calls.length === 3 && !(await dialog()), 'run-on runs only what comes after, at no cost here');
  // The person runs; a pick of the assistant's lets nothing into the game before they say so.
  await pressIn(block('b2', '.onward'));
  await goes('Make 3 Pictures');
  await until(async () => (await state('b2')) === 'done' && (await state('b3')) === 'pick' && (await state('b6')) === 'waiting');
  const played = fxAsked().length;
  run = tell('factory_pick', { pipeline: 'worn', block: 'b3', result: 't5' });
  await goes('Cancel');
  check((await run).state === 'not run' && fxAsked().length === played && (await state('b6')) === 'waiting', 'in a run of the person\'s it picks only after their yes');
  const stopped = await tell('factory_run', { pipeline: 'worn', do: 'stop' });
  check(stopped.state !== 'running' && (await state('b6')) !== 'waiting', `and it stops a run: ${stopped.state}`);
  }
  if (PART === 'embedded') {
  // An error inside an embedded pipeline: its message goes to the block in there.
  service.refuse = 'rejected by the safety system';
  fs.writeFileSync(path.join(work, 'nest.factory.json'), JSON.stringify({ format: 1, name: 'nest', blocks: [{ id: 'b1', kind: 'text', x: 0, y: 0, settings: { text: 'a crate' } }, { id: 'b3', kind: 'pipeline', x: 320, y: 0, settings: { name: 'Shell' }, pipeline: { blocks: [{ id: 'b2', kind: 'text-to-image', x: 0, y: 0, settings: {} }], wires: [] } }], wires: [{ from: ends('b1.text'), to: { block: 'b3', port: 'b2.prompt' } }] }));
  await until(() => boxOf(pipeRow('nest')));
  await press(pipeRow('nest'));
  await openPage();
  await until(async () => (await count('.block')) === 2);
  await pressIn(inBar('Run All'));
  await goes('Make It');
  const nestToast = "[...document.querySelectorAll('.notification-toast')].find((t) => /Shell: Text to image: OpenAI will not draw that/.test(t.innerText))";
  check(await until(() => win.run(`!!${nestToast}`)) && (await state('b3')) === 'failed', 'an error inside an embedded pipeline shows on its block, and the message says where');
  await press(`[...${nestToast}.querySelectorAll('.monaco-button')].find((b) => b.innerText === 'Show Block')`);
  check(await until(async () => /nest › Shell/.test(await ask(`${q('#way')}.innerText.replace(/\\s+/g, ' ')`)) && (await ask(`${block('b2')}?.classList.contains('selected')`)) && (await state('b2')) === 'failed'), 'and Show Block goes to the block in there');
  await shoot('embedded-error.png');
  service.refuse = '';
  await pressIn(block('b2', '.resume'));
  await goes('Make It');
  check(await until(async () => (await state('b2')) === 'done') && fs.existsSync(path.join(work, 'nest.factory', 'b2', 't1.json')), 'it runs from there, and its result is kept under its own id');
  // Filter, in both side bar views and the canvas's drawer.
  const paneOf = (name) => `[...document.querySelectorAll('.sidebar .pane')].find((p) => /^${name}$/i.test(p.querySelector('.pane-header .title')?.innerText ?? ''))`;
  const rowsOf = (name) => win.run(`[...${paneOf(name)}.querySelectorAll('.monaco-list-row .label-name')].map((e) => e.innerText).join(', ')`);
  const says = (name) => win.run(`${paneOf(name)}.querySelector('.message')?.innerText ?? ''`);
  const buttonOf = (name, label) => `${paneOf(name)}.querySelector('.action-label[aria-label^="${label}"]')`;
  const headed = async (name, label) => { await until(async () => { const h = await boxOf(`${paneOf(name)}.querySelector('.pane-header .title')`); await mouse('mouseMoved', h.x, h.y); await wait(150); return boxOf(buttonOf(name, label)); }); await press(buttonOf(name, label)); };
  const filterBy = async (name, words) => { await headed(name, 'Filter...'); await until(() => win.run("!!document.activeElement?.closest('.quick-input-widget')")); await win.run('document.activeElement.select()'); await win.send('Input.insertText', { text: words }); await key('Enter'); };
  const every = await rowsOf('blocks');
  await filterBy('blocks', 'image up');
  check(await until(async () => (await rowsOf('blocks')) === 'Images, Upscale' && /^Filter "image up": 1 of \d+ blocks$/.test((await says('blocks')).trim())), `Filter keeps the rows with every word, with their group: ${await rowsOf('blocks')}; ${await says('blocks')}`);
  check(await win.run(`!!${buttonOf('blocks', 'Filter...')}.matches('.codicon-filter-filled')`), 'its funnel is filled');
  await shoot('filter.png');
  await filterBy('blocks', 'zzz');
  check(await until(async () => (await rowsOf('blocks')) === '' && /none of the \d+ blocks/.test(await says('blocks'))), `a list it empties says so: ${await says('blocks')}`);
  await headed('blocks', 'Clear the Filter');
  check(await until(async () => (await rowsOf('blocks')) === every) && !(await says('blocks')).trim() && (await win.run(`!${buttonOf('blocks', 'Clear the Filter')}`)), 'Clear the Filter brings them all back, and goes');
  await filterBy('blocks', 'image');
  await until(async () => /^Images, .*Image/.test(await rowsOf('blocks')) || /^Inputs, Image file, Images/.test(await rowsOf('blocks')));
  await press(`[...${paneOf('blocks')}.querySelectorAll('.monaco-list-row')].find((e) => e.querySelector('.label-name')?.innerText === 'Images')`);
  const folded = await until(async () => !/Upscale/.test(await rowsOf('blocks')));
  await filterBy('blocks', 'up');
  await until(async () => /"up"/.test(await says('blocks')));
  const still = await rowsOf('blocks');
  await headed('blocks', 'Clear the Filter');
  await until(async () => /Pick/.test(await rowsOf('blocks')));
  check(folded && /Images/.test(still) && !/Upscale/.test(still) && !/Upscale/.test(await rowsOf('blocks')), `a group folded while filtering stays folded, with other words and after Clear: ${still}`);
  await headed('blocks', 'Expand All');
  check(await until(async () => (await rowsOf('blocks')) === every), 'Expand All opens it');
  await filterBy('pipelines', 'zzz');
  check(await until(async () => /none of the \d+ pipelines/.test(await says('pipelines'))) && !(await win.run(`/No pipelines/.test(${paneOf('pipelines')}.innerText)`)), 'an empty Pipelines view says the filter did it, not that there are none');
  await filterBy('pipelines', 'nes');
  check(await until(async () => (await rowsOf('pipelines')) === 'nest'), `Filter in the Pipelines view: ${await rowsOf('pipelines')}`);
  await headed('pipelines', 'Clear the Filter');
  await until(async () => !(await says('pipelines')).trim());
  if (!(await ask(`${q('#palette')}.classList.contains('open')`))) await pressIn(q('#rail button'));
  await pressIn(q('#palette input'));
  await win.send('Input.insertText', { text: 'images up' });
  const inDrawer = () => ask("[...d.querySelectorAll('#palette .list [data-kind]')].filter((e) => e.getBoundingClientRect().height).map((e) => e.innerText).join(', ')");
  check(await until(async () => (await inDrawer()) === 'Upscale') && (await ask(`${q('#palette input')}.placeholder`)) === 'Filter the blocks', `the drawer's box is a filter: ${await inDrawer()}`);
  await pressIn("d.querySelectorAll('#rail button')[1]");
  const other = await ask(`${q('#palette input')}.value`);
  await pressIn("d.querySelectorAll('#rail button')[0]");
  check(other === '' && (await inDrawer()) === 'Upscale', 'each drawer keeps its own');
  await ask(`${q('#palette input')}.select()`);
  await key('Delete');
  await until(async () => /Pick/.test(await inDrawer()));
  // A picture, its four views, and a change to them, with a Pick of views between.
  fs.writeFileSync(path.join(work, 'crate.png'), picture(1024, 1));
  fs.writeFileSync(path.join(work, 'views.factory.json'), JSON.stringify({ format: 1, name: 'views', blocks: [{ id: 'b1', kind: 'image-file', x: 0, y: 0, settings: { file: 'crate.png' } }, { id: 'b2', kind: 'image-to-views', x: 320, y: 0, settings: {} }, { id: 'b3', kind: 'text', x: 320, y: 420, settings: { text: 'the handles are red' } }, { id: 'b4', kind: 'edit-image', x: 640, y: 0, settings: {} }, { id: 'b5', kind: 'pick', x: 960, y: 0, settings: {} }], wires: [['b1.image', 'b2.image'], ['b2.views', 'b4.image'], ['b3.text', 'b4.edit'], ['b4.image', 'b5.in']].map(([from, to]) => ({ from: ends(from), to: ends(to) })) }));
  await until(() => boxOf(pipeRow('views')));
  await press(pipeRow('views'));
  await openPage();
  await until(async () => (await count('.block')) === 5);
  await pressIn(inBar('Run All'));
  const views = await goes('Make 2 Pictures');
  check(/2 calls to OpenAI, up to \$0\.21/.test(views) && /Image to views: 1 picture, about \$0\.11/.test(views) && /Edit image: 1 picture, up to \$0\.11/.test(views), `the cost of a picture still to be made is said as the most: ${views.replaceAll('\n', ' ').slice(0, 260)}`);
  check(await until(async () => (await state('b4')) === 'done' && (await state('b5')) === 'pick'), 'a picture becomes four views, and they are changed by words');
  const named = (id) => ask(`[...${block(id)}.querySelectorAll('.views span')].map((s) => s.innerText).join(' ')`);
  const placed = (id) => ask(`(() => { const v = ${block(id)}.querySelector('.views'), i = v.querySelector('img').getBoundingClientRect(); return [...v.querySelectorAll('span')].map((s) => { const r = s.getBoundingClientRect(); return [2 * (r.left - i.left) / i.width, 2 * (r.top - i.top) / i.height].map(Math.round) + ''; }).join(' '); })()`);
  check((await placed('b2')) === '0,0 1,0 0,1 1,1', `each name is on its quarter: ${await placed('b2')}`);
  check((await named('b2')) === 'Front Left Back Right' && (await named('b4')) === 'Front Left Back Right' && (await named('b5')) === 'Front Left Back Right', `each view is named, in a Pick too: ${await named('b4')}`);
  check(service.calls.slice(-2).every((c) => c.url === '/v1/images/edits' && /2048x2048/.test(c.body)), 'both are asked for at 2048 by 2048');
  await shoot('views.png');
  await key('w', 2);
  // An effect picture plays in its block, made larger and in a Pick too; EDGEfx's other blocks can be wired after it.
  fs.writeFileSync(path.join(work, 'magic.factory.json'), JSON.stringify({ format: 1, name: 'magic', blocks: [{ id: 'b1', kind: 'text', x: 0, y: 0, settings: { text: 'a burst of magic' } }, { id: 'b2', kind: 'edgefx-effect-picture', x: 320, y: 0, settings: {} }, { id: 'b3', kind: 'upscale', x: 640, y: 0, settings: {} }, { id: 'b4', kind: 'pick', x: 960, y: 0, settings: {} }, { id: 'b5', kind: 'edgefx-effect', x: 1280, y: 0, settings: { name: 'Burst', colour: 'green', seconds: 1 } }, { id: 'b6', kind: 'edgefx-play', x: 1600, y: 0, settings: { live: true } }], wires: [['b1.text', 'b2.words'], ['b2.sheet', 'b3.image'], ['b3.image', 'b4.in'], ['b4.out', 'b5.picture'], ['b5.effect', 'b6.effect']].map(([from, to]) => ({ from: ends(from), to: ends(to) })) }));
  await until(() => boxOf(pipeRow('magic')));
  await press(pipeRow('magic'));
  await openPage();
  await until(async () => (await count('.block')) === 6);
  check((await count('#wires .wrong, .block.wrong:not([data-id="b4"])')) === 0, 'an effect picture is wired on to an effect and to the game');
  await pressIn(`[...${block('b2')}.querySelectorAll('button')].find((b) => /^Run this block/.test(b.title))`);
  const magic = await goes('Make It');
  check(/1 call to OpenAI, about \$0\.11/.test(magic), `an effect picture is one paid picture: ${magic.replaceAll('\n', ' ').slice(0, 200)}`);
  check(await until(async () => (await state('b2')) === 'done'), 'an effect picture is made');
  const onward = (id) => ask(`!!${block(id, '.onward')}`);
  check((await onward('b2')) && (await onward('b5')) && !(await onward('b6')) && !(await onward('b1')), 'Run from Here is on a block with one that runs after it, and on no other');
  const calls = service.calls.length;
  await pressIn(block('b2', '.onward'));
  await goes('Make It');
  check(await until(async () => (await state('b3')) === 'done' && (await state('b4')) === 'pick') && service.calls.length === calls + 1 && !(await count('.block.failed')) && !fxAsked().length, 'from the effect picture on: it is made again and made larger, and waits in a Pick');
  const frame = (id) => ask(`(() => { const s = ${block(id)}.querySelector('.sheet'), i = s?.querySelector('img'); if (!i) return ''; const [a, b] = [s.getBoundingClientRect(), i.getBoundingClientRect()]; return [Math.round(b.width / a.width), Math.round((a.top - b.top) / a.height) * 8 + Math.round((a.left - b.left) / a.width)].join(); })()`);
  for (const id of ['b2', 'b3', 'b4']) {
    const seen = [];
    for (let i = 0; i < 6; i++) { seen.push(await frame(id)); await wait(130); }
    const shown = seen.map((s) => Number(s.split(',')[1]));
    check(seen.every((s) => /^8,\d+$/.test(s)) && shown.every((n) => n >= 0 && n < 64) && new Set(shown).size >= 4, `${id} plays it, a frame at a time: ${shown}`);
  }
  await shoot('effect-picture.png');
  // Picked, it goes on to EDGEfx: an effect that plays in its colour and time, and plays in the game once.
  await pressIn(block('b4', '.take'));
  check(await until(async () => (await state('b5')) === 'done' && (await state('b6')) === 'done'), 'picked, the effect is made and played');
  await wait(400);
  const [made, played, ...further] = fxAsked();
  check(made?.create.name === 'Burst' && made.create.colour === 'green' && made.create.seconds === 1 && made.create.picture?.columns === 8 && /b3[\\/]t1-image\.8x8\.png$/.test(made.create.picture.file) && /b5[\\/]t1-files$/.test(made.create.into) && /burst\.effect$/.test(played?.play) && played.where.where === 'ahead' && !further.length, `EDGEfx is asked for it with its picture, then to play it, once: ${JSON.stringify(fxAsked()).slice(0, 700)}`);
  const look = await ask(`(() => { const s = ${block('b5')}.querySelector('.sheet'); const v = d.defaultView; return s && [v.getComputedStyle(s, '::after').backgroundColor, v.getComputedStyle(s, '::after').mixBlendMode, v.getComputedStyle(s.firstChild).animationDuration, s.querySelector('img').naturalWidth > 0].join(' '); })()`);
  check(look === 'rgb(40, 230, 80) multiply 1s true', `the effect's picture plays in its colour and time: ${look}`);
  const seen5 = [];
  for (let i = 0; i < 6; i++) { seen5.push(await frame('b5')); await wait(90); }
  check(new Set(seen5).size >= 4 && seen5.every((s) => /^8,\d+$/.test(s)), `a frame at a time: ${seen5.join(' ')}`);
  check(/plays 4 m in front of V/.test(await ask(`${block('b6')}.innerText`)), 'the block says where it plays');
  await shoot('effects.png');
  const stopFx = block('b6', '.made > button');
  await pressIn(stopFx);
  check(await until(async () => fxAsked().at(-1).stop && !(await ask(`!!${stopFx}`)) && (await state('b6')) === 'idle'), 'Stop the Effect stops it, and the block may play it again');
  // Live: a new effect plays by itself, though only the effect was run.
  await pressIn(`[...${block('b5')}.querySelectorAll('button')].find((b) => /^Run again/.test(b.title))`);
  check(await until(async () => (await state('b6')) === 'done' && /b5[\\/]t2-files/.test(fxAsked().at(-1).play ?? '')), 'with Live on, a new effect plays by itself');
  await wait(400);
  check(fxAsked().length === 5, `and once: ${fxAsked().map((x) => Object.keys(x)[0]).join(', ')}`);
  await key('s', 2);
  await until(async () => !(await dirty()));
  await key('w', 2);
  // One design, moved in two ways side by side, chosen between in one Pick, and made an effect.
  fs.writeFileSync(path.join(work, 'swirl.factory.json'), JSON.stringify({ format: 1, name: 'swirl', blocks: [['b1', 'text', 0, 200, { text: 'a ring of lightning' }], ['b2', 'edgefx-design', 320, 200, {}], ['b3', 'edgefx-animate', 640, 0, {}], ['b4', 'edgefx-animate', 640, 520, { motion: 'it spins once' }], ['b5', 'pick', 960, 200, {}], ['b6', 'edgefx-effect', 1280, 200, {}]].map(([id, kind, x, y, settings]) => ({ id, kind, x, y, settings })), wires: [['b1.text', 'b2.words'], ['b2.design', 'b3.design'], ['b2.design', 'b4.design'], ['b3.sheet', 'b5.in'], ['b5.out', 'b6.picture']].map(([from, to]) => ({ from: ends(from), to: ends(to) })) }));
  await until(() => boxOf(pipeRow('swirl')));
  await press(pipeRow('swirl'));
  await openPage();
  await until(async () => (await count('.block')) === 6);
  await wait(600);
  const second2 = await at(port('b5', 'in', 'in'));
  await drag(await at(port('b4', 'out', 'sheet')), second2);
  await drop(second2);
  check(await until(async () => (await count('#wires .wire')) === 6 || (await ask("d.querySelectorAll('[data-wire]').length")) >= 6), 'a second block is wired into the same Pick');
  const before2 = service.calls.length;
  await pressIn(inBar('Run All'));
  await goes('Make 2 Pictures').catch(() => undefined);
  check(await until(async () => (await state('b4')) === 'done' && (await state('b5')) === 'pick') && /does not say how to move/.test(await ask(`${block('b3', '.why')}?.innerText ?? ''`)) && service.calls.length === before2 + 2, 'one with no motion written says so; the design and the other one are made, and the Pick waits');
  await pressIn(block('b3', '.edit'));
  await win.send('Input.insertText', { text: 'it closes on itself' });
  await until(async () => (await count('.block.failed')) === 0);
  check(await ask(`d.activeElement === ${block('b3', '.edit')}`), 'the motion is written in the block');
  await key('s', 2);
  await pressIn(`[...${block('b3')}.querySelectorAll('header button')].find((b) => /^(Run this block|Resume from here)/.test(b.title))`);
  await goes('Make It');
  check(await until(async () => (await state('b3')) === 'done') && /how it moves, from the first cell to the last: it closes on itself/.test(service.calls.at(-1).body), 'and is what is asked for');
  check(await until(async () => (await ask(`[...${block('b5')}.querySelectorAll('.take')].map((t) => t.dataset.take + (t.querySelector('.sheet') ? '' : '?')).join()`)) === 'b3/t1,b4/t1'), 'the Pick has both, playing');
  await mouse('mouseMoved', ...Object.values(await at(block('b5', '.take:nth-child(2)'))));
  check(await until(() => ask(`${block('b4')}.classList.contains('source') && !${block('b3')}.classList.contains('source')`)), 'one pointed at shows which block it is from');
  await shoot('variations.png');
  await pressIn(block('b5', '.take:nth-child(2)'));
  check(await until(async () => (await ask(`${block('b5', '.take.on')}?.dataset.take`)) === 'b4/t1' && (await state('b5')) === 'done'), 'the second is picked');
  check(await until(async () => (await state('b6')) === 'done') && /b4[\\/]t1-sheet\.8x8\.png$/.test(fxAsked().at(-1).create?.picture?.file ?? ''), `and goes on to the effect: ${JSON.stringify(fxAsked().at(-1)).slice(0, 300)}`);
  await key('s', 2);
  await until(async () => !(await dirty()));
  await key('w', 2);
  // Run from Here on a pipeline block: what is in it, then what is after it; again when all of it is done.
  fs.writeFileSync(path.join(work, 'on.factory.json'), JSON.stringify({ format: 1, name: 'on', blocks: [{ id: 'b1', kind: 'image-file', x: 0, y: 0, settings: { file: 'mine.png' } }, { id: 'b2', kind: 'pipeline', x: 320, y: 0, settings: { name: 'Kit' }, pipeline: { blocks: [{ id: 'b3', kind: 'upscale', x: 0, y: 0, settings: {} }], wires: [] } }, { id: 'b4', kind: 'upscale', x: 640, y: 0, settings: {} }, { id: 'b5', kind: 'upscale', x: 640, y: 400, settings: {} }], wires: [['b1.image', 'b2.b3.image'], ['b2.b3.image', 'b4.image'], ['b1.image', 'b5.image']].map(([from, to]) => ({ from: endsIn(from), to: endsIn(to) })) }));
  fs.writeFileSync(path.join(work, 'mine.png'), picture(64, 5));
  await until(() => boxOf(pipeRow('on')));
  await press(pipeRow('on'));
  await openPage();
  await until(async () => (await count('.block')) === 4);
  await pressIn(block('b2', '.onward'));
  check(await until(async () => (await state('b2')) === 'done' && (await state('b4')) === 'done') && (await state('b5')) === 'idle', 'Run from Here on a pipeline block runs what is in it and what is after it, and not what is beside it');
  await pressIn(block('b2', '.onward'));
  check(await until(async () => /2 of 2/.test(await ask(`${block('b4')}.innerText`)) && (await state('b4')) === 'done') && fs.readdirSync(path.join(work, 'on.factory')).length === 2, 'and again when all of it is done');
  await key('w', 2);
  await until(async () => boxOf(pipeRow('nest')));
  await press(pipeRow('nest'));
  await openPage();
  await until(async () => (await count('.block')) >= 1);
  // One put inside while the canvas shows the pipeline around it, then opened, and undone from in there.
  await pressIn("[...d.querySelectorAll('#way button')][0]");
  check(await until(async () => (await count('.block')) === 2 && (await ask(`${q('#way')}.hidden`))), 'a name on the way goes back to it');
  await click(...Object.values(await at(block('b3', '.title'))));
  await key('d', 2);
  await until(async () => (await count('.block')) === 3);
  const copyId = await ask(`${q('.block.selected')}.dataset.id`);
  await double(...Object.values(await at(block(copyId, 'header'), 0.4)));
  await until(async () => (await count('.block')) === 1);
  await key('z', 2);
  check(await until(async () => (await ask(`${q('#way')}.hidden`)) && (await count('.block')) === 2 && (await state('b3')) === 'done'), 'an undo that takes away the one shown goes to the one around it');
  }
  // The page of VS Code's own webview logs some of its own; only what names our script counts.
  check(!errors.length, `no errors on the page${errors.length ? `: ${errors.join(' | ')}` : ''}`);
  await Promise.race([win.send('Browser.close'), wait(1000)]);
} catch (err) {
  check(false, err.stack);
  const shot = (await win?.send('Page.captureScreenshot', { format: 'png' }))?.result?.data;
  if (shot) fs.writeFileSync(path.join(T, 'failed.png'), Buffer.from(shot, 'base64'));
} finally {
  page?.socket.close();
  win?.socket.close();
  standIn.closeAllConnections();
  standIn.close();
  await wait(1500);
  if (code.exitCode === null) code.kill();
}
log(failed ? `${failed} failed` : 'all passed');
process.exitCode = failed ? 1 : 0;
